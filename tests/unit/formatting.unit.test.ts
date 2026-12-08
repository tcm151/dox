import { describe, expect, it } from "vitest"
import { formatAs } from "../../app/utils/formatting"

describe("formatAs", () => {
    it("formats currency using the supplied code and retains the CAD default", () => {
        expect(formatAs("currency", 5, "EUR")).toContain("€")
        expect(formatAs("currency", 5)).toBe(formatAs("currency", 5, "CAD"))
    })
})
