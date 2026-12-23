import { expect, test } from "../utils/browser-fixtures"

test("shows scheduled task timing and recent execution history", async ({ authenticatedPage: page }) => {
    const manualRun = {
        id: "run-manual",
        trigger: "manual" as const,
        actor: { id: "user:admin", name: "Admin", roles: ["developer"] },
        startedAt: "2026-12-08T12:20:00.000Z",
        completedAt: "2026-12-08T12:20:00.035Z",
        durationMs: 35,
        outcome: "success" as const,
    }
    let manualRunCount = 0
    let manualRunPath = ""
    await page.route(url => url.pathname === "/api/developer/tasks" || url.pathname.startsWith("/api/developer/tasks/"), async route => {
        if (route.request().method() === "POST") {
            manualRunCount++
            manualRunPath = new URL(route.request().url()).pathname
            await route.fulfill({ json: manualRun })
            return
        }

        await route.fulfill({
            json: [{
                id: "scheduledTask:email-queue",
                interval: 600_000,
                running: false,
                paused: false,
                updatedAt: "2026-12-08T12:00:00.000Z",
                updatedBy: null,
                runs: [
                    ...(manualRunCount ? [manualRun] : []),
                    {
                        id: "run-interval-2",
                        trigger: "interval",
                        actor: null,
                        startedAt: "2026-12-08T12:10:00.000Z",
                        completedAt: "2026-12-08T12:10:01.250Z",
                        durationMs: 1_250,
                        outcome: "success",
                    },
                    {
                        id: "run-interval-1",
                        trigger: "interval",
                        actor: null,
                        startedAt: "2026-12-08T12:00:00.000Z",
                        completedAt: "2026-12-08T12:00:00.090Z",
                        durationMs: 90,
                        outcome: "failure",
                    },
                ],
            }],
        })
    })

    await page.goto("/developer/tasks")

    const task = page.locator("article.box").filter({ has: page.getByRole("heading", { name: "Email Queue" }) })
    await expect(page.getByRole("heading", { name: "Scheduled Tasks" })).toBeVisible()
    await expect(task).toContainText("Every 10m")
    await expect(task.getByText(/Next in/)).toBeVisible()
    await expect(task.getByText("Running", { exact: true })).toHaveCount(0)
    await expect(task.getByText("Scheduled", { exact: true })).toBeVisible()
    await task.getByRole("button", { name: "Show history for scheduledTask:email-queue" }).click()
    await expect(task.getByText("success", { exact: true })).toBeVisible()
    await expect(task.getByText("failure", { exact: true })).toBeVisible()
    await expect(task.getByText("1.3 s", { exact: true })).toBeVisible()
    await expect(task.getByText("90 ms", { exact: true })).toBeVisible()

    await task.getByRole("button", { name: "Run email queue now" }).click()
    const confirmation = page.getByRole("dialog", { name: "Confirm Scheduled Task Run" })
    await expect(confirmation).toBeVisible()
    await expect(confirmation).toContainText(/Run email queue now\?/)
    expect(manualRunCount).toBe(0)

    await confirmation.getByRole("button", { name: "No" }).click()
    await expect(confirmation).toHaveCount(0)
    expect(manualRunCount).toBe(0)

    await task.getByRole("button", { name: "Run email queue now" }).click()
    await page.getByRole("dialog", { name: "Confirm Scheduled Task Run" }).getByRole("button", { name: "Yes" }).click()
    await expect.poll(() => manualRunCount).toBe(1)
    expect(manualRunPath).toBe("/api/developer/tasks/scheduledTask:email-queue/run")
    await expect(task.getByText("manual", { exact: true })).toBeVisible()
    await expect(task.getByText("success", { exact: true })).toHaveCount(2)
})

test("developers can pause and resume scheduled tasks", async ({ authenticatedPage: page }) => {
    const taskState = {
        id: "scheduledTask:cleanup-old-reports",
        interval: 600_000,
        paused: false,
        updatedAt: "2026-12-08T12:00:00.000Z",
        updatedBy: null as string | { id: string, name: string } | null,
        runs: [],
    }
    const actions: string[] = []
    await page.route(url => url.pathname === "/api/developer/tasks" || url.pathname.startsWith("/api/developer/tasks/"), async route => {
        const pathname = new URL(route.request().url()).pathname
        if (route.request().method() === "POST") {
            const action = pathname.split("/").pop()
            actions.push(pathname)
            if (action === "pause") {
                taskState.paused = true
            }
            else if (action === "resume") {
                taskState.paused = false
            }
            taskState.updatedAt = "2026-12-08T12:30:00.000Z"
            taskState.updatedBy = { id: "user:admin", name: "Admin" }
            await route.fulfill({ json: taskState })
            return
        }

        await route.fulfill({ json: [taskState] })
    })

    await page.goto("/developer/tasks")

    const task = page.locator("article.box").filter({ has: page.getByRole("heading", { name: "Cleanup Old Reports" }) })
    await expect(page.getByRole("heading", { name: "Scheduled Tasks" })).toBeVisible()
    await expect(task.getByRole("button", { name: "Pause cleanup old reports" })).toBeVisible()
    await expect(task.getByRole("button", { name: "Run cleanup old reports now" })).toBeVisible()

    await task.getByRole("button", { name: "Pause cleanup old reports" }).click()
    await expect(task.getByRole("button", { name: "Resume cleanup old reports" })).toBeVisible()
    await expect(task.getByText("Paused", { exact: true })).toBeVisible()

    await task.getByRole("button", { name: "Resume cleanup old reports" }).click()
    await expect(task.getByRole("button", { name: "Pause cleanup old reports" })).toBeVisible()

    expect(actions).toEqual([
        "/api/developer/tasks/scheduledTask:cleanup-old-reports/pause",
        "/api/developer/tasks/scheduledTask:cleanup-old-reports/resume",
    ])
})

test("developers can edit a scheduled task interval", async ({ authenticatedPage: page }) => {
    const taskState = {
        id: "scheduledTask:cleanup-old-reports",
        interval: 600_000,
        paused: false,
        updatedAt: "2026-12-08T12:00:00.000Z",
        runs: [],
    }
    const path = `/api/developer/tasks/${taskState.id}/interval`
    await page.route(url => url.pathname === "/api/developer/tasks", route => route.fulfill({ json: [taskState] }))
    await page.route(url => url.pathname === path, async route => {
        taskState.interval = route.request().postDataJSON().intervalMinutes * 60_000
        await route.fulfill({ json: taskState })
    })

    await page.goto("/developer/tasks")
    const task = page.locator("article.box").filter({ has: page.getByRole("heading", { name: "Cleanup Old Reports" }) })
    await task.getByRole("button", { name: "Edit interval for cleanup old reports" }).click()
    const input = task.getByRole("spinbutton", { name: "Interval in Minutes" })
    await expect(input).toHaveValue("10")
    await input.fill("20")
    const response = page.waitForResponse(item => new URL(item.url()).pathname === path && item.request().method() === "POST")
    await task.getByRole("button", { name: "Save Interval" }).click()
    expect((await response).request().postDataJSON()).toEqual({ intervalMinutes: 20 })
    await expect(task).toContainText("Every 20m")
    await expect(input).toHaveCount(0)
})
