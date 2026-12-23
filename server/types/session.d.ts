import type { AuthenticatedSession } from "@@/server/utils/repos/SessionManager"

declare module "h3" {
    interface H3EventContext {
        auth?: {
            source: "bearer" | "cookie"
            session: AuthenticatedSession
        }
    }
}
