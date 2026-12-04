import { relative } from "node:path"
import { performance } from "node:perf_hooks"

function appendDiagnosticLines(lines, sourceLines, indentation = "    ") {
    for (const detailLine of sourceLines.filter(line => line.trim())) {
        lines.push(`${indentation}${detailLine.trim()}`)
    }
}

export function formatFailureDetails(report, projectRoot = process.cwd()) {
    const failedFiles = report?.testResults?.filter(result => result.status === "failed") ?? []
    if (failedFiles.length === 0) return ""

    const rootPath = projectRoot.replaceAll("\\", "/").replace(/\/$/, "")
    const lines = ["--- Failed tests ---"]
    for (const file of failedFiles) {
        const filePath = relative(projectRoot, file.name).replaceAll("\\", "/")
        lines.push(`\n${filePath}`)
        const failedAssertions = file.assertionResults?.filter(result => result.status === "failed") ?? []
        if (failedAssertions.length === 0) {
            appendDiagnosticLines(lines, (file.message || "Test file failed before an assertion completed.").split(/\r?\n/), "  ")
            continue
        }

        for (const assertion of failedAssertions) {
            lines.push(`  FAIL ${assertion.fullName || assertion.title}`)
            for (const message of assertion.failureMessages ?? []) {
                const messageLines = message.split(/\r?\n/)
                const stackStart = messageLines.findIndex(line => /^\s+at /.test(line))
                const details = stackStart < 0 ? messageLines : messageLines.slice(0, stackStart)
                appendDiagnosticLines(lines, details)

                if (assertion.location) {
                    lines.push(`    at ${filePath}:${assertion.location.line}:${assertion.location.column}`)
                }

                const projectFrames = messageLines
                    .filter(line => /^\s+at /.test(line))
                    .map(line => line.trim().replaceAll("\\", "/"))
                    .filter(line => line.includes(`${rootPath}/`) && !line.includes("/node_modules/"))
                    .map(line => {
                        const rootIndex = line.indexOf(`${rootPath}/`)
                        return `${line.slice(0, rootIndex)}${line.slice(rootIndex + rootPath.length + 1)}`
                    })
                    .filter(frame => !assertion.location || !frame.includes(`${filePath}:${assertion.location.line}:${assertion.location.column}`))
                for (const frame of projectFrames) {
                    lines.push(`    ${frame}`)
                }
            }
        }
    }

    return lines.join("\n")
}

export function formatVitestFailureOutput(output) {
    const outputLines = output.split(/\r?\n/)
    const failureHeadingIndex = outputLines.findIndex(line => line.includes("Failed Tests"))
    if (failureHeadingIndex < 0) return ""

    const failureEndIndex = outputLines.findIndex((line, index) =>
        index > failureHeadingIndex && line.trim().startsWith("⎯") && /\[\d+\/\d+\]/.test(line),
    )

    return outputLines
        .slice(failureHeadingIndex + 1, failureEndIndex < 0 ? undefined : failureEndIndex)
        .join("\n")
        .trim()
}

export function reportVitestFailure(result, testPath, phaseName, projectRoot = process.cwd()) {
    const vitestOutput = [result.stdout, result.stderr].filter(Boolean).join("\n").trim()
    const vitestFailureDetails = formatVitestFailureOutput(vitestOutput)
    if (vitestFailureDetails) {
        process.stderr.write(`\n--- Vitest failure: ${phaseName} (${testPath}) ---\n${vitestFailureDetails}\n`)
        return result.exitCode
    }

    const failureDetails = formatFailureDetails(result.report, projectRoot)
    if (failureDetails) {
        process.stderr.write(`\n${failureDetails}\n`)
    }
    else if (vitestOutput) {
        process.stderr.write(`\n--- Vitest failure output: ${phaseName} (${testPath}) ---\n${vitestOutput}\n`)
    }
    return result.exitCode
}

export function createTestReporter({ showTestTimings = false } = {}) {
    const timings = []
    const testTimings = []
    const runStartedAt = performance.now()
    let buildWasCached = false

    function recordDuration(label, durationMs) {
        timings.push({ label, durationMs })
    }

    return {
        setBuildWasCached(cached) {
            buildWasCached = cached
        },
        recordTiming(label, startedAt) {
            recordDuration(label, performance.now() - startedAt)
        },
        recordDuration,
        recordTestTimings(rows) {
            if (showTestTimings) testTimings.push(...rows)
        },
        recordBrowserFileTimings(summary) {
            if (!summary) return
            for (const { file, durationMs, status } of summary.files) {
                recordDuration(`browser file ${file} test time`, durationMs)
                if (showTestTimings) testTimings.push({ kind: "file", file, status, durationMs })
            }
            if (showTestTimings) testTimings.push(...(summary.testTimings ?? []))
        },
        printTestSummary(testSummaries) {
            const passedTests = testSummaries.reduce((total, summary) => total + summary.passedTests, 0)
            const totalTests = testSummaries.reduce((total, summary) => total + summary.totalTests, 0)
            console.log(`\n[results] ${passedTests}/${totalTests} tests passed`)
            return 0
        },
        printTimingSummary({ selectedTestPath, browserMode }) {
            if (showTestTimings && testTimings.length > 0) {
                const sortedTestTimings = [...testTimings].sort((left, right) =>
                    right.durationMs - left.durationMs
                    || left.file.localeCompare(right.file)
                    || (left.name ?? "").localeCompare(right.name ?? ""),
                )
                const formattedTimings = sortedTestTimings.map(timing => ({
                    ...timing,
                    status: formatResultStatus(timing.status),
                    duration: formatDetailedDuration(timing.durationMs),
                }))
                const statusWidth = Math.max(...formattedTimings.map(timing => timing.status.length))
                const durationWidth = Math.max(...formattedTimings.map(timing => timing.duration.length))
                for (const timing of formattedTimings) {
                    const name = timing.name ? ` :: ${timing.name.replace(/\s+/g, " ")}` : ""
                    console.log(
                        `${timing.status.padEnd(statusWidth)} ${timing.duration.padStart(durationWidth)} `
                        + `${timing.file}${name}`,
                    )
                }
            }

            const durationFor = predicate => timings
                .filter(({ label }) => predicate(label))
                .reduce((total, { durationMs }) => total + durationMs, 0)
            const appStartupDuration = durationFor(label => label === "app startup")
            const setupDuration = durationFor(label => label === "required fixtures" || label === "sequential tests")
            const serverTestDuration = durationFor(label => label === "parallel server tests")
            const browserDuration = durationFor(label => label === "browser suite" || label.startsWith("browser test "))
            const cleanupDuration = durationFor(label => label === "cleanup")
            const summary = [
                `total ${formatDuration(performance.now() - runStartedAt)}`,
                `startup ${formatDuration(appStartupDuration)}${buildWasCached ? " (cached)" : ""}`,
                `${selectedTestPath || browserMode ? "setup" : "sequential"} ${formatDuration(setupDuration)}`,
            ]
            if (serverTestDuration > 0) summary.push(`server ${formatDuration(serverTestDuration)}`)
            if (browserDuration > 0) summary.push(`browser ${formatDuration(browserDuration)}`)
            summary.push(`cleanup ${formatDuration(cleanupDuration)}`)
            console.log(`\n[timings] ${summary.join(" | ")}`)
        },
    }
}

function formatResultStatus(status) {
    if (status === "passed" || status === "expected") return "PASS"
    if (status === "failed" || status === "unexpected" || status === "timedOut" || status === "interrupted") return "FAIL"
    if (status === "flaky") return "FLAKY"
    if (status === "pending" || status === "skipped") return "SKIP"
    return String(status ?? "unknown").toUpperCase()
}

function formatDetailedDuration(durationMs) {
    return durationMs >= 1000
        ? `${(durationMs / 1000).toFixed(2)}s`
        : `${Math.round(durationMs)}ms`
}

function formatDuration(durationMs) {
    return `${(durationMs / 1000).toFixed(1)}s`
}