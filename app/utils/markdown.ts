import { parseFragment, type DefaultTreeAdapterTypes } from "parse5"
import { marked, Renderer } from 'marked'
import DOMPurify from "isomorphic-dompurify"
import { decode } from 'html-entities'
import hljs from "highlight.js/lib/common"
import { classHighlighter, highlightTree, styleTags, tags, type Tag } from "@lezer/highlight"
import { parser as surrealqlGrammar } from "@surrealdb/lezer"

DOMPurify.setConfig({
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['iframe'],
    KEEP_CONTENT: false,
})

hljs.configure({ ignoreUnescapedHTML: true })

const typescriptLanguages = new Set(["ts", "tsx", "typescript"])
const surrealqlFunctionTag = tags.function(tags.name)
const surrealqlOperatorKeywords = new Set([
    "AND",
    "OR",
    "NOT",
    "CONTAINS",
    "CONTAINSNOT",
    "IN",
    "IS",
    "LIKE",
    "MATCHES",
    "INSIDE",
    "OUTSIDE",
    "INTERSECTS",
    "ALLINSIDE",
    "ANYINSIDE",
])
const surrealqlNullLiterals = new Set(["NONE"])
const surrealqlParser = surrealqlGrammar.configure({
    props: [
        styleTags({
            "Ident": tags.propertyName,
            "Keyword": tags.keyword,
            "ObjectKey!": tags.propertyName,
            "String": tags.string,
            "FormatString": tags.special(tags.string),
            "Int Float Decimal Version Duration!": tags.number,
            "Bool": tags.bool,
            "Comment BlockComment": tags.comment,
            "VariableName": tags.variableName,
            "None": tags.null,
            "FunctionName FunctionCall/RecordId/RecordIdIdent": surrealqlFunctionTag,
            "TypeName SyntaxDescribe": tags.typeName,
            "Distance Filter Tokenizer Literal IndexTypeClause AnalyzerTokenizer TokenType HttpMethod!": tags.literal,
            "RecordTbIdent RecordIdIdent RecordIdString!": tags.className,
            "Operator! RangeOp LookupLeft LookupRight LookupBoth": tags.operator,
            "Regex": tags.regexp,
            ", |": tags.separator,
            "[ ]": tags.squareBracket,
            "< >": tags.angleBracket,
            "BraceOpen BraceClose": tags.brace,
            "Closure/Pipe": tags.bracket,
        }),
    ],
})

const surrealqlHighlighter = {
    style(tokenTags: readonly Tag[]) {
        if (tokenTags.some(tokenTag => tokenTag.set.includes(surrealqlFunctionTag))) return "tok-function"
        return classHighlighter.style(tokenTags)
    },
}

export function renderMarkdown(text: string | undefined, showImageAltText = false) {
    const markdown = text ?? ""
    const html = showImageAltText
        ? marked.parse(markdown, { renderer: createImageAltTextRenderer() })
        : marked.parse(markdown)
    const cleaned = DOMPurify.sanitize(html as string)
    const decoded = decode(cleaned)
    const colorized = colorize(decoded)
    return colorized
}

function createImageAltTextRenderer() {
    const renderer = new Renderer()
    const renderImage = renderer.image.bind(renderer)
    renderer.image = (image) => {
        const renderedImage = renderImage(image)
        const altText = image.text.trim()
        if (!altText) return renderedImage

        const caption = escapeHtmlText(escapeHtmlText(altText))
        return `<span class="markdown-image">${renderedImage}<span class="markdown-image-caption mt-1" aria-hidden="true">${caption}</span></span>`
    }
    return renderer
}

export function renderMarkdownText(text: string | undefined) {
    const blockElements = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "blockquote", "pre"])

    function extractText(node: DefaultTreeAdapterTypes.Node): string {
        if ("value" in node) return node.value
        if (node.nodeName === "br" || node.nodeName === "hr") return " "
        if (/^h[1-6]$/.test(node.nodeName)) return ""
        if (node.nodeName === "table") return ""
        if (node.nodeName === "pre") return ""
        if ("content" in node) return extractText(node.content)
        if (!("childNodes" in node)) return ""

        const content = node.childNodes.map(extractText).join("")
        return blockElements.has(node.nodeName) ? `${content} ` : content
    }

    return extractText(parseFragment(renderMarkdown(text)))
        .replace(/\[([^\]]+)\]\s*\[[^\]]*\]/g, "$1")
        .replace(/\s+/g, " ")
        .trim()
}

function colorize(text: string) {
    const regex = /(?<=<pre><code class="([A-Za-z0-9_-]*)">)((?!<pre>).|\n)*(?=<\/code><\/pre>)/gm
    return text.replace(regex, (match, language: string) => {
        const languageName = language.startsWith("language-")
            ? language.slice("language-".length).toLowerCase()
            : ""
        if (languageName === "surql" || languageName === "surrealql") {
            return colorizeBrackets(colorizeSurrealQL(match))
        }

        const matchedLanguage = hljs.getLanguage(languageName) ? languageName : "plaintext"
        const highlighted = hljs.highlight(match, { language: matchedLanguage }).value
        return colorizeBrackets(colorizeEditorTokens(highlighted, languageName), typescriptLanguages.has(languageName))
    })
}

function colorizeEditorTokens(html: string, language: string) {
    let highlighted = html

    if (language === "html" || language === "xml") {
        highlighted = highlighted
            .replace(/<span class="hljs-attr">(v-[^<]+)<\/span>/g, '<span class="hljs-keyword">$1</span>')
            .replace(/@<span class="hljs-attr">([^<]+)<\/span>/g, '<span class="hljs-keyword">@$1</span>')
            .replace(/:<span class="hljs-attr">([^<]+)<\/span>/g, '<span class="hljs-keyword">:$1</span>')
        highlighted = colorizeVueExpressions(highlighted)
    }

    if (typescriptLanguages.has(language)) {
        highlighted = highlighted
            .replace(/<span class="hljs-keyword">interface<\/span>/g, '<span class="hljs-type-keyword">interface</span>')
            .replace(
                /<span class="hljs-built_in">(any|bigint|boolean|never|number|object|string|symbol|unknown|void)<\/span>/g,
                '<span class="hljs-type">$1</span>',
            )
            .replace(/<span class="hljs-variable language_">this<\/span>/g, '<span class="hljs-keyword">this</span>')
    }

    return highlighted
        .replace(
            /(<span class="hljs-keyword">new<\/span>\s*)<span class="hljs-title class_">([^<]+)<\/span>/g,
            '$1<span class="hljs-constructor">$2</span>',
        )
        .replace(/<span class="hljs-title function_">constructor<\/span>/g, '<span class="hljs-constructor">constructor</span>')
}

function colorizeVueExpressions(html: string) {
    function highlightExpression(expression: string) {
        const highlighted = hljs.highlight(decode(expression), { language: "typescript" }).value
        return `<span class="hljs-vue-expression">${colorizeEditorTokens(highlighted, "typescript")}</span>`
    }

    const interpolations = html.replace(/\{\{([\s\S]*?)\}\}/g, (_match, expression: string) => `{{${highlightExpression(expression)}}}`)

    return interpolations.replace(
        /(<span class="hljs-keyword">(?:v-[^<]+|@[^<]+|:[^<]+)<\/span>=)<span class="hljs-string">&quot;([\s\S]*?)&quot;<\/span>/g,
        (_match, attribute: string, expression: string) =>
            `${attribute}<span class="hljs-string">&quot;</span>${highlightExpression(expression)}<span class="hljs-string">&quot;</span>`,
    )
}

const typescriptOperatorPattern = /^(?:===|!==|==|!=|&gt;&gt;&gt;=?|&gt;&gt;=?|&lt;&lt;=?|&gt;=|&lt;=|=&gt;|\*\*=?|&amp;&amp;=?|\|\|=?|\?\?=?|\?\.|\+\+|--|\+=|-=|\*=|\/=|%=|&amp;=|\|=|\^=|\.{3}|[=+\-*\/%|^~!?:]|&amp;)/

function colorizeBrackets(html: string, isTypeScript = false) {
    const bracketStack: string[] = []
    const ignoredClasses = ["hljs-comment", "hljs-string", "hljs-regexp", "hljs-ts-operator", "tok-comment", "tok-string", "tok-regexp"]
    const output: string[] = []
    const activeClasses: string[] = []
    let offset = 0

    function appendText(text: string) {
        if (activeClasses.some(className => ignoredClasses.some(ignored => className.split(" ").includes(ignored)))) {
            output.push(text)
            return
        }

        let textOffset = 0
        while (textOffset < text.length) {
            const closesAngleBracket = text.startsWith("&gt;", textOffset)
                && !text.startsWith("&gt;=", textOffset)
                && bracketStack.lastIndexOf("<") >= 0
            if (!closesAngleBracket) {
                const inVueExpression = activeClasses.some(className => className.split(" ").includes("hljs-vue-expression"))
                const operator = isTypeScript || inVueExpression ? typescriptOperatorPattern.exec(text.slice(textOffset)) : null
                if (operator) {
                    output.push(`<span class="hljs-ts-operator">${operator[0]}</span>`)
                    textOffset += operator[0].length
                    continue
                }
            }

            const angleBracket = text.startsWith("&lt;", textOffset)
                ? "<"
                : text.startsWith("&gt;", textOffset)
                    ? ">"
                    : ""
            const isAngleBracket = angleBracket !== ""
            const character = isAngleBracket ? angleBracket : text.charAt(textOffset)
            const characterLength = isAngleBracket ? 4 : 1
            const openingBracket = ["(", "[", "{", "<"].includes(character)
            const closingBracket = [")", "]", "}", ">"].includes(character)
            if (!openingBracket && !closingBracket) {
                output.push(character)
                textOffset += characterLength
                continue
            }

            const matchingOpening = character === ")" ? "(" : character === "]" ? "[" : character === "}" ? "{" : "<"
            const matchingIndex = closingBracket ? bracketStack.lastIndexOf(matchingOpening) : bracketStack.length
            const colorIndex = (closingBracket ? Math.max(0, matchingIndex) : bracketStack.length) % 3
            if (openingBracket) bracketStack.push(character)
            else if (matchingIndex >= 0) bracketStack.length = matchingIndex

            output.push(`<span class="syntax-bracket syntax-bracket-${colorIndex}">${isAngleBracket ? `&${character === "<" ? "lt" : "gt"};` : character}</span>`)
            textOffset += characterLength
        }
    }

    while (offset < html.length) {
        const tagStart = html.indexOf("<", offset)
        if (tagStart === -1) {
            appendText(html.slice(offset))
            break
        }

        appendText(html.slice(offset, tagStart))
        const tagEnd = html.indexOf(">", tagStart)
        if (tagEnd === -1) {
            output.push(html.slice(tagStart))
            break
        }

        const tag = html.slice(tagStart, tagEnd + 1)
        if (tag.startsWith("</span")) activeClasses.pop()
        else if (tag.startsWith("<span")) activeClasses.push(/class="([^"]*)"/.exec(tag)?.[1] ?? "")
        output.push(tag)
        offset = tagEnd + 1
    }

    return output.join("")
}

function colorizeSurrealQL(code: string) {
    const highlighted: string[] = []
    let offset = 0

    highlightTree(surrealqlParser.parse(code), surrealqlHighlighter, (from, to, classes) => {
        highlighted.push(escapeCodeHtml(code.slice(offset, from)))
        const token = code.slice(from, to)
        const upperToken = token.toUpperCase()
        const tokenClasses = surrealqlNullLiterals.has(upperToken)
            ? "tok-null"
            : classes === "tok-operator" && surrealqlOperatorKeywords.has(upperToken)
                ? "tok-keyword"
                : classes
        highlighted.push(`<span class="${tokenClasses}">${escapeCodeHtml(token)}</span>`)
        offset = to
    })

    highlighted.push(escapeCodeHtml(code.slice(offset)))
    return highlighted.join("")
}

function escapeCodeHtml(text: string) {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

function escapeHtmlText(text: string) {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}