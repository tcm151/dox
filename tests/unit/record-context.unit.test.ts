import { describe, expect, it } from "vitest"
import { getNotificationContextLabel, getNotificationContextPath } from "../../shared/utils/notifications"
import { getRecordPath } from "../../shared/utils/records"

describe("record context navigation", () => {
    it("maps content and profile records to their existing routes", () => {
        expect(getRecordPath("post:visible-post")).toBe("/post/visible-post")
        expect(getRecordPath("user:member")).toBe("/user/member")
    })

    it("routes notification reports to appeals and comments through the comment redirect", () => {
        expect(getNotificationContextPath("report:resolved")).toBe("/appeal/resolved")
        expect(getNotificationContextPath("comment:reply")).toBe("/comment/reply")
        expect(getRecordPath("report:resolved")).toBeUndefined()
    })

    it("opens media-backed image reports and notifications on the image detail page", () => {
        expect(getRecordPath("media:reported-image")).toBe("/image/reported-image")
        expect(getNotificationContextPath("media:reported-image")).toBe("/image/reported-image")
        expect(getNotificationContextLabel("media:reported-image")).toBe("Image")
    })

    it.each(["post", "link", "gallery", "recording"])("links to an encoded comment anchor in a %s discussion", table => {
        expect(getRecordPath(`${table}:discussion`, "comment:reply")).toBe(`/${table}/discussion#comment%3Areply`)
    })

    it("rejects malformed or unsupported record contexts", () => {
        expect(getRecordPath("account:private")).toBeUndefined()
        expect(getRecordPath("post:extra:segment")).toBeUndefined()
        expect(getNotificationContextPath("report:")).toBeUndefined()
        expect(getNotificationContextPath("comment:")).toBeUndefined()
        expect(getRecordPath("thread:discussion", "comment:reply")).toBeUndefined()
        expect(getRecordPath("post:discussion", "thread:reply")).toBeUndefined()
    })
})
