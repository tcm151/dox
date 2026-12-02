import { execFileSync } from "node:child_process"
import { readFile } from "node:fs/promises"
import { availableParallelism } from "node:os"
import { performance } from "node:perf_hooks"

function parseProcessMetrics(pid, statText, statusText, memoryText) {
    const closingParen = statText.lastIndexOf(")")
    if (closingParen < 0) throw new Error(`Unable to parse /proc/${pid}/stat.`)
    const fields = statText.slice(closingParen + 2).trim().split(/\s+/)
    const rssMatch = statusText.match(/^VmRSS:\s+(\d+)\s+kB/m)
    const totalMatch = memoryText.match(/^MemTotal:\s+(\d+)\s+kB/m)
    const availableMatch = memoryText.match(/^MemAvailable:\s+(\d+)\s+kB/m)
    if (!rssMatch || !totalMatch || !availableMatch) throw new Error("Unable to read process RSS or host memory from /proc.")

    return {
        pid,
        cpuTicks: Number(fields[11]) + Number(fields[12]),
        rssBytes: Number(rssMatch[1]) * 1024,
        totalMemoryBytes: Number(totalMatch[1]) * 1024,
        availableMemoryBytes: Number(availableMatch[1]) * 1024,
        sampledAt: performance.now(),
        timestampUtc: new Date().toISOString(),
    }
}

export function createProcessMonitor(options) {
    if (!options.wslDistro && !options.pid) return null

    let previousSample
    let ticksPerSecond
    const wsl = (...args) => execFileSync("wsl.exe", [
        "--distribution", options.wslDistro,
        "--user", "root",
        "--exec", ...args,
    ], { encoding: "utf8", windowsHide: true, timeout: 15_000 }).trim()

    if (options.wslDistro) ticksPerSecond = Number(wsl("getconf", "CLK_TCK"))
    else ticksPerSecond = Number(execFileSync("getconf", ["CLK_TCK"], { encoding: "utf8" }).trim())
    if (!Number.isFinite(ticksPerSecond) || ticksPerSecond <= 0) throw new Error("Unable to determine /proc CPU clock ticks.")

    const cpuCapacityCores = options.wslDistro ? Number(wsl("nproc")) : availableParallelism()
    if (!Number.isSafeInteger(cpuCapacityCores) || cpuCapacityCores <= 0) {
        throw new Error("Unable to determine available CPU capacity.")
    }

    function findWslPid() {
        const rows = wsl("ps", "-eo", "pid=,args=").split(/\r?\n/)
        const matches = rows
            .filter(row => row.includes(options.processMatch))
            .map(row => Number(row.trim().split(/\s+/, 1)[0]))
            .filter(Number.isSafeInteger)
        const distinct = [...new Set(matches)]
        if (distinct.length !== 1) {
            throw new Error(`Expected one WSL process matching "${options.processMatch}", found ${distinct.length}.`)
        }
        return distinct[0]
    }

    async function readSample() {
        let current
        if (options.wslDistro) {
            const pid = findWslPid()
            const files = wsl("cat", `/proc/${pid}/stat`, `/proc/${pid}/status`, "/proc/meminfo").split(/\r?\n/)
            const stat = files[0]
            const statusStart = files.findIndex(line => line.startsWith("Name:"))
            const memoryStart = files.findIndex(line => line.startsWith("MemTotal:"))
            if (statusStart < 0 || memoryStart < 0) throw new Error("Unable to parse WSL process and memory files.")
            current = parseProcessMetrics(
                pid,
                stat,
                files.slice(statusStart, memoryStart).join("\n"),
                files.slice(memoryStart).join("\n"),
            )
        }
        else {
            const pid = options.pid
            const [stat, status, memory] = await Promise.all([
                readFile(`/proc/${pid}/stat`, "utf8"),
                readFile(`/proc/${pid}/status`, "utf8"),
                readFile("/proc/meminfo", "utf8"),
            ])
            current = parseProcessMetrics(pid, stat, status, memory)
        }

        current.cpuCapacityCores = cpuCapacityCores
        if (previousSample && previousSample.pid === current.pid) {
            const elapsedSeconds = (current.sampledAt - previousSample.sampledAt) / 1000
            current.cpuPercentOfCapacity = (current.cpuTicks - previousSample.cpuTicks)
                * 100 / ticksPerSecond / elapsedSeconds / cpuCapacityCores
        }
        else {
            current.cpuPercentOfCapacity = null
        }
        previousSample = current
        return current
    }

    return { readSample }
}
