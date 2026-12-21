import type { Alert } from "@@/shared/types"

export const useAlerts = defineStore("alerts", () => {
    const hints = useHints()
    const session = getSession()

    async function add(target: string) {
        await useApi("/api/profile/alert/add", {
            body: { 
                target
            }
        })
        await session.refreshProfile()
        hints.addSuccess(`Alert added for this ${target.split(":")[0]}.`)
    }

    async function remove(target: string) {
        await useApi("/api/profile/alert/remove", {
            body: { target }
        })
        await session.refreshProfile()
        hints.addSuccess("Alert removed.")
    }

    return {
        add,
        remove,
    }
})
