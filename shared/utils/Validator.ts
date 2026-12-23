import { Duration } from "surrealdb"
import type { Profile, User } from "../types"
import { contentTagValues, roleValues, tagActionValues } from "../types"
import { parseRecordId } from "./records"
import { tokenBalanceLimit } from "./tokens"

export interface LengthOptions {
    minLength?: number
    maxLength?: number
}

export type ValidationRule =
    | { error(value: unknown): string | undefined, issues?: never }
    | { issues(value: unknown): readonly ValidationIssue[], error?: never }

export interface ValidationIssue {
    readonly path: string
    readonly message: string
}

type ObjectCheck<T, V> = (validator: V, value: T & Record<string, unknown>) => void
type FieldRules = Readonly<Record<string, ValidationRule>>
type FieldOptions = { allowUnknown?: boolean, allowKeys?: readonly string[] }
type RecordIdTables = string | readonly [string, ...string[]]

export interface IntegerOptions {
    min?: number
    max?: number
}

export interface UrlOptions {
    protocols?: readonly string[]
    maxLength?: number
}

const webProtocols = ["http:", "https:"] as const
const appearanceColorPattern = /^#[0-9A-Fa-f]{6}$/
const inviteExpiryMaxLength = 64
const recordTableList = new Intl.ListFormat("en-US", { type: "disjunction" })

function getStringValidationError(value: unknown, options: LengthOptions): string | undefined {
    if (typeof value !== "string") return "must be a string"

    const { minLength, maxLength } = options
    if (minLength !== undefined && value.length < minLength) {
        return maxLength === undefined
            ? `must be at least ${minLength} characters`
            : `must be between ${minLength} and ${maxLength} characters`
    }
    if (maxLength !== undefined && value.length > maxLength) {
        return `must be no more than ${maxLength} characters`
    }
    return undefined
}

export function textRule<const Options extends LengthOptions>(options: Options) {
    const { minLength, maxLength } = options
    const submittedLimits = { maxLength }
    return {
        ...options,
        html: { maxlength: maxLength },
        error(value: unknown): string | undefined {
            if (typeof value === "string" && minLength !== undefined && value.trim().length < minLength) {
                const unit = minLength === 1 ? "character" : "characters"
                return `must be at least ${minLength} ${unit} after trimming`
            }
            return getStringValidationError(value, submittedLimits)
        },
    }
}

function getChoiceValidationError(value: unknown, values: readonly unknown[]): string | undefined {
    return values.includes(value) ? undefined : `must be one of: ${values.join(", ")}`
}

export function choiceRule<const Values extends readonly string[]>(values: Values) {
    const error = (value: unknown) => getChoiceValidationError(value, values)
    return {
        values,
        error,
        accepts(value: unknown): value is Values[number] {
            return error(value) === undefined
        },
    }
}

export function integerRule<const Options extends IntegerOptions>(options: Options) {
    return {
        ...options,
        html: { min: options.min, max: options.max, step: 1 },
        error: (value: unknown) => getIntegerValidationError(value, options),
    }
}

function urlRule<const Options extends UrlOptions>(options: Options) {
    return {
        ...options,
        error: (value: unknown) => getUrlValidationError(value, options),
    }
}

export function patternRule(pattern: RegExp, message?: string): ValidationRule {
    return { error: value => getRegexValidationError(value, pattern, message) }
}

export function getRuleIssues(rule: ValidationRule, value: unknown): readonly ValidationIssue[] {
    if (rule.issues) return rule.issues(value)

    const message = rule.error(value)
    return message === undefined ? [] : [{ path: "", message }]
}

export function optionalRule(rule: ValidationRule): ValidationRule {
    return { issues: value => value === undefined ? [] : getRuleIssues(rule, value) }
}

export function allOf(...checks: ValidationRule[]): ValidationRule {
    return { issues: value => checks.flatMap(rule => getRuleIssues(rule, value)) }
}

export function arrayRule(item: ValidationRule, options: LengthOptions = {}): ValidationRule {
    return {
        issues: value => new Validator("Array")
            .array(value, "", options)
            .each(value, "", item)
            .issues,
    }
}

export function objectRule(fields: FieldRules, { allowKeys = [] }: Pick<FieldOptions, "allowKeys"> = {}): ValidationRule {
    return {
        issues: value => new Validator("Object").fields(value, fields, { allowKeys }).issues,
    }
}

export function objectFieldsRule(fields: FieldRules): ValidationRule {
    return {
        issues: value => new Validator("Object").fields(value, fields, { allowUnknown: true }).issues,
    }
}

export function recordIdRule(tables: RecordIdTables): ValidationRule {
    return { error: value => getRecordIdValidationError(value, tables) }
}

function durationRangeRule(min: string, max: string, examples: string) {
    const minimum = new Duration(min)
    const maximum = new Duration(max)
    const message = `must be a duration from ${min} to ${max}, such as ${examples}`
    return {
        error(value: unknown): string | undefined {
            // The SDK's string constructor can silently discard fractional parts.
            if (typeof value !== "string" || !/^(?:\d+(?:ns|us|\u00B5s|ms|s|m|h|d|w|y))+$/.test(value)) return message

            const duration = new Duration(value)
            if (duration.compare(minimum) < 0 || duration.compare(maximum) > 0) return message
        },
    }
}

const tag = choiceRule(contentTagValues)
const mediaRecordId = recordIdRule("media")
const appearanceModes = ["light", "dark"] as const
const imageDescription = textRule({ maxLength: 256 })

export const rules = {
    string: { error: (value: unknown) => getStringValidationError(value, {}) },
    boolean: { error: (value: unknown) => typeof value === "boolean" ? undefined : "must be a boolean" },
    number: { error: (value: unknown) => typeof value === "number" && Number.isFinite(value) ? undefined : "must be a finite number" },
    notEmpty: {
        error(value: unknown): string | undefined {
            if ((typeof value === "string" || Array.isArray(value)) && value.length === 0) return "must not be empty"
            return undefined
        },
    },
    content: {
        tag,
        tags: arrayRule(tag),
        tagAction: choiceRule(tagActionValues),
    },
    draft: {
        title: textRule({ maxLength: 128 }),
        url: textRule({ maxLength: 2048 }),
        description: textRule({ maxLength: 256 }),
        images: arrayRule(mediaRecordId),
    },
    feed: {
        description: textRule({ minLength: 1, maxLength: 256 }),
        searchUser: textRule({ maxLength: 32 }),
        contentType: choiceRule(["post", "link", "thread", "gallery"]),
        matchMode: choiceRule(["any", "all"]),
        sort: choiceRule(["new", "hot", "top"]),
        visibility: choiceRule(["private", "public"]),
    },
    user: {
        role: choiceRule(roleValues),
        email: patternRule(/^\S+@\S+\.\S+$/, "Invalid user.email"),
        name: patternRule(/^[\w]{3,32}$/, "Invalid user.name"),
        password: patternRule(/^[\S]{8,64}$/, "Invalid user.password"),
        passwordResetToken: {
            error: (value: unknown) => typeof value === "string" && parseRecordId(`passwordReset:${value}`) !== undefined
                ? undefined
                : "must be a valid reset token",
        },
        description: textRule({ maxLength: 256 }),
    },
    post: { title: textRule({ minLength: 4, maxLength: 128 }) },
    thread: { content: textRule({ minLength: 4, maxLength: 512 }) },
    link: {
        title: textRule({ minLength: 4, maxLength: 128 }),
        description: textRule({ maxLength: 256 }),
        url: urlRule({ protocols: webProtocols, maxLength: 2048 }),
    },
    gallery: {
        title: textRule({ minLength: 4, maxLength: 128 }),
        description: textRule({ maxLength: 256 }),
    },
    recording: {
        title: textRule({ minLength: 4, maxLength: 128 }),
        description: textRule({ maxLength: 256 }),
    },
    image: {
        description: {
            ...imageDescription,
            error(value: unknown): string | undefined {
                // Multipart forms serialize textarea line breaks as CRLF.
                return imageDescription.error(typeof value === "string" ? value.replace(/\r\n?/g, "\n") : value)
            },
        },
    },
    topic: {
        name: patternRule(/^[A-Za-z][A-Za-z0-9]{2,31}$/, "Invalid topic.id"),
        description: textRule({ maxLength: 512 }),
        rules: textRule({ maxLength: 8192 }),
        maxPostInterval: integerRule({ min: 0, max: 3600 }),
        priorityReportThreshold: integerRule({ min: 1, max: 100 }),
    },
    record: {
        id: { error: (value: unknown) => getRecordIdValidationError(value) === undefined ? undefined : "Invalid record.id" },
        media: mediaRecordId,
    },
    registration: {
        mode: choiceRule(["public", "request", "invite"]),
        requestMessage: textRule({ maxLength: 2000 }),
        inviteExpiry: {
            html: { maxlength: inviteExpiryMaxLength },
            error(value: unknown): string | undefined {
                if (typeof value === "string" && value.length <= inviteExpiryMaxLength
                    && (value === "" || /^(?:\d+(?:ns|us|ms|s|m|h|d|w|y))+$/.test(value))) return undefined
                return "must be empty or a valid SurrealDB duration such as 30d"
            },
        },
    },
    publication: {
        name: textRule({ minLength: 1, maxLength: 128 }),
        description: textRule({ maxLength: 512 }),
        promptHeading: textRule({ maxLength: 128 }),
        promptMessage: textRule({ maxLength: 512 }),
    },
    product: {
        key: textRule({ minLength: 1, maxLength: 64 }),
        name: textRule({ minLength: 1, maxLength: 128 }),
        tokens: integerRule({ min: 1, max: tokenBalanceLimit }),
    },
    tier: {
        name: textRule({ minLength: 1, maxLength: 128 }),
        level: integerRule({ min: 1 }),
    },
    preferences: {
        feedType: choiceRule(["popular", "following", "mutuals"]),
        profileVisibility: choiceRule(["public", "members", "private"]),
        colorMode: choiceRule(["default", ...appearanceModes]),
    },
    settings: {
        changeCooldown: durationRangeRule("0s", "1y", "12h or 30d"),
        sessionDuration: durationRangeRule("1d", "30d", "7d or 1d12h"),
        appearanceMode: choiceRule(appearanceModes),
        appearanceColor: {
            html: { pattern: appearanceColorPattern.source, maxlength: 7 },
            error: (value: unknown) => getRegexValidationError(value, appearanceColorPattern),
        },
        hotHours: integerRule({ min: 1, max: 720 }),
        slowModeInterval: integerRule({ min: 1 }),
        threadImageLimit: integerRule({ min: 1, max: 10 }),
        imageUploadLimit: integerRule({ min: 0, max: 100 }),
        audioUploadLimit: integerRule({ min: 0, max: 500 }),
        videoUploadLimit: integerRule({ min: 0 }),
        moderatorsPerTopic: integerRule({ min: 0 }),
        moderatorThreshold: integerRule({ min: 1 }),
        topicsPerSubmission: integerRule({ min: 1, max: 5 }),
        emailDailyLimit: integerRule({ min: 1, max: 100000 }),
        emailBatchLimit: integerRule({ min: 1, max: 1000 }),
        emailMaxRetries: integerRule({ min: 0, max: 10 }),
    },
    scheduledTask: {
        intervalMinutes: integerRule({ min: 1, max: 1440 }),
    },
} as const

function getRecordIdValidationError(value: unknown, tables?: RecordIdTables): string | undefined {
    const record = typeof value === "string" ? parseRecordId(value) : undefined
    if (tables === undefined) return record ? undefined : "must be a record ID"
    if (typeof tables === "string") return record?.table === tables ? undefined : `must be a ${tables} record ID`
    if (record && tables.includes(record.table)) return undefined
    return `must be a ${recordTableList.format(tables)} record ID`
}

function joinIssuePath(parent: string, child: string): string {
    if (!parent || !child) return parent || child
    if (child.startsWith("[")) return `${parent}${child}`
    return `${parent}.${child}`
}

function getRegexValidationError(value: unknown, pattern: RegExp, message = "must match the required pattern"): string | undefined {
    if (typeof value !== "string" || !new RegExp(pattern).test(value)) return message
    return undefined
}

function getIntegerValidationError(value: unknown, { min, max }: IntegerOptions): string | undefined {
    if (typeof value === "number"
        && Number.isSafeInteger(value)
        && (min === undefined || value >= min)
        && (max === undefined || value <= max)) {
        return undefined
    }

    if (min !== undefined && max !== undefined) return `must be a safe integer between ${min} and ${max}`
    if (min !== undefined) return `must be a safe integer of at least ${min}`
    if (max !== undefined) return `must be a safe integer no greater than ${max}`
    return "must be a safe integer"
}

function getUrlValidationError(value: unknown, { protocols = webProtocols, maxLength }: UrlOptions = {}): string | undefined {
    if (typeof value === "string" && (maxLength === undefined || value.length <= maxLength)) {
        try {
            const parsed = new URL(value)
            if (protocols.length === 0 || protocols.includes(parsed.protocol)) return undefined
        }
        catch {
            // Report invalid URLs with the same field error as disallowed protocols.
        }
    }

    const protocolNames = protocols.map(protocol => protocol.replace(/:$/, "").toUpperCase()).join(" or ")
    const message = protocolNames ? `must be a valid ${protocolNames} URL` : "must be a valid URL"
    return maxLength === undefined ? message : `${message} no longer than ${maxLength} characters`
}

export function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null
}

export function isValidUser(value: unknown): value is User {
    if (!isObject(value)) return false

    return typeof value.id === "string"
        && typeof value.name === "string"
        && typeof value.score === "number"
        && typeof value.visits === "number"
        && typeof value.dateJoined === "string"
        && typeof value.tokens === "number"
        && isStringArray(value.topics)
        && isStringArray(value.followers)
        && isStringArray(value.following)
        && isVoteCounts(value.votes)
        && isRoleArray(value.roles)
        && isTraitArray(value.traits)
        && (value.link === undefined || typeof value.link === "string")
        && (value.description === undefined || typeof value.description === "string")
}

export function isValidProfile(value: unknown): value is Profile {
    return isObject(value)
        && isObject(value.topics)
        && isStringArray(value.topics.moderates)
        && isValidUser({ ...value, topics: value.topics.following })
}

export function isRecordWithValidId(value: unknown): value is { id: string } {
    return isObject(value)
        && typeof value.id === "string"
        && parseRecordId(value.id) !== undefined
}

function isStringArray(value: unknown): value is string[] {
    return Array.isArray(value) && value.every(item => typeof item === "string")
}

function isVoteCounts(value: unknown): value is User["votes"] {
    if (!isObject(value)) return false

    return isStringArray(value.positive)
        && isStringArray(value.misleading)
        && isStringArray(value.negative)
        && isStringArray(value.awards)
        && isStringArray(value.saves)
}

function isRoleArray(value: unknown): value is User["roles"] {
    return Array.isArray(value)
        && value.every(role => role === "admin" || role === "developer" || role === "moderator")
}

function isTraitArray(value: unknown): value is User["traits"] {
    return Array.isArray(value)
        && value.every(trait => trait === "confirmed" || trait === "verified")
}

export class Validator {
    item: string
    private path = ""
    #issues: ValidationIssue[] = []

    constructor(item: string) {
        this.item = item
    }

    test<T>(value: T, action: (candidate: T) => boolean, message: string, field = ""): this {
        return this.require(action(value), message, field)
    }

    require(condition: boolean, message: string, field = ""): this {
        if (!condition) {
            this.addError(message, this.fieldPath(field))
        }
        return this
    }

    recordId(value: unknown, field = "", tables?: RecordIdTables): this {
        const error = getRecordIdValidationError(value, tables)
        if (error !== undefined) this.addError(error, this.fieldPath(field))
        return this
    }

    optional<T>(value: T | undefined, validate: (v: this, value: T) => void, field?: string): this
    optional(value: unknown, rule: ValidationRule, field?: string): this
    optional<T>(value: T | undefined, validate: ValidationRule | ((v: this, value: T) => void), field = ""): this {
        if (value === undefined) return this
        if (typeof validate !== "function") return this.match(value, validate, field)
        return this.withPath(this.fieldPath(field), () => validate(this, value))
    }

    object<T>(value: T, validate: ObjectCheck<T, this>): this
    object<T>(value: T, field: string, validate?: ObjectCheck<T, this>): this
    object<T>(value: T, fieldOrCheck: string | ObjectCheck<T, this>, check?: ObjectCheck<T, this>): this {
        const path = this.fieldPath(typeof fieldOrCheck === "string" ? fieldOrCheck : "")
        if (!isObject(value) || Array.isArray(value)) {
            this.addError("must be an object", path)
            return this
        }

        const validate = typeof fieldOrCheck === "function" ? fieldOrCheck : check
        if (!validate) return this

        return this.withPath(path, () => validate(this, value))
    }

    fields(value: unknown, rules: FieldRules, options: FieldOptions & { scope?: string } = {}): this {
        return this.object(value, options.scope ?? "", (v, object) => {
            if (!options.allowUnknown) v.keys(object, [...Object.keys(rules), ...(options.allowKeys ?? [])])
            for (const [name, rule] of Object.entries(rules)) {
                v.match(Object.hasOwn(object, name) ? object[name] : undefined, rule, name)
            }
        })
    }

    keys(value: unknown, allowed: readonly string[]): this {
        if (!isObject(value) || Array.isArray(value)) return this

        const allowedKeys = new Set(allowed)
        for (const key of Object.keys(value)) {
            if (!allowedKeys.has(key)) {
                this.addError("is not an allowed field", this.fieldPath(key))
            }
        }
        return this
    }

    string(value: unknown, field = "", options: LengthOptions = {}): this {
        const error = getStringValidationError(value, options)
        if (error !== undefined) this.addError(error, this.fieldPath(field))
        return this
    }

    boolean(value: unknown, field = "") {
        return this.match(value, rules.boolean, field)
    }

    number(value: unknown, field = "") {
        return this.match(value, rules.number, field)
    }

    integer(value: unknown, options?: IntegerOptions): this
    integer(value: unknown, field: string, options?: IntegerOptions): this
    integer(value: unknown, fieldOrOptions: string | IntegerOptions = "", options: IntegerOptions = {}) {
        const field = typeof fieldOrOptions === "string" ? fieldOrOptions : ""
        const bounds = typeof fieldOrOptions === "string" ? options : fieldOrOptions
        const error = getIntegerValidationError(value, bounds)
        if (error !== undefined) this.addError(error, this.fieldPath(field))
        return this
    }

    array(value: unknown, field: string, options: LengthOptions = {}): this {
        const path = this.fieldPath(field)
        if (!Array.isArray(value)) {
            this.addError("must be an array", path)
            return this
        }

        const { minLength, maxLength } = options
        if (minLength !== undefined && value.length < minLength) {
            const message = maxLength === undefined
                ? `must have a length of at least ${minLength}`
                : `must have a length between ${minLength} and ${maxLength}`
            this.addError(message, path)
        }
        else if (maxLength !== undefined && value.length > maxLength) {
            this.addError(`must have a length no greater than ${maxLength}`, path)
        }

        return this
    }

    /** Checks only items; use array() first to validate the container. */
    each(value: unknown, field: string, validateItem: ValidationRule | ((v: this, item: unknown, i: number) => void)): this {
        if (!Array.isArray(value)) return this

        const path = this.fieldPath(field)
        value.forEach((item, index) => {
            this.withPath(`${path}[${index}]`, () => {
                if (typeof validateItem === "function") validateItem(this, item, index)
                else this.match(item, validateItem)
            })
        })
        return this
    }

    notEmpty(value: unknown, field = ""): this {
        return this.match(value, rules.notEmpty, field)
    }

    in(value: unknown, allowedValues: readonly unknown[]): this
    in(value: unknown, field: string, allowedValues: readonly unknown[]): this
    in(value: unknown, fieldOrAllowedValues: string | readonly unknown[], allowedValues?: readonly unknown[]): this {
        const field = typeof fieldOrAllowedValues === "string" ? fieldOrAllowedValues : ""
        const values = typeof fieldOrAllowedValues === "string" ? allowedValues ?? [] : fieldOrAllowedValues
        const error = getChoiceValidationError(value, values)
        if (error !== undefined) this.addError(error, this.fieldPath(field))
        return this
    }

    url(value: unknown, field: string, options: UrlOptions = {}): this {
        const error = getUrlValidationError(value, options)
        if (error !== undefined) this.addError(error, this.fieldPath(field))
        return this
    }

    match(value: unknown, rule: ValidationRule, field = ""): this {
        const path = this.fieldPath(field)
        for (const issue of getRuleIssues(rule, value)) {
            this.addError(issue.message, joinIssuePath(path, issue.path))
        }
        return this
    }

    regex(value: unknown, pattern: RegExp, field = ""): this {
        const error = getRegexValidationError(value, pattern)
        if (error !== undefined) this.addError(error, this.fieldPath(field))
        return this
    }

    private withPath(path: string, validate: () => void): this {
        const previousPath = this.path
        this.path = path
        try {
            validate()
        }
        finally {
            this.path = previousPath
        }
        return this
    }

    private fieldPath(field: string) {
        if (!field) return this.path
        return this.path ? `${this.path}.${field}` : field
    }

    private addError(message: string, path = this.path) {
        this.#issues.push({ path, message })
    }

    isValid(): boolean {
        return this.#issues.length === 0
    }

    get issues(): readonly ValidationIssue[] {
        return this.#issues.map(issue => ({ ...issue }))
    }

    get errorMessage(): string {
        return this.#issues.map(issue => issue.path ? `${issue.path}: ${issue.message}` : issue.message).join(". ")
    }

    confirm(): void {
        if (!this.isValid()) throw this.createValidationError()
    }

    protected createValidationError(): Error {
        return new Error(this.errorMessage)
    }
}