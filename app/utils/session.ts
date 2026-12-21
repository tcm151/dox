import { skipHydrate } from "pinia"
import type { Profile, SessionIdentity } from "@@/shared/types"

interface Tokens {
    access: string
    refresh?: string | undefined
}

type AccountSave = {
    headers: { Authorization: string }
    isCurrent: () => boolean
}

function emptyProfile(identity?: SessionIdentity): Profile {
    return {
        id: identity?.id ?? "user:temp",
        name: identity?.name ?? "",
        alerts: [],
        topics: { following: [], moderates: [] },
        followers: [],
        following: [],
        visits: 0,
        dateJoined: "",
        tokens: 0,
        score: 0,
        roles: identity?.roles ?? [],
        traits: identity?.traits ?? [],
        votes: {
            positive: [],
            misleading: [],
            negative: [],
            awards: [],
            saves: [],
        },
    }
}

function getServerIdentity(): SessionIdentity | undefined {
    if (!import.meta.server) return undefined
    const user = useRequestEvent()?.context.auth?.session.account.user
    if (!user) return undefined
    return {
        id: user.id,
        name: user.name,
        roles: user.roles,
        traits: user.traits,
    }
}

export function useLogin() {
    const events = useEvents()
    const accounts = useLocalStorage<unknown[]>("profiles", [])

    function open() {
        events.publish(accounts.value.length > 0 ? Trigger.toggleUserManager : Trigger.toggleLogin)
    }

    return { open }
}

export function openEditor(editor: "post" | "thread" | "link" | "image" | "recording") {
    if (!getSession().isAuthenticated) {
        useHints().addWarning("Sign in to submit content.")
        return
    }

    return navigateTo(`/editor/${editor}`)
}

export const getSession = defineStore("session", () => {
    const hints = useHints()
    const events = useEvents()

    //> SESSION
    const authenticated = useLocalStorage<boolean>("authenticated", false)
    const serverIdentity = useState<SessionIdentity | undefined>("session.identity", getServerIdentity)
    const isAuthenticated = computed(() => authenticated.value || serverIdentity.value !== undefined)
    const tokens = useLocalStorage<Tokens>("tokens", { access: "" })
    // Storage can receive a new token before the corresponding profile finishes loading.
    let authenticatedToken = tokens.value.access
    const user = useSessionStorage<Profile>("user", () => emptyProfile(serverIdentity.value))
    if (import.meta.client && serverIdentity.value && user.value.id !== serverIdentity.value.id) {
        user.value = emptyProfile(serverIdentity.value)
    }
    const identity = computed<SessionIdentity | undefined>(() => {
        if (serverIdentity.value) return serverIdentity.value
        if (!authenticated.value || user.value.id === "user:temp") return undefined
        return {
            id: user.value.id,
            name: user.value.name,
            roles: user.value.roles,
            traits: user.value.traits,
        }
    })

    function moderates(topicIds: string | string[]): boolean {
        if (!hasRole(user.value, "moderator")) return false
        const topics = Array.isArray(topicIds) ? topicIds : [topicIds]
        return topics.every(topic => user.value.topics.moderates.includes(topic))
    }

    function moderatesAny(topicIds: string[]): boolean {
        return topicIds.some(topic => moderates(topic))
    }

    function hasAlertFor(target: string): boolean {
        return user.value.alerts.includes(target)
    }

    function hasTier(requiredLevel: number): boolean {
        const membershipTier = user.value.membership?.tier
        return user.value.roles.includes("admin")
            || user.value.roles.includes("author")
            || (membershipTier !== undefined && membershipTier >= requiredLevel)
    }

    async function refreshProfile(): Promise<void> {
        const accessToken = tokens.value.access
        const profile = await useApi<Profile>("/api/profile")
        if (isAuthenticated.value && tokens.value.access === accessToken && user.value.id === profile.id) {
            user.value = profile
            serverIdentity.value = {
                id: profile.id,
                name: profile.name,
                roles: profile.roles,
                traits: profile.traits,
            }
        }
    }

    const accountBusy = ref(false)
    const accountDrafts = new Set<() => boolean>()

    function trackAccountDraft(isDirty: () => boolean) {
        accountDrafts.add(isDirty)
        onScopeDispose(() => accountDrafts.delete(isDirty))
    }

    async function requestAccountSwitch(action: () => Promise<void>) {
        if (accountBusy.value) return

        const accessToken = tokens.value.access
        const wasAuthenticated = isAuthenticated.value
        const switchAccount = async () => {
            if (accountBusy.value || tokens.value.access !== accessToken || isAuthenticated.value !== wasAuthenticated) return
            accountBusy.value = true
            try {
                await action()
            }
            finally {
                accountBusy.value = false
            }
        }

        if ([...accountDrafts].some(isDirty => isDirty())) {
            events.publish(Trigger.showPopup, {
                title: "Discard Unsaved Changes?",
                message: "Switching accounts will discard your unsaved profile changes.",
                accept: switchAccount,
            })
            return
        }

        await switchAccount()
    }

    async function saveAccount(action: (save: AccountSave) => Promise<void>): Promise<void> {
        const accessToken = tokens.value.access
        const userId = user.value.id
        const isCurrent = () => isAuthenticated.value && tokens.value.access === accessToken && user.value.id === userId
        if (accountBusy.value || !accessToken || authenticatedToken !== accessToken || !isAuthenticated.value) {
            hints.addWarning("Wait until your account is ready before saving.")
            return
        }

        accountBusy.value = true
        try {
            await action({ headers: { Authorization: accessToken }, isCurrent })
        }
        finally {
            accountBusy.value = false
        }
    }

    //> AUTH
    async function authenticate(existingToken?: string): Promise<boolean> {
        try {
            let token = existingToken ?? tokens.value.access
            user.value = await useApi<Profile>("/api/profile/authenticate", {
                headers: {
                    Authorization: token
                }
            })
            tokens.value = { access: token }
            authenticatedToken = token
            authenticated.value = true
            serverIdentity.value = {
                id: user.value.id,
                name: user.value.name,
                roles: user.value.roles,
                traits: user.value.traits,
            }
            events.publish(Trigger.authenticatedUser, {
                user: user.value,
                token: tokens.value.access,
            })
            return true
        }
        catch (error: any) {
            if (isError(error) && error.statusCode !== 401) {
                hints.addError(error.message, error)
            }
            return false
        }
    }

    async function login(id: string, password: string): Promise<void> {
        let result = await useApi<{ user: Profile, tokens: Tokens }>("/api/profile/login", {
            headers: {
                Authorization: btoa(`${id}:${password}`),
            }
        })
        user.value = result.user
        tokens.value = result.tokens
        authenticatedToken = result.tokens.access
        authenticated.value = true
        serverIdentity.value = {
            id: user.value.id,
            name: user.value.name,
            roles: user.value.roles,
            traits: user.value.traits,
        }
        events.publish(Trigger.authenticatedUser, {
            user: user.value,
            token: tokens.value.access,
        })
    }

    function clearLocalSession(clear: boolean): void {
        user.value.topics.moderates = []
        events.publish(Trigger.userLoggedOut, { user: user.value, clear })
        authenticated.value = false
        authenticatedToken = ""
        serverIdentity.value = undefined
        if (clear) {
            tokens.value = { access: "" }
            user.value = emptyProfile()
        }
    }

    async function syncAcrossTabs(event: StorageEvent): Promise<void> {
        if (event.key === "authenticated" && event.newValue === "false") {
            if (isAuthenticated.value) clearLocalSession(false)
            return
        }
        if (event.key !== "tokens") return

        let accessToken = ""
        if (event.newValue) {
            try {
                const value: unknown = JSON.parse(event.newValue)
                if (value && typeof value === "object" && "access" in value && typeof value.access === "string") {
                    accessToken = value.access
                }
            }
            catch (error) {
                hints.addError("Unable to synchronize the active profile across tabs.", error)
                return
            }
        }

        if (!accessToken) {
            if (isAuthenticated.value || user.value.id !== "user:temp") clearLocalSession(true)
            return
        }

        if (tokens.value.access !== accessToken) tokens.value = { access: accessToken }
        if (!await authenticate(accessToken)) clearLocalSession(false)
    }

    async function syncInitialSession(): Promise<void> {
        const accessToken = tokens.value.access
        if (!accessToken) {
            if (serverIdentity.value) clearLocalSession(false)
            return
        }

        const needsProfile = serverIdentity.value && user.value.id !== serverIdentity.value.id
        const missingProfile = authenticated.value && user.value.id === "user:temp"
        if (needsProfile || missingProfile || (serverIdentity.value && !authenticated.value)) {
            if (!await authenticate(accessToken)) clearLocalSession(false)
        }
    }

    function invalidateToken(accessToken: string): boolean {
        if (!accessToken || !isAuthenticated.value || tokens.value.access !== accessToken) return false

        clearLocalSession(true)
        return true
    }

    async function logout(clear: boolean) {
        await useApi('/api/profile/logout', {
            body: {
                clear: clear
            }
        })
        clearLocalSession(clear)
        return navigateTo("/feed")
    }

    return {
        user: skipHydrate(user),
        tokens: skipHydrate(tokens),
        isAuthenticated: skipHydrate(isAuthenticated),
        identity,
        moderates,
        moderatesAny,
        hasTier,
        hasAlertFor,
        refreshProfile,
        trackAccountDraft,
        requestAccountSwitch,
        saveAccount,
        accountBusy,
        authenticate,
        login,
        logout,
        invalidateToken,
        syncAcrossTabs,
        syncInitialSession,
    }
})
