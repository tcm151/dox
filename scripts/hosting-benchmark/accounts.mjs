import { randomBytes, randomUUID } from "node:crypto"
import { performance } from "node:perf_hooks"

const requestTimeoutMs = 30_000
const accountRegistrationLimit = 5
const accountRegistrationWindowMs = 60_000

function delay(milliseconds) {
    return new Promise(resolveDelay => setTimeout(resolveDelay, milliseconds))
}

function createClientIp(index) {
    return `2001:db8::${(index + 1).toString(16)}`
}

function createAccount(index) {
    return {
        session: `user-${String(index + 1).padStart(3, "0")}`,
        username: `Bench${randomUUID().replaceAll("-", "").slice(0, 12)}`,
        password: `Load!${randomBytes(24).toString("base64url")}A1`,
        accessToken: "",
        registrationAttempted: false,
        registrationRejected: false,
        clientIp: createClientIp(index),
    }
}

async function registerAccount(account, options) {
    account.registrationAttempted = true
    const headers = { "Content-Type": "application/json" }
    if (options.simulateClientIps) headers["X-Forwarded-For"] = account.clientIp

    const response = await fetch(`${options.baseUrl}/api/user/register`, {
        method: "POST",
        headers,
        body: JSON.stringify({
            username: account.username,
            email: `${account.username.toLowerCase()}@example.invalid`,
            password: account.password,
        }),
        signal: AbortSignal.timeout(requestTimeoutMs),
    })
    const token = (await response.text()).trim()
    if (!response.ok) {
        account.registrationRejected = response.status < 500
        throw new Error(`Registration for ${account.session} returned HTTP ${response.status}.`)
    }
    if (!token) throw new Error(`Registration for ${account.session} returned no session token.`)
    account.accessToken = token
}

async function recoverAccountSession(account, options) {
    const credentials = Buffer.from(`${account.username}:${account.password}`).toString("base64")
    const response = await fetch(`${options.baseUrl}/api/profile/login`, {
        method: "POST",
        headers: { Authorization: credentials },
        signal: AbortSignal.timeout(requestTimeoutMs),
    })
    const token = (await response.text()).trim()
    if (!response.ok || !token) {
        throw new Error(`Could not recover a session for temporary account ${account.session} (HTTP ${response.status}).`)
    }
    account.accessToken = token
}

async function deleteAccount(account, options) {
    if (account.registrationRejected) return false
    if (!account.accessToken) {
        if (!account.registrationAttempted) return false
        await recoverAccountSession(account, options)
    }

    const response = await fetch(`${options.baseUrl}/api/profile/account/delete`, {
        method: "POST",
        headers: {
            Authorization: account.accessToken,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ password: account.password, confirmation: account.username }),
        signal: AbortSignal.timeout(requestTimeoutMs),
    })
    if (response.status !== 204) throw new Error(`Cleanup for ${account.session} returned HTTP ${response.status}.`)
    return true
}

export async function assertTargetReady(baseUrl) {
    const response = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(requestTimeoutMs) })
    let health
    try { health = await response.json() }
    catch { throw new Error(`Health check returned an invalid response (HTTP ${response.status}).`) }
    if (!health || typeof health !== "object") {
        throw new Error(`Health check returned an invalid response (HTTP ${response.status}).`)
    }
    if (!response.ok || health.app !== "ready" || health.database !== "ready") {
        throw new Error(`Target is not ready (HTTP ${response.status}, app ${health.app ?? "unknown"}, database ${health.database ?? "unknown"}).`)
    }
}

export async function runAccountPreflight(options) {
    await assertTargetReady(options.baseUrl)
    const account = createAccount(0)
    let registrationError
    try {
        await registerAccount(account, options)
    }
    catch (error) {
        registrationError = error
    }

    let cleanupError
    try {
        const cleaned = await deleteAccount(account, options)
        if (account.accessToken && !cleaned) throw new Error("The preflight account was not deleted.")
    }
    catch (error) {
        cleanupError = error
    }
    if (cleanupError) {
        throw new AggregateError(
            [registrationError, cleanupError].filter(Boolean),
            "Preflight account creation or cleanup failed.",
        )
    }
    if (registrationError) throw registrationError
    console.log("Preflight passed: a temporary account was created and deleted.")
}

export async function createTemporaryAccounts(options, accounts, accountCount) {
    let registrationBatchStartedAt = performance.now()
    for (let index = 0; index < accountCount; index += 1) {
        if (!options.simulateClientIps && index > 0 && index % accountRegistrationLimit === 0) {
            const elapsed = performance.now() - registrationBatchStartedAt
            if (elapsed < accountRegistrationWindowMs) {
                await delay(accountRegistrationWindowMs - elapsed + 100)
            }
            registrationBatchStartedAt = performance.now()
        }

        const account = createAccount(index)
        accounts.push(account)
        await registerAccount(account, options)
        if ((index + 1) % 20 === 0 || index + 1 === accountCount) {
            console.log(`Created ${index + 1}/${accountCount} temporary accounts.`)
        }
    }
}

export async function cleanupTemporaryAccounts(accounts, options) {
    let cleanedUp = 0
    const errors = []
    for (let index = 0; index < accounts.length; index += 5) {
        const batch = accounts.slice(index, index + 5)
        const results = await Promise.allSettled(batch.map(account => deleteAccount(account, options)))
        for (let item = 0; item < results.length; item += 1) {
            const result = results[item]
            if (result.status === "fulfilled") {
                if (result.value) {
                    batch[item].cleanedUp = true
                    cleanedUp += 1
                }
            }
            else {
                errors.push({
                    session: batch[item].session,
                    username: batch[item].username,
                    message: String(result.reason?.message || result.reason).slice(0, 180),
                })
            }
        }
    }
    return { cleanedUp, errors }
}
