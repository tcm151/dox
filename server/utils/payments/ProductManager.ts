import { createError } from "h3"
import type { Checkout, CheckoutItem, Product, TokenPackage } from "@@/shared/types/payments"
import type { CartItem, CreateProductCheckoutRequest, ProductDraftInput } from "@@/shared/types/requests"
import { rules } from "@@/shared/utils/Validator"
import { tokenBalanceLimit } from "../../../shared/utils/tokens"
import { RequestValidator } from "../repos/RequestValidator"

interface TokenCheckoutItem extends CheckoutItem {
    product: NonNullable<CheckoutItem["product"]>
    type: "tokens"
    fulfillment: { tokens: number }
}

type PreparedProductCheckout = Pick<CreateProductCheckoutRequest, "userId" | "items">

export class ProductManager {
    static async getProducts(): Promise<Product[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, type, status, key, version, name, price, billing, fulfillment, createdAt
                FROM product
                ORDER BY key ASC, version DESC
            `)
            .queryAll<Product>()
    }

    static async getActiveProductsByType(type: string): Promise<Product[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, type, status, key, version, name, price, billing, fulfillment, createdAt
                FROM product
                WHERE type = $type
                AND status = "active"
                ORDER BY key ASC, version DESC, price ASC
            `)
            .addParameter("type", type)
            .queryAll<Product>()
    }

    static async getProductsByIds(productIds: string[]): Promise<Product[]> {
        if (productIds.length === 0) return []

        return await new DatabaseQuery()
            .addSql(`
                SELECT id, type, status, key, version, name, price, billing, fulfillment, createdAt
                FROM product
                WHERE id IN $productIds
            `)
            .addRecords("productIds", productIds)
            .queryAll<Product>()
    }

    private static validateDraft(input: ProductDraftInput): void {
        const subscriptionIntervals = ["week", "month", "year"] as const

        new RequestValidator("Product")
            .object(input, "body", (v, draft) => {
                v.keys(draft, ["type", "key", "name", "price", "billing", "fulfillment"])
                v.string(draft.type, "type", { minLength: 1, maxLength: 64 })
                v.notEmpty(draft.type, "type")
                v.regex(draft.type, /^[a-z][a-z0-9-]*$/, "type")
                v.match(draft.key, rules.product.key, "key")
                v.notEmpty(draft.key, "key")
                v.regex(draft.key, /^[a-z][a-z0-9-]*$/, "key")
                v.match(draft.name, rules.product.name, "name")
                v.notEmpty(draft.name, "name")
                v.integer(draft.price, "price", { min: 0 })
                v.object(draft.billing, "billing", (v, billing) => {
                    v.keys(billing, ["mode", "interval"])
                    v.in(billing.mode, "mode", ["payment", "subscription"])
                    v.optional(billing.interval, (v, interval) => v.in(interval, "interval", subscriptionIntervals))
                    if (draft.type === "tokens") {
                        v.in(billing.mode, "mode", ["payment"])
                        v.test(billing.interval, interval => interval === undefined, "must be omitted for one-time token products", "interval")
                    }
                    if (draft.type === "membership") {
                        v.in(billing.mode, "mode", ["subscription"])
                        v.in(billing.interval, "interval", subscriptionIntervals)
                    }
                })
                v.object(draft.fulfillment, "fulfillment", (v, fulfillment) => {
                    if (draft.type === "tokens") {
                        v.match(fulfillment.tokens, rules.product.tokens, "tokens")
                    }
                    if (draft.type === "membership") {
                        v.recordId(fulfillment.tier, "tier", "subscriptionTier")
                    }
                    else {
                        v.test(fulfillment.tier, tier => tier === undefined, "must be omitted for this product type", "tier")
                    }
                    v.test(fulfillment.subscriptionTier, tier => tier === undefined, "use the tier field instead", "subscriptionTier")
                })
            })
            .confirm()
    }

    static async createDraft(input: ProductDraftInput): Promise<Product> {
        this.validateDraft(input)

        return await new DatabaseQuery()
            .addSql(`
                IF $tier != NONE AND !record::exists($tier) {
                    fn::http(400, "The selected subscription tier does not exist.");
                };

                LET $existingDraft = SELECT VALUE id
                    FROM ONLY product
                    WHERE key = $key AND status = "draft"
                    LIMIT 1;
                IF $existingDraft != NONE {
                    fn::http(409, "A draft version for this product already exists.");
                };

                LET $latestVersion = SELECT VALUE version
                    FROM ONLY product
                    WHERE key = $key
                    ORDER BY version DESC
                    LIMIT 1;

                LET $createdProduct = CREATE ONLY product SET
                    type = $type,
                    status = "draft",
                    key = $key,
                    version = ($latestVersion ?? 0) + 1,
                    name = $name,
                    price = $price,
                    billing = $billing,
                    fulfillment = $fulfillment;

                RETURN $createdProduct;
            `)
            .addTransaction()
            .addParameter("type", input.type)
            .addParameter("key", input.key)
            .addParameter("name", input.name)
            .addParameter("price", input.price)
            .addParameter("billing", input.billing)
            .addObject("fulfillment", input.fulfillment, ["tier"])
            .addRecord("tier", this.subscriptionTierId(input), true)
            .queryValue<Product>()
    }

    static async createVersion(sourceProductId: string): Promise<Product> {
        return await new DatabaseQuery()
            .addSql(`
                IF !record::exists($sourceProduct) {
                    fn::http(404, "Product not found.");
                };
                IF $sourceProduct.status = "draft" {
                    fn::http(409, "Create a new version from a published or archived product.");
                };

                LET $existingDraft = SELECT VALUE id
                    FROM ONLY product
                    WHERE key = $sourceProduct.key AND status = "draft"
                    LIMIT 1;
                IF $existingDraft != NONE {
                    fn::http(409, "A draft version for this product already exists.");
                };

                LET $latestVersion = SELECT VALUE version
                    FROM ONLY product
                    WHERE key = $sourceProduct.key
                    ORDER BY version DESC
                    LIMIT 1;
                LET $createdProduct = CREATE ONLY product SET
                    type = $sourceProduct.type,
                    status = "draft",
                    key = $sourceProduct.key,
                    version = ($latestVersion ?? 0) + 1,
                    name = $sourceProduct.name,
                    price = $sourceProduct.price,
                    billing = $sourceProduct.billing,
                    fulfillment = $sourceProduct.fulfillment;

                RETURN $createdProduct;
            `)
            .addTransaction()
            .addRecord("sourceProduct", sourceProductId)
            .queryValue<Product>()
    }

    static async updateDraft(productId: string, input: ProductDraftInput): Promise<Product> {
        this.validateDraft(input)

        return await new DatabaseQuery()
            .addSql(`
                IF $tier != NONE AND !record::exists($tier) {
                    fn::http(400, "The selected subscription tier does not exist.");
                };

                IF !record::exists($product) {
                    fn::http(404, "Product not found.");
                };
                IF $product.status != "draft" {
                    fn::http(409, "Only draft products can be edited.");
                };
                IF $product.key != $key {
                    fn::http(409, "A product key cannot be changed after creation.");
                };

                UPDATE $product SET
                    type = $type,
                    name = $name,
                    price = $price,
                    billing = $billing,
                    fulfillment = $fulfillment;

                RETURN $product.*;
            `)
            .addTransaction()
            .addRecord("product", productId)
            .addParameter("type", input.type)
            .addParameter("key", input.key)
            .addParameter("name", input.name)
            .addParameter("price", input.price)
            .addParameter("billing", input.billing)
            .addObject("fulfillment", input.fulfillment, ["tier"])
            .addRecord("tier", this.subscriptionTierId(input), true)
            .queryValue<Product>()
    }

    static async publishDraft(productId: string): Promise<Product> {
        return await new DatabaseQuery()
            .addSql(`
                IF !record::exists($product) {
                    fn::http(404, "Product not found.");
                };
                IF $product.status != "draft" {
                    fn::http(409, "Only draft products can be published.");
                };

                UPDATE product SET status = "archived"
                WHERE key = $product.key AND status = "active";
                UPDATE $product SET status = "active";

                RETURN $product.*;
            `)
            .addTransaction()
            .addRecord("product", productId)
            .queryValue<Product>()
    }

    static async archiveProduct(productId: string): Promise<Product> {
        return await new DatabaseQuery()
            .addSql(`
                IF !record::exists($product) {
                    fn::http(404, "Product not found.");
                };
                IF $product.status = "archived" {
                    fn::http(409, "Product is already archived.");
                };

                UPDATE $product SET status = "archived";
                RETURN $product.*;
            `)
            .addTransaction()
            .addRecord("product", productId)
            .queryValue<Product>()
    }

    static async getTokenPackageOffers(): Promise<TokenPackage[]> {
        return (await this.getActiveProductsByType("tokens"))
            .map(product => this.asTokenPackageOffer(product))
    }

    static async prepareTokenCheckout(userId: string, items: CartItem[]): Promise<PreparedProductCheckout> {
        if (items.length === 0 || items.length > 4) {
            throw httpError(400, "Choose between one and four token packages.")
        }

        const productIds = [...new Set(items.map(item => item.product))]
        const products = await this.getProductsByIds(productIds)
        const productsById = new Map(products.map(product => [product.id, product]))
        if (productsById.size !== productIds.length) {
            throw httpError(400, "One or more token packages are not available.")
        }

        const getOffer = (productId: string) => {
            const product = productsById.get(productId)
            if (!product || product.status !== "active" || product.type !== "tokens" || product.billing.mode !== "payment") {
                throw httpError(400, "This token package is not available.")
            }
            return this.asTokenPackageOffer(product)
        }

        const checkoutItems = items.map(({ product: productId, quantity }) => {
            const offer = getOffer(productId)
            return {
                name: offer.name,
                price: offer.price,
                quantity,
                product: offer.id,
                type: offer.type,
                fulfillment: offer.fulfillment,
                status: "pending" as const,
            }
        })
        const totalTokens = checkoutItems.reduce((total, item) => total + item.fulfillment.tokens * item.quantity, 0)
        await this.hasWalletCapacity(userId, totalTokens)

        return { userId, items: checkoutItems }
    }

    static async prepareTokenRetryCheckout(userId: string, checkout: Checkout): Promise<PreparedProductCheckout> {
        if (checkout.mode !== "payment" || !this.areTokenCheckoutItems(checkout.items)) {
            throw httpError(404, "Token purchase not found.")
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
        await this.hasWalletCapacity(userId, totalTokens)

        return {
            userId,
            items: checkout.items.map(item => ({
                name: item.name,
                price: item.price,
                quantity: item.quantity,
                product: item.product,
                type: item.type,
                fulfillment: item.fulfillment,
                status: "pending" as const,
            })),
        }
    }

    static prepareProductCheckoutRetry(userId: string, checkout: Checkout): PreparedProductCheckout {
        if (checkout.mode !== "payment") {
            throw httpError(404, "Product purchase not found.")
        }
        if (checkout.status !== "expired" && checkout.status !== "failed") {
            throw createError({
                statusCode: 409,
                statusMessage: "Only expired or failed checkouts can be retried.",
            })
        }

        return { userId, items: checkout.items }
    }

    static async fulfillTokenCheckout(checkout: Pick<Checkout, "id" | "mode" | "items">): Promise<void> {
        if (checkout.mode !== "payment") return
        if (!this.areTokenCheckoutItems(checkout.items)) {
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

    private static asTokenPackageOffer(product: Product): TokenPackage {
        const tokenAmount = product.fulfillment.tokens
        if (product.type !== "tokens" || product.status !== "active" || product.billing.mode !== "payment"
            || typeof tokenAmount !== "number" || !Number.isSafeInteger(tokenAmount)
            || tokenAmount <= 0 || tokenAmount > tokenBalanceLimit) {
            throw createError({
                statusCode: 500,
                statusMessage: "The active token product has an invalid billing or fulfillment definition.",
            })
        }

        return product as TokenPackage
    }

    private static subscriptionTierId(input: ProductDraftInput): string | undefined {
        const tier = input.fulfillment.tier
        return typeof tier === "string" ? tier : undefined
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

    private static async fulfillTokenCheckoutItem(checkoutId: string, order: number): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($checkout) {
                    fn::http(404, "Checkout not found.");
                };
                LET $openAdjustment = $checkout.adjustments[WHERE
                    ($this.kind = "provider_adjustment" AND $this.status = "review")
                    OR ($this.kind = "voluntary_refund" AND $this.status IN ["pending", "review"])
                ].first();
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
                    IF $checkout.user.tokens + $tokens <= $tokenBalanceLimit {
                        UPDATE $checkout
                            SET items[$order].status = "fulfilled";

                        UPDATE $checkout.user
                            SET tokens += $tokens;

                        CREATE ONLY paymentHistory SET
                            actor = $checkout.user,
                            target = $checkout,
                            order = $order,
                            action = "tokens.credited",
                            details = { product: $item.product, tokens: $tokens };
                    }
                    ELSE {
                        UPDATE $checkout
                            SET items[$order].status = "pending";

                        LET $deferred = $checkout.history[WHERE $this.order = $order AND $this.action = "tokens.deferred"].first();

                        IF $deferred = NONE {
                            CREATE ONLY paymentHistory SET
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
            .addParameter("order", order)
            .addParameter("tokenBalanceLimit", tokenBalanceLimit)
            .queryValue<{ checkoutId: string, order: number }>()
    }
}
