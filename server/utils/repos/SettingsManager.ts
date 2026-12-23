import type { AppSettings } from "@@/shared/types"
import { allOf, arrayRule, objectRule, optionalRule, rules, type ValidationRule } from "@@/shared/utils/Validator"
import { RequestValidator } from "./RequestValidator"

const enabledOnly = objectRule({ enabled: rules.boolean })
const color = rules.settings.appearanceColor
const visibilityAction = allOf(rules.string, rules.content.tagAction)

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
        if (settings.publications.enabled && !settings.publications.home && !settings.publications.feed) {
            throw httpError(400, "Enable the publication homepage or Classic Feed in publication mode.")
        }
        if (!settings.payments.store.enabled) {
            settings.payments.checkout.enabled = false
        }

        return await new DatabaseQuery()
            .addSql(`
                LET $guard = fn::assert_payment_capabilities_can_be_disabled($id, $tokens.enabled, $subscriptions.enabled);

                UPDATE $id SET
                    admin.setup = $admin.setup,
                    admin.access = $admin.access,
                    admin.accounts.usernameChanges = $admin.accounts.usernameChanges,
                    admin.accounts.changeCooldown = $changeCooldown,
                    admin.accounts.sessionDuration = $sessionDuration,
                    admin.registration = $admin.registration,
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
            .addDuration("changeCooldown", settings.admin.accounts.changeCooldown)
            .addDuration("sessionDuration", settings.admin.accounts.sessionDuration)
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
        new RequestValidator("AppSettings")
            .fields(settings, {
                admin: objectRule({
                    setup: rules.boolean,
                    access: objectRule({ private: rules.boolean }),
                    accounts: objectRule({
                        usernameChanges: rules.boolean,
                        changeCooldown: rules.settings.changeCooldown,
                        sessionDuration: rules.settings.sessionDuration,
                    }),
                    registration: objectRule({
                        mode: allOf(rules.string, rules.registration.mode),
                        inviteExpiry: allOf(rules.string, rules.registration.inviteExpiry),
                    }),
                }),
                about: objectRule({ summary: rules.string }),
                appearance: objectRule({
                    mode: rules.settings.appearanceMode,
                    allowModeSwitch: rules.boolean,
                    colors: objectRule({
                        primary: color,
                        secondary: color,
                        link: color,
                        linkAlt: color,
                        info: color,
                        infoAlt: color,
                        success: color,
                        successAlt: color,
                        warning: color,
                        warningAlt: color,
                        danger: color,
                        dangerAlt: color,
                        light: color,
                        dark: color,
                    }),
                }),
                email: objectRule({
                    support: rules.string,
                    additional: rules.string,
                    spool: objectRule({
                        dailyLimit: rules.settings.emailDailyLimit,
                        batchLimit: rules.settings.emailBatchLimit,
                        maxRetries: rules.settings.emailMaxRetries,
                    }),
                }),
                moderation: objectRule({
                    perTopic: rules.settings.moderatorsPerTopic,
                    threshold: rules.settings.moderatorThreshold,
                    slowModes: arrayRule(rules.settings.slowModeInterval),
                }),
                voting: objectRule({
                    enabled: rules.boolean,
                    misleading: rules.boolean,
                    negative: rules.boolean,
                }),
                topics: objectRule({
                    perSubmission: rules.settings.topicsPerSubmission,
                    restrict: rules.boolean,
                    allowed: arrayRule(rules.string),
                }),
                feeds: objectRule({
                    search: rules.boolean,
                    discover: rules.boolean,
                    saved: rules.boolean,
                    topics: rules.boolean,
                    posts: rules.boolean,
                    links: rules.boolean,
                    threads: rules.boolean,
                    images: rules.boolean,
                    audio: rules.boolean,
                    video: rules.boolean,
                    polls: rules.boolean,
                    hot: objectRule({
                        recency: rules.settings.hotHours,
                        window: optionalRule(rules.settings.hotHours),
                    }),
                }),
                posts: enabledOnly,
                links: enabledOnly,
                threads: enabledOnly,
                publications: objectRule({
                    enabled: rules.boolean,
                    contributors: rules.boolean,
                    home: rules.boolean,
                    feed: rules.boolean,
                    threads: enabledOnly,
                }),
                media: objectRule({
                    tokens: enabledOnly,
                    images: objectRule({
                        enabled: rules.boolean,
                        uploadLimit: rules.settings.imageUploadLimit,
                        attachments: objectRule({
                            posts: rules.boolean,
                            threads: rules.boolean,
                            threadLimit: rules.settings.threadImageLimit,
                        }),
                    }),
                    gallery: enabledOnly,
                    audio: objectRule({
                        enabled: rules.boolean,
                        uploadLimit: rules.settings.audioUploadLimit,
                    }),
                    video: objectRule({
                        enabled: rules.boolean,
                        uploadLimit: rules.settings.videoUploadLimit,
                    }),
                }),
                polls: enabledOnly,
                tokens: enabledOnly,
                payments: objectRule({
                    checkout: enabledOnly,
                    store: enabledOnly,
                    products: enabledOnly,
                    subscriptions: enabledOnly,
                }),
                misc: objectRule({
                    feedback: objectRule({
                        enabled: rules.boolean,
                        allowAnonymous: rules.boolean,
                    }),
                }),
                content: objectRule({
                    visibility: objectRule(Object.fromEntries(rules.content.tag.values.map(tag => [tag, visibilityAction] as const))),
                }),
            } satisfies Record<Exclude<keyof AppSettings, "id">, ValidationRule>, { allowKeys: ["id"] })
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