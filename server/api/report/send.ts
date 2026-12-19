import { ReportManager } from "@@/server/utils/repos/ReportManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { rules } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const report = await readBody<{ subject: string, reason: string }>(event)

    new RequestValidator("Report")
        .fields(report, {
            subject: rules.record.id,
            reason: rules.string,
        })
        .confirm()

    return await ReportManager.create(report.subject, auth.id, report.reason)
})