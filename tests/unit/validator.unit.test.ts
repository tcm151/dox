import { afterAll, describe, expect, it, vi } from "vitest"
import { Validator } from "../../shared/utils/Validator"
import { useValidation } from "../../shared/utils/validation"

vi.stubGlobal("createError", ({ message }: { message: string }) => new Error(message))
afterAll(() => vi.unstubAllGlobals())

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
})

describe("validates shared field rules", () => {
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

    it("validates string length bounds", () => {
        new Validator("StringInput")
            .string("title", "title", { minLength: 4, maxLength: 5 })
            .confirm()

        expect(() => new Validator("StringInput")
            .string("x", "title", { minLength: 4 })
            .confirm()).toThrow()
    })

    it.each([
        { boundary: "minimum valid length", title: "Four", valid: true },
        { boundary: "maximum valid length", title: "L".repeat(128), valid: true },
        { boundary: "below minimum length", title: "abc", valid: false },
        { boundary: "above maximum length", title: "L".repeat(129), valid: false },
    ])("enforces the post title $boundary", ({ title, valid }) => {
        expect(useValidation().post.title(title)).toBe(valid)

        const validateTitle = () => new Validator("PostInput")
            .match(title, "post.title")
            .confirm()
        if (valid) expect(validateTitle).not.toThrow()
        else expect(validateTitle).toThrow()
    })

    it("shares username validation between UI rules and Validator", () => {
        const validName = useValidation().user.name

        expect(validName("abc")).toBe(true)
        expect(validName("x".repeat(32))).toBe(true)
        expect(validName("ab")).toBe(false)
        expect(validName("x".repeat(33))).toBe(false)
        expect(validName("invalid name")).toBe(false)

        new Validator("User")
            .match("abc", "user.name", "name")
            .match("x".repeat(32), "user.name", "name")
            .confirm()

        expect(() => new Validator("User")
            .match("ab", "user.name", "name")
            .confirm()).toThrow("name: Invalid user.name")
        expect(() => new Validator("User")
            .match(42, "user.name", "name")
            .confirm()).toThrow("name: Invalid user.name")
    })

    it("shares email, password, description, topic, and record ID rules with Validator", () => {
        const validation = useValidation()

        expect(validation.user.email("name@example.com")).toBe(true)
        expect(validation.user.email("name @example.com")).toBe(false)

        expect(validation.user.password("x".repeat(8))).toBe(true)
        expect(validation.user.password("x".repeat(64))).toBe(true)
        expect(validation.user.password("x".repeat(7))).toBe(false)
        expect(validation.user.password("x".repeat(65))).toBe(false)
        expect(validation.user.password("pass word")).toBe(false)

        expect(validation.user.description("")).toBe(true)
        expect(validation.user.description(" ".repeat(256))).toBe(true)
        expect(validation.user.description("x".repeat(257))).toBe(false)

        expect(validation.topic.name("abc")).toBe(true)
        expect(validation.topic.name("x".repeat(32))).toBe(true)
        expect(validation.topic.name("ab")).toBe(false)
        expect(validation.topic.name("x".repeat(33))).toBe(false)
        expect(validation.topic.name("1bc")).toBe(false)

        expect(validation.record.id("post:example-id")).toBe(true)
        expect(validation.record.id("post:invalid id")).toBe(false)

        new Validator("Account")
            .match("name@example.com", "user.email", "email")
            .match("x".repeat(8), "user.password", "password")
            .match("x".repeat(64), "user.password", "password")
            .match(" ".repeat(256), "user.description", "description")
            .match("abc", "topic.id", "topic")
            .match("post:example-id", "record.id", "id")
            .confirm()

        expect(() => new Validator("Account")
            .match("name @example.com", "user.email", "email")
            .confirm()).toThrow("email: Invalid user.email")
        expect(() => new Validator("Account")
            .match("pass word", "user.password", "password")
            .confirm()).toThrow("password: Invalid user.password")
        expect(() => new Validator("Account")
            .match("x".repeat(257), "user.description", "description")
            .confirm()).toThrow("description: Invalid user.description")
        expect(() => new Validator("Topic")
            .match("1bc", "topic.id", "topic")
            .confirm()).toThrow("topic: Invalid topic.id")
        expect(() => new Validator("Record")
            .match("post:invalid id", "record.id", "id")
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
})

describe("validates collections and specialized values", () => {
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

    it("validates string array items against allowed values with scoped paths", () => {
        new Validator("TagInput")
            .array(["nsfw", "spoiler"], "tags", (v, tag) => {
                v.string(tag)
                v.in(tag, ["nsfw", "spoiler"])
            })
            .confirm()

        expect(() => new Validator("TagInput")
            .array(["unsupported"], "tags", (v, tag) => {
                v.string(tag)
                v.in(tag, ["nsfw", "spoiler"])
            })
            .confirm()).toThrow("tags[0]: must be one of: nsfw, spoiler")
    })
})
