import type { User } from "@@/shared/types"

export default defineEventHandler(async (event) => {
    const subscriber = await authenticateRequest(event)
    const { id } = event.context.params!
    const targetId = `user:${id}`

    const target = await new DatabaseQuery()
        .addSql(`
            SELECT id FROM $target;
        `)
        .addRecord("target", targetId)
        .queryOne<Pick<User, "id">>()

    if (target.id === subscriber.id) {
        throw createError({ status: 400, message: "You cannot save yourself.", statusText: "You cannot save yourself." })
    }
    if (target.id === "user:deleted") {
        throw createError({ status: 409, message: "Deleted users cannot be saved.", statusText: "Deleted users cannot be saved." })
    }

    await new DatabaseQuery()
        .addSql(`
            UPDATE $target SET
                votes.saves = array::union(votes.saves, [$subscriber]);
        `)
        .addRecord("target", targetId)
        .addRecord("subscriber", subscriber.id)
        .execute()

    return { saved: true }
})