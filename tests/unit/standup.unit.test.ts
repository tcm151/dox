import { execFile } from "node:child_process"
import { mkdir, mkdtemp, rm, unlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { promisify } from "node:util"
import { describe, expect, it } from "vitest"

const executeFile = promisify(execFile)
const script = resolve("scripts", "standup.mjs")

describe("source comment inventory", () => {
    it("inventories tracked and untracked source comments with locations and ticket states without truncation", async () => {
        const repository = await mkdtemp(join(tmpdir(), "classicforum-standup-"))
        const slashComment = "/".repeat(2)
        const blockComment = "/" + "*"
        const blockEnd = "*" + "/"
        const htmlComment = "<!" + "--"
        try {
            await executeFile("git", ["init", "--quiet", repository])
            await mkdir(join(repository, "docs", "tickets", "completed"), { recursive: true })
            await mkdir(join(repository, "app"))
            await mkdir(join(repository, "server"))
            await mkdir(join(repository, "shared"))
            await mkdir(join(repository, "generated"))
            await writeFile(join(repository, ".gitignore"), "generated/\n")
            await writeFile(join(repository, "docs", "tickets", "0183-example.md"),
                "# Ticket 0183: Example\n\n## Status\n- State: Planned\n- Priority: Medium\n- Next: Review\n")
            await writeFile(join(repository, "docs", "tickets", "completed", "0061-example.md"),
                "# Ticket 0061: Example\n\n## Status\n- State: Completed\n- Priority: Medium\n- Next: None\n")
            await writeFile(join(repository, "app", "tracked.vue"), "const value = 1\n")
            await writeFile(join(repository, "app", "deleted.ts"), `${slashComment} TODO deleted marker\n`)
            await executeFile("git", ["-C", repository, "add", "."])
            await unlink(join(repository, "app", "deleted.ts"))
            await writeFile(join(repository, "app", "tracked.vue"), [
                "<template>",
                `${htmlComment} TODO(0183) save display name -->`,
                `${htmlComment} FIXME #0061 review completed behavior -->`,
                "</template>",
            ].join("\r\n"))
            await writeFile(join(repository, "shared", "new.ts"), [
                `${slashComment} todo speculative cleanup`,
                `${blockComment} HACK Ticket 9999 investigate ${blockEnd}`,
                blockComment,
                " * @todo block continuation",
                blockEnd,
                `${slashComment} WORKAROUND preserve compatibility`,
                `${slashComment} TECHDEBT simplify`,
                `${slashComment} XXX review`,
            ].join("\n"))
            await writeFile(join(repository, "server", "schema.surql"), "-- BUG review relationship\n")
            await writeFile(join(repository, "generated", "ignored.ts"), `${slashComment} TODO ignored marker\n`)
            await writeFile(join(repository, "docs", "example.md"), `${slashComment} TODO prose marker\n`)

            const args = [script, "--repository-root", repository]
            const { stdout } = await executeFile(process.execPath, [...args, "--focus", "todos", "--limit", "1"])

            expect(stdout).toContain("9 markers in 3 files; 6 without ticket references")
            expect(stdout).toContain("app/tracked.vue:2 [TODO] (0183) save display name | 0183 (Planned)")
            expect(stdout).toContain("app/tracked.vue:3 [FIXME] #0061 review completed behavior | 0061 (Completed)")
            expect(stdout).toContain("shared/new.ts:1 [TODO] speculative cleanup | no ticket reference")
            expect(stdout).toContain("shared/new.ts:2 [HACK] Ticket 9999 investigate | 9999 (unknown ticket)")
            expect(stdout).toContain("shared/new.ts:4 [TODO] block continuation")
            expect(stdout).toContain("server/schema.surql:1 [BUG] review relationship")
            expect(stdout).not.toMatch(/ignored marker|deleted marker|prose marker|Lane counts|-->/)

            const defaultReport = await executeFile(process.execPath, args)
            expect(defaultReport.stdout).toContain("Source comment inventory:")
            expect(defaultReport.stdout).toContain("speculative cleanup")

            const activeReport = await executeFile(process.execPath, [...args, "--focus", "active"])
            expect(activeReport.stdout).not.toContain("Source comment inventory:")
        }
        finally {
            await rm(repository, { recursive: true, force: true })
        }
    }, 15_000)

    it("rejects priority filtering for the source inventory rather than hiding comments", async () => {
        await expect(executeFile(process.execPath, [script, "--focus", "todos", "--priority", "High"]))
            .rejects.toMatchObject({
                code: 1,
                stderr: expect.stringContaining("--priority cannot be used with --focus todos"),
            })
    })
})
