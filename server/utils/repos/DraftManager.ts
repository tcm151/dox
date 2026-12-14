import type { Draft, User } from "@@/shared/types"
import type { CreateDraftRequest, UpdateDraftRequest } from "@@/shared/types/requests"

export class DraftManager {
    static async list(userId: User["id"]): Promise<Draft[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT *
                FROM draft
                WHERE user = $user
                ORDER BY time DESC
            `)
            .addRecord("user", userId)
            .queryAll<Draft>()
    }

    static async update(draftId: Draft["id"], userId: User["id"], draft: UpdateDraftRequest): Promise<Draft> {
        return await new DatabaseQuery()
            .addSql(`
                IF $draft.user = $user.id {
                    RETURN UPDATE $draft SET
                        title = $title,
                        content = $content,
                        tags = $tags,
                        topics = $topics,
                        time = time::now();
                };
            `)
            .addRecord("draft", draftId)
            .addRecord("user", userId)
            .addParameter("title", draft.title)
            .addParameter("content", draft.content)
            .addParameter("tags", draft.tags ?? [])
            .addRecords("topics", draft.topics)
            .queryOne<Draft>()
    }

    static async delete(draftId: Draft["id"], userId: User["id"]): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF $draft.user != $user.id {
                    fn::http(403, "You are not allowed to do this.");
                }
                ELSE {
                    DELETE $draft;
                };
            `)
            .addRecord("draft", draftId)
            .addRecord("user", userId)
            .execute()
    }

    static async create(userId: string, draft: CreateDraftRequest): Promise<Draft> {
        const imageIds = draft.images ?? []

        return await new DatabaseQuery()
            .addSql(`
                FOR $image IN $images {
                    IF $image.category != "image" OR $image.status != "active" {
                        fn::http(403, "You are not allowed to attach these images.");
                    };
                    IF $image.user != $user {
                        LET $publishedGalleries = (
                            SELECT VALUE id
                            FROM gallery
                            WHERE status = "active" AND images CONTAINS $image
                        );
                        IF array::len($publishedGalleries) = 0 {
                            fn::http(403, "You are not allowed to attach these images.");
                        };
                    };
                };

                RETURN CREATE draft SET
                    user = $user,
                    title = $title,
                    content = $content,
                    tags = $tags,
                    replyTo = $replyTo ?? NONE,
                    topics = $topics,
                    images = $images;
            `)
            .addTransaction()
            .addRecord("user", userId)
            .addParameter("title", draft.title)
            .addParameter("content", draft.content)
            .addParameter("tags", draft.tags ?? [])
            .addRecord("replyTo", draft.replyTo ?? "", true)
            .addRecords("topics", draft.topics)
            .addRecords("images", imageIds)
            .queryOne<Draft>()
    }
}
