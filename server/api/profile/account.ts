import { AccountManager } from "@@/server/utils/repos/AccountManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)    

    return await AccountManager.getAccount(auth.id)
})
