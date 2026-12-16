import { describe, expect, it } from "vitest"
import { renderMarkdown, renderMarkdownText } from "../../app/utils/markdown"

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

describe("post image descriptions", () => {
    it("renders non-empty alt text as a caption while preserving the image alt", () => {
        const rendered = renderMarkdown("![A descriptive image.](/image.png)", true)

        expect(rendered).toContain('<span class="markdown-image"><img src="/image.png" alt="A descriptive image."><span class="markdown-image-caption mt-1" aria-hidden="true">A descriptive image.</span></span>')
    })

    it("does not add captions for empty alt text or Markdown contexts that do not opt in", () => {
        expect(renderMarkdown("![](/image.png)", true)).not.toContain("markdown-image-caption")
        expect(renderMarkdown("![A description](/image.png)")).not.toContain("markdown-image-caption")
    })

    it("associates multiple descriptions with their images and preserves links and other Markdown", () => {
        const rendered = renderMarkdown([
            "![First image](/first.png)",
            "",
            "[![Second image](/second.png)](https://example.invalid/reference)",
            "",
            "**Other Markdown remains.**",
        ].join("\n"), true)

        expect(rendered.match(/class="markdown-image-caption mt-1" aria-hidden="true"/g)).toHaveLength(2)
        expect(rendered).toContain('<a href="https://example.invalid/reference"><span class="markdown-image">')
        expect(rendered).toContain("<strong>Other Markdown remains.</strong>")
    })

    it("keeps image-description markup safe through sanitization", () => {
        const rendered = renderMarkdown("![<script>alert(1)</script>](/image.png)", true)

        expect(rendered).not.toContain("<script>")
        expect(rendered).toContain("&lt;script&gt;alert(1)&lt;/script&gt;")
    })
})

describe("markdown code highlighting", () => {
    it.each([
        ["JavaScript", "js", "const active = true", "hljs-keyword"],
        ["TypeScript", "ts", "const active: boolean = true", "hljs-keyword"],
        ["HTML", "html", "<article class=\"card\">Hello</article>", "hljs-name"],
    ])("highlights %s fenced code", (_name, language, code, tokenClass) => {
        const rendered = renderMarkdown(`\`\`\`${language}\n${code}\n\`\`\``)
        expect(rendered).toContain(`class="${tokenClass}"`)
    })

    it("highlights HTML tags, attributes, and Vue directives by role", () => {
        const rendered = renderMarkdown([
            "```html",
            '<template><button class="success" v-if="error.data?.message" @click="() => { clearError(); router.back(); }">{{ error.statusCode }}</button></template>',
            "```",
        ].join("\n"))

        expect(rendered).toContain('<span class="hljs-name">template</span>')
        expect(rendered).toContain('<span class="hljs-name">button</span>')
        expect(rendered).toContain('<span class="hljs-attr">class</span>')
        expect(rendered).toContain('<span class="hljs-keyword">v-if</span>')
        expect(rendered).toContain('<span class="hljs-keyword">@click</span>')
        expect(rendered).toContain('<span class="hljs-string">&quot;success&quot;</span>')
        expect(rendered).toContain('<span class="hljs-property">statusCode</span>')
        expect(rendered).toContain('<span class="hljs-title function_">clearError</span>')
        expect(rendered).toContain('<span class="hljs-title function_">back</span>')
        expect(rendered).toContain('<span class="hljs-ts-operator">=&gt;</span>')
        expect(rendered).toContain('<span class="syntax-bracket syntax-bracket-0">{</span><span class="syntax-bracket syntax-bracket-1">{</span>')
        expect(rendered).toContain('<span class="syntax-bracket syntax-bracket-0">&lt;</span>')
    })

    it("separates TypeScript declaration keywords, types, and constructors", () => {
        const rendered = renderMarkdown([
            "```ts",
            "export interface Product extends SurrealRecord {",
            "  name: string",
            "  version: number",
            "}",
            "new DatabaseQuery()",
            "```",
        ].join("\n"))

        expect(rendered).toContain('<span class="hljs-keyword">export</span>')
        expect(rendered).toContain('<span class="hljs-type-keyword">interface</span>')
        expect(rendered).toContain('<span class="hljs-keyword">extends</span>')
        expect(rendered).toContain('<span class="hljs-type">string</span>')
        expect(rendered).toContain('<span class="hljs-type">number</span>')
        expect(rendered).toContain('<span class="hljs-constructor">DatabaseQuery</span>')
    })

    it("colors TypeScript operators and this as danger tokens", () => {
        const rendered = renderMarkdown([
            "```ts",
            "async function spool() {",
            "  const pending = await this.getPending()",
            "  if (pending.length === 0) return",
            "  if (!await this.claim(pending)) return",
            "  const nextStatus = pending.length >= 1 ? pending.length + 1 : 0",
            "}",
            "```",
        ].join("\n"))

        expect(rendered).toContain('<span class="hljs-keyword">await</span>')
        expect(rendered).toContain('<span class="hljs-keyword">this</span>')
        for (const operator of ["===", "!", "?", ":", "+"]) {
            expect(rendered).toContain(`<span class="hljs-ts-operator">${operator}</span>`)
        }
        expect(rendered).toContain('<span class="hljs-ts-operator">&gt;=</span>')
    })

    it.each(["surql", "surrealql"])("highlights SurrealQL fenced code using the %s alias", (language) => {
        const code = [
            "-- Active people",
            "LET $active = true;",
            "LET $missing = NONE;",
            'LET $isAdmin = $actor.roles CONTAINS "admin";',
            "SELECT name FROM person WHERE active = true AND age >= 18 OR admin = true;",
            'RETURN fn::http(404, "Ada");',
        ].join("\n")
        const rendered = renderMarkdown(`\`\`\`${language}\n${code}\n\`\`\``)

        expect(rendered).toContain('<span class="tok-comment">-- Active people</span>')
        expect(rendered).toContain('<span class="tok-keyword">SELECT</span>')
        expect(rendered).toContain('<span class="tok-keyword">AND</span>')
        expect(rendered).toContain('<span class="tok-keyword">OR</span>')
        expect(rendered).toContain('<span class="tok-keyword">CONTAINS</span>')
        expect(rendered).toContain('<span class="tok-function">fn::http</span>')
        expect(rendered).toContain('<span class="tok-propertyName">name</span>')
        expect(rendered).toContain('<span class="tok-variableName">$active</span>')
        expect(rendered).toContain('<span class="tok-bool">true</span>')
        expect(rendered).toContain('<span class="tok-null">NONE</span>')
        expect(rendered).toContain('<span class="tok-number">18</span>')
        expect(rendered).toContain('<span class="tok-string">"Ada"</span>')
    })

    it("cycles bracket colors by nesting depth without coloring string contents", () => {
        const rendered = renderMarkdown('```ts\nconst value = [({ text: "{literal}" })]\nconst nested = Record<string, Array<number>>\n```')

        expect(rendered).toContain('<span class="syntax-bracket syntax-bracket-0">[</span>')
        expect(rendered).toContain('<span class="syntax-bracket syntax-bracket-1">(</span>')
        expect(rendered).toContain('<span class="syntax-bracket syntax-bracket-2">{</span>')
        expect(rendered).toContain('<span class="syntax-bracket syntax-bracket-0">&lt;</span>')
        expect(rendered).toContain('<span class="syntax-bracket syntax-bracket-1">&lt;</span>')
        expect(rendered).toContain('<span class="syntax-bracket syntax-bracket-1">&gt;</span>')
        expect(rendered).toContain('<span class="syntax-bracket syntax-bracket-0">&gt;</span>')
        expect(rendered).toContain('<span class="hljs-string">&quot;{literal}&quot;</span>')
    })
})
