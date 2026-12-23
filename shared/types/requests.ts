import type { ContentType, ContentTag, DraftType, FeedMatchMode, Post, Publication, SortType, Topic, User, UserSettings, VisibilityMode } from "./index"
import type { Checkout, CheckoutItem, PaymentAdjustment, PaymentAdjustmentReason, PaymentAdjustmentResource, PaymentAdjustmentStatus, Product, Subscription, SubscriptionInvoice, SubscriptionInterval } from "./payments"

export interface RegisterRequest {
    email: string
    username: string
    password: string
    referral?: string
    registration?: string
}

export interface CreatePostRequest {
    title: string
    content: string
    tags?: ContentTag[]
    replyTo?: string
    topics: string[]
    images?: string[]
    requiredTier?: string
    publicExcerpt?: string
    previewImage?: string
}

export interface CreateCommentRequest {
    context: string
    content: string
    replyTo: string
    tags?: ContentTag[]
}

export interface CreateThreadRequest {
    content: string
    tags?: ContentTag[]
    topics: string[]
    images?: string[]
}

export type ReplyToThreadRequest = Pick<CreateThreadRequest, "content" | "tags">

export type QuoteThreadRequest = ReplyToThreadRequest & Partial<Pick<CreateThreadRequest, "topics">>

export interface CreateLinkRequest {
    title: string
    description?: string
    url: string
    tags?: ContentTag[]
    topics: string[]
}

export interface PublishGalleryRequest {
    images: string[]
    title: string
    description: string
    tags?: ContentTag[]
    topics: string[]
}

export interface PublishRecordingRequest {
    media: string
    title: string
    description: string
    tags?: ContentTag[]
    topics: string[]
}

export interface CreateDraftRequest {
    type?: DraftType
    title?: string
    content?: string
    tags?: ContentTag[]
    replyTo?: string
    quote?: string
    topics: string[]
    images?: string[]
    url?: string
    description?: string
    requiredTier?: string
    publicExcerpt?: string
    previewImage?: string
    media?: string
}

export type UpdateDraftRequest = CreateDraftRequest

export interface SavedFeedInput {
    name: string
    description: string
    users: string[]
    topics: string[]
    types: ContentType[]
    mode: FeedMatchMode
    sort: SortType
    visibility: VisibilityMode
}

export interface UpdateTopicRequest {
    description: string
    moderation: Topic["moderation"]
    rules: string
}

export type UpdateProfileRequest = Pick<User, "name" | "link" | "description">

export interface CreateAlertRequest {
    target: string
}

export type UpdateUserSettingsRequest = Pick<UserSettings, "notifications" | "feed" | "comments" | "privacy" | "ui"> & {
    content: Pick<UserSettings["content"], "visibility">
}

export interface UserProfileView extends Pick<User, "id" | "name" | "photo" | "link" | "description" | "topics" | "followers" | "following" | "dateJoined" | "visits" | "votes" | "score"> {
    visible: boolean
    membership?: {
        status: "active"
    }
}

export interface ProductDraftInput {
    type: string
    key: string
    name: string
    price: number
    billing: Product["billing"]
    fulfillment: Product["fulfillment"]
}

export interface SubscriptionTierDraftInput {
    name: string
    level: number
}

export interface PublicationDraftInput {
    name: string
}

export type PublicationUpdateInput = Pick<Publication, "name" | "description" | "prompt">

type PublicationStoryMetrics = Pick<Post, "id" | "title" | "visits"> & {
    publishedAt: Post["time"]
    comments: number
}

export interface PublicationAnalytics {
    totals: {
        stories: {
            total: number
            recent: number
            members: number
        }
        visits: number
        comments: number
        followers: number
    }
    latest: PublicationStoryMetrics[]
    mostVisited: PublicationStoryMetrics[]
    mostDiscussed: PublicationStoryMetrics[]
}

export interface ProductCatalog<T extends Product> {
    currency: string
    offers: T[]
}

export interface CartItem {
    product: string
    quantity: number
}

export interface CartCheckoutRequest {
    items: CartItem[]
}

export interface CreateProductCheckoutRequest {
    userId: string
    items: CheckoutItem[]
    currency: string
}

export interface CreateSubscriptionCheckoutRequest {
    userId: string
    item: CheckoutItem & { product: string }
    currency: string
}

export interface CheckoutResult {
    url?: string
    status: "redirect" | "complete" | "expired"
    mode: Checkout["mode"]
    sessionId?: string
}

export interface CheckoutCancellationResult {
    status: "awaiting_provider_event"
}

export interface CheckoutPurchaseHistoryItem extends Pick<Checkout, "id" | "user" | "provider" | "mode" | "items" | "status" | "total" | "currency" | "expiresAt" | "completedAt" | "createdAt" | "updatedAt"> {
    refundStatus?: PaymentAdjustmentStatus
}

export type MembershipHistoryAdjustment = Pick<PaymentAdjustment, "kind" | "status">

export interface MembershipHistoryInvoice extends Pick<SubscriptionInvoice, "id" | "status" | "amount" | "currency" | "periodEnd" | "paidAt"> {
    adjustments?: MembershipHistoryAdjustment[]
}

export interface MembershipHistoryItem extends Pick<Subscription, "id" | "status" | "expiresAt" | "cancelAtExpiry" | "canceledAt"> {
    currency: Checkout["currency"]
    latestInvoiceId: SubscriptionInvoice["id"] | null
    invoices: MembershipHistoryInvoice[]
    adjustments: MembershipHistoryAdjustment[]
    offer: {
        name: Checkout["items"][number]["name"]
        price: Checkout["items"][number]["price"]
        interval?: SubscriptionInterval
    }
}

interface PaymentAdjustmentReviewBase {
    id: string
    target: string
    owner: { id: string, name: string, tokens: number }
    amount: number
    currency: string
    reservedTokens: number
    providerResourceId?: string
    createdAt: string
    updatedAt?: string
}

interface VoluntaryRefundReview extends PaymentAdjustmentReviewBase {
    kind: "voluntary_refund"
    status: "pending" | "completed" | "failed" | "canceled" | "review"
    targetType: "checkout" | "subscriptionInvoice"
    reason?: "insufficient_balance" | "provider_conflict"
    cancelAtPeriodEnd?: never
}

interface MembershipCancellationReview extends PaymentAdjustmentReviewBase {
    kind: "membership_cancellation"
    status: "pending" | "completed" | "failed" | "review"
    targetType: "subscription"
    reason?: never
    cancelAtPeriodEnd: boolean
}

export type PaymentAdjustmentReview = VoluntaryRefundReview | MembershipCancellationReview

export type PaymentOperationResolution = "provider_succeeded" | "provider_failed" | "provider_canceled" | "no_action"

interface PaymentRecoveryBase {
    id: string
    reason?: PaymentAdjustmentReason
}

interface VoluntaryRefundRecovery extends PaymentRecoveryBase {
    kind: "voluntary_refund"
    targetType: "checkout" | "subscriptionInvoice"
    owner: { name: string, tokens: number }
    amount: number
    currency: string
    tokenAmount: number
    tokensReserved: boolean
    providerPaymentId?: string
    providerResourceId?: string
}

interface MembershipCancellationRecovery extends PaymentRecoveryBase {
    kind: "membership_cancellation"
    targetType: "subscription"
    owner: { name: string }
    providerSubscriptionId?: string
    providerResourceId?: string
    cancelAtPeriodEnd?: boolean
    linkedRefundStatus?: PaymentAdjustmentStatus
}

export type PaymentRecovery = VoluntaryRefundRecovery | MembershipCancellationRecovery

export interface ProviderAdjustmentReview {
    id: string
    targetType: "checkout" | "subscriptionInvoice"
    owner: { name: string, tokens: number }
    kind: PaymentAdjustmentResource["kind"]
    amount: number
    currency: string
    creditedTokens: number
    reason?: PaymentAdjustmentReason
}
