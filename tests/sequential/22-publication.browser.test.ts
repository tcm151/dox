import { readFile } from "node:fs/promises"
import { expect, seedBrowserSession, test } from "../utils/browser-fixtures"
import type { AppSettings, Image } from "../../shared/types"
import type { AlertPreview } from "../../shared/types/previews"
import type { CreatePostRequest } from "../../shared/types/requests"
import { uniqueTestId } from "../utils/test-data"

test("hides publication administration while publication workflows are disabled", async ({ authenticatedPage: page }) => {
    await page.goto("/publication/analytics")
    await expect(page).toHaveURL(/\/admin\/settings$/)
    await expect(page.getByRole("link", { name: "Publication", exact: true })).toHaveCount(0)

    await page.goto("/feed/home")
    await expect(page.getByRole("button", { name: /^(popular|following|mutuals)$/i })).toBeVisible()

    const publicationFeed = await page.goto("/feed/publication")
    expect(publicationFeed?.status()).toBe(404)
})

test("admins can manage the single publication and its contributors", async ({ authenticatedPage: page, authenticatedSession, apiUrl, baseURL, browser, databaseQuery, exampleServer }) => {
    const name = `Browser publication ${uniqueTestId(8)}`
    const updatedName = `${name} Renamed`
    const promptHeading = "Workbench Newsletter"
    const contributor = exampleServer.users.postAuthor.user
    const settingsResponse = await page.request.get(apiUrl("/api/settings/default"))
    expect(settingsResponse.ok()).toBe(true)
    const originalSettings = await settingsResponse.json() as AppSettings
    const enabledSettings = structuredClone(originalSettings)
    enabledSettings.publications.enabled = true
    enabledSettings.publications.contributors = false
    enabledSettings.publications.home = false
    enabledSettings.publications.feed = true
    enabledSettings.publications.threads.enabled = false
    const updateSettings = (settings: AppSettings) => page.request.post(
        apiUrl("/api/admin/settings/default/update"),
        { headers: { Authorization: authenticatedSession.accessToken }, data: settings },
    )
    let settingsUpdated = false
    let created = false
    let previewImageId: string | undefined
    const postIds: string[] = []

    try {
        expect((await updateSettings(enabledSettings)).ok()).toBe(true)
        settingsUpdated = true

        await page.goto("/admin/publication?from=bookmark")
        await expect(page).toHaveURL(/\/publication\/profile\/editor\?from=bookmark$/)
        const workspaceLink = page.getByRole("link", { name: "Publication", exact: true })
        await expect(workspaceLink).toHaveAttribute("href", "/publication")
        await expect(workspaceLink).toHaveClass(/selected/)
        const tabs = page.locator("nav.tabstrip.wide")
        const profileTab = tabs.getByRole("link", { name: "Profile", exact: true })
        const contributorsTab = tabs.getByRole("link", { name: "Contributors", exact: true })
        const analyticsTab = tabs.getByRole("link", { name: "Analytics", exact: true })
        const create = page.getByRole("button", { name: "Create Publication", exact: true })
        const totals = page.getByRole("list", { name: "Publication Totals", exact: true })
        await expect(contributorsTab).toHaveCount(0)
        for (const path of ["/publication", "/publication/profile", "/publication/contributors", "/publication/analytics"]) {
            await page.goto(path)
            await expect(page).toHaveURL(/\/publication\/profile\/editor$/)
            await expect(create).toBeEnabled()
        }

        await page.getByRole("textbox", { name: "Name", exact: true }).fill(name)
        const creation = page.waitForResponse(response =>
            response.url().endsWith("/api/admin/publication/create") && response.request().method() === "POST",
        )
        await create.click()
        const response = await creation
        expect(response.ok()).toBe(true)
        created = true

        await expect(page).toHaveURL(/\/publication\/profile$/)
        await expect(page.getByRole("heading", { name, exact: true })).toBeVisible()
        await page.goto("/admin/publication?from=bookmark")
        await expect(page).toHaveURL(/\/publication\/profile\?from=bookmark$/)
        const publicationDetails = page.locator("section[aria-labelledby='publication-name']")
        await expect(publicationDetails).toContainText(authenticatedSession.user.name)
        await analyticsTab.click()
        await expect(page).toHaveURL(/\/publication\/analytics$/)
        await expect(page.getByText("No active publication stories yet.", { exact: true })).toBeVisible()

        await page.goto("/admin/settings")
        await page.getByRole("navigation", { name: "Settings sections" }).getByRole("button", { name: "Publishing", exact: true }).click()
        const contributorToggle = page.getByRole("checkbox", { name: "allow contributors", exact: true })
        await expect(contributorToggle).not.toBeChecked()
        await page.locator("label.toggle").filter({ has: contributorToggle }).click()
        await expect(contributorToggle).toBeChecked()
        const [settingsSaved] = await Promise.all([
            page.waitForResponse(response => new URL(response.url()).pathname === "/api/admin/settings/default/update" && response.request().method() === "POST"),
            page.getByRole("button", { name: "Save", exact: true }).click(),
        ])
        expect(settingsSaved.ok()).toBe(true)
        await page.goto("/publication/profile")
        await contributorsTab.click()
        await expect(page).toHaveURL(/\/publication\/contributors$/)
        const noContributors = page.getByText("No contributors have been added yet.", { exact: true })
        const addButton = page.getByRole("button", { name: "Add", exact: true })
        const removeContributorButton = page.getByRole("button", { name: `Remove ${contributor.name}`, exact: true })
        await expect(noContributors).toBeVisible()
        await addButton.click()
        await page.getByRole("searchbox", { name: "Search Users", exact: true }).fill(contributor.name)
        await page.locator(".autocomplete").getByText(contributor.name, { exact: true }).click()
        const addContributor = page.waitForResponse(response =>
            response.url().endsWith("/api/admin/publication/contributors/add") && response.request().method() === "POST",
        )
        await page.getByRole("button", { name: "Submit", exact: true }).click()
        expect((await addContributor).ok()).toBe(true)
        await expect(removeContributorButton).toBeVisible()

        await profileTab.click()
        await expect(page).toHaveURL(/\/publication\/profile$/)
        await expect(publicationDetails.getByRole("region", { name: "Publication contributors", exact: true })).toContainText(contributor.name)

        expect((await updateSettings(enabledSettings)).ok()).toBe(true)
        await page.goto("/publication/contributors")
        await expect(removeContributorButton).toBeVisible()
        await expect(contributorsTab).toHaveCount(0)
        await expect(addButton).toHaveCount(0)
        const removeContributor = page.waitForResponse(response =>
            response.url().endsWith("/api/admin/publication/contributors/remove") && response.request().method() === "POST",
        )
        await removeContributorButton.click()
        expect((await removeContributor).ok()).toBe(true)
        await expect(noContributors).toBeVisible()

        await profileTab.click()
        await expect(page).toHaveURL(/\/publication\/profile$/)
        await expect(page.getByRole("heading", { name, exact: true })).toBeVisible()
        await page.getByRole("link", { name: "Edit", exact: true }).click()
        await expect(page).toHaveURL(/\/publication\/profile\/editor$/)
        const editName = page.getByRole("textbox", { name: "Name", exact: true })
        await expect(editName).toHaveValue(name)

        async function saveBranding() {
            const [brandingResponse] = await Promise.all([
                page.waitForResponse(response => new URL(response.url()).pathname === "/api/admin/publication/update" && response.request().method() === "POST"),
                page.getByRole("button", { name: "Save", exact: true }).click(),
            ])
            expect(brandingResponse.ok()).toBe(true)
            return brandingResponse.request()
        }

        const description = "**Stories from the workbench**"
        const promptMessage = "Find out what our contributors are making."
        await editName.fill(` ${updatedName} `)
        await page.getByRole("textbox", { name: "Description", exact: true }).fill(description)
        await page.getByRole("textbox", { name: "Title", exact: true }).fill(` ${promptHeading} `)
        await page.getByRole("textbox", { name: "Message", exact: true }).fill(` ${promptMessage} `)
        const brandingRequest = await saveBranding()
        expect(brandingRequest.postDataJSON()).toEqual({
            name: updatedName,
            description,
            prompt: { visible: true, heading: promptHeading, message: promptMessage },
        })
        await expect(editName).toHaveValue(updatedName)
        await page.getByRole("button", { name: "Back", exact: true }).click()
        await expect(page).toHaveURL(/\/publication\/profile$/)
        await expect(page.getByRole("heading", { name: updatedName, exact: true })).toBeVisible()
        await expect(publicationDetails.locator("strong")).toHaveText("Stories from the workbench")

        async function publishPost(post: Omit<CreatePostRequest, "tags" | "topics">) {
            const response = await page.request.post(apiUrl("/api/post/add"), {
                headers: { Authorization: authenticatedSession.accessToken },
                data: { tags: [], topics: [], images: [], ...post },
            })
            expect(response.ok()).toBe(true)
            const id = await response.text()
            postIds.push(id)
            return id
        }

        const earlierTitle = `Earlier publication post ${uniqueTestId(8)}`
        const earlierPostId = await publishPost({ title: earlierTitle, content: "An earlier public story." })
        const highlightTitles = Array.from({ length: 7 }, () => `Publication highlight ${uniqueTestId(8)}`)
        for (const highlightTitle of highlightTitles) {
            await publishPost({ title: highlightTitle, content: "Another public story." })
        }
        const title = `Gated browser post ${uniqueTestId(8)}`
        const privateBody = `Private post body ${uniqueTestId(8)}`
        const excerpt = `Public excerpt ${uniqueTestId(8)}`
        const upload = await page.request.post(apiUrl("/api/image/upload"), {
            headers: { Authorization: authenticatedSession.accessToken },
            multipart: {
                file: {
                    name: "preview.png",
                    mimeType: "image/png",
                    buffer: await readFile(new URL("../../public/images/surrealdb-icon.png", import.meta.url)),
                },
            },
        })
        expect(upload.ok()).toBe(true)
        const { media } = await upload.json() as { media: Image }
        previewImageId = media.id
        const postId = await publishPost({
            title,
            content: privateBody,
            requiredTier: "subscriptionTier:basic",
            publicExcerpt: excerpt,
            images: [previewImageId],
            previewImage: previewImageId,
        })
        const previewUrl = `/cdn/post/${postId.split(":")[1]}/preview-image`

        const setVisits = await databaseQuery(authenticatedSession.accessToken, `UPDATE ${earlierPostId} SET visits = 8;`)
        expect(setVisits.ok(), await setVisits.text()).toBe(true)
        await analyticsTab.click()
        await expect(page).toHaveURL(/\/publication\/analytics$/)
        const refreshAnalytics = page.getByRole("button", { name: "Refresh", exact: true })
        const rankedStories = page.getByRole("list", { name: "Ranked Stories", exact: true }).getByRole("link")
        await expect(rankedStories).toHaveText([title, ...highlightTitles.slice().reverse()])
        const totalItems = totals.getByRole("listitem")
        const storyTotals = totalItems.filter({ has: page.getByText("Stories", { exact: true }) })
        await expect(storyTotals.locator("span")).toHaveText(String(postIds.length))
        await expect(storyTotals.locator("small")).toHaveText([
            `Recent: ${postIds.length}`,
            `Public: ${postIds.length - 1}`,
            "Members: 1",
        ])
        await expect(totalItems.filter({ has: page.getByText("Followers", { exact: true }) }).locator("span")).toHaveText("0")
        await expect(totalItems.filter({ hasText: "Lifetime Visits" }).locator("span")).toHaveText("7")
        await page.getByRole("combobox", { name: "Order By", exact: true }).selectOption("mostVisited")
        await expect(rankedStories.first()).toHaveText(earlierTitle)
        await expect(rankedStories.first()).toHaveAttribute("href", `/post/${earlierPostId.split(":")[1]}`)

        const analyticsRoute = (url: URL) => url.pathname === "/api/admin/publication/analytics"
        await page.route(analyticsRoute, route => route.fulfill({ status: 503, json: { message: "Analytics unavailable." } }))
        await refreshAnalytics.click()
        const analyticsError = page.getByRole("alert").filter({ hasText: "Unable to load publication analytics." })
        await expect(analyticsError).toBeVisible()
        await expect(page).toHaveURL(/\/publication\/analytics$/)
        await expect(rankedStories).toHaveCount(0)
        await page.unroute(analyticsRoute)
        await refreshAnalytics.click()
        await expect(rankedStories.first()).toHaveText(earlierTitle)
        await expect(analyticsError).toHaveCount(0)

        const readerPage = await browser.newPage()
        try {
            await seedBrowserSession(readerPage, exampleServer.users.postAuthor)
            await readerPage.goto(new URL("/publication/analytics", baseURL).href)
            await expect(readerPage).toHaveURL(/\/feed\/publication$/)
            await expect(readerPage.locator("nav a[href='/publication']")).toHaveCount(0)

            await readerPage.goto(new URL("/feed/posts", baseURL).href)
            await expect(readerPage.getByRole("link", { name: "My Profile", exact: true })).toHaveText(contributor.name)
            await expect(readerPage.getByRole("button", { name: "Submit", exact: true })).toHaveCount(0)
            await readerPage.getByRole("link", { name: "Submit", exact: true }).click()
            await expect(readerPage).toHaveURL(/\/editor\/drafts$/)
            await expect(readerPage.getByRole("heading", { name: "Drafts", exact: true })).toBeVisible()
        }
        finally {
            await readerPage.close()
        }

        const anonymousContext = await browser.newContext()
        try {
            const anonymousPage = await anonymousContext.newPage()
            const membershipPrompt = "This post requires a Basic membership."
            await anonymousPage.goto(new URL("/feed/posts", baseURL).toString())
            await anonymousPage.getByRole("button", { name: "New", exact: true }).click()
            const postPreview = anonymousPage.locator(".post.clickable").filter({ hasText: title })
            await expect(postPreview).toBeVisible()
            await expect(postPreview.getByText("Paid", { exact: true })).toBeVisible()
            await expect(postPreview.locator('[title="Membership required"]')).toBeVisible()
            await expect(postPreview.getByRole("img", { name: title, exact: true })).toHaveAttribute("src", previewUrl)
            await expect(postPreview).toContainText(excerpt)
            await expect(postPreview).toContainText(authenticatedSession.user.name)
            await expect(postPreview).not.toContainText(membershipPrompt)
            await expect(postPreview).not.toContainText(privateBody)

            await anonymousPage.goto(new URL("/", baseURL).toString())
            await expect(anonymousPage).toHaveURL(/\/feed\/publication$/)
            await expect(anonymousPage.getByRole("link", { name: "Publication", exact: true })).toHaveClass(/selected/)
            await expect(anonymousPage.getByRole("heading", { name: updatedName, exact: true })).toBeVisible()
            await expect(anonymousPage.locator("section strong").filter({ hasText: "Stories from the workbench" })).toBeVisible()
            const publicationPost = anonymousPage.locator(".post.clickable").filter({ hasText: title })
            await expect(publicationPost).toBeVisible()
            await expect(publicationPost).toContainText(excerpt)
            await expect(publicationPost).toContainText(authenticatedSession.user.name)
            await expect(publicationPost).not.toContainText(privateBody)

            await anonymousPage.goto(new URL("/feed/home?from=bookmark", baseURL).href)
            await expect(anonymousPage).toHaveURL(new URL("/feed/publication?from=bookmark", baseURL).href)

            await anonymousPage.goto(new URL(`/post/${postId.split(":")[1]}`, baseURL).toString())
            const postArticle = anonymousPage.locator("section.post")
            await expect(postArticle).toContainText(excerpt)
            await expect(postArticle).toContainText(membershipPrompt)
            await expect(postArticle).not.toContainText(privateBody)
            const renderedPost = await postArticle.innerText()
            expect(renderedPost.indexOf(excerpt)).toBeLessThan(renderedPost.indexOf(membershipPrompt))

            const homepageSettings = { ...enabledSettings, publications: { ...enabledSettings.publications, home: true } }
            expect((await updateSettings(homepageSettings)).ok()).toBe(true)
            const homepage = new URL("/", baseURL).href
            const homepageResponse = await anonymousPage.goto(homepage)
            expect(homepageResponse?.request().redirectedFrom()).toBeNull()
            await expect(anonymousPage).toHaveURL(homepage)
            const masthead = anonymousPage.getByRole("heading", { name: updatedName, exact: true, level: 1 })
            await expect(masthead).toBeVisible()
            await expect(anonymousPage.locator(".masthead strong")).toHaveText("Stories from the workbench")
            const newsletter = anonymousPage.getByRole("region", { name: promptHeading, exact: true })
            await expect(newsletter).toContainText(promptMessage)
            await expect(newsletter.getByRole("textbox", { name: "Email Address", exact: true })).toBeDisabled()
            await expect(newsletter.getByRole("button", { name: "Subscribe", exact: true })).toBeDisabled()
            const lead = anonymousPage.locator(".post.lead")
            await expect(lead.getByRole("heading", { name: title, exact: true })).toBeVisible()
            await expect(lead.getByRole("img", { name: "Membership required", exact: true })).toBeVisible()
            await expect(lead.getByRole("img", { name: title, exact: true })).toHaveAttribute("src", previewUrl)
            await expect(lead.getByRole("link", { name: authenticatedSession.user.name, exact: true })).toHaveAttribute("href", `/user/${authenticatedSession.user.id.split(":")[1]}`)
            await expect(lead).toContainText(excerpt)
            await expect(lead).not.toContainText(privateBody)
            await expect(anonymousPage.locator(".publication-card").getByRole("heading")).toHaveText([title, ...highlightTitles.slice().reverse(), earlierTitle])
            const latestStories = anonymousPage.getByRole("region", { name: "Latest Stories" })
            await expect(latestStories.getByRole("heading", { name: earlierTitle, exact: true, level: 2 })).toBeVisible()

            const previewImageRoute = (url: URL) => url.pathname === previewUrl
            await anonymousPage.route(previewImageRoute, route => route.fulfill({ status: 404 }))
            const failedPreview = anonymousPage.waitForResponse(response =>
                previewImageRoute(new URL(response.url())) && response.status() === 404,
            )
            await anonymousPage.reload()
            await expect(lead.getByRole("heading", { name: title, exact: true })).toBeVisible()
            await lead.scrollIntoViewIfNeeded()
            await failedPreview
            await expect(lead.locator("img.story-image")).toHaveCount(0)
            await expect(lead.getByRole("img", { name: "Membership required", exact: true })).toBeVisible()
            await expect(lead).toContainText(excerpt)
            await anonymousPage.unroute(previewImageRoute)

            await page.goto("/publication/profile/editor")
            const promptToggle = page.getByRole("checkbox", { name: "Subscriber Prompt", exact: true })
            await expect(promptToggle).toBeChecked()
            await page.locator("label.toggle").filter({ has: promptToggle }).click()
            await expect(promptToggle).not.toBeChecked()
            await saveBranding()

            await page.goto(homepage)
            await expect(page.locator(".post.lead")).toBeVisible()
            await expect(page.locator(".subscriber-prompt")).toHaveCount(0)
            const alertBell = page.locator(".masthead .alert-bell")
            await expect(alertBell).toHaveAccessibleName("Enable Alert")
            await alertBell.click()
            await expect(alertBell).toHaveAccessibleName("Remove Alert")

            await page.goto("/inbox/alerts")
            const removeAlert = page.getByRole("button", { name: `Remove Alert for ${updatedName}`, exact: true })
            await expect(removeAlert).toBeVisible()
            const target = "publication:main"
            const [, refreshedAlerts] = await Promise.all([
                page.waitForResponse(response =>
                    new URL(response.url()).pathname === "/api/profile/alert/remove" && response.request().method() === "POST",
                ).then(response => {
                    expect(response.ok(), "publication alert removal").toBe(true)
                    expect(response.request().postDataJSON()).toEqual({ target })
                }),
                page.waitForResponse(response =>
                    new URL(response.url()).pathname === "/api/profile/alert" && response.request().method() === "GET",
                ),
                removeAlert.click(),
            ])
            expect(refreshedAlerts.ok(), "inbox refresh after alert removal").toBe(true)
            const alerts = await refreshedAlerts.json() as AlertPreview[]
            expect(alerts.map(alert => alert.target.id)).not.toContain(target)
            await expect(removeAlert).toHaveCount(0)

            const classicFeed = anonymousPage.locator(".masthead").getByRole("link", { name: "Feed", exact: true })
            await expect(classicFeed).toHaveAttribute("href", "/feed")
            await classicFeed.click()
            await expect(anonymousPage).toHaveURL(/\/feed\/home$/)
            await expect(anonymousPage.getByRole("button", { name: /^popular$/i })).toBeVisible()
            await anonymousPage.getByRole("link", { name: "Home", exact: true }).and(anonymousPage.locator("a[href='/']")).click()
            await expect(anonymousPage).toHaveURL(homepage)
            await expect(masthead).toBeVisible()
            await expect(anonymousPage.locator(".masthead .alert-bell")).toHaveCount(0)

            const editorialOnly = { ...homepageSettings, publications: { ...homepageSettings.publications, feed: false } }
            expect((await updateSettings(editorialOnly)).ok()).toBe(true)
            expect((await anonymousPage.goto(new URL("/feed/posts", baseURL).href))?.status()).toBe(404)
            await anonymousPage.goto(homepage)
            await expect(masthead).toBeVisible()
            await expect(classicFeed).toHaveCount(0)
            await expect(anonymousPage.locator(".post.lead").getByRole("heading", { name: title, exact: true })).toBeVisible()

            const privateSettings = {
                ...editorialOnly,
                admin: { ...editorialOnly.admin, access: { ...editorialOnly.admin.access, private: true } },
            }
            expect((await updateSettings(privateSettings)).ok()).toBe(true)
            await anonymousPage.goto(homepage)
            await expect(anonymousPage).toHaveURL(url => url.pathname === "/access" && url.searchParams.get("returnTo") === "/")
            expect((await anonymousPage.request.get(apiUrl("/api/publication"))).status()).toBe(401)
        }
        finally {
            await anonymousContext.close()
        }
    }
    finally {
        try {
            if (created) {
                const cleanup = await databaseQuery(authenticatedSession.accessToken, `
                    ${postIds.map(id => `DELETE publicationContent WHERE content = ${id}; DELETE ${id};`).join("\n")}
                    ${previewImageId ? `DELETE ${previewImageId};` : ""}
                    DELETE publicationContent WHERE publication = publication:main;
                    DELETE publication:main;
                    UPDATE ${authenticatedSession.user.id} SET roles = array::difference(roles, ["author"]);
                    UPDATE ${contributor.id} SET roles = array::difference(roles, ["author"]);
                `)
                expect(cleanup.ok(), await cleanup.text()).toBe(true)
            }
        }
        finally {
            if (settingsUpdated) {
                expect((await updateSettings(originalSettings)).ok()).toBe(true)
            }
        }
    }
})
