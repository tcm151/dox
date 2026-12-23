import { describe, expect, it } from "vitest"
import type { AppSettings } from "../../shared/types"
import { applyMigration, applyMigrations, applySchemaFromTag, getPreviousReleaseTag, useSurrealSandbox } from "../../scripts/surreal-explore.mjs"
import { fetch, grabUser } from "../utils/test-server"

const admin = await grabUser("admin")

describe("database migrations", () => {
    it("applies every migration after the previous tagged release", async () => {
        const healthResponse = await fetch("/api/health")
        const health = await healthResponse.json() as { version: string }
        const previousReleaseTag = getPreviousReleaseTag(health.version)

        const result = await useSurrealSandbox(async (database) => {
            const hotScoreQuery = `
                LET $asOf = time::now();
                RETURN fn::sort_hot(144, $asOf - 6h, $asOf, appSettings:default.feeds.hot.window);
            `
            await applySchemaFromTag(database, previousReleaseTag)
            const baseline = await database.query("SELECT VALUE version FROM migration;")
            await database.query("UPDATE appSettings:default SET feeds.hot.recency = 6, publications.enabled = true;")
            await database.query(`
                CREATE user:publication_owner SET name = "MigrationAuthor";
                CREATE publication:main SET name = "Migration Publication", owner = user:publication_owner;
            `)
            const appliedMigrations = await applyMigrations(database, previousReleaseTag, health.version)
            const versions = await database.query("SELECT VALUE version FROM migration ORDER BY time ASC;")
            const [recency] = await database.query("RETURN appSettings:default.feeds.hot.recency;")
            const [usesDefaultHotRanking] = await database.query("RETURN appSettings:default.feeds.hot.window = NONE;")
            const [contributorsOnUpgrade] = await database.query("RETURN appSettings:default.publications.contributors;")
            const [promptVisibleOnUpgrade] = await database.query("RETURN publication:main.prompt.visible;")
            const [accountDefaults] = await database.query(`
                RETURN appSettings:default.admin.accounts.usernameChanges
                    AND appSettings:default.admin.accounts.changeCooldown = 30d
                    AND appSettings:default.admin.accounts.sessionDuration = 7d;
            `)
            const [, legacyScore] = await database.query(hotScoreQuery)
            await database.query("UPDATE appSettings:default SET feeds.hot.window = 2, publications.contributors = false;")
            await database.query('UPDATE publication:main SET prompt.visible = false, prompt.heading = "Custom News";')
            await database.query(`
                UPDATE appSettings:default SET
                    admin.accounts.usernameChanges = false,
                    admin.accounts.changeCooldown = 0s,
                    admin.accounts.sessionDuration = 1d12h;
            `)
            await applyMigration(database, health.version)
            const [configuredWindow] = await database.query("RETURN appSettings:default.feeds.hot.window;")
            const [, configuredScore] = await database.query(hotScoreQuery)
            const [contributorsAfterReplay] = await database.query("RETURN appSettings:default.publications.contributors;")
            const [promptAfterReplay] = await database.query("RETURN publication:main.prompt;")
            const [accountSettingsPreserved] = await database.query(`
                RETURN !appSettings:default.admin.accounts.usernameChanges
                    AND appSettings:default.admin.accounts.changeCooldown = 0s
                    AND appSettings:default.admin.accounts.sessionDuration = 1d12h;
            `)
            return {
                baselineVersion: baseline[0]?.[0],
                recordedVersions: versions[0] ?? [],
                appliedMigrations,
                recency,
                usesDefaultHotRanking,
                legacyScore,
                configuredWindow,
                configuredScore,
                contributorsOnUpgrade,
                contributorsAfterReplay,
                promptVisibleOnUpgrade,
                promptAfterReplay,
                accountDefaults,
                accountSettingsPreserved,
            }
        })

        expect(result.baselineVersion).toBeDefined()
        expect(result.recordedVersions).toEqual([result.baselineVersion, ...result.appliedMigrations])
        expect(result.recency).toBe(6)
        expect(result.usesDefaultHotRanking).toBe(true)
        expect(result.legacyScore).toBe(4)
        expect(result.configuredWindow).toBe(2)
        expect(result.configuredScore).toBe(9)
        expect(result.contributorsOnUpgrade).toBe(true)
        expect(result.contributorsAfterReplay).toBe(false)
        expect(result.promptVisibleOnUpgrade).toBe(true)
        expect(result.promptAfterReplay).toMatchObject({ visible: false, heading: "Custom News" })
        expect(result.accountDefaults).toBe(true)
        expect(result.accountSettingsPreserved).toBe(true)
    }, 30_000)

    it("replays the current migration for an authorized developer", async () => {
        const result = await admin.fetch<{ version: string }>("/api/developer/database/replay", { method: "POST" })
        const healthResponse = await fetch("/api/health")
        const health = await healthResponse.json() as { version: string }
        expect(result.version).toBe(health.version)

        const versions = await admin.query<Array<Array<{ version: string }>>>("SELECT version FROM migration ORDER BY time DESC LIMIT 1;")
        expect(versions[0]?.[0]?.version).toBe(health.version)

        const settings = await admin.fetch<AppSettings>("/api/settings/default")
        expect(settings.email.spool).toEqual({
            dailyLimit: 100,
            batchLimit: 10,
            maxRetries: 3,
        })
        expect(settings.topics).toEqual({
            perSubmission: 3,
            restrict: false,
            allowed: [],
        })
        expect(settings.admin.setup).toBe(false)
    })
})
