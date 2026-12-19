import { randomUUID } from "node:crypto"
import { fetch, setup } from "@nuxt/test-utils/e2e"
import { $fetch, type FetchOptions, type FetchRequest, type ResponseType } from "ofetch"
import { inspect } from "node:util"
import { expect } from "vitest"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { isValidProfile } from "../../shared/utils/Validator"
import {
    isValidExampleData,
    isValidExampleServer,
    isValidSession,
    type TExampleData,
    type TExampleServer,
    type TSession,
} from "./test-data"

export type { TExampleData, TExampleServer, TSession }

const testDataDirectory = process.env.CLASSICFORUM_TEST_DATA_DIRECTORY
const testServerUrl = process.env.CLASSICFORUM_TEST_SERVER_URL
const adminName = process.env.CLASSICFORUM_TEST_ADMIN_NAME
const adminPassword = process.env.CLASSICFORUM_TEST_ADMIN_PASSWORD

if (!testDataDirectory?.startsWith(".test-output-") || testDataDirectory.includes("..") || !testServerUrl || !adminName || !adminPassword) {
    throw new Error("Run integration tests with `yarn test` to start the isolated test app.")
}

await setup({
    rootDir: process.cwd(),
    host: testServerUrl,
})

const apiFetch = $fetch.create({ baseURL: testServerUrl })

const userSessionDirectory = join(testDataDirectory, "state", "users")
const exampleServerDirectory = join(testDataDirectory, "state", "example-servers")
const exampleDataDirectory = join(testDataDirectory, "state", "example-data")

function getUserPath(key: string) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(key)) {
        throw new Error("Test user session keys must be 1-64 letters, numbers, underscores, or hyphens.")
    }

    return join(userSessionDirectory, `${key.toLowerCase()}.json`)
}

function getExampleServerPath(key: string) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(key)) {
        throw new Error("Example server keys must be 1-64 letters, numbers, underscores, or hyphens.")
    }

    return join(exampleServerDirectory, `${key.toLowerCase()}.json`)
}

function getExampleDataPath(key: string) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(key)) {
        throw new Error("Example data keys must be 1-64 letters, numbers, underscores, or hyphens.")
    }

    return join(exampleDataDirectory, `${key.toLowerCase()}.json`)
}

export async function stashUser(key: string, session: TSession): Promise<void> {
    await mkdir(userSessionDirectory, { recursive: true })
    await writeFile(getUserPath(key), JSON.stringify(session), "utf8")
}

export async function grabUser(key: string) {
    let contents: string
    try {
        contents = await readFile(getUserPath(key), "utf8")
    }
    catch (error) {
        if (error instanceof Error && "code" in error && error.code === "ENOENT") {
            throw new Error(`No test user session has been stored for "${key}".`)
        }
        throw error
    }

    const session: unknown = JSON.parse(contents)
    if (!isValidSession(session)) {
        throw new Error(`Stored test user session "${key}" has an invalid shape.`)
    }

    return withSessionMethods(session as TSession)
}

export async function stashExampleServer(key: string, exampleServer: TExampleServer): Promise<void> {
    const exampleServerPath = getExampleServerPath(key)
    await mkdir(dirname(exampleServerPath), { recursive: true })
    await writeFile(exampleServerPath, JSON.stringify(exampleServer), "utf8")
}

export async function stashExampleData(key: string, exampleData: TExampleData): Promise<void> {
    const exampleDataPath = getExampleDataPath(key)
    await mkdir(dirname(exampleDataPath), { recursive: true })
    await writeFile(exampleDataPath, JSON.stringify(exampleData), "utf8")
}

export async function grabExampleServer(key: string) {
    const exampleServerPath = getExampleServerPath(key)
    let contents: string
    try {
        contents = await readFile(exampleServerPath, "utf8")
    }
    catch (error) {
        if (error instanceof Error && "code" in error && error.code === "ENOENT") {
            throw new Error(`The example server "${key}" has not been seeded yet.`)
        }
        throw error
    }

    const exampleServer: unknown = JSON.parse(contents)
    if (!isValidExampleServer(exampleServer)) {
        throw new Error(`The example server "${key}" has an invalid shape.`)
    }

    return {
        users: Object.fromEntries(
            Object.entries(exampleServer.users).map(([userKey, session]) => [userKey, withSessionMethods(session)]),
        ),
    }
}

export async function grabExampleData(key: string): Promise<TExampleData> {
    const exampleDataPath = getExampleDataPath(key)
    let contents: string
    try {
        contents = await readFile(exampleDataPath, "utf8")
    }
    catch (error) {
        if (error instanceof Error && "code" in error && error.code === "ENOENT") {
            throw new Error(`The example data "${key}" has not been seeded yet.`)
        }
        throw error
    }

    const exampleData: unknown = JSON.parse(contents)
    if (!isValidExampleData(exampleData)) {
        throw new Error(`The example data "${key}" has an invalid shape.`)
    }

    return exampleData
}

function withSessionMethods(session: TSession) {
    const fetch = apiFetch.create({ headers: { Authorization: session.accessToken } })
    const fetchRaw = <T = unknown, R extends ResponseType = "json">(
        request: FetchRequest,
        options: FetchOptions<R> = {},
    ) => fetch.raw<T, R>(request, {
        ...options,
        ignoreResponseError: options.ignoreResponseError ?? true,
    })

    return {
        ...session,
        fetch,
        fetchRaw,
        query: <T = unknown>(sql: string) => fetch<T>("/api/developer/database/query", {
            method: "POST",
            body: { query: sql },
        }),
    }
}

export type TTemporaryAccount = ReturnType<typeof withSessionMethods> & {
    cleanup: () => Promise<void>
}

async function deleteTemporaryAccount(admin: ReturnType<typeof withSessionMethods>, userId: string) {
    await admin.query(`
        DELETE session WHERE account IN (SELECT VALUE id FROM account WHERE user = ${userId});
        DELETE account WHERE user = ${userId};
        DELETE userSettings WHERE user = ${userId};
        DELETE ${userId};
    `)
}

async function deleteTemporaryAccountByUsername(admin: ReturnType<typeof withSessionMethods>, username: string) {
    const userIds = `(SELECT VALUE id FROM user WHERE name = "${username}")`
    const accountIds = `(SELECT VALUE id FROM account WHERE user IN ${userIds})`

    await admin.query(`
        DELETE session WHERE account IN ${accountIds};
        DELETE account WHERE user IN ${userIds};
        DELETE userSettings WHERE user IN ${userIds};
        DELETE user WHERE name = "${username}";
    `)
}

export async function createTemporaryAccount(
    prefix: string,
    password: string,
    clientIp = uniqueTestIp(),
): Promise<TTemporaryAccount> {
    if (!/^[A-Za-z][A-Za-z0-9]{1,11}$/.test(prefix)) {
        throw new Error("Temporary test account prefixes must be 2-12 alphanumeric characters and start with a letter.")
    }

    const username = `${prefix}${randomUUID().replaceAll("-", "").slice(0, 12)}`
    const admin = await grabUser("admin")
    let registrationSucceeded = false

    try {
        const registration = await fetch("/api/user/register", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Forwarded-For": clientIp },
            body: JSON.stringify({
                username,
                email: `${username.toLowerCase()}@example.invalid`,
                password,
            }),
        })
        expectStatus(registration, 200, `register temporary test account "${username}"`)
        registrationSucceeded = true
        const accessToken = await registration.text()

        const profileResponse = await fetch("/api/profile/authenticate", {
            headers: { Authorization: accessToken },
        })
        expectStatus(profileResponse, 200, `authenticate temporary test account "${username}"`)
        const user: unknown = await profileResponse.json()
        if (!isValidProfile(user)) {
            throw new Error(`Temporary test account "${username}" returned an invalid profile.`)
        }

        let cleanedUp = false
        let cleanupInProgress: Promise<void> | undefined
        const cleanup = async () => {
            if (cleanedUp) return
            if (!cleanupInProgress) cleanupInProgress = deleteTemporaryAccount(admin, user.id)

            const request = cleanupInProgress
            try {
                await request
                cleanedUp = true
            }
            finally {
                if (cleanupInProgress === request) cleanupInProgress = undefined
            }
        }

        return { ...withSessionMethods({ user, accessToken }), cleanup }
    }
    catch (error) {
        if (registrationSucceeded) {
            try {
                await deleteTemporaryAccountByUsername(admin, username)
            }
            catch (cleanupError) {
                throw new AggregateError(
                    [error, cleanupError],
                    `Temporary test account "${username}" setup and cleanup both failed.`,
                )
            }
        }
        throw error
    }
}

export async function cleanupTemporaryAccounts(accounts: readonly TTemporaryAccount[]): Promise<void> {
    const results = await Promise.allSettled([...new Set(accounts)].map(account => account.cleanup()))
    const errors = results.flatMap(result => result.status === "rejected" ? [result.reason] : [])
    if (errors.length > 0) {
        throw new AggregateError(errors, `Failed to clean up ${errors.length} temporary test account(s).`)
    }
}

export { fetch }
export const testAdminCredentials = { name: adminName, password: adminPassword }

export function uniqueTestIp() {
    const hex = randomUUID().replaceAll("-", "")
    return `2001:db8:${hex.slice(0, 4)}:${hex.slice(4, 8)}:${hex.slice(8, 12)}:${hex.slice(12, 16)}:${hex.slice(16, 20)}:${hex.slice(20, 24)}`
}

// TODO this is obsfucating the location of errors a bit
export function expectStatus(
    response: { status: number, _data?: unknown },
    expectedStatus: number,
    message?: string,
) {
    const details = response.status === expectedStatus
        ? message
        : message ?? (response._data === undefined ? undefined : inspect(response._data, { colors: false, depth: 5 }))
    expect(response.status, details).toBe(expectedStatus)
}
