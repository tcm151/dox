import { existsSync } from "node:fs"
import { mkdir, readdir, writeFile } from "node:fs/promises"
import { resolve } from "node:path"

function csvCell(value) {
    const text = value === null || value === undefined ? "" : String(value)
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, "\"\"")}"` : text
}

function toCsv(header, rows) {
    return [header, ...rows.map(row => row.map(csvCell).join(","))].join("\n") + "\n"
}

function latencyStats(requestRows, kind) {
    const values = requestRows
        .filter(row => row.kind === kind && typeof row.status === "number" && row.status >= 200 && row.status < 300)
        .map(row => row.durationMs)
        .sort((left, right) => left - right)
    if (values.length === 0) return null
    return {
        count: values.length,
        meanMs: values.reduce((total, value) => total + value, 0) / values.length,
        p50Ms: values[Math.floor((values.length - 1) * 0.5)],
        p95Ms: values[Math.ceil(values.length * 0.95) - 1],
        maxMs: values.at(-1),
    }
}

function requestCounts(requestRows) {
    const counts = {}
    for (const row of requestRows) {
        const key = `${row.kind}:${row.status}`
        counts[key] = (counts[key] || 0) + 1
    }
    return counts
}

export async function prepareOutput(directoryPath) {
    const outputPath = resolve(directoryPath)
    if (existsSync(outputPath) && (await readdir(outputPath)).length > 0) {
        throw new Error(`Output directory is not empty: ${outputPath}`)
    }
    await mkdir(outputPath, { recursive: true })
    return outputPath
}

export async function writeBenchmarkResults({
    outputPath,
    options,
    result,
    accounts,
    cleanup,
    uploadCleanup,
    setupError,
}) {
    const cpuValues = result.sampleRows.map(sample => sample.cpuPercentOfCapacity).filter(Number.isFinite)
    const rssValues = result.sampleRows.map(sample => sample.rssMb).filter(Number.isFinite)
    const availableMemoryValues = result.sampleRows.map(sample => sample.availableMemoryMb).filter(Number.isFinite)
    const cpuCapacityCores = result.sampleRows.find(sample => Number.isSafeInteger(sample.cpuCapacityCores))?.cpuCapacityCores ?? null
    const summary = {
        version: 2,
        target: options.baseUrl,
        startedAt: result.startedAt,
        finishedAt: result.finishedAt,
        elapsedSeconds: result.elapsedSeconds,
        configuredStages: options.stages,
        stageSeconds: options.stageSeconds,
        warmupSeconds: options.warmupSeconds,
        stopReason: result.stopReason ?? "All configured stages passed.",
        lastPassingUsers: result.lastPassingUsers,
        stages: result.stageResults,
        requestTotal: result.requestRows.length,
        requestCounts: requestCounts(result.requestRows),
        requestErrors: result.requestRows
            .filter(row => row.status === "ERROR" || (typeof row.status === "number" && (row.status < 200 || row.status >= 300)))
            .map(({ timestampUtc, stage, session, kind, path, status, durationMs, errorMessage }) => ({
                timestampUtc, stage, session, kind, path, status, durationMs, errorMessage,
            })),
        healthChecks: result.requestRows.filter(row => row.kind === "health").length,
        latencyMs: {
            feed: latencyStats(result.requestRows, "feed"),
            postDetail: latencyStats(result.requestRows, "post-detail"),
            threadDetail: latencyStats(result.requestRows, "thread-detail"),
            upload: latencyStats(result.requestRows, "upload"),
            health: latencyStats(result.requestRows, "health"),
        },
        cpuCapacityCores,
        processCpuPercentOfCapacity: cpuValues.length
            ? { mean: cpuValues.reduce((total, value) => total + value, 0) / cpuValues.length, min: Math.min(...cpuValues), max: Math.max(...cpuValues) }
            : null,
        processRssMb: rssValues.length ? { min: Math.min(...rssValues), max: Math.max(...rssValues) } : null,
        availableMemoryMb: availableMemoryValues.length ? { min: Math.min(...availableMemoryValues) } : null,
        resourceMonitorErrors: result.monitorErrors,
        temporaryAccounts: {
            attempted: accounts.length,
            cleanedUp: cleanup.cleanedUp,
            cleanupErrors: cleanup.errors,
        },
        temporaryUploads: {
            successful: result.uploadedImageIds?.length ?? 0,
            cleanedUp: uploadCleanup.deleted,
            cleanupErrors: [...result.uploadTrackingErrors ?? [], ...uploadCleanup.errors],
        },
        profile: {
            feedsPerUserPerMinute: 6,
            postDetailsPerUserPerMinute: 3,
            threadDetailsPerUserPerMinute: 3,
            uploadsEnabled: Boolean(options.uploadImage),
            uploadRate: options.uploadImage ? "min(active users / 10, 4.5) per minute" : null,
            syntheticClientIps: options.simulateClientIps,
        },
        resourceThresholds: {
            readP95Ms: options.readP95LimitMs,
            consecutiveReadWindows: 2,
            minAvailableMemoryMb: options.minAvailableMemoryMb,
        },
        setupError: setupError ? String(setupError.stack || setupError).slice(0, 1200) : null,
    }
    const requestHeader = ["timestamp_utc", "stage", "session", "kind", "method", "path", "status", "duration_ms"]
    const sampleHeader = ["timestamp_utc", "stage", "target_users", "cpu_percent_of_capacity", "cpu_capacity_cores", "rss_mb", "available_memory_mb", "read_p95_ms", "health_status"]

    await Promise.all([
        writeFile(resolve(outputPath, "requests.csv"), toCsv(requestHeader, result.requestRows.map(row => [
            row.timestampUtc, row.stage, row.session, row.kind, row.method, row.path, row.status, row.durationMs,
        ]))),
        writeFile(resolve(outputPath, "samples.csv"), toCsv(sampleHeader, result.sampleRows.map(sample => [
            sample.timestampUtc, sample.stage, sample.targetUsers, sample.cpuPercentOfCapacity?.toFixed(3) ?? "",
            sample.cpuCapacityCores ?? "",
            sample.rssMb?.toFixed(2) ?? "", sample.availableMemoryMb?.toFixed(2) ?? "",
            sample.readP95Ms ?? "", sample.healthStatus,
        ]))),
        writeFile(resolve(outputPath, "summary.json"), JSON.stringify(summary, null, 2) + "\n"),
    ])
    return summary
}
