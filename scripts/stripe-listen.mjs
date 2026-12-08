import { spawnSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { parseEnv } from "node:util"

const environmentPath = new URL("../.env", import.meta.url)
const localEnvironment = existsSync(environmentPath)
    ? parseEnv(readFileSync(environmentPath, "utf8"))
    : {}
const configuredPort = process.env.PORT?.trim() || localEnvironment.PORT?.trim() || "3000"
const port = Number(configuredPort)

if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT must be an integer between 1 and 65535; received "${configuredPort}".`)
}

const result = spawnSync("stripe", [
    "listen",
    "--forward-thin-to",
    `localhost:${port}/api/webhooks/stripe`,
    "--thin-events",
    "*",
], { stdio: "inherit" })

if (result.error) throw result.error

process.exitCode = result.status ?? 1
