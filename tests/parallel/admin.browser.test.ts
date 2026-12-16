import { expect, test } from "../utils/browser-fixtures"

test("filters users by role and resets to all users", async ({ authenticatedPage: page }) => {
    const makeUser = (name: string, roles: string[]) => ({
        id: `user:${name}`,
        name,
        roles,
        score: 0,
        votes: { positive: [], misleading: [], negative: [], awards: [], saves: [] },
        topics: [],
        followers: [],
        following: [],
        dateJoined: "2026-12-01T00:00:00.000Z",
        visits: 0,
        tokens: 0,
        traits: [],
    })
    const users = [
        makeUser("member-user", []),
        makeUser("moderator-user", ["moderator"]),
        makeUser("administrator-user", ["admin"]),
        makeUser("developer-user", ["developer"]),
        makeUser("multi-role-user", ["admin", "moderator"]),
    ]

    await page.route(url => url.pathname === "/api/user", route => route.fulfill({ json: users }))
    await page.goto("/admin/users")

    const rows = page.locator("ul.box > li")
    const roleFilters = page.locator("article.content-width nav")
    await expect(rows).toHaveCount(users.length)
    await expect(roleFilters.getByRole("button", { name: /All/ })).toHaveClass(/selected/)

    await roleFilters.getByRole("button", { name: /Moderators/ }).click()
    await expect(rows).toHaveCount(2)
    await expect(rows.filter({ hasText: "moderator-user" })).toHaveCount(1)
    await expect(rows.filter({ hasText: "multi-role-user" })).toHaveCount(1)

    await roleFilters.getByRole("button", { name: /Admins/ }).click()
    await expect(rows).toHaveCount(2)
    await expect(rows.filter({ hasText: "administrator-user" })).toHaveCount(1)
    await expect(rows.filter({ hasText: "multi-role-user" })).toHaveCount(1)

    await roleFilters.getByRole("button", { name: /Developers/ }).click()
    await expect(rows).toHaveCount(1)
    await expect(rows.filter({ hasText: "developer-user" })).toHaveCount(1)

    await roleFilters.getByRole("button", { name: /Developers/ }).click()
    await expect(rows).toHaveCount(users.length)
})

test("shows log targets with expanded details in admin and moderator logs", async ({ authenticatedPage: page }) => {
    const target = "thread:log-target"
    const action = "thread.locked"
    const log = {
        id: "moderatorLog:browser-target",
        actor: { id: "user:developer", name: "developer", roles: ["admin", "moderator", "developer"] },
        target,
        action,
        details: { reason: "browser log target" },
        time: "2026-12-06T12:00:00.000Z",
    }

    await page.route(url => url.pathname === "/api/admin/logs/moderator", route => route.fulfill({ json: [log] }))

    for (const path of ["/admin/logs", "/moderator/logs"]) {
        await page.goto(path)
        const actionTag = page.getByText(action, { exact: true })
        await expect(actionTag).toBeVisible()
        await expect(page.getByText(target, { exact: false })).toHaveCount(0)
        await actionTag.click()
        await expect(page.getByText(target, { exact: false })).toBeVisible()
    }
})
