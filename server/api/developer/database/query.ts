import { RequestValidator } from "@@/server/utils/repos/RequestValidator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "developer")
    
    const body = await readBody<{ query: string }>(event)

    new RequestValidator("DeveloperQuery", body)
        .keys(body, ["query"])
        .string(body.query, "query")
        .confirm()

    const { query } = body
    if (query.includes("developerQuery")) {
        throw createError({
            status: 400,
            statusText: "You aren't allowed to execute this query.",
            message: "Executing queries against the `developerQuery` table is not allowed."
        })
    }

    let results
    try {
        results = await new DatabaseQuery()
            .addSql(query)
            .execute()
    }
    catch (error: any) {
        const cause = error?.cause
        if (!(cause instanceof Error)) {
            throw error
        }

        throw createError({
            status: error.statusCode ?? 500,
            statusText: cause.message,
            message: cause.message,
            cause,
            stack: error.stack,
        })
    }

    try {
        await new DatabaseQuery()
            .addSql(`
                CREATE developerQuery SET
                    user = $user,
                    sql = $sql,
                    results = $results
            `)
            .addRecord("user", auth.id)
            .addParameter("sql", query)
            .addParameter("results", results)
            .execute()
    }
    catch (error: any) {
        console.log(error)
    }

    return results
})