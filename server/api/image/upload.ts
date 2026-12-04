import type { Image } from "@@/shared/types"
import { Validator } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireTrait(auth, "confirmed")

    const media = await processMedia(event, "image")

    new Validator("Image")
        .optional(media.description, (v, description) => v.string(description, "description", { maxLength: 256 }))
        .confirm()
    
    const image = await new DatabaseQuery()
        .addSql(`
            IF $user.tokens < $tokens {
                fn::http(409, "You do not have enough tokens to upload this image.");
            };

            UPDATE $user SET
                tokens -= $tokens;

            RETURN CREATE media SET
                user = $user,
                category = "image",
                type = $type,
                tokens = $tokens,
                origin = $origin,
                status = "active",
                description = $description,
                visits = 1;
        `)
        .addTransaction()
        .addRecord('user', auth.id)
        .addParameter('tokens', media.tokens)
        .addParameter('type', media.type)
        .addParameter('description', media.description ?? "")
        .addParameter("origin", useRuntimeConfig().public.baseUrl)
        .queryOne<Image>()

    await writeMedia(auth, image, media.buffer, "image")
    return { media: image, tokens: media.tokens }
})