import type { UserProfileView } from "@@/shared/types/requests"
import { getPaymentNow } from "@@/shared/utils/paymentClock"
import { authenticateOptionalRequest } from "@@/server/utils/auth"
import { SubscriptionManager } from "@@/server/utils/payments/SubscriptionManager"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"

export default defineEventHandler(async (event) => {
    const { id } = event.context.params!
    const viewer = await authenticateOptionalRequest(event)
    const visible = await UserSettingsManager.canViewProfile(`user:${id}`, viewer)
    const profile = await new DatabaseQuery()
        .addSql(`
            SELECT id, name,
                IF $visible THEN link ELSE NONE END AS link,
                IF $visible THEN description ELSE NONE END AS description,
                dateJoined,
                IF $visible THEN topics ELSE [] END AS topics,
                IF $visible THEN followers ELSE [] END AS followers,
                IF $visible THEN following ELSE [] END AS following,
                visits, votes, score,
                $visible AS visible
            FROM $user
        `)
        .addRecord("user", `user:${id}`)
        .addParameter("visible", visible)
        .queryOne<UserProfileView>()

    if (!visible) return profile

    const now = getPaymentNow(useRuntimeConfig(event).public.paymentTestClock)
    const hasActiveMembership = await new SubscriptionManager()
        .hasActiveMembership(profile.id, now)
    if (!hasActiveMembership) return profile

    return {
        ...profile,
        membership: { status: "active" },
    }
})