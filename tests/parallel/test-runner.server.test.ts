import { access, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, it } from "vitest"
import { activeTestRunMarker, cleanupTestOutputFolders } from "../../scripts/test-runner/server.mjs"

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
