import { describe, expect, it, vi } from "vitest"
import { useValidation } from "../../app/utils/validation"
import { RequestValidator } from "../../server/utils/repos/RequestValidator"
import { allOf, arrayRule, objectFieldsRule, objectRule, optionalRule, recordIdRule, rules, textRule, Validator } from "../../shared/utils/Validator"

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
    it("checks an object before running its callback and retains the enclosing path", () => {
        const items = [null, { title: null }]
        const validation = new Validator("Items")
            .array(items, "items")
            .each(items, "items", (v, item) => {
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
            .fields(body, {
                title: rules.recording.title,
                description: rules.recording.description,
            })
            .errorMessage

        expect(validate(null)).toBe("must be an object")
        expect(validate([])).toBe("must be an object")
        expect(validate({ title: "Test", description: "" })).toBe("")
        expect(validate({ title: "Test", description: "", extra: true })).toBe("extra: is not an allowed field")
        expect(validate(Object.create({ title: "Test", description: "" })))
            .toBe("title: must be a string. description: must be a string")
    })

    it("checks listed fields when the field map explicitly allows unknown fields", () => {
        const validate = (body: unknown) => new Validator("Recording")
            .fields(body, {
                title: rules.recording.title,
                description: rules.recording.description,
            }, { allowUnknown: true })
            .errorMessage

        expect(validate({ title: "Test", description: "", extra: true })).toBe("")
        expect(validate({ title: null, description: "", extra: true })).toBe("title: must be a string")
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

    it("checks trimmed minima and submitted maxima without exposing a native minlength", () => {
        const rule = textRule({ minLength: 2, maxLength: 4 })
        const validate = (text: string) => new Validator("Text").match(text, rule, "text").errorMessage

        expect(validate(" ab ")).toBe("")
        expect(validate(" a ")).toBe("text: must be at least 2 characters after trimming")
        expect(validate(" ab  ")).toBe("text: must be no more than 4 characters")
        expect(rule.html).toEqual({ maxlength: 4 })
    })

    it("reports labeled form warnings in field order and skips valid fields", ({ onTestFinished }) => {
        const addWarning = vi.fn<(message: string) => void>()
        vi.stubGlobal("useHints", () => ({ addWarning }))
        onTestFinished(() => { vi.unstubAllGlobals() })
        const validate = (title: string, description: string) => useValidation()
            .match(title, rules.recording.title, "Title")
            .match(description, rules.recording.description, "Description")

        const invalid = validate(" Bad ", "x".repeat(257))
        expect(addWarning).not.toHaveBeenCalled()
        expect(invalid.report()).toBe(false)
        expect(addWarning.mock.calls).toEqual([
            ["Title must be at least 4 characters after trimming."],
            ["Description must be no more than 256 characters."],
        ])

        addWarning.mockClear()
        expect(validate(" Four ", "x".repeat(257)).report()).toBe(false)
        expect(addWarning.mock.calls).toEqual([["Description must be no more than 256 characters."]])

        addWarning.mockClear()
        expect(validate(" Four ", "").report()).toBe(true)
        expect(addWarning).not.toHaveBeenCalled()
    })

    it("allows omitted fields in strict maps and reports unknown keys before value errors", () => {
        const validate = (hot: unknown) => new RequestValidator("AppSettings")
            .object({ hot }, "feeds", (v, feeds) => {
                v.fields(feeds.hot, {
                    recency: rules.settings.hotHours,
                    window: optionalRule(rules.settings.hotHours),
                }, { scope: "hot" })
            })

        expect(validate({ recency: 24 }).issues).toEqual([])
        expect(validate({ window: 12 }).errorMessage).toBe("feeds.hot.recency: must be a safe integer between 1 and 720")
        expect(() => validate({ window: null, extra: true, recency: 0 }).confirm()).toThrow(expect.objectContaining({
            statusCode: 400,
            statusMessage: "Validation failed for: AppSettings",
            message: "feeds.hot.extra: is not an allowed field. feeds.hot.recency: must be a safe integer between 1 and 720. feeds.hot.window: must be a safe integer between 1 and 720",
        }))
    })

    it("allows only named extra keys in strict field maps", () => {
        const validate = (body: unknown) => new Validator("Settings").fields(body, {
            enabled: rules.boolean,
        }, { allowKeys: ["id"] }).issues

        expect(validate({ enabled: false })).toEqual([])
        expect(validate({ id: null, enabled: true })).toEqual([])
        expect(validate({ id: null, enabled: "true", extra: true })).toEqual([
            { path: "extra", message: "is not an allowed field" },
            { path: "enabled", message: "must be a boolean" },
        ])
    })

    it("rejects extra keys in an object rule but allows them in an object fields rule", () => {
        const validate = (body: unknown) => new Validator("Settings").fields(body, {
            folders: optionalRule(arrayRule(objectFieldsRule({
                name: rules.string,
                defaults: objectRule({
                    visibility: rules.content.tagAction,
                    enabled: rules.boolean,
                }),
            }))),
        }).issues

        expect(validate({})).toEqual([])
        expect(validate({ folders: [{ name: "Public", defaults: { visibility: "show", enabled: false }, extra: true }] })).toEqual([])
        expect(validate({ folders: [
            { name: null, defaults: { visibility: "invalid", enabled: "false", extra: true } },
            { name: "Private", defaults: [] },
        ] })).toEqual([
            { path: "folders[0].name", message: "must be a string" },
            { path: "folders[0].defaults.extra", message: "is not an allowed field" },
            { path: "folders[0].defaults.visibility", message: "must be one of: show, mask, filter" },
            { path: "folders[0].defaults.enabled", message: "must be a boolean" },
            { path: "folders[1].defaults", message: "must be an object" },
        ])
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

    it("counts multipart image description line breaks the same as the textarea", () => {
        const validate = (description: string) => new Validator("Image")
            .match(description, rules.image.description, "description").errorMessage
        const text = "\u{1F642}".repeat(127)

        for (const newline of ["\n", "\r\n", "\r"]) {
            expect(validate(`${text}${newline}x`)).toBe("")
            expect(validate(`${text}${newline}xy`)).toBe("description: must be no more than 256 characters")
        }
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
        const items = ["bad id"]
        expect(() => new Validator("Products")
            .array(items, "items")
            .each(items, "items", (v, productId) => {
                v.recordId(productId, "product", "product")
            })
            .confirm()).toThrow("items[0].product: must be a product record ID")
    })

    it("accepts record IDs from any table in the allowlist", () => {
        const tables = ["post", "thread", "gallery", "link"] as const
        const validate = (item: unknown) => new Validator("TopicPin").recordId(item, "item", tables).issues

        expect(validate("post:example")).toEqual([])
        expect(validate("link:other")).toEqual([])
        expect(validate("topic:general")).toEqual([
            { path: "item", message: "must be a post, thread, gallery, or link record ID" },
        ])

        const items = ["thread:example", "gallery:invalid id", null]
        expect(new Validator("Pins")
            .array(items, "items")
            .each(items, "items", recordIdRule(tables))
            .issues).toEqual([
            { path: "items[1]", message: "must be a post, thread, gallery, or link record ID" },
            { path: "items[2]", message: "must be a post, thread, gallery, or link record ID" },
        ])
    })

    it("composes table-specific record ID rules with arrays and optional fields", () => {
        const validate = (input: { topics: unknown, quote?: unknown }) => new Validator("Draft")
            .object(input, (v, body) => {
                v.optional(body.quote, recordIdRule("thread"), "quote")
                v.array(body.topics, "topics")
                v.each(body.topics, "topics", recordIdRule("topic"))
            })
            .issues

        expect(validate({ topics: ["topic:general"] })).toEqual([])
        expect(validate({ topics: ["topic:general", "user:someone", "topic:invalid id"], quote: null })).toEqual([
            { path: "quote", message: "must be a thread record ID" },
            { path: "topics[1]", message: "must be a topic record ID" },
            { path: "topics[2]", message: "must be a topic record ID" },
        ])
    })
})

describe("validates collections and specialized values", () => {
    it("runs every composed rule at the item path in order", () => {
        const rule = arrayRule(allOf(rules.string, rules.content.tag))
        const validate = (input: { tags?: unknown }) => new Validator("Content")
            .object(input, (v, body) => {
                v.optional(body.tags, rule, "tags")
            })
            .issues

        expect(validate({})).toEqual([])
        expect(validate({ tags: ["nsfw", "spoiler"] })).toEqual([])
        expect(validate({ tags: [1, "invalid"] })).toEqual([
            { path: "tags[0]", message: "must be a string" },
            { path: "tags[0]", message: "must be one of: nsfw, spoiler" },
            { path: "tags[1]", message: "must be one of: nsfw, spoiler" },
        ])
    })

    it("uses the first issue for form feedback and preserves all indexed request issues", ({ onTestFinished }) => {
        const rule = optionalRule(arrayRule(arrayRule(rules.content.tag, { maxLength: 1 })))
        const groups = [["invalid", "nsfw"]]
        const validate = (input: unknown) => new Validator("GroupedTags")
            .fields(input, {
                groups: rule,
            })
        const addWarning = vi.fn<(message: string) => void>()
        vi.stubGlobal("useHints", () => ({ addWarning }))
        onTestFinished(() => { vi.unstubAllGlobals() })
        const valid = useValidation()

        expect(valid.check(rule, undefined)).toBe(true)
        expect(valid.check(rule, groups)).toBe(false)
        expect(valid.match(groups, rule, "Tag group").report()).toBe(false)
        expect(addWarning.mock.calls).toEqual([["Tag group must have a length no greater than 1."]])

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
            .array(["topic:general"], "topics", { minLength: 1 })
            .confirm()

        expect(() => new Validator("ArrayInput")
            .array([], "topics", { minLength: 1 })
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
        const topics = ["topic:general", "topic:links"]
        new Validator("PatternInput")
            .array(topics, "topics")
            .each(topics, "topics", (v, topic) => {
                v.string(topic)
                v.regex(topic, /^topic:[\w-]+$/g)
            })
            .confirm()

        const invalidTopics = ["topic:invalid id"]
        expect(() => new Validator("PatternInput")
            .array(invalidTopics, "topics")
            .each(invalidTopics, "topics", (v, topic) => {
                v.string(topic)
                v.regex(topic, /^topic:[\w-]+$/)
            })
            .confirm()).toThrow("topics[0]: must match the required pattern")
    })

    it("reports a non-array only once without calling the item validator", () => {
        const tags = "nsfw"
        const checkTag = vi.fn()
        const validation = new Validator("TagInput")
            .array(tags, "tags", { minLength: 1 })
            .each(tags, "tags", checkTag)

        expect(checkTag).not.toHaveBeenCalled()
        expect(validation.issues).toEqual([{ path: "tags", message: "must be an array" }])
    })

    it("reports array bounds before indexed item errors without leaking the scope", () => {
        const tags = ["nsfw", "spoiler"]
        new Validator("TagInput")
            .array(tags, "tags", { maxLength: 2 })
            .each(tags, "tags", rules.content.tag)
            .confirm()

        const validation = new Validator("TagInput")
            .object({ tags: ["nsfw", null, "unsupported"] }, "content", (v, body) => {
                v.array(body.tags, "tags", { maxLength: 2 })
                v.each(body.tags, "tags", rules.content.tag)
            })
            .match("invalid", rules.content.tagAction, "visibility")
        expect(validation.issues).toEqual([
            { path: "content.tags", message: "must have a length no greater than 2" },
            { path: "content.tags[1]", message: "must be one of: nsfw, spoiler" },
            { path: "content.tags[2]", message: "must be one of: nsfw, spoiler" },
            { path: "visibility", message: "must be one of: show, mask, filter" },
        ])
        expect(validation.errorMessage).toBe(
            "content.tags: must have a length no greater than 2. content.tags[1]: must be one of: nsfw, spoiler. content.tags[2]: must be one of: nsfw, spoiler. visibility: must be one of: show, mask, filter",
        )
    })
})
