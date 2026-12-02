import type { Voteable } from "@@/shared/types"

type Vote = "positive" | "misleading" | "negative"

export const useFollowing = () => {

    const events = useEvents()
    const session = getSession()

    async function follow(target: string): Promise<boolean> {
        if (!session.isAuthenticated) {
            events.publish(Trigger.addHint, {
                type: "warning",
                message: "You must be logged into interact with others.",
            })
            return false
        }

        if (target.startsWith("user")) {
            await useApi(`/api/user/${extractId(target)}/follow`)
            session.user.following.push(target)
        }
        if (target.startsWith("topic")) {
            await useApi(`/api/topic/${extractId(target)}/follow`)
            session.user.topics.following.push(target)
        }
        return true
    }

    async function unfollow(target: string): Promise<boolean> {
        if (!session.isAuthenticated) {
            events.publish(Trigger.addHint, {
                type: "warning",
                message: "You must be logged into interact with others.",
            })
            return false
        }

        if (target.startsWith("user")) {
            await useApi(`/api/user/${extractId(target)}/unfollow`)
            session.user.following = session.user.following.filter(u => u !== target)
        }
        if (target.startsWith("topic")) {
            await useApi(`/api/topic/${extractId(target)}/unfollow`)
            session.user.topics.following = session.user.topics.following.filter(t => t !== target)
        }
        return true
    }

    return {
        follow,
        unfollow
    }
}

export const useVoting = () => {

    const hints = useHints()
    const session = getSession()
    const types: Vote[] = ["positive", "misleading", "negative"]

    async function submit(type: Vote, item: Pick<Voteable, "id" | "votes">) {
        if (!session.isAuthenticated) {
            hints.addWarning("You must be logged in to interact with others.")
            return
        }

        for (let other of types.filter(t => t != type)) {
            item.votes[other] = item.votes[other].filter(u => u !== session.user.id)
        }

        if (!item.votes[type].includes(session.user.id)) {
            item.votes[type].push(session.user.id)
            await useApi(`/api/vote/${item.id}/${type}`)
        }
        else {
            item.votes[type] = item.votes[type].filter(u => u !== session.user.id)
            await useApi(`/api/vote/${item.id}/reset`)
        }
    }

    async function positive(item: Pick<Voteable, "id" | "votes">) {
        await submit("positive", item)
    }

    async function misleading(item: Pick<Voteable, "id" | "votes">) {
        await submit("misleading", item)
    }

    async function negative(item: Pick<Voteable, "id" | "votes">) {
        await submit("negative", item)
    }

    return {
        submit,
        positive,
        misleading,
        negative
    }
}

