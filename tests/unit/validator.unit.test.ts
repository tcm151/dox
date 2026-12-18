import { describe, expect, it } from "vitest"
import { RequestValidator } from "../../server/utils/repos/RequestValidator"
import { allOf, arrayRule, objectRule, optionalRule, recordIdRule, rules, useValidation, Validator } from "../../shared/utils/Validator"

describe("handles optional values", () => {
    it("skips validation for omitted optional values", () => {
        let called = false

        new Validator("OptionalInput")
            .optional(undefined, () => { called = true })
            .confirm()

        expect(called).toBe(false)
    })

    it("validates provided optional values", () => {
        const validated: string[] = []

        new Validator("OptionalInput")
            .optional("provided", (v, value) => {
                validated.push(value)
                v.string(value, "field")
            })
            .confirm()

        expect(validated).toEqual(["provided"])
    })

    it("does not treat null as an omitted optional value", () => {
        let validated: unknown

        new Validator("OptionalInput")
            .optional(null, (_v, value) => { validated = value })
            .confirm()

        expect(validated).toBeNull()
    })

    it("validates a provided optional rule with its enclosing field path", () => {
        const draft = { title: null, url: "https://", description: "" }
        const validation = new Validator("Draft")
            .object(draft, "body", (v, body) => {
                v.optional(body.title, rules.draft.title, "title")
                v.optional(body.url, rules.draft.url, "url")
                v.optional(body.description, rules.draft.description, "description")
            })

        expect(validation.errorMessage).toBe("body.title: must be a string")
    })

    it("scopes optional callback errors without affecting later fields", () => {
        const validation = new Validator("FeedSearch")
            .object({ type: null }, "query", (v, query) => {
                v.optional(undefined, (v, date) => v.string(date), "from")
                v.optional(query.type, (v, type) => {
                    v.string(type)
                    v.in(type, ["post", "link"])
                }, "type")
                v.string(null, "topic")
            })

        expect(validation.issues).toEqual([
            { path: "query.type", message: "must be a string" },
            { path: "query.type", message: "must be one of: post, link" },
            { path: "query.topic", message: "must be a string" },
        ])
    })
})

describe("validates shared field rules", () => {
    it.each([
        { shape: "missing", body: undefined },
        { shape: "null", body: null },
        { shape: "an array", body: [] },
        { shape: "a scalar", body: "text" },
    ])("rejects a request body that is $shape before running field checks", ({ body }) => {
        expect(() => new RequestValidator("Link", body)).toThrow(expect.objectContaining({
            statusCode: 400,
            statusMessage: "Validation failed for: Link",
            message: "must be an object",
        }))
    })

    it("preserves the request error status, scope, and field messages", () => {
        expect(() => new RequestValidator("Recording")
            .fields({ title: null }, rules.recording, "body")
            .confirm()).toThrow(expect.objectContaining({
            statusCode: 400,
            statusMessage: "Validation failed for: Recording",
            message: "body.title: must be a string. body.description: must be a string",
        }))
    })

    it("checks an object before running its callback and retains the enclosing path", () => {
        const validation = new Validator("Items")
            .array([null, { title: null }], "items", (v, item) => {
                v.object(item, (v, value) => {
                    v.match(value.title, rules.post.title, "title")
                })
            })

        expect(validation.issues).toEqual([
            { path: "items[0]", message: "must be an object" },
            { path: "items[1].title", message: "must be a string" },
        ])
    })

    it("validates the object shape before matching the listed fields", () => {
        const validate = (body: unknown) => new Validator("Recording")
            .fields(body, rules.recording)
            .errorMessage

        expect(validate(null)).toBe("must be an object")
        expect(validate([])).toBe("must be an object")
        expect(validate({ title: "Test", description: "", extra: true })).toBe("")
        expect(validate(Object.create({ title: "Test", description: "" })))
            .toBe("title: must be a string. description: must be a string")
    })

    it("shares the appearance color constraint and preserves field errors", () => {
        const html = rules.settings.appearanceColor.html
        const pattern = new RegExp(html.pattern)
        expect(html.maxlength).toBe(7)
        expect(pattern.test("#aB123f")).toBe(true)
        expect(pattern.test("#abc")).toBe(false)
        expect(useValidation().check(rules.settings.appearanceColor, "#aB123f")).toBe(true)
        expect(new Validator("AppSettings")
            .fields({ primary: "#abc", dark: "#123456" }, {
                primary: rules.settings.appearanceColor,
                dark: rules.settings.appearanceColor,
            }, "appearance.colors").errorMessage)
            .toBe("appearance.colors.primary: must match the required pattern")
    })

    it("uses the search field's native maximum to validate optional raw user queries", () => {
        const exact = "x".repeat(32)
        const validate = (user: unknown) => new Validator("FeedSearch")
            .optional(user, rules.feed.searchUser, "user")
            .errorMessage

        expect(rules.feed.searchUser.html).toEqual({ maxlength: 32 })
        expect(validate(undefined)).toBe("")
        expect(validate(exact)).toBe("")
        expect(validate(` ${exact}`)).toBe("user: must be no more than 32 characters")
        expect(validate([exact])).toBe("user: must be a string")
    })

    it("reports validity and accumulated errors without throwing", () => {
        const valid = new Validator("Input")
            .string("value", "name")
        expect(valid.isValid()).toBe(true)
        expect(valid.errorMessage).toBe("")

        const invalid = new Validator("Input")
            .string(42, "name")
            .integer(1.5, "count")
        expect(invalid.isValid()).toBe(false)
        expect(invalid.errorMessage).toBe("name: must be a string. count: must be a safe integer")
        expect(() => invalid.confirm()).toThrow(invalid.errorMessage)
    })

    it("accumulates cross-field failures with other scoped field errors", () => {
        const validate = (from: string, to: string) => new Validator("Range")
            .object({ from, to, label: null }, "range", (v, range) => {
                v.require(range.from <= range.to, "must be on or before 'to'", "from")
                v.string(range.label, "label")
            })
            .issues

        expect(validate("2026-03-02", "2026-03-01")).toEqual([
            { path: "range.from", message: "must be on or before 'to'" },
            { path: "range.label", message: "must be a string" },
        ])
        expect(validate("2026-03-01", "2026-03-01")).toEqual([
            { path: "range.label", message: "must be a string" },
        ])
    })

    it("validates string length bounds", () => {
        new Validator("StringInput")
            .string("title", "title", { minLength: 4, maxLength: 5 })
            .confirm()

        expect(() => new Validator("StringInput")
            .string("x", "title", { minLength: 4 })
            .confirm()).toThrow()
    })

    it.each([
        { boundary: "padded minimum", title: " Four ", error: "" },
        { boundary: "exact maximum", title: "x".repeat(128), error: "" },
        { boundary: "below trimmed minimum", title: " Bad ", error: "title: must be at least 4 characters after trimming" },
        { boundary: "above raw maximum", title: ` ${"x".repeat(128)}`, error: "title: must be no more than 128 characters" },
        { boundary: "non-string input", title: null, error: "title: must be a string" },
    ])("shares the recording title rule for $boundary", ({ title, error }) => {
        expect(useValidation().check(rules.recording.title, title)).toBe(error === "")
        expect(new Validator("Recording").match(title, rules.recording.title, "title").errorMessage).toBe(error)
    })

    it("exposes the native maximum without exposing the trimmed minimum as minlength", () => {
        expect(rules.recording.title.html).toEqual({ maxlength: 128 })
    })

    it("returns all labeled form warnings in field order and skips valid fields", () => {
        const valid = useValidation()
        const warnings = (title: string, description: string) => valid.messages([
            { rule: rules.recording.title, value: title, label: "Title" },
            { rule: rules.recording.description, value: description, label: "Description" },
        ])

        expect(warnings(" Bad ", "x".repeat(257))).toEqual([
            "Title must be at least 4 characters after trimming.",
            "Description must be no more than 256 characters.",
        ])
        expect(warnings(" Four ", "x".repeat(257))).toEqual(["Description must be no more than 256 characters."])
        expect(warnings(" Four ", "")).toEqual([])
    })

    it("uses the image editor's description limit for optional upload metadata", () => {
        const atLimit = "x".repeat(rules.image.description.maxLength - 2) + "\u{1F3A8}"
        const validate = (description?: string) => new Validator("Image")
            .optional(description, rules.image.description, "description")
            .errorMessage

        expect(validate()).toBe("")
        expect(validate(atLimit)).toBe("")
        expect(validate(`${atLimit}x`)).toBe("description: must be no more than 256 characters")
    })

    it("uses the Hot hours input bounds for both form and request validation", () => {
        const valid = useValidation()

        expect(rules.settings.hotHours.html).toEqual({ min: 1, max: 720, step: 1 })
        for (const [hours, expected] of [[1, true], [720, true], [721, false], [0, false], [1.5, false], ["24", false]] as const) {
            expect(valid.check(rules.settings.hotHours, hours)).toBe(expected)
            expect(new Validator("AppSettings").match(hours, rules.settings.hotHours, "window").isValid()).toBe(expected)
        }
    })

    it("allows omitted fields in strict maps and reports unknown keys before value errors", () => {
        const validate = (hot: unknown) => new RequestValidator("AppSettings")
            .object({ hot }, "feeds", (v, feeds) => {
                v.fields(feeds.hot, {
                    recency: rules.settings.hotHours,
                    window: optionalRule(rules.settings.hotHours),
                }, "hot", { strict: true })
            })

        expect(validate({ recency: 24 }).issues).toEqual([])
        expect(validate({ window: 12 }).errorMessage).toBe("feeds.hot.recency: must be a safe integer between 1 and 720")
        expect(() => validate({ window: null, extra: true, recency: 0 }).confirm()).toThrow(expect.objectContaining({
            statusCode: 400,
            statusMessage: "Validation failed for: AppSettings",
            message: "feeds.hot.extra: is not an allowed field. feeds.hot.recency: must be a safe integer between 1 and 720. feeds.hot.window: must be a safe integer between 1 and 720",
        }))
    })

    it("composes nested object rules with optional fields and array indexes", () => {
        const validate = (body: unknown) => new Validator("Settings").fields(body, {
            folders: optionalRule(arrayRule(objectRule({
                name: rules.string,
                defaults: objectRule({ visibility: rules.content.tagAction }, { strict: true }),
            }))),
        }).issues

        expect(validate({})).toEqual([])
        expect(validate({ folders: [{ name: "Public", defaults: { visibility: "show" }, extra: true }] })).toEqual([])
        expect(validate({ folders: [
            { name: null, defaults: { visibility: "invalid", extra: true } },
            { name: "Private", defaults: [] },
        ] })).toEqual([
            { path: "folders[0].name", message: "must be a string" },
            { path: "folders[0].defaults.extra", message: "is not an allowed field" },
            { path: "folders[0].defaults.visibility", message: "must be one of: show, mask, filter" },
            { path: "folders[1].defaults", message: "must be an object" },
        ])
    })

    it("reports invalid slow-mode intervals by index", () => {
        const validateIntervals = (intervals: unknown) => new Validator("AppSettings")
            .object({ intervals }, "moderation", (v, moderation) => {
                v.array(moderation.intervals, "slowModes", rules.settings.slowModeInterval)
            })
            .errorMessage
        expect(useValidation().check(rules.settings.slowModeInterval, 721)).toBe(true)
        expect(useValidation().check(rules.settings.slowModeInterval, Number.MAX_SAFE_INTEGER + 1)).toBe(false)
        expect(validateIntervals([1, 721])).toBe("")
        expect(validateIntervals([1, 0])).toBe("moderation.slowModes[1]: must be a safe integer of at least 1")
    })

    it("rejects content types outside the saved-feed builder choices", () => {
        const validate = (types: unknown) => new Validator("Feed")
            .object({ types }, "body", (v, body) => {
                v.array(body.types, "types", rules.feed.contentType)
            })
            .errorMessage

        expect(validate(rules.feed.contentType.values)).toBe("")
        expect(validate(["gallery", "video"])).toBe("body.types[1]: must be one of: post, link, thread, gallery")
    })

    it("enforces the same link URL protocol and length in forms and requests", () => {
        const valid = useValidation()
        const prefix = "https://example.com/"
        const exact = prefix.padEnd(2048, "x")

        expect(valid.check(rules.link.url, "ftp://example.com")).toBe(false)
        expect(new Validator("Link").match("ftp://example.com", rules.link.url, "url").isValid()).toBe(false)
        expect(valid.check(rules.link.url, "http://example.com")).toBe(true)
        expect(new Validator("Link").match("http://example.com", rules.link.url, "url").isValid()).toBe(true)
        expect(valid.check(rules.link.url, exact)).toBe(true)
        expect(new Validator("Link").match(exact, rules.link.url, "url").isValid()).toBe(true)
        expect(valid.check(rules.link.url, `${exact}x`)).toBe(false)
        expect(new Validator("Link").match(`${exact}x`, rules.link.url, "url").errorMessage)
            .toBe("url: must be a valid HTTP or HTTPS URL no longer than 2048 characters")
    })

    it.each([
        { boundary: "minimum valid length", title: "Four", valid: true },
        { boundary: "minimum raw length with whitespace", title: " a  ", valid: true },
        { boundary: "maximum valid length", title: "L".repeat(128), valid: true },
        { boundary: "below minimum length", title: "abc", valid: false },
        { boundary: "above maximum length", title: "L".repeat(129), valid: false },
    ])("enforces the post title $boundary", ({ title, valid }) => {
        expect(useValidation().check(rules.post.title, title)).toBe(valid)

        const validateTitle = () => new Validator("PostInput")
            .match(title, rules.post.title)
            .confirm()
        if (valid) expect(validateTitle).not.toThrow()
        else expect(validateTitle).toThrow()
    })

    it("accepts an empty invitation expiry or a duration of at most 64 characters", () => {
        const validate = (expiry: unknown) => new Validator("AppSettings")
            .match(expiry, rules.registration.inviteExpiry, "inviteExpiry").errorMessage
        const error = "inviteExpiry: must be empty or a valid SurrealDB duration such as 30d"

        expect(validate("")).toBe("")
        expect(validate("1d".repeat(32))).toBe("")
        expect(validate(`${"1d".repeat(31)}12h`)).toBe(error)
        expect(validate("30")).toBe(error)
        expect(validate(null)).toBe(error)
    })

    it("shares username validation between UI rules and Validator", () => {
        const valid = useValidation()

        expect(valid.check(rules.user.name, "abc")).toBe(true)
        expect(valid.check(rules.user.name, "x".repeat(32))).toBe(true)
        expect(valid.check(rules.user.name, "ab")).toBe(false)
        expect(valid.check(rules.user.name, "x".repeat(33))).toBe(false)
        expect(valid.check(rules.user.name, "invalid name")).toBe(false)

        new Validator("User")
            .match("abc", rules.user.name, "name")
            .match("x".repeat(32), rules.user.name, "name")
            .confirm()

        expect(() => new Validator("User")
            .match("ab", rules.user.name, "name")
            .confirm()).toThrow("name: Invalid user.name")
        expect(() => new Validator("User")
            .match(42, rules.user.name, "name")
            .confirm()).toThrow("name: Invalid user.name")
    })

    it("shares email, password, description, topic, and record ID rules with Validator", () => {
        const validation = useValidation()

        expect(validation.check(rules.user.email, "name@example.com")).toBe(true)
        expect(validation.check(rules.user.email, "name @example.com")).toBe(false)
        expect(validation.check(rules.user.email, null)).toBe(false)

        expect(validation.check(rules.user.password, "x".repeat(8))).toBe(true)
        expect(validation.check(rules.user.password, "x".repeat(64))).toBe(true)
        expect(validation.check(rules.user.password, "x".repeat(7))).toBe(false)
        expect(validation.check(rules.user.password, "x".repeat(65))).toBe(false)
        expect(validation.check(rules.user.password, "pass word")).toBe(false)

        expect(validation.check(rules.user.description, "")).toBe(true)
        expect(validation.check(rules.user.description, " ".repeat(256))).toBe(true)
        expect(validation.check(rules.user.description, "x".repeat(257))).toBe(false)

        expect(validation.check(rules.topic.name, "abc")).toBe(true)
        expect(validation.check(rules.topic.name, "x".repeat(32))).toBe(true)
        expect(validation.check(rules.topic.name, "ab")).toBe(false)
        expect(validation.check(rules.topic.name, "x".repeat(33))).toBe(false)
        expect(validation.check(rules.topic.name, "1bc")).toBe(false)
        expect(validation.check(rules.topic.name, "topic:abc")).toBe(false)

        expect(validation.check(rules.record.id, "topic:abc")).toBe(true)
        expect(validation.check(rules.record.id, "abc")).toBe(false)
        expect(validation.check(rules.record.id, "post:invalid id")).toBe(false)

        new Validator("Account")
            .match("name@example.com", rules.user.email, "email")
            .match("x".repeat(8), rules.user.password, "password")
            .match("x".repeat(64), rules.user.password, "password")
            .match(" ".repeat(256), rules.user.description, "description")
            .match("abc", rules.topic.name, "topic")
            .match("post:example-id", rules.record.id, "id")
            .confirm()

        expect(() => new Validator("Account")
            .match("name @example.com", rules.user.email, "email")
            .confirm()).toThrow("email: Invalid user.email")
        expect(() => new Validator("Account")
            .match("pass word", rules.user.password, "password")
            .confirm()).toThrow("password: Invalid user.password")
        expect(() => new Validator("Account")
            .match("x".repeat(257), rules.user.description, "description")
            .confirm()).toThrow("description: must be no more than 256 characters")
        expect(() => new Validator("Topic")
            .match("1bc", rules.topic.name, "topic")
            .confirm()).toThrow("topic: Invalid topic.id")
        expect(() => new Validator("Record")
            .match("post:invalid id", rules.record.id, "id")
            .confirm()).toThrow("id: Invalid record.id")
    })

    it("validates record IDs and optional table constraints", () => {
        new Validator("Record")
            .recordId("post:example-id")
            .recordId("product:example-id", "product", "product")
            .confirm()

        expect(() => new Validator("Record")
            .recordId("checkout:example-id", "product", "product")
            .confirm()).toThrow("product: must be a product record ID")
        expect(() => new Validator("Record")
            .recordId("product:invalid id", "product", "product")
            .confirm()).toThrow("product: must be a product record ID")
        expect(() => new Validator("Record")
            .recordId(42, "product", "product")
            .confirm()).toThrow("product: must be a product record ID")
    })

    it("includes the scoped path when a record ID fails inside an array", () => {
        expect(() => new Validator("Products")
            .array(["bad id"], "items", (v, productId) => {
                v.recordId(productId, "product", "product")
            })
            .confirm()).toThrow("items[0].product: must be a product record ID")
    })

    it("composes table-specific record ID rules with arrays and optional fields", () => {
        const validate = (input: { topics: unknown, quote?: unknown }) => new Validator("Draft")
            .object(input, "body", (v, body) => {
                v.optional(body.quote, recordIdRule("thread"), "quote")
                v.array(body.topics, "topics", recordIdRule("topic"))
            })
            .issues

        expect(validate({ topics: ["topic:general"] })).toEqual([])
        expect(validate({ topics: ["topic:general", "user:someone", "topic:invalid id"], quote: null })).toEqual([
            { path: "body.quote", message: "must be a thread record ID" },
            { path: "body.topics[1]", message: "must be a topic record ID" },
            { path: "body.topics[2]", message: "must be a topic record ID" },
        ])
    })
})

describe("validates collections and specialized values", () => {
    it("runs every composed rule at the item path in order", () => {
        const rule = arrayRule(allOf(rules.string, rules.content.tag))
        const validate = (input: { tags?: unknown }) => new Validator("Content")
            .object(input, "body", (v, body) => {
                v.optional(body.tags, rule, "tags")
            })
            .issues

        expect(validate({})).toEqual([])
        expect(validate({ tags: ["nsfw", "spoiler"] })).toEqual([])
        expect(validate({ tags: [1, "invalid"] })).toEqual([
            { path: "body.tags[0]", message: "must be a string" },
            { path: "body.tags[0]", message: "must be one of: nsfw, spoiler" },
            { path: "body.tags[1]", message: "must be one of: nsfw, spoiler" },
        ])
    })

    it("checks optional string fields and array items without requiring nonempty text", () => {
        const validate = (input: { labels: unknown, description?: unknown }) => new Validator("Metadata")
            .object(input, "body", (v, body) => {
                v.array(body.labels, "labels", rules.string)
                v.optional(body.description, rules.string, "description")
            })
            .issues

        expect(validate({ labels: ["", " "] })).toEqual([])
        expect(validate({ labels: [], description: "" })).toEqual([])
        expect(validate({ labels: ["valid", 1], description: null })).toEqual([
            { path: "body.labels[1]", message: "must be a string" },
            { path: "body.description", message: "must be a string" },
        ])
    })

    it("validates draft collections directly without treating null as omitted", () => {
        const validate = (input: { tags?: unknown, images?: unknown }) => new Validator("Draft")
            .object(input, "body", (v, body) => {
                v.optional(body.tags, rules.content.tags, "tags")
                v.optional(body.images, rules.draft.images, "images")
            })
            .issues

        expect(validate({ images: [] })).toEqual([])
        expect(validate({ tags: ["spoiler", "invalid"], images: ["media:one", "user:two", null] })).toEqual([
            { path: "body.tags[1]", message: "must be one of: nsfw, spoiler" },
            { path: "body.images[1]", message: "must be a media record ID" },
            { path: "body.images[2]", message: "must be a media record ID" },
        ])
        expect(validate({ images: null })).toEqual([{ path: "body.images", message: "must be an array" }])
    })

    it("uses the first issue for form feedback and preserves all indexed request issues", () => {
        const rule = optionalRule(arrayRule(arrayRule(rules.content.tag, { maxLength: 1 })))
        const groups = [["invalid", "nsfw"]]
        const validate = (input: unknown) => new Validator("GroupedTags")
            .fields(input, { groups: rule })
        const valid = useValidation()

        expect(valid.check(rule, undefined)).toBe(true)
        expect(valid.check(rule, groups)).toBe(false)
        expect(valid.messages([{ rule, value: groups, label: "Tag group" }]))
            .toEqual(["Tag group must have a length no greater than 1."])

        expect(validate({}).issues).toEqual([])
        expect(validate({ groups: null }).errorMessage).toBe("groups: must be an array")
        expect(validate({ groups }).issues).toEqual([
            { path: "groups[0]", message: "must have a length no greater than 1" },
            { path: "groups[0][0]", message: "must be one of: nsfw, spoiler" },
        ])
    })

    it("validates allowed values", () => {
        new Validator("EnumInput")
            .in("mask", "visibility", ["show", "mask", "filter"])
            .confirm()

        expect(() => new Validator("EnumInput")
            .in("invalid", "visibility", ["show", "mask", "filter"])
            .confirm()).toThrow()
    })

    it("validates array length bounds", () => {
        new Validator("ArrayInput")
            .array(["topic:general"], "topics", undefined, { minLength: 1 })
            .confirm()

        expect(() => new Validator("ArrayInput")
            .array([], "topics", undefined, { minLength: 1 })
            .confirm()).toThrow()
    })

    it("rejects empty arrays in a validation chain", () => {
        new Validator("ArrayInput")
            .array(["topic:general"], "topics")
            .notEmpty(["topic:general"], "topics")
            .confirm()

        expect(() => new Validator("ArrayInput")
            .array([], "topics")
            .notEmpty([], "topics")
            .confirm()).toThrow()
    })

    it("validates URL protocols and length", () => {
        new Validator("UrlInput")
            .url("https://example.com", "url", { protocols: ["http:", "https:"], maxLength: 32 })
            .confirm()

        expect(() => new Validator("UrlInput")
            .url("ftp://example.com", "url", { protocols: ["http:", "https:"], maxLength: 32 })
            .confirm()).toThrow()
    })

    it("validates custom regular expressions", () => {
        new Validator("PatternInput")
            .regex("Valid title", /^[A-Z][a-z ]+$/, "title")
            .confirm()

        expect(() => new Validator("PatternInput")
            .regex("invalid title", /^[A-Z][a-z ]+$/, "title")
            .confirm()).toThrow("title: must match the required pattern")

        expect(() => new Validator("PatternInput")
            .regex(42, /.*/, "title")
            .confirm()).toThrow("title: must match the required pattern")
    })

    it("validates array item types and patterns with scoped paths", () => {
        new Validator("PatternInput")
            .array(["topic:general", "topic:links"], "topics", (v, topic) => {
                v.string(topic)
                v.regex(topic, /^topic:[\w-]+$/g)
            })
            .confirm()

        expect(() => new Validator("PatternInput")
            .array(["topic:invalid id"], "topics", (v, topic) => {
                v.string(topic)
                v.regex(topic, /^topic:[\w-]+$/)
            })
            .confirm()).toThrow("topics[0]: must match the required pattern")
    })

    it("composes an allowed-value rule with array bounds and indexed field paths", () => {
        new Validator("TagInput")
            .array(["nsfw", "spoiler"], "tags", rules.content.tag)
            .confirm()

        const validation = new Validator("TagInput")
            .object({ tags: ["nsfw", null, "unsupported"] }, "body", (v, body) => {
                v.array(body.tags, "tags", rules.content.tag, { maxLength: 2 })
            })
            .match("invalid", rules.content.tagAction, "visibility")
        expect(validation.issues).toEqual([
            { path: "body.tags", message: "must have a length no greater than 2" },
            { path: "body.tags[1]", message: "must be one of: nsfw, spoiler" },
            { path: "body.tags[2]", message: "must be one of: nsfw, spoiler" },
            { path: "visibility", message: "must be one of: show, mask, filter" },
        ])
        expect(validation.errorMessage).toBe(
            "body.tags: must have a length no greater than 2. body.tags[1]: must be one of: nsfw, spoiler. body.tags[2]: must be one of: nsfw, spoiler. visibility: must be one of: show, mask, filter",
        )
    })
})
