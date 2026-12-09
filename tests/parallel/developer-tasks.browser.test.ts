import { expect, test } from "../utils/browser-fixtures"

test("shows scheduled task timing and recent execution history", async ({ authenticatedPage: page }) => {
    const nextRunAt = "2026-12-09T01:00:00.000Z"
    const manualRun = {
        id: 3,
        taskId: "email-queue",
        action: "run" as const,
        trigger: "manual" as const,
        actor: { id: "user:admin", name: "Admin" },
        startedAt: "2026-12-08T12:20:00.000Z",
        completedAt: "2026-12-08T12:20:00.035Z",
        durationMs: 35,
        outcome: "success" as const,
    }
    let manualRunCount = 0
    let manualRunPath = ""
    await page.route(url => url.pathname.startsWith("/api/developer/scheduled-tasks"), async route => {
        if (route.request().method() === "POST") {
            manualRunCount++
            manualRunPath = new URL(route.request().url()).pathname
            await route.fulfill({ json: manualRun })
            return
        }

        await route.fulfill({
            json: [{
                id: "email-queue",
                name: "Email queue",
                intervalMs: 600_000,
                running: false,
                nextRunAt,
                history: [
                    ...(manualRunCount ? [manualRun] : []),
                    {
                        id: 2,
                        taskId: "email-queue",
                        action: "run",
                        trigger: "interval",
                        actor: null,
                        startedAt: "2026-12-08T12:10:00.000Z",
                        completedAt: "2026-12-08T12:10:01.250Z",
                        durationMs: 1_250,
                        outcome: "success",
                    },
                    {
                        id: 1,
                        taskId: "email-queue",
                        action: "run",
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

    const task = page.locator("article.box").filter({ has: page.getByRole("heading", { name: "Email queue" }) })
    await expect(page.getByRole("heading", { name: "Scheduled Tasks" })).toBeVisible()
    await expect(task).toContainText("Every 10 minutes")
    await expect(task.locator(`time[datetime="${nextRunAt}"]`)).toBeVisible()
    await expect(task.getByText("Running", { exact: true })).toHaveCount(0)
    await expect(task.locator(".row.fill").getByText("Scheduled", { exact: true })).toBeVisible()
    await expect(task.getByText("Succeeded", { exact: true })).toHaveCount(1)
    await expect(task.getByText("Failed", { exact: true })).toBeVisible()
    await expect(task.getByText("1.3 s", { exact: true })).toBeVisible()
    await expect(task.getByText("90 ms", { exact: true })).toBeVisible()
    await expect(page.getByText(/reset on restart/)).toBeVisible()

    await task.getByRole("button", { name: "Run Email queue now" }).click()
    await expect(task.getByText(/Run this task now\?/)).toBeVisible()
    await expect(task.getByRole("button", { name: "Confirm" })).toBeVisible()
    expect(manualRunCount).toBe(0)

    await task.getByRole("button", { name: "Confirm" }).click()
    await expect.poll(() => manualRunCount).toBe(1)
    expect(manualRunPath).toBe("/api/developer/scheduled-tasks/email-queue/run")
    await expect(task.getByText("Manual run by Admin", { exact: true })).toBeVisible()
    await expect(task.getByText("Succeeded", { exact: true })).toHaveCount(2)
})
