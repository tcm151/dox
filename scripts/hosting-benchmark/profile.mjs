import { readFile } from "node:fs/promises"
import { dirname, isAbsolute, resolve } from "node:path"

const pathOptions = ["datasetPath", "outputPath", "outputDirectory", "uploadImage", "uploadTokenFile"]

export async function loadBenchmarkProfile(args) {
    let profilePath
    const remainingArgs = []

    for (let index = 0; index < args.length; index += 1) {
        if (args[index] !== "--config") {
            remainingArgs.push(args[index])
            continue
        }
        if (profilePath) throw new Error("--config may only be provided once.")
        profilePath = args[index + 1]
        if (!profilePath || profilePath.startsWith("--")) throw new Error("--config requires a JSON file path.")
        index += 1
    }

    if (!profilePath) return { args: remainingArgs, profile: {} }

    const absoluteProfilePath = resolve(profilePath)
    let profile
    try {
        profile = JSON.parse(await readFile(absoluteProfilePath, "utf8"))
    }
    catch (error) {
        throw new Error(`Could not load benchmark profile ${absoluteProfilePath}: ${error.message}`)
    }

    if (profile && typeof profile === "object" && !Array.isArray(profile)) {
        for (const key of pathOptions) {
            if (typeof profile[key] === "string" && !isAbsolute(profile[key])) {
                profile[key] = resolve(dirname(absoluteProfilePath), profile[key])
            }
        }
    }

    return { args: remainingArgs, profile }
}

export async function loadUploadToken(options, environment = process.env) {
    if (!options.uploadTokenFile) return environment.BENCHMARK_UPLOAD_TOKEN

    const tokenFile = resolve(options.uploadTokenFile)
    let sessions
    try {
        sessions = JSON.parse(await readFile(tokenFile, "utf8"))
    }
    catch (error) {
        throw new Error(`Could not load upload token file ${tokenFile}: ${error.message}`)
    }

    const tokenIndex = options.uploadTokenIndex ?? 0
    if (!Number.isSafeInteger(tokenIndex) || tokenIndex < 0) {
        throw new Error("--upload-token-index must be a non-negative whole number.")
    }
    const session = Array.isArray(sessions)
        ? sessions[tokenIndex]
        : tokenIndex === 0 ? sessions : null
    const accessToken = session && typeof session === "object" ? session.accessToken : null
    if (typeof accessToken !== "string" || !accessToken.trim()) {
        throw new Error(`Upload token file ${tokenFile} has no accessToken at index ${tokenIndex}.`)
    }
    return accessToken.trim()
}
