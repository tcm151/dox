import type { Publication } from "@@/shared/types"
import type { PublicationDetails } from "@@/shared/types/previews"
import type { PublicationAnalytics, PublicationDraftInput, PublicationUpdateInput } from "@@/shared/types/requests"
import { objectRule, optionalRule, rules } from "@@/shared/utils/Validator"
import { RequestValidator } from "./RequestValidator"

export class PublicationManager {
    async get(): Promise<Publication | undefined> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, name, description, prompt, status, owner.{id, name, roles}, contributors.{id, name, roles}, createdAt, updatedAt
                FROM publication
                WHERE id = publication:main
                LIMIT 1
            `)
            .queryOptional<Publication>()
    }

    async getDetails(): Promise<PublicationDetails | undefined> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, name, description, prompt.{visible, heading, message}
                FROM publication
                WHERE id = publication:main
                AND status = "active"
                LIMIT 1
            `)
            .queryOptional<PublicationDetails>()
    }

    async getAnalytics(): Promise<PublicationAnalytics> {
        return await new DatabaseQuery()
            .addSql(`
                IF !record::exists(publication:main) {
                    fn::http(404, "Publication not found.");
                };

                LET $stories = (
                    SELECT content AS id, content.title AS title, content.time AS publishedAt,
                        content.visits - 1 AS visits, content.comments.len() AS comments,
                        (requiredTier != NONE) AS membersOnly
                    FROM publicationContent
                    WHERE publication = publication:main
                    AND record::tb(content) = "post"
                    AND content.status = "active"
                );
                LET $followers = (
                    SELECT VALUE COUNT()
                    FROM ONLY alert
                    WHERE target = publication:main
                    GROUP ALL
                    LIMIT 1
                );

                RETURN {
                    totals: {
                        stories: {
                            total: $stories.len(),
                            recent: $stories.filter(|$story| $story.publishedAt >= time::now() - 30d AND $story.publishedAt <= time::now()).len(),
                            members: $stories.filter(|$story| $story.membersOnly).len()
                        },
                        visits: math::sum($stories.map(|$story| $story.visits)) ?? 0,
                        comments: math::sum($stories.map(|$story| $story.comments)) ?? 0,
                        followers: $followers ?? 0
                    },
                    latest: (SELECT id, title, publishedAt, visits, comments FROM $stories
                        ORDER BY publishedAt DESC, id ASC LIMIT 8),
                    mostVisited: (SELECT id, title, publishedAt, visits, comments FROM $stories
                        ORDER BY visits DESC, publishedAt DESC, id ASC LIMIT 8),
                    mostDiscussed: (SELECT id, title, publishedAt, visits, comments FROM $stories
                        ORDER BY comments DESC, publishedAt DESC, id ASC LIMIT 8)
                };
            `)
            .addTransaction()
            .queryValue<PublicationAnalytics>()
    }

    async create(ownerId: string, input: PublicationDraftInput): Promise<Publication> {
        new RequestValidator("Publication", input)
            .keys(input, ["name"])
            .match(input.name, rules.publication.name, "name")
            .confirm()

        return await new DatabaseQuery()
            .addSql(`
                IF appSettings:default.publications.enabled != true {
                    fn::http(403, "Publication operations are disabled.");
                };

                IF record::exists(publication:main) {
                    fn::http(409, "A publication already exists.");
                };

                LET $publication = CREATE ONLY publication:main SET
                    name = $name,
                    owner = $owner;

                UPDATE $owner SET
                    roles = array::union(roles, ["author"]);

                RETURN SELECT id, name, description, prompt, status, owner.{id, name, roles}, contributors.{id, name, roles}, createdAt, updatedAt
                    FROM ONLY publication:main;
            `)
            .addTransaction()
            .addParameter("name", input.name.trim())
            .addRecord("owner", ownerId)
            .queryValue<Publication>()
    }

    async update(input: PublicationUpdateInput): Promise<Publication> {
        new RequestValidator("Publication", input)
            .fields(input, {
                name: rules.publication.name,
                description: optionalRule(rules.publication.description),
                prompt: objectRule({
                    visible: rules.boolean,
                    heading: optionalRule(rules.publication.promptHeading),
                    message: optionalRule(rules.publication.promptMessage),
                }),
            })
            .confirm()

        return await new DatabaseQuery()
            .addSql(`
                IF appSettings:default.publications.enabled != true {
                    fn::http(403, "Publication operations are disabled.");
                };
                IF !record::exists(publication:main) {
                    fn::http(404, "Publication not found.");
                };

                UPDATE publication:main SET
                    name = $name,
                    description = $description,
                    prompt.visible = $visible,
                    prompt.heading = $heading,
                    prompt.message = $message,
                    updatedAt = time::now();

                RETURN SELECT id, name, description, prompt, status, owner.{id, name, roles}, contributors.{id, name, roles}, createdAt, updatedAt
                    FROM ONLY publication:main;
            `)
            .addTransaction()
            .addParameter("name", input.name)
            .addParameter("description", input.description)
            .addParameter("visible", input.prompt.visible)
            .addParameter("heading", input.prompt.heading)
            .addParameter("message", input.prompt.message)
            .queryValue<Publication>()
    }

    async addContributor(userId: string): Promise<Publication> {
        return await new DatabaseQuery()
            .addSql(`
                IF appSettings:default.publications.enabled != true {
                    fn::http(403, "Publication operations are disabled.");
                };
                IF appSettings:default.publications.contributors != true {
                    fn::http(403, "Adding publication contributors is disabled.");
                };
                IF !record::exists(publication:main) {
                    fn::http(404, "Publication not found.");
                };

                IF !record::exists($contributor) OR record::tb($contributor) != "user" {
                    fn::http(404, "User not found.");
                };
                IF $contributor = publication:main.owner {
                    fn::http(409, "The publication owner is already an author.");
                };
                IF publication:main.contributors CONTAINS $contributor {
                    fn::http(409, "User is already a publication contributor.");
                };

                UPDATE publication:main SET
                    contributors = array::union(contributors, [$contributor]),
                    updatedAt = time::now();

                UPDATE $contributor SET
                    roles = array::union(roles, ["author"]);

                RETURN SELECT id, name, description, prompt, status, owner.{id, name, roles}, contributors.{id, name, roles}, createdAt, updatedAt
                    FROM ONLY publication:main;
            `)
            .addTransaction()
            .addRecord("contributor", userId)
            .queryValue<Publication>()
    }

    async removeContributor(userId: string): Promise<Publication> {
        return await new DatabaseQuery()
            .addSql(`
                IF appSettings:default.publications.enabled != true {
                    fn::http(403, "Publication operations are disabled.");
                };
                IF !record::exists(publication:main) {
                    fn::http(404, "Publication not found.");
                };

                IF !record::exists($contributor) OR record::tb($contributor) != "user"
                    OR publication:main.contributors CONTAINSNOT $contributor {
                    fn::http(404, "Publication contributor not found.");
                };

                UPDATE publication:main SET
                    contributors = array::difference(contributors, [$contributor]),
                    updatedAt = time::now();
                UPDATE $contributor SET
                    roles = array::difference(roles, ["author"]);

                RETURN SELECT id, name, description, prompt, status, owner.{id, name, roles}, contributors.{id, name, roles}, createdAt, updatedAt
                    FROM ONLY publication:main;
            `)
            .addTransaction()
            .addRecord("contributor", userId)
            .queryValue<Publication>()
    }
}
