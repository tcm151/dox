import { getCurrentScope, onScopeDispose, toRaw } from "vue"

interface Event {
    trigger: Trigger
    action: Function
}

export enum Trigger {
    // auth
    toggleLogin,
    toggleUserManager,
    toggleFeedback,
    openAdminSetup,
    authenticatedUser,
    userLoggedOut,
    // system
    addHint,
    showPopup,
    reportContent,
    // hooks
    clientStarted,
    pageFinishedLoading,
}

export const useEvents = defineStore("events", () => {
    let events = ref<Event[]>([])

    function subscribe(trigger: Trigger, action: Function) {
        const event = { trigger, action }
        events.value.push(event)

        let active = true
        const dispose = () => {
            if (!active) return
            active = false
            unsubscribe(event)
        }

        if (getCurrentScope()) onScopeDispose(dispose)
        return dispose
    }

    function unsubscribe(event: Event) {
        events.value = events.value.filter((e) => toRaw(e) !== event)
    }

    function publish(trigger: Trigger, payload?: any) {
        events.value.forEach((e) => {
            if (e.trigger === trigger) {
                e.action(payload)
            }
        })
    }

    return { subscribe, unsubscribe, publish }
})
