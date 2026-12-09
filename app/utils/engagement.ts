import type { Ref } from "vue"
import type { User, Voteable } from "@@/shared/types"
import { useTokens } from "@@/shared/utils/tokens"

type Vote = "positive" | "misleading" | "negative"
type AwardType = "user" | "post" | "thread" | "link" | "recording" | "gallery" | "comment"
type AwardTarget = Pick<Voteable, "id" | "votes"> & {
    user?: Pick<User, "id">
}

type AwardOptions = {
    target: AwardTarget | null | undefined
    type: AwardType
    beforeSuccess?: () => unknown
    afterSuccess?: () => unknown
    loading?: Ref<boolean>
}

const awardLabels: Record<AwardType, { singular: string, plural: string, insufficientTokens: string }> = {
    user: { singular: "user", plural: "users", insufficientTokens: "You do not have enough tokens to award this user." },
    post: { singular: "post", plural: "posts", insufficientTokens: "You don't have enough tokens." },
    thread: { singular: "thread", plural: "threads", insufficientTokens: "You don't have enough tokens." },
    link: { singular: "link", plural: "links", insufficientTokens: "You don't have enough tokens." },
    recording: { singular: "recording", plural: "recordings", insufficientTokens: "You don't have enough tokens." },
    gallery: { singular: "gallery", plural: "galleries", insufficientTokens: "You don't have enough tokens." },
    comment: { singular: "comment", plural: "comments", insufficientTokens: "You don't have enough tokens." },
}

export const useAward = () => {
    const events = useEvents()
    const hints = useHints()
    const session = getSession()
    const settings = useSettings()
    const tokens = useTokens(session)

    function give(options: AwardOptions) {
        const target = options.target
        if (!target || options.loading?.value) return

        if (!settings.canUseTokens) {
            hints.addWarning("Token use is currently disabled.")
            return
        }

        const label = awardLabels[options.type]
        const ownerId = target.user?.id ?? target.id
        if (ownerId === session.user.id) {
            hints.addWarning(options.type === "user"
                ? "You can't award yourself."
                : `You can't award your own ${label.plural}.`)
            return
        }
        if (target.votes.awards.includes(session.user.id)) {
            hints.addWarning(`You have already awarded this ${label.singular}.`)
            return
        }
        if (!tokens.canAward()) {
            hints.addWarning(label.insufficientTokens)
            return
        }

        events.publish(Trigger.showPopup, {
            title: "Confirm Award",
            message: `Are you sure you want to award this ${label.singular}? It will cost ${tokens.awardCost()} tokens.`,
            accept: async () => {
                if (options.loading?.value) return
                if (options.loading) options.loading.value = true
                try {
                    await useApi(`/api/award/${options.type}/${extractId(target.id)}`)
                    await options.beforeSuccess?.()
                    hints.addSuccess(`Successfully awarded ${label.singular}.`)
                    await options.afterSuccess?.()
                }
                catch (error: unknown) {
                    const fallback = options.type === "user"
                        ? "Unable to award this user."
                        : `Failed to award ${label.singular}.`
                    hints.addHttpError(error, fallback)
                }
                finally {
                    if (options.loading) options.loading.value = false
                }
            },
        })
    }

    return { give }
}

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

