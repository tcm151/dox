import { createError } from "h3"
import { Validator } from "../../../shared/utils/Validator"

export class RequestValidator extends Validator {
    constructor(item: string, ...input: [] | [body: unknown]) {
        super(item)
        if (input.length === 1) {
            this.object(input[0], "").confirm()
        }
    }

    protected override createValidationError(): Error {
        return createError({
            status: 400,
            statusText: `Validation failed for: ${this.item}`,
            message: this.errorMessage,
        })
    }
}
