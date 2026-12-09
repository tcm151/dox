import { access, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it, vi } from "vitest"
import { parseTestArguments } from "../../scripts/test-runner/options.mjs"
import {
    collectPlaywrightTestTimings,
    collectVitestTestTimings,
    createTestReporter,
    formatFailureDetails,
} from "../../scripts/test-runner/reporting.mjs"
import { activeTestRunMarker, cleanupTestOutputFolders } from "../../scripts/test-runner/server.mjs"

describe("test runner reporting and cleanup", () => {
    it("enables detailed timing output only when requested", () => {
        const projectRoot = process.cwd()

        expect(parseTestArguments([], projectRoot).timings).toBe(false)
        expect(parseTestArguments(["--timings"], projectRoot).timings).toBe(true)
        expect(parseTestArguments(["--file", "feed-home.browser.test.ts", "--timings"], projectRoot)).toMatchObject({
            timings: true,
            selectedTestPath: "tests/parallel/feed-home.browser.test.ts",
        })
        expect(parseTestArguments(["--unit"], projectRoot).unitMode).toBe(true)
        expect(parseTestArguments(["--file", "events.unit.test.ts"], projectRoot).selectedTestPath)
            .toBe("tests/unit/events.unit.test.ts")
        expect(() => parseTestArguments(["--unit", "--server"], projectRoot)).toThrow(/Usage:/)
        expect(() => parseTestArguments(["--unit", "--file", "events.unit.test.ts"], projectRoot)).toThrow(/Usage:/)
        expect(() => parseTestArguments(["--inspect", "trace.zip", "--timings"], projectRoot)).toThrow(/Usage:/)
    })

    it("includes describe names in Vitest timings and failures", () => {
        const projectRoot = process.cwd()
        const filePath = join(projectRoot, "tests", "parallel", "feed.server.test.ts")
        const report = {
            testResults: [{
                name: filePath,
                status: "failed",
                startTime: 100,
                endTime: 120,
                assertionResults: [{
                    ancestorTitles: ["feed listing", "topic filters"],
                    fullName: "feed listing topic filters filters by topic",
                    title: "filters by topic",
                    status: "failed",
                    duration: 20,
                    failureMessages: ["Expected the selected topic."],
                }],
            }],
        }

        expect(collectVitestTestTimings(report, projectRoot)).toEqual([
            {
                kind: "file",
                status: "failed",
                durationMs: 20,
                file: "tests/parallel/feed.server.test.ts",
            },
            {
                kind: "test",
                status: "failed",
                durationMs: 20,
                file: "tests/parallel/feed.server.test.ts",
                name: "feed listing > topic filters > filters by topic",
            },
        ])
        expect(formatFailureDetails(report, projectRoot)).toContain(
            "FAIL feed listing > topic filters > filters by topic",
        )
    })

    it("includes nested describe names in Playwright timings", () => {
        const file = "tests/parallel/feed-home.browser.test.ts"
        const test = (title, duration, projectName) => ({
            title,
            file,
            tests: [{
                status: "expected",
                projectName,
                results: [{ status: "passed", duration }],
            }],
        })
        const summary = collectPlaywrightTestTimings([{
            title: "feed-home.browser.test.ts",
            file,
            specs: [test("opens the feed", 12)],
            suites: [{
                title: "feed filters",
                file,
                specs: [test("filters by topic", 8, "chromium")],
                suites: [{
                    title: "unread topics",
                    file,
                    specs: [test("hides read topics", 16)],
                }],
            }],
        }])

        expect(summary.testTimings.map(({ name }) => name)).toEqual([
            "opens the feed",
            "feed filters > filters by topic (chromium)",
            "feed filters > unread topics > hides read topics",
        ])
        expect(summary.files).toEqual([{
            file,
            durationMs: 36,
            status: "passed",
        }])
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

    it("reports the unit phase without app startup", () => {
        const output = vi.spyOn(console, "log").mockImplementation(() => {})
        try {
            const reporter = createTestReporter({ showTestTimings: false })
            reporter.recordDuration("unit tests", 1200)
            reporter.recordDuration("cleanup", 100)
            reporter.printTimingSummary({ selectedTestPath: undefined, browserMode: false, unitMode: true })

            const summary = output.mock.calls
                .map(([line]) => line)
                .find(line => line.includes("[timings]"))
            expect(summary).toContain("unit")
            expect(summary).not.toContain("startup")
            expect(summary).not.toContain("sequential")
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
})
