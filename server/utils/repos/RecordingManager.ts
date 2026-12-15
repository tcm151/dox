import type { Recording, User } from "@@/shared/types"
import type { PublishRecordingRequest } from "@@/shared/types/requests"
import type { H3Event } from "h3"
import { PublicationAccessManager } from "@@/server/utils/repos/PublicationAccessManager"
import { SettingsManager } from "@@/server/utils/repos/SettingsManager"

export class RecordingManager {
    static async getDetails(recordingId: Recording["id"], viewer?: User, event?: H3Event): Promise<Recording> {
        const recording = await new DatabaseQuery()
            .addSql(`
                SELECT id, user.{id, name, roles}, media.{id, user.{id, name, roles}, category, type, name, url, time, tokens, votes, score, status, description, visits},
                    title, description, topics, votes, time, status, visits, score, tags, edited, timeEdited, moderation,
                    (
                        SELECT id, time, user.{id, name, roles}, context,
                            replyTo, content, tags, votes, score, edited, status, timeEdited, moderation
                        FROM $recording.comments
                        ORDER BY time DESC
                    ) AS comments
                FROM $recording
            `)
            .addRecord("recording", recordingId)
            .queryOne<Recording>()

        return await PublicationAccessManager.applyContentAccess(recording, viewer, event)
    }

    static async publish(userId: string, request: PublishRecordingRequest): Promise<Recording["id"]> {
        await SettingsManager.canPublishRecording(request.topics)

        const recording = await new DatabaseQuery()
            .addSql(`
                IF !record::exists($media) {
                    fn::http(404, "Audio upload not found.");
                };
                IF $media.category != "audio" OR $media.type != "mp3" {
                    fn::http(400, "The selected media is not a valid audio upload.");
                };
                IF $media.user != $user {
                    fn::http(403, "You can only publish your own audio uploads.");
                };

                LET $unavailableTopics = (
                    SELECT VALUE id
                    FROM topic
                    WHERE id IN $topics AND status != "active"
                );
                IF $unavailableTopics.len() > 0 {
                    fn::http(409, "Locked topics cannot be assigned to new content.");
                };

                LET $existingRecording = (
                    SELECT VALUE id
                    FROM recording
                    WHERE media = $media
                    LIMIT 1
                );
                IF $existingRecording.len() > 0 {
                    fn::http(409, "This audio upload has already been published.");
                };

                RETURN CREATE recording SET
                    user = $user,
                    media = $media,
                    title = $title,
                    description = $description,
                    tags = $tags,
                    topics = $topics,
                    votes.positive = [$user];
            `)
            .addTransaction()
            .addRecord("user", userId)
            .addRecord("media", request.media)
            .addRecords("topics", request.topics)
            .addParameter("title", request.title.trim())
            .addParameter("description", request.description)
            .addParameter("tags", request.tags ?? [])
            .queryOne<Pick<Recording, "id">>()

        return recording.id
    }

    static async edit(recordingId: string, userId: string, metadata: Pick<Recording, "title" | "description">) {
        return await new DatabaseQuery()
            .addSql(`
                IF !record::exists($recording) {
                    fn::http(404, "Recording not found.");
                };
                IF $recording.user != $user {
                    fn::http(403, "You are not the author of this recording.");
                };
                IF $recording.moderation.locked = "item" {
                    fn::http(409, "This recording is locked.");
                };

                RETURN UPDATE $recording SET
                    title = $title,
                    description = $description,
                    edited = true,
                    timeEdited = time::now();
            `)
            .addTransaction()
            .addRecord("recording", recordingId)
            .addRecord("user", userId)
            .addParameter("title", metadata.title.trim())
            .addParameter("description", metadata.description)
            .queryOne<Pick<Recording, "title" | "description" | "edited" | "timeEdited">>()
    }

    static async remove(recordingId: string, userId: string): Promise<{ refundedTokens: number, preserved: boolean }> {
        return await new DatabaseQuery()
            .addSql(`
                IF !record::exists($recording) {
                    fn::http(404, "Recording not found.");
                };
                IF $recording.user != $user AND $user.roles CONTAINSNOT "admin" {
                    fn::http(403, "You are not allowed to delete this recording.");
                };

                LET $media = $recording.media;
                IF !record::exists($media) OR $media.category != "audio" {
                    fn::http(409, "The recording's audio asset is unavailable.");
                };
                LET $otherRecordings = (
                    SELECT VALUE id
                    FROM recording
                    WHERE media = $media AND id != $recording
                );
                IF $otherRecordings.len() > 0 {
                    fn::http(409, "This audio asset is still attached to another Recording.");
                };

                LET $topics = $recording.topics ?? [];
                LET $comments = (SELECT VALUE id FROM comment WHERE context = $recording);
                LET $preserved = $comments.len() > 0;
                DELETE report WHERE subject = $recording;
                IF $preserved {
                    UPDATE $recording SET
                        title = "[deleted]",
                        description = "[deleted]",
                        tags = [],
                        topics = [],
                        status = "deleted";
                }
                ELSE {
                    DELETE ONLY $recording;
                };
                LET $deletedMedia = (DELETE ONLY $media RETURN BEFORE);
                IF $deletedMedia = NONE {
                    fn::http(409, "The recording's audio asset could not be removed.");
                };

                UPDATE $deletedMedia.user SET
                    tokens += $deletedMedia.tokens;
                CREATE type::record("mediaTrash", $deletedMedia.id) SET
                    type = "audio",
                    extension = $deletedMedia.type;

                FOR $topic IN $topics {
                    IF record::exists($topic) {
                        IF $topic.posts.len() = 0 AND $topic.threads.len() = 0
                            AND $topic.galleries.len() = 0 AND $topic.links.len() = 0
                            AND $topic.recordings.len() = 0 {
                            DELETE $topic;
                        };
                    };
                };

                RETURN {
                    refundedTokens: $deletedMedia.tokens,
                    preserved: $preserved
                };
            `)
            .addTransaction()
            .addRecord("recording", recordingId)
            .addRecord("user", userId)
            .queryValue<{ refundedTokens: number, preserved: boolean }>()
    }
}
