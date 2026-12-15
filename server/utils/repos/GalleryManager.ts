import type { Gallery, User } from "@@/shared/types"
import type { PublishGalleryRequest } from "@@/shared/types/requests"
import type { H3Event } from "h3"
import { ModerationManager } from "@@/server/utils/repos/ModerationManager"
import { PublicationAccessManager } from "@@/server/utils/repos/PublicationAccessManager"
import { SettingsManager } from "@@/server/utils/repos/SettingsManager"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"

export class GalleryManager {
    static async getDetails(galleryId: Gallery["id"], viewer?: User, event?: H3Event): Promise<Gallery> {
        const gallery = await new DatabaseQuery()
            .addSql(`
                SELECT id, user.{id, name, roles}, title, description, tags, time, topics,
                    images.{id, url, description}, votes, score, visits, status, moderation,
                    (
                        SELECT id, time, user.{id, name, roles}, context,
                            replyTo, content, tags, votes, score, edited, status, timeEdited, moderation
                        FROM $gallery.comments
                        ORDER BY time DESC
                    ) AS comments
                FROM $gallery
            `)
            .addRecord("gallery", galleryId)
            .queryOne<Gallery>()

        return await PublicationAccessManager.applyContentAccess(gallery, viewer, event)
    }

    static async requirePublishingEnabled(): Promise<void> {
        await SettingsManager.canPublishGallery()
    }

    static async publish(user: User, gallery: PublishGalleryRequest): Promise<Gallery["id"]> {
        await UserSettingsManager.isBlocked(user, gallery.topics)
        await ModerationManager.checkTopicCooldown(user.id, gallery.topics)

        const createdGallery = await new DatabaseQuery()
            .addSql(`
                LET $unavailableTopics = (
                    SELECT VALUE id
                    FROM topic
                    WHERE id IN $topics AND status != "active"
                );
                IF $unavailableTopics.len() > 0 {
                    fn::http(409, "Locked topics cannot be assigned to new content.");
                };

                FOR $image IN $images {
                    IF !record::exists($image) {
                        fn::http(404, "One or more images do not exist.");
                    };
                    IF $image.category != "image" OR $image.user != $user OR $image.status != "active" {
                        fn::http(403, "You can only publish your own available images.");
                    };
                };

                RETURN CREATE gallery SET
                    user = $user,
                    title = $title,
                    description = $description,
                    tags = $tags,
                    topics = $topics,
                    images = $images,
                    votes.positive = [$user];
            `)
            .addTransaction()
            .addRecords("images", gallery.images)
            .addRecords("topics", gallery.topics)
            .addParameter("title", gallery.title)
            .addParameter("description", gallery.description)
            .addParameter("tags", gallery.tags ?? [])
            .addRecord("user", user.id)
            .queryOne<Pick<Gallery, "id">>()

        return createdGallery.id
    }

    static async editDescription(galleryId: Gallery["id"], userId: User["id"], description: string): Promise<Gallery> {
        return await new DatabaseQuery()
            .addSql(`
                IF $gallery.user != $user {
                    RETURN fn::http(403, "You are not the author of this gallery.")
                }

                RETURN UPDATE $gallery SET
                    description = $description;
            `)
            .addTransaction()
            .addRecord("gallery", galleryId)
            .addRecord("user", userId)
            .addParameter("description", description)
            .queryOne<Gallery>()
    }

    static async delete(galleryId: Gallery["id"], userId: User["id"]): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF $gallery.user != $user AND $user.roles CONTAINSNOT "admin" {
                    fn::http(403, "You are not allowed to do this.");
                };

                LET $topics = $gallery.topics;
                DELETE ONLY $gallery;
                FOR $topic IN $topics {
                    IF record::exists($topic) {
                        IF $topic.posts.len() = 0 AND $topic.threads.len() = 0 AND $topic.galleries.len() = 0 {
                            DELETE $topic;
                        };
                    };
                };
            `)
            .addTransaction()
            .addRecord("gallery", galleryId)
            .addRecord("user", userId)
            .execute()
    }
}
