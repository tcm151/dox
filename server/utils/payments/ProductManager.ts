import type { Product, ProductDraftInput } from "@@/shared/types/payments"
import { tokenBalanceLimit } from "../../../shared/utils/tokens"
import { Validator } from "../../../shared/utils/Validator"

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
                ORDER BY price ASC, key ASC, version DESC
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

        new Validator("Product")
            .object(input, "body", (v, draft) => {
                v.keys(draft, ["type", "key", "name", "price", "billing", "fulfillment"])
                v.string(draft.type, "type", { minLength: 1, maxLength: 64 })
                v.notEmpty(draft.type, "type")
                v.regex(draft.type, /^[a-z][a-z0-9-]*$/, "type")
                v.string(draft.key, "key", { minLength: 1, maxLength: 64 })
                v.notEmpty(draft.key, "key")
                v.regex(draft.key, /^[a-z][a-z0-9-]*$/, "key")
                v.string(draft.name, "name", { minLength: 1, maxLength: 128 })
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
                        v.integer(fulfillment.tokens, "tokens", { min: 1, max: tokenBalanceLimit })
                    }
                    if (draft.type === "membership") {
                        v.string(fulfillment.tier, "tier", { minLength: 1, maxLength: 64 })
                        v.notEmpty(fulfillment.tier, "tier")
                    }
                })
            })
            .confirm()
    }

    static async createDraft(input: ProductDraftInput): Promise<Product> {
        this.validateDraft(input)

        return await new DatabaseQuery()
            .addSql(`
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

                LET $createdProducts = CREATE product SET
                    type = $type,
                    status = "draft",
                    key = $key,
                    version = ($latestVersion ?? 0) + 1,
                    name = $name,
                    price = $price,
                    billing = $billing,
                    fulfillment = $fulfillment;

                RETURN array::first($createdProducts);
            `)
            .addTransaction()
            .addParameter("type", input.type)
            .addParameter("key", input.key)
            .addParameter("name", input.name)
            .addParameter("price", input.price)
            .addParameter("billing", input.billing)
            .addParameter("fulfillment", input.fulfillment)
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
                LET $createdProducts = CREATE product SET
                    type = $sourceProduct.type,
                    status = "draft",
                    key = $sourceProduct.key,
                    version = ($latestVersion ?? 0) + 1,
                    name = $sourceProduct.name,
                    price = $sourceProduct.price,
                    billing = $sourceProduct.billing,
                    fulfillment = $sourceProduct.fulfillment;

                RETURN array::first($createdProducts);
            `)
            .addTransaction()
            .addRecord("sourceProduct", sourceProductId)
            .queryValue<Product>()
    }

    static async updateDraft(productId: string, input: ProductDraftInput): Promise<Product> {
        this.validateDraft(input)

        return await new DatabaseQuery()
            .addSql(`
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
            .addParameter("fulfillment", input.fulfillment)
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
}
