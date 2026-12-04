import { access, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, it, vi } from "vitest"
import { parseTestArguments } from "../../scripts/test-runner/options.mjs"
import { createTestReporter } from "../../scripts/test-runner/reporting.mjs"
import { activeTestRunMarker, cleanupTestOutputFolders } from "../../scripts/test-runner/server.mjs"

it("enables detailed timing output only when requested", () => {
    const projectRoot = process.cwd()

    expect(parseTestArguments([], projectRoot).timings).toBe(false)
    expect(parseTestArguments(["--timings"], projectRoot).timings).toBe(true)
    expect(parseTestArguments(["--file", "feed.browser.test.ts", "--timings"], projectRoot)).toMatchObject({
        timings: true,
        selectedTestPath: "tests/parallel/feed.browser.test.ts",
    })
    expect(() => parseTestArguments(["--inspect", "trace.zip", "--timings"], projectRoot)).toThrow(/Usage:/)
})

it("prints single-line pass and fail timings, slowest first", () => {
    const output = vi.spyOn(console, "log").mockImplementation(() => {})
    try {
        const reporter = createTestReporter({ showTestTimings: true })
        reporter.recordTestTimings([
            { kind: "test", status: "passed", durationMs: 45, file: "tests/fast.server.test.ts", name: "fast case" },
            { kind: "file", status: "failed", durationMs: 500, file: "tests/failed.server.test.ts" },
            { kind: "test", status: "failed", durationMs: 125, file: "tests/failed.server.test.ts", name: "shows\nfailure" },
        ])
        reporter.printTimingSummary({ selectedTestPath: undefined, browserMode: false })

        expect(output.mock.calls
            .map(([line]) => line)
            .filter(line => /^(PASS|FAIL|FLAKY|SKIP|UNKNOWN)\s/.test(line)))
            .toEqual([
                "FAIL 500ms tests/failed.server.test.ts",
                "FAIL 125ms tests/failed.server.test.ts :: shows failure",
                "PASS  45ms tests/fast.server.test.ts :: fast case",
            ])
    }
    finally {
        output.mockRestore()
    }
})

it("preserves active test output folders during cleanup", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "classicforum-test-runner-"))
    const activeFolder = join(projectRoot, ".test-output-active")
    const leftoverFolder = join(projectRoot, ".test-output-leftover")

    try {
        await mkdir(activeFolder)
        await writeFile(join(activeFolder, activeTestRunMarker), String(process.pid), "utf8")
        await mkdir(leftoverFolder)

        const result = await cleanupTestOutputFolders(projectRoot)

        expect(result).toEqual({
            removedFolders: [".test-output-leftover"],
            skippedFolders: [".test-output-active"],
        })
        expect(await readdir(projectRoot)).toEqual([".test-output-active"])
        await expect(access(join(activeFolder, activeTestRunMarker))).resolves.toBeUndefined()
    }
    finally {
        await rm(projectRoot, { recursive: true, force: true })
    }
})
