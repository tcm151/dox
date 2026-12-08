export const baseTokenPrice = 5
export const baseTokenAmount = 1_024
export const tokenOfferings = [1, 2, 5, 10] as const
export type TokenMultiplier = typeof tokenOfferings[number]
export const tokenBalanceLimit = 65_536
export const mediaBytesPerToken = 32_768
export const referralReward = 64
export const awardCost = 64

export function useTokens(session: { user: { tokens: number } }) {
    return {
        canAward() {
            return session.user.tokens >= awardCost
        },
        canReceiveTokens(amount: number) {
            return amount >= 0 && session.user.tokens + amount <= tokenBalanceLimit
        },
        awardCost() {
            return awardCost
        },
        mediaBytesPerToken,
        referralReward,
        tokenBalanceLimit,
        baseTokenPrice,
        baseTokenAmount,
        tokenOfferings,
    }
}
