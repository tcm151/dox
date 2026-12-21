import type { Alert } from "@@/shared/types"

export const useAlerts = defineStore("alerts", () => {
    const hints = useHints()

    const alerts = ref<string[]>([])

    async function refresh() {
        alerts.value = await useApi("/api/profile/alert")
    }

    async function has(target: string) {
        await refresh()
        return alerts.value.includes(target)
    }

    async function add(alert: Alert) {
        await useApi("/api/profile/alert/add", {
            body: { 
                target: alert.target
            }
        })
        alerts.value.push(alert.target)
        hints.addSuccess(`Alert added for this ${alert.target.split(":")[0]}.`)
    }

    async function remove(target: string) {
        await useApi("/api/profile/alert/remove", {
            body: { target }
        })
        alerts.value = alerts.value.filter(a => a !== target)
        hints.addSuccess("Alert removed.")
    }

    return {
        alerts,
        refresh,
        has,
        add,
        remove,
    }
})
