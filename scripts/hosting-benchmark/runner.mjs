const readKinds = new Set(["feed", "post-detail", "thread-detail"])
const requestTimeoutMs = 30_000
const uploadIntervalCapPerMinute = 4.5

function delay(milliseconds) {
    return new Promise(resolveDelay => setTimeout(resolveDelay, milliseconds))
}

function percentile(values, percentileValue) {
    if (values.length === 0) return null
    const sorted = [...values].sort((a, b) => a - b)
    return sorted[Math.max(0, Math.ceil(percentileValue * sorted.length) - 1)]
}

export async function runLoadTest({ options, accounts, dataset, monitor, uploadBytes, uploadName, uploadToken }) {
    const posts = dataset.posts.map(item => item.id?.replace(/^post:/, "")).filter(Boolean)
    const threads = dataset.threads.map(item => item.id?.replace(/^thread:/, "")).filter(Boolean)
    if (posts.length === 0 || threads.length === 0) throw new Error("Dataset has no usable post or thread record IDs.")

    const requestRows = []
    const sampleRows = []
    const stageResults = []
    const monitorErrors = []
    const uploadedImageIds = []
    const uploadTrackingErrors = []
    const inFlight = new Set()
    const timers = new Set()
    const controllers = new Set()
    const activeAccounts = []
    let stopReason = null
    let currentStage = 0
    let slowP95Windows = 0
    let uploadTimer
    let uploadIndex = 0
    let stopTraffic = () => {}

    function stop(reason) {
        if (stopReason) return
        stopReason = reason
        stopTraffic()
        for (const controller of controllers) controller.abort()
    }

    function launchRequest({ session, token, kind, path, client, body }) {
        if (stopReason) return Promise.resolve(undefined)
        const controller = new AbortController()
        controllers.add(controller)
        const promise = (async () => {
            const start = performance.now()
            const startedUtc = new Date().toISOString()
            const headers = {}
            if (token) headers.Authorization = token
            if (options.simulateClientIps && client?.clientIp) headers["X-Forwarded-For"] = client.clientIp
            let status = "ERROR"
            let health
            let errorMessage
            try {
                const response = await fetch(`${options.baseUrl}${path}`, {
                    method: body ? "POST" : "GET",
                    headers,
                    body: body ? body() : undefined,
                    signal: AbortSignal.any([controller.signal, AbortSignal.timeout(requestTimeoutMs)]),
                })
                const responseBody = await response.text()
                status = response.status
                if (kind === "health") {
                    try { health = JSON.parse(responseBody) }
                    catch { health = null }
                }
                if (kind === "upload" && response.ok) {
                    const mediaId = JSON.parse(responseBody)?.media?.id
                    if (typeof mediaId !== "string" || !mediaId.startsWith("image:")) {
                        const message = "Upload succeeded but its response did not contain an image ID."
                        uploadTrackingErrors.push(message)
                        throw new Error(message)
                    }
                    uploadedImageIds.push(mediaId.slice("image:".length))
                }
            }
            catch (error) {
                status = stopReason && controller.signal.aborted ? "CANCELLED" : "ERROR"
                errorMessage = String(error.message || error).slice(0, 180)
            }

            const healthState = kind === "health"
                ? health ? `${health.app || "unknown"}/${health.database || "unknown"}` : "invalid-response"
                : null
            const row = {
                timestampUtc: startedUtc,
                startedAt: start,
                stage: currentStage,
                session,
                kind,
                method: body ? "POST" : "GET",
                path,
                status,
                durationMs: Math.round(performance.now() - start),
                healthState,
                errorMessage,
            }
            requestRows.push(row)

            if (status === "ERROR") stop(`${kind} request failed: ${errorMessage}.`)
            else if (typeof status === "number" && (status < 200 || status >= 300)) stop(`${kind} returned HTTP ${status}.`)
            else if (kind === "health" && healthState !== "ready/ready") stop(`Health check was not ready (${healthState}).`)
            return row
        })().finally(() => controllers.delete(controller))
        inFlight.add(promise)
        promise.finally(() => inFlight.delete(promise))
        return promise
    }

    function setTimer(timer) {
        timers.add(timer)
        return timer
    }

    function startUser(account, index) {
        activeAccounts.push(account)
        const startRepeated = (kind, path, intervalMs, offsetMs) => {
            setTimer(setTimeout(() => {
                if (stopReason) return
                launchRequest({ session: account.session, token: account.accessToken, kind, path, client: account })
                setTimer(setInterval(() => {
                    launchRequest({ session: account.session, token: account.accessToken, kind, path, client: account })
                }, intervalMs))
            }, offsetMs))
        }
        startRepeated("feed", "/api/feed/popular?sortBy=hot&pageSize=20", 10_000, (index % 10) * 1000)
        startRepeated("post-detail", `/api/post/${posts[index % posts.length]}`, 20_000, (index % 20) * 500)
        startRepeated("thread-detail", `/api/thread/${threads[index % threads.length]}`, 20_000, 10_000 + (index % 20) * 500)
    }

    function scheduleUploads() {
        if (uploadTimer) clearTimeout(uploadTimer)
        if (!uploadBytes || activeAccounts.length === 0 || stopReason) return
        const uploadsPerMinute = Math.min(activeAccounts.length / 10, uploadIntervalCapPerMinute)
        const intervalMs = 60_000 / uploadsPerMinute
        uploadTimer = setTimer(setTimeout(() => {
            const client = activeAccounts[uploadIndex % activeAccounts.length]
            uploadIndex += 1
            launchRequest({
                session: "upload",
                token: uploadToken,
                kind: "upload",
                path: "/api/image/upload",
                client,
                body: () => {
                    const form = new FormData()
                    form.append("file", new Blob([uploadBytes], { type: "image/jpeg" }), uploadName)
                    return form
                },
            })
            scheduleUploads()
        }, intervalMs))
    }

    stopTraffic = () => {
        for (const timer of timers) {
            clearInterval(timer)
            clearTimeout(timer)
        }
        timers.clear()
        if (uploadTimer) clearTimeout(uploadTimer)
    }

    const startedAt = new Date().toISOString()
    const startedAtMono = performance.now()
    if (monitor) {
        const initial = await monitor.readSample()
        const sample = {
            timestampUtc: initial.timestampUtc,
            stage: 0,
            targetUsers: 0,
            cpuPercentOfCapacity: null,
            cpuCapacityCores: initial.cpuCapacityCores,
            rssMb: initial.rssBytes / 1e6,
            availableMemoryMb: initial.availableMemoryBytes / 1e6,
            readP95Ms: null,
            healthStatus: "not-checked",
        }
        sampleRows.push(sample)
        if (sample.availableMemoryMb < options.minAvailableMemoryMb) {
            stop(`Available memory is already below ${options.minAvailableMemoryMb} MB.`)
        }
    }

    async function takeSample(targetUsers, windowStart) {
        const healthPromise = launchRequest({ session: "monitor", kind: "health", path: "/api/health" })
        let resource
        try {
            resource = monitor ? await monitor.readSample() : null
        }
        catch (error) {
            monitorErrors.push(String(error.message || error).slice(0, 180))
            stop(`Resource sampling failed: ${String(error.message || error).slice(0, 160)}.`)
        }
        const healthRow = await healthPromise
        const windowReads = requestRows.filter(row => row.startedAt >= windowStart
            && row.startedAt <= performance.now()
            && readKinds.has(row.kind)
            && typeof row.status === "number")
        const readP95Ms = percentile(windowReads.map(row => row.durationMs), 0.95)
        const sample = {
            timestampUtc: new Date().toISOString(),
            stage: currentStage,
            targetUsers,
            cpuPercentOfCapacity: resource?.cpuPercentOfCapacity ?? null,
            cpuCapacityCores: resource?.cpuCapacityCores ?? null,
            rssMb: resource ? resource.rssBytes / 1e6 : null,
            availableMemoryMb: resource ? resource.availableMemoryBytes / 1e6 : null,
            readP95Ms,
            healthStatus: healthRow?.healthState ?? "unavailable",
        }
        sampleRows.push(sample)

        if (resource && sample.availableMemoryMb < options.minAvailableMemoryMb) {
            stop(`Available memory fell below ${options.minAvailableMemoryMb} MB.`)
        }
        if (readP95Ms !== null && readP95Ms > options.readP95LimitMs) slowP95Windows += 1
        else slowP95Windows = 0
        if (slowP95Windows >= 2) {
            stop(`Feed/detail p95 exceeded ${options.readP95LimitMs} ms for 2 consecutive one-minute windows.`)
        }

        const cpuUsage = sample.cpuPercentOfCapacity === null
            ? "n/a"
            : `${sample.cpuPercentOfCapacity.toFixed(2)}% of capacity (${sample.cpuCapacityCores} CPUs)`
        console.log(`stage ${currentStage}, ${targetUsers} users: p95 ${readP95Ms === null ? "n/a" : `${readP95Ms} ms`}, CPU ${cpuUsage}, RSS ${sample.rssMb === null ? "n/a" : `${sample.rssMb.toFixed(0)} MB`}, available ${sample.availableMemoryMb === null ? "n/a" : `${sample.availableMemoryMb.toFixed(0)} MB`}, health ${sample.healthStatus}`)
    }

    try {
        for (let stageIndex = 0; stageIndex < options.stages.length && !stopReason; stageIndex += 1) {
            const targetUsers = options.stages[stageIndex]
            currentStage = stageIndex + 1
            for (let index = activeAccounts.length; index < targetUsers; index += 1) startUser(accounts[index], index)
            scheduleUploads()
            console.log(`Starting stage ${currentStage}/${options.stages.length}: ${targetUsers} concurrent users for ${options.stageSeconds} seconds.`)

            const stageStarted = performance.now()
            const stageEnds = stageStarted + options.stageSeconds * 1000
            const requestsBefore = requestRows.length
            let nextSampleAt = stageStarted + 60_000
            while (!stopReason && performance.now() < stageEnds) {
                const waitMs = Math.min(1000, Math.max(1, nextSampleAt - performance.now()), Math.max(1, stageEnds - performance.now()))
                await delay(waitMs)
                if (!stopReason && performance.now() >= nextSampleAt && nextSampleAt < stageEnds) {
                    await takeSample(targetUsers, nextSampleAt - 60_000)
                    nextSampleAt += 60_000
                }
            }
            if (!stopReason) await takeSample(targetUsers, stageEnds - 60_000)

            const stageSamples = sampleRows.filter(sample => sample.stage === currentStage)
            const p95Values = stageSamples.map(sample => sample.readP95Ms).filter(Number.isFinite)
            const passed = !stopReason
            stageResults.push({
                stage: currentStage,
                targetUsers,
                elapsedSeconds: (performance.now() - stageStarted) / 1000,
                passed,
                requestCount: requestRows.length - requestsBefore,
                maxReadP95Ms: p95Values.length ? Math.max(...p95Values) : null,
                stopReason: passed ? null : stopReason,
            })
            console.log(`Stage ${currentStage} ${passed ? "passed" : "stopped"} at ${targetUsers} users.`)
        }
    }
    finally {
        stopTraffic()
        for (const controller of controllers) controller.abort()
        await Promise.allSettled([...inFlight])
    }

    return {
        startedAt,
        finishedAt: new Date().toISOString(),
        elapsedSeconds: (performance.now() - startedAtMono) / 1000,
        stopReason,
        lastPassingUsers: stageResults.filter(stage => stage.passed).at(-1)?.targetUsers ?? null,
        requestRows,
        sampleRows,
        stageResults,
        monitorErrors,
        uploadedImageIds,
        uploadTrackingErrors,
    }
}
