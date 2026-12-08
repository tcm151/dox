import type { CartItem } from "@@/shared/types/payments"

function isCartItem(value: unknown): value is CartItem {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return false
    return "product" in value && typeof value.product === "string"
        && "quantity" in value && typeof value.quantity === "number"
        && Number.isSafeInteger(value.quantity) && value.quantity > 0
}

export function useCart() {
    const session = getSession()
    const storageKey = computed(() => `store.cart:${session.user.id}`)

    const storedItems = useSessionStorage<unknown>(storageKey, [])
    
    const items = computed<CartItem[]>({
        get: () => Array.isArray(storedItems.value) ? storedItems.value.filter(isCartItem) : [],
        set: value => storedItems.value = value,
    })

    function add(product: string) {
        const existingItem = items.value.find(item => item.product === product)
        items.value = existingItem
            ? items.value.map(item => item.product === product
                ? { ...item, quantity: item.quantity + 1 }
                : item)
            : [...items.value, { product, quantity: 1 }]
    }

    function setQuantity(product: string, quantity: number) {
        if (!Number.isSafeInteger(quantity) || quantity < 1) {
            throw new RangeError("Cart quantity must be a positive safe integer.")
        }

        items.value = items.value.map(item => item.product === product
            ? { ...item, quantity }
            : item)
    }

    function remove(product: string) {
        items.value = items.value.filter(item => item.product !== product)
    }

    function clear() {
        items.value = []
    }

    return { items, add, setQuantity, remove, clear }
}
