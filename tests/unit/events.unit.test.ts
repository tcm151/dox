import { createPinia, defineStore, setActivePinia } from "pinia"
import { effectScope, ref } from "vue"
import { afterAll, describe, expect, it, vi } from "vitest"

vi.stubGlobal("defineStore", defineStore)
vi.stubGlobal("ref", ref)
const { Trigger, useEvents } = await import("../../app/utils/events")
afterAll(() => vi.unstubAllGlobals())

describe("event listener lifecycles", () => {
    it("disposes scoped event listeners when a consumer unmounts and remounts", () => {
        setActivePinia(createPinia())
        const events = useEvents()
        const listener = vi.fn()
        const payload = { user: { id: "user:event-scope" }, token: "event-scope-token" }

        const mounted = effectScope()
        try {
            mounted.run(() => events.subscribe(Trigger.authenticatedUser, listener))
            events.publish(Trigger.authenticatedUser, payload)
            expect(listener).toHaveBeenCalledOnce()
            expect(listener).toHaveBeenLastCalledWith(payload)
        }
        finally {
            mounted.stop()
        }

        events.publish(Trigger.authenticatedUser, payload)
        expect(listener).toHaveBeenCalledOnce()

        const remounted = effectScope()
        try {
            remounted.run(() => events.subscribe(Trigger.authenticatedUser, listener))
            events.publish(Trigger.authenticatedUser, payload)
            expect(listener).toHaveBeenCalledTimes(2)
            expect(listener).toHaveBeenLastCalledWith(payload)
        }
        finally {
            remounted.stop()
        }
    })

    it("returns an idempotent disposer for listeners registered outside a scope", () => {
        setActivePinia(createPinia())
        const events = useEvents()
        const listener = vi.fn()
        const dispose = events.subscribe(Trigger.addHint, listener)

        dispose()
        dispose()
        events.publish(Trigger.addHint, { message: "Flexible payload" })

        expect(listener).not.toHaveBeenCalled()
    })
})
