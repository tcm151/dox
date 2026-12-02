import { isIP } from "node:net"

const defaultStages = [20, 40, 80, 160, 320, 640]

export function benchmarkUsage() {
    return `Usage:
  yarn benchmark:hosting --config <profile.json> [options]
  yarn benchmark:hosting --url <base-url> --dataset <dataset.json> --output <new-directory> [options]
  yarn benchmark:hosting --url <base-url> --preflight-only [--simulate-client-ips]

Options:
  --config <profile.json>              Load a reusable benchmark profile
  --url <base-url>                    Override the profile target URL
  --dataset <dataset.json>            Override the profile dataset
  --output <new-directory>            Override the profile output directory
  --output-directory <directory>     Create a timestamped run directory under this path
  --stages <n,n,...>                 Increasing users; comma or space separated (default: 20,40,80,160,320,640)
  --stage-seconds <seconds>          Time at each user level; multiple of 60 (default: 120)
  --warmup-seconds <seconds>         Quiet time after creating accounts (default: 60)
  --read-p95-limit-ms <milliseconds> Stop after read p95 exceeds this for 2 one-minute windows (default: 1000)
  --min-available-memory-mb <MB>     Stop when monitored host memory falls below this (default: 100)
  --wsl-distro <name>                Sample a process and memory from a WSL distribution
  --process-match <text>             Unique command-line substring for the app process
  --pid <number>                     Sample a local Linux process instead of WSL
  --upload-image <path>              Add image uploads
  --upload-token-file <path>         Read an accessToken from a sessions JSON file
  --upload-token-index <number>      Select a sessions array entry (default: 0)
  --simulate-client-ips              Use reserved test IPs in X-Forwarded-For; loopback only, with trusted proxy config
  --allow-remote                     Explicitly permit a non-loopback target
  --preflight-only                   Create and delete one temporary account, without load
  --help                             Show this help

Temporary accounts are created through public registration and deleted in a finally step. Successful uploads are also deleted.
Upload credentials come from --upload-token-file when configured, otherwise BENCHMARK_UPLOAD_TOKEN. Uploads are limited to min(users / 10, 4.5) per minute.
WSL target setup is manual; --wsl-distro and --process-match monitor an already-running candidate.
Paths in a profile are resolved relative to the profile file.
The output contains request, sample, and summary files; it never includes account tokens or passwords.`
}

function parseInteger(value, name, minimum = 1) {
    if (!/^\d+$/.test(value ?? "")) throw new Error(`${name} must be a whole number.`)
    const number = Number(value)
    if (!Number.isSafeInteger(number) || number < minimum) throw new Error(`${name} must be at least ${minimum}.`)
    return number
}

const profileKeys = new Set([
    "url", "datasetPath", "outputPath", "outputDirectory", "stages", "stageSeconds",
    "warmupSeconds", "readP95LimitMs", "minAvailableMemoryMb", "wslDistro",
    "processMatch", "pid", "uploadImage", "uploadTokenFile", "uploadTokenIndex",
    "simulateClientIps", "allowRemote",
])

export function parseBenchmarkArguments(args, environment = process.env, profile = {}) {
    if (!profile || typeof profile !== "object" || Array.isArray(profile)) {
        throw new Error("Benchmark profile must be a JSON object.")
    }
    const unknownProfileKeys = Object.keys(profile).filter(key => !profileKeys.has(key))
    if (unknownProfileKeys.length) {
        throw new Error(`Unknown benchmark profile option(s): ${unknownProfileKeys.join(", ")}.`)
    }

    const options = {
        stages: defaultStages,
        stageSeconds: 120,
        warmupSeconds: 60,
        readP95LimitMs: 1000,
        minAvailableMemoryMb: 100,
        uploadTokenIndex: 0,
        simulateClientIps: false,
        allowRemote: false,
        preflightOnly: false,
        help: false,
        ...profile,
    }
    const valueOptions = new Map([
        ["--url", "url"],
        ["--dataset", "datasetPath"],
        ["--output", "outputPath"],
        ["--output-directory", "outputDirectory"],
        ["--stages", "stages"],
        ["--stage-seconds", "stageSeconds"],
        ["--warmup-seconds", "warmupSeconds"],
        ["--read-p95-limit-ms", "readP95LimitMs"],
        ["--min-available-memory-mb", "minAvailableMemoryMb"],
        ["--wsl-distro", "wslDistro"],
        ["--process-match", "processMatch"],
        ["--pid", "pid"],
        ["--upload-image", "uploadImage"],
        ["--upload-token-file", "uploadTokenFile"],
        ["--upload-token-index", "uploadTokenIndex"],
    ])

    for (let index = 0; index < args.length; index += 1) {
        const argument = args[index]
        if (argument === "--help" || argument === "-h") {
            options.help = true
            continue
        }
        if (argument === "--simulate-client-ips") {
            options.simulateClientIps = true
            continue
        }
        if (argument === "--allow-remote") {
            options.allowRemote = true
            continue
        }
        if (argument === "--preflight-only") {
            options.preflightOnly = true
            continue
        }

        const key = valueOptions.get(argument)
        if (!key) throw new Error(`Unknown option: ${argument}\n${benchmarkUsage()}`)
        const value = args[index + 1]
        if (!value || value.startsWith("--")) throw new Error(`Missing value for ${argument}.\n${benchmarkUsage()}`)
        options[key] = value
        index += 1
    }

    if (options.help) return options
    if (!options.url) throw new Error(`--url is required unless the profile supplies one.\n${benchmarkUsage()}`)

    const targetUrl = new URL(options.url)
    if (!["http:", "https:"].includes(targetUrl.protocol) || targetUrl.username || targetUrl.password || targetUrl.search || targetUrl.hash) {
        throw new Error("--url must be an HTTP(S) base URL without credentials, query, or fragment.")
    }
    const hostname = targetUrl.hostname.replace(/^\[|\]$/g, "").toLowerCase()
    const isLoopback = hostname === "localhost"
        || (isIP(hostname) === 4 && hostname.startsWith("127."))
        || (isIP(hostname) === 6 && hostname === "::1")
    if (!isLoopback && !options.allowRemote) {
        throw new Error("Refusing a non-loopback target. Use --allow-remote only for a host you are authorized to load test.")
    }
    if (options.simulateClientIps && !isLoopback) {
        throw new Error("--simulate-client-ips is limited to loopback targets.")
    }
    if (targetUrl.pathname !== "/") throw new Error("--url must be the origin, without a path.")
    options.baseUrl = targetUrl.origin

    if (options.wslDistro && (!options.processMatch || options.pid)) {
        throw new Error("--wsl-distro requires --process-match and cannot be combined with --pid.")
    }
    if (options.processMatch && !options.wslDistro) throw new Error("--process-match requires --wsl-distro.")
    if (options.pid) {
        options.pid = parseInteger(options.pid, "--pid")
        if (process.platform !== "linux") throw new Error("--pid monitoring is available only when this script runs on Linux.")
    }
    if (options.wslDistro && process.platform !== "win32") throw new Error("--wsl-distro requires Windows and wsl.exe.")

    options.stageSeconds = parseInteger(String(options.stageSeconds), "--stage-seconds", 60)
    if (options.stageSeconds % 60 !== 0) throw new Error("--stage-seconds must be a multiple of 60.")
    options.warmupSeconds = parseInteger(String(options.warmupSeconds), "--warmup-seconds", 0)
    options.readP95LimitMs = parseInteger(String(options.readP95LimitMs), "--read-p95-limit-ms")
    options.minAvailableMemoryMb = parseInteger(String(options.minAvailableMemoryMb), "--min-available-memory-mb")
    options.uploadTokenIndex = parseInteger(String(options.uploadTokenIndex), "--upload-token-index", 0)
    if (typeof options.stages === "string") {
        options.stages = options.stages.split(/[,\s]+/).map(value => parseInteger(value, "--stages"))
    }
    if (!Array.isArray(options.stages) || options.stages.length === 0) throw new Error("--stages must contain at least one user count.")
    options.stages = options.stages.map(value => parseInteger(String(value), "--stages"))
    for (let index = 1; index < options.stages.length; index += 1) {
        if (options.stages[index] <= options.stages[index - 1]) throw new Error("--stages must be strictly increasing.")
    }

    if (options.preflightOnly) return options
    if (!options.datasetPath) throw new Error("--dataset is required unless --preflight-only.")
    if (!options.outputPath && !options.outputDirectory) {
        throw new Error("--output or --output-directory is required unless --preflight-only.")
    }
    if (Boolean(options.uploadImage) !== Boolean(options.uploadTokenFile || environment.BENCHMARK_UPLOAD_TOKEN)) {
        throw new Error("Provide both --upload-image and either --upload-token-file or BENCHMARK_UPLOAD_TOKEN, or neither.")
    }

    return options
}
