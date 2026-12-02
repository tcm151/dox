import { readFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import {
    assertTargetReady,
    cleanupTemporaryAccounts,
    createTemporaryAccounts,
    runAccountPreflight,
} from "./accounts.mjs"
import { createProcessMonitor } from "./monitor.mjs"
import { benchmarkUsage, parseBenchmarkArguments } from "./options.mjs"
import { loadBenchmarkProfile, loadUploadToken } from "./profile.mjs"
import { prepareOutput, writeBenchmarkResults } from "./reporting.mjs"
import { runLoadTest } from "./runner.mjs"
import { cleanupUploadedImages } from "./uploads.mjs"

function delay(milliseconds) {
    return new Promise(resolveDelay => setTimeout(resolveDelay, milliseconds))
}

function emptyResult() {
    return {
        startedAt: null,
        finishedAt: new Date().toISOString(),
        elapsedSeconds: 0,
        stopReason: null,
        lastPassingUsers: null,
        requestRows: [],
        sampleRows: [],
        stageResults: [],
        monitorErrors: [],
        uploadedImageIds: [],
        uploadTrackingErrors: [],
    }
}

function createRunName() {
    return `concurrency-ramp-${new Date().toISOString().replace(/[-:.]/g, "")}`
}

async function runBenchmark(options, uploadToken) {
    if (options.preflightOnly) {
        await runAccountPreflight(options)
        return
    }

    if (options.uploadImage && !uploadToken) {
        throw new Error("An upload image requires --upload-token-file or BENCHMARK_UPLOAD_TOKEN.")
    }
    if (!options.outputPath && options.outputDirectory) {
        options.outputPath = join(resolve(options.outputDirectory), createRunName())
    }

    const outputPath = await prepareOutput(options.outputPath)
    const dataset = JSON.parse(await readFile(resolve(options.datasetPath), "utf8"))
    if (!Array.isArray(dataset.posts) || !Array.isArray(dataset.threads) || dataset.posts.length === 0 || dataset.threads.length === 0) {
        throw new Error("--dataset must contain non-empty posts and threads arrays.")
    }
    const uploadBytes = options.uploadImage ? await readFile(resolve(options.uploadImage)) : null
    if (uploadBytes && uploadBytes.length === 0) throw new Error("--upload-image is empty.")
    const uploadName = options.uploadImage ? options.uploadImage.split(/[\\/]/).at(-1) : null
    const accounts = []
    let cleanup = { cleanedUp: 0, errors: [] }
    let uploadCleanup = { deleted: 0, errors: [] }
    let setupError
    let result = emptyResult()

    try {
        await assertTargetReady(options.baseUrl)
        const monitor = createProcessMonitor(options)
        console.log(`Creating ${options.stages.at(-1)} temporary accounts for ${options.baseUrl}.`)
        await createTemporaryAccounts(options, accounts, options.stages.at(-1))
        if (options.warmupSeconds > 0) {
            console.log(`Quiet warm-up: ${options.warmupSeconds} seconds.`)
            await delay(options.warmupSeconds * 1000)
            await assertTargetReady(options.baseUrl)
        }
        result = await runLoadTest({
            options,
            accounts,
            dataset,
            monitor,
            uploadBytes,
            uploadName,
            uploadToken,
        })
    }
    catch (error) {
        setupError = error
    }
    finally {
        uploadCleanup = await cleanupUploadedImages(
            result.uploadedImageIds ?? [],
            uploadToken,
            options,
        )
        cleanup = await cleanupTemporaryAccounts(accounts, options)
        await writeBenchmarkResults({
            outputPath,
            options,
            result,
            accounts,
            cleanup,
            uploadCleanup,
            setupError,
        })
        console.log(`Results saved to ${outputPath}. Cleaned up ${cleanup.cleanedUp}/${accounts.length} temporary accounts and ${uploadCleanup.deleted}/${result.uploadedImageIds?.length ?? 0} uploaded images.`)
    }

    if (setupError) throw setupError
    if (cleanup.errors.length) throw new Error(`${cleanup.errors.length} temporary account(s) could not be cleaned up; see summary.json.`)
    if (uploadCleanup.errors.length || result.uploadTrackingErrors?.length) {
        throw new Error("Some uploaded images could not be tracked or cleaned up; see summary.json.")
    }
    console.log(`Last fully passing stage: ${result.lastPassingUsers ?? "none"} users. ${result.stopReason ?? "All configured stages passed."}`)
}

export async function main(args = process.argv.slice(2)) {
    if (args.includes("--help") || args.includes("-h")) {
        console.log(benchmarkUsage())
        return
    }

    const { args: cliArgs, profile } = await loadBenchmarkProfile(args)
    const options = parseBenchmarkArguments(cliArgs, process.env, profile)
    const uploadToken = options.preflightOnly ? null : await loadUploadToken(options)
    await runBenchmark(options, uploadToken)
}

main().catch((error) => {
    console.error(`Hosting benchmark failed: ${String(error.stack || error).slice(0, 1200)}`)
    process.exitCode = 1
})
