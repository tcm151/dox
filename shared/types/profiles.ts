import type { User } from "./index"

export type UserProfileView = Omit<Pick<User, "id" | "name" | "link" | "description" | "topics" | "followers" | "following" | "dateJoined" | "visits" | "votes" | "score">, "visible"> & {
    visible: boolean
    membership?: {
        status: "active"
    }
}
