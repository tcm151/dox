import { Validator } from "@@/shared/utils/Validator"
import { useFeedPaging } from "@@/server/utils/feedPagination"
import { NotificationManager } from "@@/server/utils/repos/NotificationManager"

interface NotificationQuery {
    dismissed: string
}

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const query = getQuery<NotificationQuery>(event)
    const paging = useFeedPaging(event)

    new Validator("NotificationQuery")
        .string(query.dismissed, "dismissed")
        .in(query.dismissed, "dismissed", ["true", "false"])
        .confirm()

    const dismissed = query.dismissed === "true"
    return await NotificationManager.listInbox(auth.id, dismissed, paging)
})