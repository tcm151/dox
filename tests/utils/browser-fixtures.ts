import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { expect, test as base, type APIResponse, type Page } from "@playwright/test"
import packageJson from "../../package.json" with { type: "json" }
import type { AppSettings } from "../../shared/types"
import {
    isValidExampleData,
    isValidExampleServer,
    isValidSession,
    type TExampleData,
    type TExampleServer,
    type TSession,
} from "./test-data"

export async function seedBrowserSession(page: Page, session: TSession) {
    await page.addInitScript(({ session, version }) => {
        window.sessionStorage.setItem("appVersion", version)
        window.sessionStorage.setItem("authenticated", JSON.stringify(true))
        window.sessionStorage.setItem("user", JSON.stringify(session.user))
        window.localStorage.setItem("tokens", JSON.stringify({ access: session.accessToken }))
    }, { session, version: packageJson.version })
}

export async function seedBrowserProfiles(page: Page, sessions: readonly TSession[]) {
    const profiles = sessions.map(({ user, accessToken }) => ({
        id: user.id,
        name: user.name,
        token: accessToken,
    }))
    await page.addInitScript((savedProfiles) => {
        localStorage.setItem("profiles", JSON.stringify(savedProfiles))
    }, profiles)
}

export async function mockTokenStoreSettings(page: Page, apiUrl: (path: string) => string, accessToken: string, checkoutEnabled: boolean) {
    const response = await page.request.get(apiUrl("/api/settings/default"), {
        headers: { Authorization: accessToken },
    })
    if (!response.ok()) throw new Error(await response.text())

    const settings = await response.json() as AppSettings
    const storeSettings: AppSettings = {
        ...settings,
        tokens: { ...settings.tokens, enabled: true },
        payments: {
            ...settings.payments,
            checkout: { enabled: checkoutEnabled },
            store: { enabled: true },
            products: { enabled: true },
        },
    }

    await page.route(url => url.pathname === "/api/settings/default", route => route.fulfill({ json: storeSettings }))
}

function getTestDataDirectory() {
    const directory = process.env.CLASSICFORUM_TEST_DATA_DIRECTORY
    if (!directory?.startsWith(".test-output-") || directory.includes("..")) {
        throw new Error("Run browser tests through `yarn test` to load isolated test data.")
    }
    return directory
}

export async function readAdminSession(): Promise<TSession> {
    const adminSessionPath = join(getTestDataDirectory(), "state", "users", "admin.json")
    const adminSession: unknown = JSON.parse(await readFile(adminSessionPath, "utf8"))
    if (!isValidSession(adminSession) || !adminSession.accessToken || !adminSession.user.name) {
        throw new Error("The browser admin session was not seeded by the sequential setup phase.")
    }

    return adminSession
}

type BrowserFixtures = {
    authenticatedSession: TSession
    authenticatedPage: Page
    exampleServer: TExampleServer
    exampleData: TExampleData
    baseURL: string
    apiUrl: (path: string) => string
    databaseQuery: (accessToken: string, query: string, options?: { timeout?: number }) => Promise<APIResponse>
}

export function createApiUrl(baseURL: string, path: string) {
    return new URL(path, baseURL).toString()
}

export const test = base.extend<BrowserFixtures>({
    baseURL: async ({}, use, testInfo) => {
        const baseURL = testInfo.project.use.baseURL
        if (typeof baseURL !== "string" || baseURL.length === 0) {
            throw new Error("Run browser integration tests with `yarn test` to configure the isolated test app URL.")
        }

        await use(baseURL)
    },
    apiUrl: async ({ baseURL }, use) => {
        await use(path => createApiUrl(baseURL, path))
    },
    databaseQuery: async ({ page, apiUrl }, use) => {
        await use((accessToken, query, options) => page.request.post(apiUrl("/api/developer/database/query"), {
            headers: { Authorization: accessToken },
            data: { query },
            ...(options ?? {}),
        }))
    },
    exampleServer: async ({}, use) => {
        const testDataDirectory = getTestDataDirectory()
        const exampleServerPath = join(testDataDirectory, "state", "example-servers", "default.json")
        let contents: string
        try {
            contents = await readFile(exampleServerPath, "utf8")
        }
        catch (error) {
            if (error instanceof Error && "code" in error && error.code === "ENOENT") {
                throw new Error("The browser example server was not seeded by the sequential setup phase.")
            }
            throw error
        }

        const exampleServer: unknown = JSON.parse(contents)
        if (!isValidExampleServer(exampleServer)) {
            throw new Error("The browser example server has an invalid shape.")
        }
        if (!exampleServer.users.postAuthor?.accessToken) {
            throw new Error("The browser example server is missing its seeded post author.")
        }

        await use(exampleServer)
    },
    exampleData: async ({}, use) => {
        const exampleDataPath = join(getTestDataDirectory(), "state", "example-data", "default.json")
        let contents: string
        try {
            contents = await readFile(exampleDataPath, "utf8")
        }
        catch (error) {
            if (error instanceof Error && "code" in error && error.code === "ENOENT") {
                throw new Error("The browser example data was not seeded by the sequential setup phase.")
            }
            throw error
        }

        const exampleData: unknown = JSON.parse(contents)
        if (!isValidExampleData(exampleData)) {
            throw new Error("The browser example data has an invalid shape.")
        }

        await use(exampleData)
    },
    authenticatedSession: async ({}, use) => {
        await use(await readAdminSession())
    },
    authenticatedPage: async ({ page, authenticatedSession }, use) => {
        await seedBrowserSession(page, authenticatedSession)
        await use(page)
    },
})

export { expect }
