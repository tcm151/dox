import type { Pin } from "@@/shared/types"
import { authenticateOptionalRequest } from "@@/server/utils/auth"
import { SettingsManager } from "@@/server/utils/repos/SettingsManager"
import { PublicationAccessManager } from "@@/server/utils/repos/PublicationAccessManager"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"

export default defineEventHandler(async (event) => {
    await SettingsManager.canViewFeed("discover")

    const viewer = await authenticateOptionalRequest(event)
    const excluded = await UserSettingsManager.getFilteredTargets(viewer)
    const pins = await new DatabaseQuery()
        .addSql(`
            RETURN SELECT id,
                item.{ id, user.{id, name, roles}, title, content, tags, time, visits, score, votes,
                    replyTo.{id, title, tags}, topics, comments, images.{id, url, description}, status, edited, timeEdited, moderation.{locked, slowed},
                    description, url, preview, quote.{id, content, tags, time, images.{id, url, description}, replies, topics, votes, visits, status, user.{id, name, roles}},
                    quotes, replies, ancestors, chain },
                IF record::tb(item) = "post" THEN string::slice(item.content ?? "", 0, 1024) ELSE item.content END AS item.content,
                scope, topic, user.{id, name, roles}, active, time
            FROM pin
            WHERE active = true
            AND scope = "app"
            AND ($excluded.len() = 0 OR $excluded CONTAINSNONE array::union([item.user], item.topics ?? []))
        `)
        .addRecords("excluded", excluded)
        .queryAll<Pin>()

    const items = await PublicationAccessManager.applyContentAccessToItems(pins.map(pin => pin.item), viewer, event)
    return pins.flatMap((pin, index) => {
        const item = items[index]
        return item ? [{ ...pin, item }] : []
    })
})