import { createError } from "h3"
import { onTestFinished, vi } from "vitest"
import { RecordId } from "surrealdb"
import { httpError } from "../../server/utils/httpError"
import { parseRecordId } from "../../shared/utils/records"

export type DatabaseQueryCall = {
    sql: string
    parameters: Record<string, unknown>
    transaction: boolean
}

type DatabaseQueryHandlers = {
    queryOne?: (query: DatabaseQueryCall) => unknown | Promise<unknown>
    queryOptional?: (query: DatabaseQueryCall) => unknown | undefined | Promise<unknown | undefined>
    queryAll?: (query: DatabaseQueryCall) => unknown[] | Promise<unknown[]>
    queryValue?: (query: DatabaseQueryCall) => unknown | Promise<unknown>
    execute?: (query: DatabaseQueryCall) => unknown | Promise<unknown>
}

type DatabaseQueryBridgeClient = {
    query<T = unknown>(sql: string): Promise<T>
}

export function installDatabaseQueryBridge(admin: DatabaseQueryBridgeClient) {
    class RemoteDatabaseQuery {
        private readonly statements: string[] = []
        private readonly parameters: Record<string, unknown> = {}
        private readonly recordParameters = new Set<string>()
        private readonly recordArrayParameters = new Set<string>()
        private readonly arrayRecordFields = new Map<string, Set<string>>()
        private transaction = false

        addSql(sql: string) {
            this.statements.push(sql)
            return this
        }

        addTransaction() {
            this.transaction = true
            return this
        }

        addRecord(key: string, record: string | null | undefined) {
            this.parameters[key] = record
            this.recordParameters.add(key)
            return this
        }

        addRecords(key: string, records: string[]) {
            this.parameters[key] = records
            this.recordArrayParameters.add(key)
            return this
        }

        addArray(key: string, values: object[], fields: string[]) {
            this.parameters[key] = values.map((value) => {
                const normalized: Record<string, unknown> = { ...value }
                for (const field of fields) {
                    const record = normalized[field]
                    if (typeof record !== "string") continue

                    if (parseRecordId(record)) normalized[field] = record
                }
                return normalized
            })
            this.arrayRecordFields.set(key, new Set(fields))
            return this
        }

        addParameter(key: string, value: unknown) {
            this.parameters[key] = value
            return this
        }

        async execute<T>() {
            const query = this.query()
            const maxAttempts = this.transaction ? 3 : 1
            for (let attempt = 0; attempt < maxAttempts; attempt++) {
                try {
                    return await admin.query<T[][]>(query)
                }
                catch (error) {
                    const isFinalAttempt = attempt === maxAttempts - 1
                    const isConflict = error instanceof Error && error.message.includes("Transaction conflict:")
                    if (!this.transaction || !isConflict || isFinalAttempt) throw error
                }
            }
            throw new Error("Database query did not return a response.")
        }

        async queryOne<T>() {
            const [rows] = await this.execute<T>()
            const result = rows?.[0]
            if (result === undefined) throw new Error("This queryOne returns nothing.")
            return result
        }

        async queryAll<T>() {
            const [rows] = await this.execute<T>()
            return rows ?? []
        }

        async queryOptional<T>() {
            const [rows] = await this.execute<T>()
            return rows?.[0]
        }

        async queryValue<T>() {
            const responses = await this.execute<unknown>()
            const value = responses[0]
            return (Array.isArray(value) && value.length === 1 ? value[0] : value) as T
        }

        private query() {
            let sql = this.statements.join("\n")
            for (const [key, value] of Object.entries(this.parameters).sort(([left], [right]) => right.length - left.length)) {
                const serialized = this.recordParameters.has(key) && typeof value === "string"
                    ? this.recordSql(value)
                    : this.recordArrayParameters.has(key) && Array.isArray(value)
                        ? `[${value.map(record => this.recordSql(String(record))).join(", ")}]`
                    : this.arrayRecordFields.has(key) && Array.isArray(value)
                        ? `[${value.map(item => {
                            if (!item || typeof item !== "object" || Array.isArray(item)) return JSON.stringify(item) ?? "NONE"
                            const recordFields = this.arrayRecordFields.get(key)
                            const fields = Object.entries(item).map(([field, nested]) => {
                                const record = recordFields?.has(field) && typeof nested === "string"
                                const serializedValue = record
                                    ? this.recordSql(nested)
                                    : JSON.stringify(nested) ?? "NONE"
                                return `${field}: ${serializedValue}`
                            })
                            return `{ ${fields.join(", ")} }`
                        }).join(", ")}]`
                    : value instanceof Date
                        ? `d${JSON.stringify(value.toISOString())}`
                    : JSON.stringify(value) ?? "NONE"
                sql = sql.replaceAll(`$${key}`, serialized)
            }
            return this.transaction ? `RETURN { ${sql} };` : sql
        }

        private recordSql(record: string) {
            if (!parseRecordId(record)) throw new Error(`Invalid test record ID: ${record}`)
            return record
        }
    }

    vi.stubGlobal("DatabaseQuery", RemoteDatabaseQuery)
    vi.stubGlobal("createError", createError)
    vi.stubGlobal("httpError", httpError)
    vi.stubGlobal("parseRecordId", parseRecordId)
    onTestFinished(() => vi.unstubAllGlobals())
}

export function stubDatabaseQuery(handlers: DatabaseQueryHandlers = {}) {
    const calls: DatabaseQueryCall[] = []

    class TestDatabaseQuery {
        private statements: string[] = []
        private parameters: Record<string, unknown> = {}
        private transaction = false

        addSql(sql: string) {
            this.statements.push(sql)
            return this
        }

        addTransaction() {
            this.transaction = true
            return this
        }

        addRecord(key: string, record: string, _optional = false) {
            this.parameters[key] = record
            return this
        }

        addRecords(key: string, records: string[]) {
            this.parameters[key] = records
            return this
        }

        addArray(key: string, values: object[], fields: string[]) {
            this.parameters[key] = values.map((value) => {
                const normalized: Record<string, unknown> = { ...value }
                for (const field of fields) {
                    const record = normalized[field]
                    if (typeof record !== "string") continue

                    const parsed = parseRecordId(record)
                    if (parsed) {
                        normalized[field] = new RecordId(parsed.table, parsed.id)
                    }
                }
                return normalized
            })
            return this
        }

        addParameter(key: string, value: unknown) {
            this.parameters[key] = value
            return this
        }

        async queryOne<T>() {
            const handler = handlers.queryOne
            if (!handler) throw new Error("No queryOne handler configured for the DatabaseQuery stub.")
            return await handler(this.recordCall()) as T
        }

        async queryOptional<T>() {
            const handler = handlers.queryOptional
            if (!handler) throw new Error("No queryOptional handler configured for the DatabaseQuery stub.")
            return await handler(this.recordCall()) as T | undefined
        }

        async queryAll<T>() {
            const handler = handlers.queryAll
            if (!handler) throw new Error("No queryAll handler configured for the DatabaseQuery stub.")
            return await handler(this.recordCall()) as T[]
        }

        async queryValue<T>() {
            const handler = handlers.queryValue
            if (!handler) throw new Error("No queryValue handler configured for the DatabaseQuery stub.")
            return await handler(this.recordCall()) as T
        }

        async execute<T>() {
            const result = await handlers.execute?.(this.recordCall())
            return (result ?? []) as T[][]
        }

        private recordCall(): DatabaseQueryCall {
            const call = {
                sql: this.statements.join("\n"),
                parameters: { ...this.parameters },
                transaction: this.transaction,
            }
            calls.push(call)
            return call
        }
    }

    vi.stubGlobal("DatabaseQuery", TestDatabaseQuery)
    onTestFinished(() => vi.unstubAllGlobals())
    return calls
}
