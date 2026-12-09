import { createError } from "h3"
import type { CheckoutItem, Checkout, CartItem, CreateProductCheckoutRequest, PaymentProviderConfig, Product, TokenPackageOffer } from "@@/shared/types/payments"
import { tokenBalanceLimit } from "../../../shared/utils/tokens"
import { PaymentManager } from "./PaymentManager"
import { ProductManager } from "./ProductManager"

interface TokenCheckoutItem extends CheckoutItem {
    product: NonNullable<CheckoutItem["product"]>
    type: "tokens"
    fulfillment: { tokens: number }
}

export class ProductPurchaseWorkflow {
    constructor(private readonly config: PaymentProviderConfig) {}

    static async getTokenPackageOffers(): Promise<TokenPackageOffer[]> {
        return (await ProductManager.getActiveProductsByType("tokens"))
            .map(product => ProductPurchaseWorkflow.asTokenPackageOffer(product))
    }

    async prepareRetryCheckout(userId: string, checkoutId: string): Promise<CreateProductCheckoutRequest> {
        const checkout = await new PaymentManager(this.config)
            .getCheckoutForUser(userId, checkoutId)

            if (checkout.mode !== "payment" || !ProductPurchaseWorkflow.areTokenCheckoutItems(checkout.items)) {
            throw createError({ statusCode: 404, statusMessage: "Token purchase not found." })
        }
        if (checkout.status !== "expired" && checkout.status !== "failed") {
            throw createError({
                statusCode: 409,
                statusMessage: "Only expired or failed checkouts can be retried.",
            })
        }

        const totalTokens = checkout.items.reduce((total, item) => {
            return total + item.fulfillment.tokens * item.quantity
        }, 0)
        await ProductPurchaseWorkflow.hasWalletCapacity(userId, totalTokens)

        return {
            userId,
            items: checkout.items.map(item => ({
                name: item.name,
                price: item.price,
                quantity: item.quantity,
                product: item.product,
                type: item.type,
                fulfillment: item.fulfillment,
                status: "pending",
            })),
            currency: checkout.currency,
        }
    }

    async prepareCheckout(userId: string, items: CartItem[]): Promise<CreateProductCheckoutRequest> {
        if (items.length === 0 || items.length > 4) {
            throw createError({ statusCode: 400, statusMessage: "Choose between one and four token packages." })
        }

        const productIds = [...new Set(items.map(item => item.product))]
        const products = await ProductManager.getProductsByIds(productIds)
        const productsById = new Map(products.map(product => [product.id, product]))
        if (productsById.size !== productIds.length) {
            throw createError({ statusCode: 400, statusMessage: "One or more token packages are not available." })
        }

        const getOffer = (productId: string) => {
            const product = productsById.get(productId)
            if (!product || product.status !== "active" || product.type !== "tokens" || product.billing.mode !== "payment") {
                throw createError({ statusCode: 400, statusMessage: "This token package is not available." })
            }
            return ProductPurchaseWorkflow.asTokenPackageOffer(product)
        }

        const checkoutItems = items.map(({ product: productId, quantity }) => {
            const product = getOffer(productId)
            return {
                name: product.name,
                price: product.price,
                quantity,
                product: product.id,
                type: product.type,
                fulfillment: product.fulfillment,
                status: "pending" as const,
            }
        })
        const totalTokens = items.reduce((total, item) => total + getOffer(item.product).fulfillment.tokens * item.quantity, 0)
        await ProductPurchaseWorkflow.hasWalletCapacity(userId, totalTokens)

        return {
            userId,
            items: checkoutItems,
            currency: this.config.payments.currency,
        }
    }

    async fulfillCheckout(checkout: Checkout): Promise<void> {
        if (checkout.mode !== "payment") return
        if (!ProductPurchaseWorkflow.areTokenCheckoutItems(checkout.items)) {
            if (!checkout.items.some(item => item.product)) return
            throw createError({
                statusCode: 500,
                statusMessage: "This product checkout has an unsupported fulfillment type.",
            })
        }

        for (const [order, item] of checkout.items.entries()) {
            if (item.type === "tokens" && item.product && item.status === "pending") {
                await this.fulfillTokenCheckoutItem(checkout.id, order)
            }
        }
    }

    async retryPending(): Promise<void> {
        const checkouts = await new DatabaseQuery()
            .addSql(`
                SELECT id, items
                FROM checkout
                WHERE provider.id = $provider
                AND status = "complete"
                AND array::any(items, |$item| $item.status = "pending" AND $item.type = "tokens")
                ORDER BY createdAt ASC
            `)
            .addParameter("provider", this.config.payments.provider)
            .queryAll<Pick<Checkout, "id" | "items">>()

        for (const checkout of checkouts) {
            for (const [order, item] of checkout.items.entries()) {
                if (item.type === "tokens" && item.product && item.status === "pending") {
                    await this.fulfillTokenCheckoutItem(checkout.id, order)
                }
            }
        }
    }

    private static asTokenPackageOffer(product: Product): TokenPackageOffer {
        const tokenAmount = product.fulfillment.tokens
        if (product.type !== "tokens" || product.status !== "active" || product.billing.mode !== "payment"
            || typeof tokenAmount !== "number" || !Number.isSafeInteger(tokenAmount)
            || tokenAmount <= 0 || tokenAmount > tokenBalanceLimit) {
            throw createError({
                statusCode: 500,
                statusMessage: "The active token product has an invalid billing or fulfillment definition.",
            })
        }
        return product as TokenPackageOffer
    }

    private static areTokenCheckoutItems(items: CheckoutItem[]): items is TokenCheckoutItem[] {
        return items.length > 0 && items.every((item) => {
            const tokenAmount = item.fulfillment?.tokens
            return typeof item.product === "string"
                && item.type === "tokens"
                && typeof tokenAmount === "number"
                && Number.isSafeInteger(tokenAmount)
                && tokenAmount > 0
                && tokenAmount <= tokenBalanceLimit
        })
    }

    private static async hasWalletCapacity(userId: string, tokens: number): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($user) {
                    fn::http(404, "User not found.");
                };
                IF $user.tokens + $tokens > $tokenBalanceLimit {
                    fn::http(409, "These token packages would exceed your wallet capacity.");
                };
                RETURN { tokens: $user.tokens };
            `)
            .addTransaction()
            .addRecord("user", userId)
            .addParameter("tokens", tokens)
            .addParameter("tokenBalanceLimit", tokenBalanceLimit)
            .queryValue<{ tokens: number }>()
    }

    private async fulfillTokenCheckoutItem(checkoutId: string, order: number): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($checkout) {
                    fn::http(404, "Checkout not found.");
                };
                LET $openAdjustment = (
                    SELECT id
                    FROM ONLY paymentAdjustment
                    WHERE provider = $provider
                    AND target = $checkout
                    AND (
                        (kind = "provider_adjustment" AND status = "review")
                        OR (kind = "voluntary_refund" AND status IN ["pending", "provider_succeeded", "review"])
                    )
                    LIMIT 1
                );
                LET $item = $checkout.items[$order];
                IF $checkout.status = "complete" AND $openAdjustment = NONE AND $item = NONE {
                    fn::http(404, "Checkout item not found.");
                };
                IF $checkout.status = "complete"
                    AND $openAdjustment = NONE
                    AND $item != NONE
                    AND $item.product != NONE
                    AND $item.type = "tokens"
                    AND $item.status = "pending" {
                    IF $item.fulfillment.tokens = NONE {
                        fn::http(500, "The token checkout snapshot has no fulfillment amount.");
                    };
                    LET $tokens = $item.fulfillment.tokens * $item.quantity;
                    IF !record::exists($checkout.user) {
                        fn::http(404, "Checkout owner not found.");
                    };
                    LET $hasWalletCapacity = $checkout.user.tokens + $tokens <= $tokenBalanceLimit;
                    IF $hasWalletCapacity {
                        UPDATE $checkout SET items[$order].status = "fulfilled";
                        UPDATE $checkout.user SET tokens += $tokens;
                        CREATE ONLY purchaseHistory SET
                            actor = $checkout.user,
                            target = $checkout,
                            order = $order,
                            action = "tokens.credited",
                            details = { product: $item.product, tokens: $tokens };
                    };
                    IF !$hasWalletCapacity {
                        UPDATE $checkout SET items[$order].status = "pending";
                        LET $deferred = SELECT id
                            FROM ONLY purchaseHistory
                            WHERE target = $checkout
                            AND order = $order
                            AND action = "tokens.deferred"
                            LIMIT 1;
                        IF $deferred = NONE {
                            CREATE ONLY purchaseHistory SET
                                actor = $checkout.user,
                                target = $checkout,
                                order = $order,
                                action = "tokens.deferred",
                                details = { product: $item.product, tokens: $tokens, reason: "wallet_capacity" };
                        };
                    };
                };
                RETURN { checkoutId: $checkout, order: $order };
            `)
            .addTransaction()
            .addRecord("checkout", checkoutId)
            .addParameter("provider", this.config.payments.provider)
            .addParameter("order", order)
            .addParameter("tokenBalanceLimit", tokenBalanceLimit)
            .queryValue<{ checkoutId: string, order: number }>()
    }
}
