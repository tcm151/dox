import type { Publication } from "@@/shared/types"
import type { PublicationDraftInput } from "@@/shared/types/requests"
import { Validator } from "../../../shared/utils/Validator"

export class PublicationManager {
    async get(): Promise<Publication | undefined> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, name, description, status, owner, contributors, createdAt, updatedAt
                FROM publication
                WHERE id = publication:main
                LIMIT 1
            `)
            .queryOptional<Publication>()
    }

    async create(ownerId: string, input: PublicationDraftInput): Promise<Publication> {
        new Validator("Publication")
            .object(input, "body", (v, publication) => {
                v.string(publication.name, "name", { minLength: 1, maxLength: 128 })
                v.test(publication.name, name => typeof name === "string" && name.trim().length > 0, "must not be empty", "name")
            })
            .confirm()

        return await new DatabaseQuery()
            .addSql(`
                IF record::exists(publication:main) {
                    fn::http(409, "A publication already exists.");
                };

                LET $publication = CREATE ONLY publication:main SET
                    name = $name,
                    owner = $owner;

                RETURN $publication.{id, name, description, status, owner, contributors, createdAt, updatedAt};
            `)
            .addTransaction()
            .addParameter("name", input.name.trim())
            .addRecord("owner", ownerId)
            .queryValue<Publication>()
    }
}
