import { expect, it } from "vitest"
import type { AppSettings } from "../../shared/types"
import { applyMigrations, applySchemaFromTag, getPreviousReleaseTag, useSurrealSandbox } from "../../scripts/surreal-explore.mjs"
import { fetch, grabUser } from "../utils/test-server"

const admin = await grabUser("admin")

it("applies every migration after the previous tagged release", async () => {
    const healthResponse = await fetch("/api/health")
    const health = await healthResponse.json() as { version: string }
    const previousReleaseTag = getPreviousReleaseTag(health.version)

    const result = await useSurrealSandbox(async (database) => {
        await applySchemaFromTag(database, previousReleaseTag)
        const baseline = await database.query("SELECT VALUE version FROM migration;")
        const appliedMigrations = await applyMigrations(database, previousReleaseTag, health.version)
        const versions = await database.query("SELECT VALUE version FROM migration ORDER BY time ASC;")
        return {
            baselineVersion: baseline[0]?.[0],
            recordedVersions: versions[0] ?? [],
            appliedMigrations,
        }
    })

    expect(result.baselineVersion).toBeDefined()
    expect(result.recordedVersions).toEqual([result.baselineVersion, ...result.appliedMigrations])
}, 60_000)

it("repairs legacy data before applying the 2026.7.0 migration", async () => {
    const healthResponse = await fetch("/api/health")
    const health = await healthResponse.json() as { version: string }

    const result = await useSurrealSandbox(async (database) => {
        await applySchemaFromTag(database, "v2026.6.8")
        await database.query(`
            REMOVE EVENT moderatorLogReportUpdate ON report;
            REMOVE FIELD history ON report;
            CREATE user:migration_hotfix SET name = "migration_hotfix";
            CREATE image:migration_hotfix SET user = user:migration_hotfix, type = "png", origin = "";
            CREATE post:hotfix_post SET
                user = user:migration_hotfix,
                title = "Hotfix post",
                content = "Legacy post",
                images = [image:migration_hotfix, image:missing_post_image];
            CREATE draft:hotfix_draft SET
                user = user:migration_hotfix,
                title = "Hotfix draft",
                content = "Legacy draft",
                images = [image:migration_hotfix, image:missing_draft_image];
            CREATE thread:hotfix_thread SET
                user = user:migration_hotfix,
                content = "Legacy thread",
                images = [image:migration_hotfix, image:missing_thread_image];
            CREATE gallery:hotfix_gallery SET
                user = user:migration_hotfix,
                title = "Hotfix gallery",
                images = [image:migration_hotfix, image:missing_gallery_image];
            CREATE report:hotfix_report SET subject = image:migration_hotfix;
            DEFINE FIELD OVERWRITE history ON report TYPE array<object> DEFAULT ALWAYS [];
            DEFINE EVENT OVERWRITE moderatorLogReportUpdate ON report
                WHEN $event = 'UPDATE' AND $after.history.len() > $before.history.len()
                THEN {
                    LET $entry = array::last($after.history);
                    CREATE moderatorLog SET
                        actor = $entry.user,
                        action = $entry.action,
                        target = $after.id,
                        details = {
                            before: { status: $entry.changes.status.before },
                            after: { status: $entry.changes.status.after, message: $entry.message },
                            topic: $entry.changes.topic,
                            changes: $entry.changes
                        };
                };
        `)

        const legacyHistory = await database.query(
            "SELECT history = NONE AS missing FROM report WHERE id = report:hotfix_report;",
        )
        const appliedMigrations = await applyMigrations(database, "2026.6.8", health.version)
        const post = await database.query("SELECT images FROM post WHERE id = post:hotfix_post;")
        const draft = await database.query("SELECT images FROM draft WHERE id = draft:hotfix_draft;")
        const thread = await database.query("SELECT images FROM thread WHERE id = thread:hotfix_thread;")
        const gallery = await database.query("SELECT images FROM gallery WHERE id = gallery:hotfix_gallery;")
        const report = await database.query("SELECT subject, history FROM report WHERE id = report:hotfix_report;")

        return {
            legacyHistoryMissing: legacyHistory[0]?.[0]?.missing,
            appliedMigrations,
            migratedImages: [post, draft, thread, gallery].map(result =>
                result[0]?.[0]?.images?.map((image: unknown) => String(image)),
            ),
            reportSubject: String(report[0]?.[0]?.subject),
            reportHistory: report[0]?.[0]?.history,
        }
    })

    const compatibilityIndex = result.appliedMigrations.indexOf("2026.6.9")
    const mediaMigrationIndex = result.appliedMigrations.indexOf("2026.7.0")
    expect(result.legacyHistoryMissing).toBe(true)
    expect(compatibilityIndex).toBeGreaterThanOrEqual(0)
    expect(mediaMigrationIndex).toBeGreaterThan(compatibilityIndex)
    expect(result.appliedMigrations).toContain(health.version)
    expect(result.migratedImages).toEqual([
        ["media:migration_hotfix"],
        ["media:migration_hotfix"],
        ["media:migration_hotfix"],
        ["media:migration_hotfix"],
    ])
    expect(result.reportSubject).toBe("media:migration_hotfix")
    expect(result.reportHistory).toEqual([])
}, 60_000)

it("repairs missing report history for databases already at 2026.7.0", async () => {
    const healthResponse = await fetch("/api/health")
    const health = await healthResponse.json() as { version: string }

    const result = await useSurrealSandbox(async (database) => {
        await applySchemaFromTag(database, "v2026.7.0")
        await database.query(`
            REMOVE EVENT moderatorLogReportUpdate ON report;
            REMOVE FIELD history ON report;
            CREATE user:forward_hotfix SET name = "forward_hotfix";
            CREATE report:forward_hotfix SET subject = user:forward_hotfix;
            DEFINE FIELD OVERWRITE history ON report TYPE array<object> DEFAULT ALWAYS [];
            DEFINE EVENT OVERWRITE moderatorLogReportUpdate ON report
                WHEN $event = 'UPDATE' AND $after.history.len() > $before.history.len()
                THEN {
                    LET $entry = array::last($after.history);
                    CREATE moderatorLog SET
                        actor = $entry.user,
                        action = $entry.action,
                        target = $after.id,
                        details = {
                            before: { status: $entry.changes.status.before },
                            after: { status: $entry.changes.status.after, message: $entry.message },
                            topic: $entry.changes.topic,
                            changes: $entry.changes
                        };
                };
        `)

        const legacyHistory = await database.query(
            "SELECT history = NONE AS missing FROM report WHERE id = report:forward_hotfix;",
        )
        const appliedMigrations = await applyMigrations(database, "2026.7.0", health.version)
        const report = await database.query(
            "SELECT history FROM report WHERE id = report:forward_hotfix;",
        )
        return {
            legacyHistoryMissing: legacyHistory[0]?.[0]?.missing,
            appliedMigrations,
            reportHistory: report[0]?.[0]?.history,
        }
    })

    expect(result.legacyHistoryMissing).toBe(true)
    expect(result.appliedMigrations).toContain("2026.7.1")
    expect(result.reportHistory).toEqual([])
}, 60_000)

it("defaults migrated account preferences and registration settings", async () => {
    const healthResponse = await fetch("/api/health")
    const health = await healthResponse.json() as { version: string }
    const previousReleaseTag = getPreviousReleaseTag(health.version)
    const previousReleaseVersion = previousReleaseTag.replace(/^v/, "")

    const result = await useSurrealSandbox(async (database) => {
        await applySchemaFromTag(database, previousReleaseTag)
        await database.query(`
            CREATE user:privacy_existing SET name = "privacy_existing";
            CREATE userSettings:privacy_existing SET user = user:privacy_existing;
        `)
        await applyMigrations(database, previousReleaseVersion, health.version)

        const existing = await database.query(
            "SELECT privacy.profile, feed, comments, ui FROM userSettings WHERE user = user:privacy_existing;",
        )
        const existingAppearance = await database.query(
            "SELECT appearance.mode, appearance.allowModeSwitch FROM appSettings:default;",
        )
        const existingRegistrationExpiry = await database.query(
            "SELECT VALUE admin.registration.inviteExpiry FROM appSettings:default;",
        )
        await database.query(`
            CREATE user:privacy_new SET name = "privacy_new";
            CREATE userSettings:privacy_new SET user = user:privacy_new;
            CREATE appSettings:registration_new;
        `)
        const created = await database.query(
            "SELECT privacy.profile, feed, comments, ui FROM userSettings WHERE user = user:privacy_new;",
        )
        const createdAppearance = await database.query(
            "SELECT appearance.mode, appearance.allowModeSwitch FROM appSettings:registration_new;",
        )
        const newRegistrationExpiry = await database.query(
            "SELECT VALUE admin.registration.inviteExpiry FROM appSettings:registration_new;",
        )
        await database.query(`
            CREATE ONLY registration:migration_expired SET
                email = "migration-expired@example.invalid",
                status = "invited",
                invitedAt = time::now() - type::duration("31d"),
                expiresAfter = type::duration("30d");
            CREATE ONLY registration:migration_no_expiry SET
                email = "migration-no-expiry@example.invalid",
                status = "invited",
                invitedAt = time::now() - type::duration("31d");
        `)
        const computedExpiry = await database.query(
            "SELECT VALUE expired FROM registration WHERE email = 'migration-expired@example.invalid';",
        )
        const computedNoExpiry = await database.query(
            "SELECT VALUE expiresAt = NONE FROM registration WHERE email = 'migration-no-expiry@example.invalid';",
        )
        return {
            existing: existing[0]?.[0]?.privacy?.profile,
            created: created[0]?.[0]?.privacy?.profile,
            existingFeed: existing[0]?.[0]?.feed,
            existingComments: existing[0]?.[0]?.comments,
            existingColorMode: existing[0]?.[0]?.ui?.colorMode,
            existingAppearance: existingAppearance[0]?.[0]?.appearance,
            createdFeed: created[0]?.[0]?.feed,
            createdComments: created[0]?.[0]?.comments,
            createdColorMode: created[0]?.[0]?.ui?.colorMode,
            createdAppearance: createdAppearance[0]?.[0]?.appearance,
            existingRegistrationExpiry: existingRegistrationExpiry[0]?.[0],
            newRegistrationExpiry: newRegistrationExpiry[0]?.[0],
            computedExpiry: computedExpiry[0]?.[0],
            computedNoExpiry: computedNoExpiry[0]?.[0],
        }
    })

    expect(result).toEqual({
        existing: "public",
        created: "public",
        existingFeed: { type: "popular", sort: "hot" },
        existingComments: { sort: "hot" },
        existingColorMode: "default",
        existingAppearance: { mode: "light", allowModeSwitch: true },
        createdFeed: { type: "popular", sort: "hot" },
        createdComments: { sort: "hot" },
        createdColorMode: "default",
        createdAppearance: { mode: "light", allowModeSwitch: true },
        existingRegistrationExpiry: "",
        newRegistrationExpiry: "",
        computedExpiry: true,
        computedNoExpiry: true,
    })
}, 60_000)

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
})