import { expect, it } from "vitest"
import { fetch, grabUser, stashExampleServer, type TSession, type TExampleServer } from "../utils/test-server"
import { uniqueTestId } from "../utils/test-data"

const exampleUserKeys = [
    "awardSender",
    "awardTarget",
    "subscriber",
    "postAuthor",
    "threadAuthor",
    "commentAuthor",
    "sampleUser01",
    "sampleUser02",
    "sampleUser03",
    "sampleUser04",
]
const suffix = uniqueTestId(12)

async function createTestUser(username: string): Promise<TSession> {
    if (!/^[a-zA-Z0-9_]{3,32}$/.test(username)) {
        throw new Error("Test usernames must be 3-32 letters, numbers, or underscores.")
    }

    const admin = await grabUser("admin")
    const email = `${username.toLowerCase()}@example.invalid`
    const accessToken = `session:test_${uniqueTestId()}`
    await admin.query(`
        RETURN {
            LET $user = (
                CREATE ONLY user SET
                    name = "${username}"
            );
            CREATE ONLY userSettings SET
                user = $user.id;
            LET $account = (
                CREATE ONLY account SET
                    user = $user.id,
                    email = "${email}",
                    password = crypto::argon2::generate("integration-test-password")
            );
            CREATE ONLY ${accessToken} SET
                account = $account.id;
        };
    `)

    const profileResponse = await fetch("/api/profile/authenticate", {
        headers: { Authorization: accessToken },
    })
    if (!profileResponse.ok) {
        throw new Error(`Failed to authenticate test user: ${await profileResponse.text()}`)
    }

    return {
        user: await profileResponse.json() as TSession["user"],
        accessToken,
    }
}

it("seeds reusable example users", async () => {
    const users: Record<string, TSession> = {}

    for (const [index, key] of exampleUserKeys.entries()) {
        const username = `Example${suffix}${index}`
        users[key] = {
            ...await createTestUser(username),
        }
    }
    users["unassignedModerator"] = await createTestUser("UnassignedModerator")
    const admin = await grabUser("admin")
    await admin.query(`UPDATE ${users.unassignedModerator.user.id} SET roles = ["moderator"];`)
    users.unassignedModerator.user.roles = ["moderator"]

    const exampleServer: TExampleServer = {
        users,
    }
    await stashExampleServer("default", exampleServer)
}, 30_000)
