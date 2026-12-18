import type { Publication } from "@@/shared/types"
import type { PublicationDraftInput } from "@@/shared/types/requests"
import { rules } from "@@/shared/utils/Validator"
import { RequestValidator } from "./RequestValidator"

export class PublicationManager {
    async get(): Promise<Publication | undefined> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, name, description, status, owner.{id, name, roles}, contributors.{id, name, roles}, createdAt, updatedAt
                FROM publication
                WHERE id = publication:main
                LIMIT 1
            `)
            .queryOptional<Publication>()
    }

    async getDetails(): Promise<Pick<Publication, "id" | "name" | "description"> | undefined> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, name, description
                FROM publication
                WHERE id = publication:main
                AND status = "active"
                LIMIT 1
            `)
            .queryOptional<Pick<Publication, "id" | "name" | "description">>()
    }

    async create(ownerId: string, input: PublicationDraftInput): Promise<Publication> {
        new RequestValidator("Publication")
            .object(input, "body", (v, publication) => {
                v.match(publication.name, rules.publication.name, "name")
                v.test(publication.name, name => typeof name === "string" && name.trim().length > 0, "must not be empty", "name")
            })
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

                RETURN SELECT id, name, description, status, owner.{id, name, roles}, contributors.{id, name, roles}, createdAt, updatedAt
                    FROM ONLY publication:main;
            `)
            .addTransaction()
            .addParameter("name", input.name.trim())
            .addRecord("owner", ownerId)
            .queryValue<Publication>()
    }

    async addContributor(userId: string): Promise<Publication> {
        return await new DatabaseQuery()
            .addSql(`
                IF appSettings:default.publications.enabled != true {
                    fn::http(403, "Publication operations are disabled.");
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

                RETURN SELECT id, name, description, status, owner.{id, name, roles}, contributors.{id, name, roles}, createdAt, updatedAt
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

                RETURN SELECT id, name, description, status, owner.{id, name, roles}, contributors.{id, name, roles}, createdAt, updatedAt
                    FROM ONLY publication:main;
            `)
            .addTransaction()
            .addRecord("contributor", userId)
            .queryValue<Publication>()
    }
}
