import { PublicationManager } from "@@/server/utils/repos/PublicationManager"

export default defineEventHandler(async () => {
    return await new PublicationManager()
        .getDetails()
})
