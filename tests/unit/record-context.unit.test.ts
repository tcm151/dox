import { describe, expect, it } from "vitest"
import { getNotificationContextLabel, getNotificationContextPath } from "../../shared/utils/notifications"
import { getCommentDiscussionPath, getRecordContextPath } from "../../shared/utils/recordContext"

describe("record context navigation", () => {
    it("maps content and profile records to their existing routes", () => {
        expect(getRecordContextPath("post:visible-post")).toBe("/post/visible-post")
        expect(getRecordContextPath("user:member")).toBe("/user/member")
    })

    it("routes notification reports to appeals and comments through the comment redirect", () => {
        expect(getNotificationContextPath("report:resolved")).toBe("/appeal/resolved")
        expect(getNotificationContextPath("comment:reply")).toBe("/comment/reply")
        expect(getRecordContextPath("report:resolved")).toBeUndefined()
    })

    it("opens media-backed image reports and notifications on the image detail page", () => {
        expect(getRecordContextPath("media:reported-image")).toBe("/image/reported-image")
        expect(getNotificationContextPath("media:reported-image")).toBe("/image/reported-image")
        expect(getNotificationContextLabel("media:reported-image")).toBe("Image")
    })

    it.each(["post", "link", "gallery", "recording"])("links to an encoded comment anchor in a %s discussion", table => {
        expect(getCommentDiscussionPath(`${table}:discussion`, "comment:reply")).toBe(`/${table}/discussion#comment%3Areply`)
    })

    it("rejects malformed or unsupported record contexts", () => {
        expect(getRecordContextPath("account:private")).toBeUndefined()
        expect(getRecordContextPath("post:extra:segment")).toBeUndefined()
        expect(getNotificationContextPath("report:")).toBeUndefined()
        expect(getNotificationContextPath("comment:")).toBeUndefined()
        expect(getCommentDiscussionPath("thread:discussion", "comment:reply")).toBeUndefined()
        expect(getCommentDiscussionPath("post:discussion", "thread:reply")).toBeUndefined()
    })
})
