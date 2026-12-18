import type { AppSettings } from "@@/shared/types"
import { RequestValidator } from "./RequestValidator"
import { objectRule, rules } from "@@/shared/utils/Validator"

export class SettingsManager {
    static async get(id: string = "default") {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, admin, about, appearance, email, moderation, content, voting,
                    topics, feeds, posts, links, threads, publications, media, polls, tokens,
                    payments.{ checkout, store, products, subscriptions }, misc
                FROM $settings
            `)
            .addRecord("settings", `appSettings:${id}`)
            .queryOne<AppSettings>()
    }

    static async canAttachImages(target: "posts" | "threads") {
        const settings = await this.get()
        return settings.media.images.enabled && settings.media.images.attachments[target]
    }

    static async canViewFeed(feed: Exclude<keyof AppSettings["feeds"], "hot">) {
        const settings = await this.get()
        if (!settings.feeds[feed]) {
            throw httpError(404, "Feed is not available.")
        }
        return settings
    }

    static async canVote(kind: "positive" | "misleading" | "negative") {
        const settings = await this.get()
        if (!settings.voting.enabled) {
            throw httpError(403, "Voting is disabled.")
        }
        if (kind === "misleading" && !settings.voting.misleading) {
            throw httpError(403, "Misleading votes are disabled.")
        }
        if (kind === "negative" && !settings.voting.negative) {
            throw httpError(403, "Negative votes are disabled.")
        }
    }

    static async canCheckout() {
        const settings = await this.get()
        this.requireCapability(settings.payments.checkout.enabled, "Checkout is disabled.")
    }

    static async canUseTokens() {
        const settings = await this.get()
        this.requireCapability(settings.tokens.enabled, "Token use is disabled.")
    }

    static async canViewTokenOffers() {
        const settings = await this.get()
        this.requireTokenSales(settings)
    }

    static async canPurchaseTokens() {
        const settings = await this.get()
        this.requireTokenSales(settings)
        this.requireCapability(settings.payments.checkout.enabled, "Checkout is disabled.")
    }

    static async canViewMembershipOffers() {
        const settings = await this.get()
        this.requireMembershipSales(settings)
    }

    static async canPurchaseMemberships() {
        const settings = await this.get()
        this.requireMembershipSales(settings)
        this.requireCapability(settings.payments.checkout.enabled, "Checkout is disabled.")
    }

    static async canPublish(target: "posts" | "threads" | "links", topics: string[]): Promise<AppSettings> {
        const settings = await this.get()
        const contentType = target === "posts" ? "Post" : target === "threads" ? "Thread" : "Link"
        const enabled = target === "links" ? settings.links.enabled : settings[target].enabled

        if (!enabled) {
            throw httpError(403, `${contentType} publishing is disabled.`)
        }
        if (settings.publications.enabled && target === "links") {
            throw httpError(403, "Link publishing is unavailable while publication mode is enabled.")
        }
        if (settings.publications.enabled && target === "threads" && !settings.publications.threads.enabled) {
            throw httpError(403, "Community threads are disabled while publication mode is enabled.")
        }
        if (topics.length > settings.topics.perSubmission) {
            throw httpError(400, `You can only add ${settings.topics.perSubmission} topics per submission.`)
        }
        if (settings.topics.restrict && topics.some(topic => !settings.topics.allowed.includes(topic))) {
            throw httpError(403, "You must use one of the predefined topics.")
        }
        return settings
    }

    static async canContinueThreadDiscussion() {
        const settings = await this.get()
        if (settings.publications.enabled && !settings.publications.threads.enabled) {
            throw httpError(403, "Community threads are disabled while publication mode is enabled.")
        }
    }

    static async canPublishRecording(topics: string[]) {
        const settings = await this.get()
        this.requireNonPublicationWorkflow(settings, "Recording")

        if (!settings.media.audio.enabled) {
            throw httpError(503, "Recording publishing is currently disabled.")
        }
        if (topics.length > settings.topics.perSubmission) {
            throw httpError(400, `You can only add ${settings.topics.perSubmission} topics per submission.`)
        }
        if (settings.topics.restrict && topics.some(topic => !settings.topics.allowed.includes(topic))) {
            throw httpError(403, "You must use one of the predefined topics.")
        }
    }

    static async canPublishGallery(): Promise<AppSettings> {
        const settings = await this.get()
        this.requireNonPublicationWorkflow(settings, "Gallery")
        if (!settings.media.images.enabled || !settings.media.gallery.enabled) {
            throw httpError(403, "Gallery publishing is disabled.")
        }
        return settings
    }

    static async canUploadAudio(): Promise<void> {
        const settings = await this.get()
        this.requireNonPublicationWorkflow(settings, "Audio")
    }

    private static requireNonPublicationWorkflow(settings: AppSettings, contentType: string) {
        if (settings.publications.enabled) {
            throw httpError(403, `${contentType} publishing is unavailable while publication mode is enabled.`)
        }
    }

    static async completeSetup(id: string): Promise<AppSettings["admin"]> {
        const settings = await new DatabaseQuery()
            .addSql(`
                UPDATE ONLY $id
                    SET admin.setup = true;
            `)
            .addRecord("id", id)
            .queryValue<AppSettings>()

        return settings.admin
    }

    static async update(id: string, settings: AppSettings) {
        this.validate(settings)
        if (!settings.payments.store.enabled) {
            settings.payments.checkout.enabled = false
        }

        return await new DatabaseQuery()
            .addSql(`
                LET $guard = fn::assert_payment_capabilities_can_be_disabled($id, $tokens.enabled, $subscriptions.enabled);

                UPDATE $id SET
                    admin = $admin,
                    about = $about,
                    appearance = $appearance,
                    email = $email,
                    moderation = $moderation,
                    content = $content,
                    voting = $voting,
                    topics = $topics,
                    feeds = $feeds,
                    posts = $posts,
                    links = $links,
                    threads = $threads,
                    publications = $publications,
                    media = $media,
                    polls = $polls,
                    tokens = $tokens,
                    payments.checkout = $checkouts,
                    payments.store = $store,
                    payments.products = $products,
                    payments.subscriptions = $subscriptions,
                    misc = $misc
                ;

                RETURN $id.{
                    id, admin, about, appearance, email, moderation, content, voting,
                    topics, feeds, posts, links, threads, publications, media, polls, tokens,
                    payments.{checkout, store, products, subscriptions}, misc
                };
            `)
            .addTransaction()
            .addRecord("id", id)
            .addParameter("admin", settings.admin)
            .addParameter("about", settings.about)
            .addParameter("appearance", settings.appearance)
            .addParameter("email", settings.email)
            .addParameter("moderation", settings.moderation)
            .addParameter("content", settings.content)
            .addParameter("voting", settings.voting)
            .addParameter("topics", settings.topics)
            .addParameter("feeds", settings.feeds)
            .addParameter("posts", settings.posts)
            .addParameter("links", settings.links)
            .addParameter("threads", settings.threads)
            .addParameter("publications", settings.publications)
            .addParameter("media", settings.media)
            .addParameter("polls", settings.polls)
            .addParameter("tokens", settings.tokens)
            .addParameter("checkouts", settings.payments.checkout)
            .addParameter("store", settings.payments.store)
            .addParameter("products", settings.payments.products)
            .addParameter("subscriptions", settings.payments.subscriptions)
            .addParameter("misc", settings.misc)
            .queryValue<AppSettings>()
    }

    private static validate(settings: AppSettings) {
        const validator = new RequestValidator("AppSettings")
        validator.object(settings, "settings")
            .keys(settings, ["id", "admin", "about", "appearance", "email", "moderation", "content", "voting", "topics", "feeds", "posts", "links", "threads", "publications", "media", "polls", "tokens", "payments", "misc"])
            .confirm()

        validator
            .object(settings.admin, "admin", (v, admin) => {
                v.keys(admin, ["setup", "access", "registration"])
                v.boolean(admin.setup, "setup")
                v.object(admin.access, "access", (v, access) => {
                    v.keys(access, ["private"])
                    v.boolean(access.private, "private")
                })
                v.object(admin.registration, "registration", (v, registration) => {
                    v.keys(registration, ["mode", "inviteExpiry"])
                    v.string(registration.mode, "mode")
                    v.in(registration.mode, "mode", ["public", "request", "invite"])
                    v.string(registration.inviteExpiry, "inviteExpiry")
                    v.match(registration.inviteExpiry, rules.registration.inviteExpiry, "inviteExpiry")
                })
            })
            .object(settings.about, "about", (v, about) => {
                v.keys(about, ["summary"])
                v.string(about.summary, "summary")
            })
            .object(settings.appearance, "appearance", (v, appearance) => {
                v.keys(appearance, ["mode", "allowModeSwitch", "colors"])
                v.in(appearance.mode, "mode", ["light", "dark"])
                v.boolean(appearance.allowModeSwitch, "allowModeSwitch")
                v.object(appearance.colors, "colors", (v, colors) => {
                    const colorKeys = ["primary", "secondary", "link", "linkAlt", "info", "infoAlt", "success", "successAlt", "warning", "warningAlt", "danger", "dangerAlt", "light", "dark"] as const
                    v.keys(colors, colorKeys)
                    for (const key of colorKeys) {
                        v.match(colors[key], rules.settings.appearanceColor, key)
                    }
                })
            })
            .fields(settings.email, {
                support: rules.string,
                additional: rules.string,
                spool: objectRule({
                    dailyLimit: rules.settings.emailDailyLimit,
                    batchLimit: rules.settings.emailBatchLimit,
                    maxRetries: rules.settings.emailMaxRetries,
                }, { strict: true }),
            }, "email", { strict: true })
            .object(settings.moderation, "moderation", (v, moderation) => {
                v.keys(moderation, ["perTopic", "threshold", "slowModes"])
                v.match(moderation.perTopic, rules.settings.moderatorsPerTopic, "perTopic")
                v.match(moderation.threshold, rules.settings.moderatorThreshold, "threshold")
                v.array(moderation.slowModes, "slowModes", rules.settings.slowModeInterval)
            })
            .object(settings.voting, "voting", (v, voting) => {
                v.keys(voting, ["enabled", "misleading", "negative"])
                v.boolean(voting.enabled, "enabled")
                v.boolean(voting.misleading, "misleading")
                v.boolean(voting.negative, "negative")
            })
            .object(settings.topics, "topics", (v, topics) => {
                v.keys(topics, ["perSubmission", "restrict", "allowed"])
                v.match(topics.perSubmission, rules.settings.topicsPerSubmission, "perSubmission")
                v.boolean(topics.restrict, "restrict")
                v.array(topics.allowed, "allowed", rules.string)
            })
            .object(settings.feeds, "feeds", (v, feeds) => {
                v.keys(feeds, ["search", "discover", "saved", "topics", "posts", "links", "threads", "images", "audio", "video", "polls", "hot"])
                v.boolean(feeds.search, "search")
                v.boolean(feeds.discover, "discover")
                v.boolean(feeds.saved, "saved")
                v.boolean(feeds.topics, "topics")
                v.boolean(feeds.posts, "posts")
                v.boolean(feeds.links, "links")
                v.boolean(feeds.threads, "threads")
                v.boolean(feeds.images, "images")
                v.boolean(feeds.audio, "audio")
                v.boolean(feeds.video, "video")
                v.boolean(feeds.polls, "polls")
                v.object(feeds.hot, "hot", (v, hot) => {
                    v.keys(hot, ["recency", "window"])
                    v.integer(hot.recency, "recency", { min: 1, max: 720 })
                    v.optional(hot.window, rules.settings.hotHours, "window")
                })
            })
            .object(settings.posts, "posts", (v, posts) => {
                v.keys(posts, ["enabled"])
                v.boolean(posts.enabled, "enabled")
            })
            .object(settings.links, "links", (v, links) => {
                v.keys(links, ["enabled"])
                v.boolean(links.enabled, "enabled")
            })
            .object(settings.threads, "threads", (v, threads) => {
                v.keys(threads, ["enabled"])
                v.boolean(threads.enabled, "enabled")
            })
            .object(settings.publications, "publications", (v, publications) => {
                v.keys(publications, ["enabled", "threads"])
                v.boolean(publications.enabled, "enabled")
                v.object(publications.threads, "threads", (v, threads) => {
                    v.keys(threads, ["enabled"])
                    v.boolean(threads.enabled, "enabled")
                })
            })
            .object(settings.media, "media", (v, media) => {
                v.keys(media, ["tokens", "images", "gallery", "audio", "video"])
                v.object(media.tokens, "tokens", (v, tokens) => {
                    v.keys(tokens, ["enabled"])
                    v.boolean(tokens.enabled, "enabled")
                })
                v.object(media.images, "images", (v, images) => {
                    v.keys(images, ["enabled", "uploadLimit", "attachments"])
                    v.boolean(images.enabled, "enabled")
                    v.match(images.uploadLimit, rules.settings.imageUploadLimit, "uploadLimit")
                    v.object(images.attachments, "attachments", (v, attachments) => {
                        v.keys(attachments, ["posts", "threads", "threadLimit"])
                        v.boolean(attachments.posts, "posts")
                        v.boolean(attachments.threads, "threads")
                        v.match(attachments.threadLimit, rules.settings.threadImageLimit, "threadLimit")
                    })
                })
                v.object(media.gallery, "gallery", (v, gallery) => {
                    v.keys(gallery, ["enabled"])
                    v.boolean(gallery.enabled, "enabled")
                })
                v.object(media.audio, "audio", (v, audio) => {
                    v.keys(audio, ["enabled", "uploadLimit"])
                    v.boolean(audio.enabled, "enabled")
                    v.match(audio.uploadLimit, rules.settings.audioUploadLimit, "uploadLimit")
                })
                v.object(media.video, "video", (v, video) => {
                    v.keys(video, ["enabled", "uploadLimit"])
                    v.boolean(video.enabled, "enabled")
                    v.integer(video.uploadLimit, "uploadLimit", { min: 0 })
                })
            })
            .object(settings.polls, "polls", (v, polls) => {
                v.keys(polls, ["enabled"])
                v.boolean(polls.enabled, "enabled")
            })
            .object(settings.tokens, "tokens", (v, tokens) => {
                v.keys(tokens, ["enabled"])
                v.boolean(tokens.enabled, "enabled")
            })
            .object(settings.payments, "payments", (v, payments) => {
                v.keys(payments, ["checkout", "store", "products", "subscriptions"])
                v.object(payments.checkout, "checkout", (v, checkout) => {
                    v.keys(checkout, ["enabled"])
                    v.boolean(checkout.enabled, "enabled")
                })
                v.object(payments.store, "store", (v, store) => {
                    v.keys(store, ["enabled"])
                    v.boolean(store.enabled, "enabled")
                })
                v.object(payments.products, "products", (v, products) => {
                    v.keys(products, ["enabled"])
                    v.boolean(products.enabled, "enabled")
                })
                v.object(payments.subscriptions, "subscriptions", (v, subscriptions) => {
                    v.keys(subscriptions, ["enabled"])
                    v.boolean(subscriptions.enabled, "enabled")
                })
            })
            .object(settings.misc, "misc", (v, misc) => {
                v.keys(misc, ["feedback"])
                v.object(misc.feedback, "feedback", (v, feedback) => {
                    v.keys(feedback, ["enabled", "allowAnonymous"])
                    v.boolean(feedback.enabled, "enabled")
                    v.boolean(feedback.allowAnonymous, "allowAnonymous")
                })
            })
            .object(settings.content, "content", (v, content) => {
                v.keys(content, ["visibility"])
                v.object(content.visibility, "visibility", (v, visibility) => {
                    v.keys(visibility, rules.content.tag.values)
                    for (const tag of rules.content.tag.values) {
                        v.string(visibility[tag], tag)
                        v.match(visibility[tag], rules.content.tagAction, tag)
                    }
                })
            })
            .confirm()
    }

    private static requireTokenSales(settings: AppSettings) {
        this.requireCapability(settings.payments.store.enabled, "Store sales are disabled.")
        this.requireCapability(settings.payments.products.enabled, "Token product sales are disabled.")
        this.requireCapability(settings.tokens.enabled, "Token use is disabled.")
    }

    private static requireMembershipSales(settings: AppSettings) {
        this.requireCapability(settings.payments.store.enabled, "Store sales are disabled.")
        this.requireCapability(settings.payments.subscriptions.enabled, "Subscriptions are disabled.")
    }

    private static requireCapability(enabled: boolean, message: string) {
        if (!enabled) {
            throw httpError(403, message)
        }
    }
}