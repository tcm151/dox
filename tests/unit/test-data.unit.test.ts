import { describe, expect, it } from "vitest"
import { uniqueTestId } from "../utils/test-data"

describe("test data identifiers", () => {
    it("creates a 32-character ID by default", () => {
        expect(uniqueTestId()).toMatch(/^[a-f0-9]{32}$/)
    })

    it.each([1, 8, 12, 32])("creates a %i-character ID", (length) => {
        expect(uniqueTestId(length)).toMatch(new RegExp(`^[a-f0-9]{${length}}$`))
    })

    it.each([0, 33, 1.5, Number.NaN])("rejects invalid ID length %s", (length) => {
        expect(() => uniqueTestId(length)).toThrow(RangeError)
    })
})
