import { SettingsManager } from "@@/server/utils/repos/SettingsManager"

export default defineEventHandler(async (event) => {
    const id = requireParameter(event, "id")
    return await SettingsManager.get(id)
})