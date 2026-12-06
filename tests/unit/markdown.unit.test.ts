import { describe, expect, it } from "vitest"
import { renderMarkdownText } from "../../app/utils/markdown"

describe("check markdown preview text", () => {
    it("keeps readable ordered and unordered list text in post previews", () => {
        expect(renderMarkdownText("Intro\n\n- First **item**\n- Second item\n\n1. Third item\n2. Fourth item\n\nEnd"))
            .toBe("Intro First item Second item Third item Fourth item End")
    })

    it("omits tables without losing surrounding preview text", () => {
        expect(renderMarkdownText("Before\n\n| Heading | Other |\n| --- | --- |\n| Cell | Value |\n\nAfter"))
            .toBe("Before After")
    })
})
