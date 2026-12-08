import { beforeEach, describe, expect, it } from "vitest"
import { useTokens } from "../../shared/utils/tokens"

const session = { user: { tokens: 0 } }
let tokens: ReturnType<typeof useTokens>

beforeEach(() => {
    session.user.tokens = 0
    tokens = useTokens(session)
})

describe("useTokens", () => {
    it.each([
        { balance: 63, canAfford: false },
        { balance: 64, canAfford: true },
        { balance: 100, canAfford: true },
    ])("checks award affordability at balance $balance", ({ balance, canAfford }) => {
        session.user.tokens = balance
        expect(tokens.canAward()).toBe(canAfford)
    })

    it.each([
        { balance: 65_535, amount: 1, canFit: true },
        { balance: 65_536, amount: 0, canFit: true },
        { balance: 65_536, amount: 1, canFit: false },
        { balance: 100, amount: -1, canFit: false },
    ])("checks whether a token credit fits at balance $balance", ({ balance, amount, canFit }) => {
        session.user.tokens = balance
        expect(tokens.canReceiveTokens(amount)).toBe(canFit)
    })

    it("returns the transfer cost", () => {
        expect(tokens.awardCost()).toBe(64)
    })
})
