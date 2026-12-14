import type { Session } from "@@/shared/types"

declare module "h3" {
    interface H3EventContext {
        auth?: {
            source: "bearer" | "cookie"
            session: Session
        }
    }
}
