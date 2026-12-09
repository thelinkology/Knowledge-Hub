import { extensionOf, fileNameOf } from '@/utils/clientFiles'
import { MAX_ARTICLE_DEPTH } from '@/utils/articleTree'
import type { ArticleKind } from '@/@types/knowledge/ArticleKindOptions'

/*
 * Importing a product knowledge base kept as files (the Acterys KB: Markdown docs plus SQL / Python / DAX
 * scripts): which files become articles and which library scripts, an article's title, summary and kind
 * from its Markdown, links between files rewritten to the hub, and the folder articles that make the table
 * of contents. Pure; server/actions/knowledge/kbImport.ts writes the result.
 */

/** Columns the items land in (foundation migration) */
export const KB_ARTICLE_MAX_BODY = 200_000
export const KB_ASSET_MAX_CODE = 100_000
export const KB_SUMMARY_MAX = 300

/** Code files become library scripts; the value is the code language the editor highlights */
const CODE_LANGUAGES: Record<string, string> = {
    sql: 'sql',
    py: 'python',
    dax: 'dax',
    json: 'json',
    ps1: 'powershell',
    sh: 'bash',
    yml: 'yaml',
    yaml: 'yaml',
    m: 'powerquery',
    pq: 'powerquery',
    tmdl: 'tmdl',
}

/** Folders and files never imported (tooling, caches, PBIP local files) */
const IGNORED = [
    /(^|\/)\.(git|github|vscode|idea)\//,
    /(^|\/)(node_modules|__pycache__|\.venv|venv)\//,
    /(^|\/)\.pbi\/cache\.abf$/,
    /(^|\/)localSettings\.json$/i,
    /(^|\/)\.DS_Store$/,
]

/** Tooling, caches and PBIP local files: never part of an imported knowledge base */
export const isKbToolingPath = (path: string) => IGNORED.some((pattern) => pattern.test(path))

export type KbFileClass =
    { type: 'article' } | { type: 'asset'; codeLanguage: string } | { type: 'skip'; reason: string }

/** What a file becomes, by its path and size (the server checks the content again) */
export function classifyKbFile(path: string, sizeBytes: number): KbFileClass {
    if (isKbToolingPath(path)) return { type: 'skip', reason: 'Tooling or local file.' }
    const ext = extensionOf(path)
    if (ext === 'md') {
        return sizeBytes > KB_ARTICLE_MAX_BODY
            ? {
                  type: 'skip',
                  reason: 'No article: too long (200,000 characters). Claude Code still gets the file; split it to make it readable in the hub.',
              }
            : { type: 'article' }
    }
    const codeLanguage = CODE_LANGUAGES[ext]
    if (codeLanguage) {
        return sizeBytes > KB_ASSET_MAX_CODE
            ? {
                  type: 'skip',
                  reason: 'No library script: too long (100,000 characters). Claude Code still gets the file.',
              }
            : { type: 'asset', codeLanguage }
    }
    return {
        type: 'skip',
        reason: `No article or script (.${ext || 'no extension'}): only Markdown and scripts become those. Claude Code still gets the file.`,
    }
}

// ── Paths and titles ──────────────────────────────────────────────────────────────────────────────

/** The folder of a file, with a trailing slash ("power_bi/"), or '' at the top */
export const kbFolderOf = (path: string) => path.slice(0, path.lastIndexOf('/') + 1)

/**
 * The folder articles a file sits under, outermost first ("a/", "a/b/"). A file can be at most
 * MAX_ARTICLE_DEPTH levels deep, so deeper folders are left out (the file goes under the deepest kept one).
 */
export function kbFolderChain(path: string): string[] {
    const parts = kbFolderOf(path).split('/').filter(Boolean)
    const chain = parts.map((_, i) => `${parts.slice(0, i + 1).join('/')}/`)
    return chain.slice(0, MAX_ARTICLE_DEPTH - 1)
}

const ACRONYMS = new Set(['bi', 'sql', 'pbip', 'gl', 'adf', 'kb', 'dax', 'api', 'ui', 'v2', 'v1', 'har', 'id'])

/** "power_bi" → "Power BI", "gl_planning_v2" → "GL Planning V2" */
export function humanizeKbName(name: string) {
    const words = name
        .replace(/\.[^.]+$/, '')
        .split(/[_\-\s]+/)
        .filter(Boolean)
    return (
        words
            .map((w) => (ACRONYMS.has(w.toLowerCase()) ? w.toUpperCase() : `${w.charAt(0).toUpperCase()}${w.slice(1)}`))
            .join(' ') || name
    )
}

/** Tags: the product code, "kb", and the top folder ("power-bi") */
export function kbTags(productCode: string, path: string) {
    const top = path.includes('/') ? path.slice(0, path.indexOf('/')) : ''
    const tags = [productCode, 'kb', top.replace(/_/g, '-').toLowerCase()].filter(Boolean)
    return [...new Set(tags.map((t) => t.slice(0, 40)))]
}

// ── Markdown articles ─────────────────────────────────────────────────────────────────────────────

const FENCE = /^\s{0,3}(`{3,}|~{3,})/

/** The kind from where the file is and what it's called */
export function kbArticleKind(path: string): ArticleKind {
    const p = path.toLowerCase()
    const name = fileNameOf(p)
    if (/(troubleshoot|error|errline|lessons|known_issues|faq)/.test(name)) return 'troubleshooting'
    if (/^standards\//.test(p) || /(standard|convention|rules|checklist)/.test(name)) return 'best_practice'
    if (/(^|\/)(database|dictionary)\//.test(p) || /(reference|tests?|dictionary|inventory)/.test(name)) {
        return 'reference'
    }
    if (/(how_to|build_and_deploy|deploy|setup|install|generation|upgrade)/.test(name)) return 'how_to'
    if (/(tutorial|walkthrough|getting_started)/.test(name)) return 'tutorial'
    return 'concept'
}

/** Markdown to one line of plain text (for the summary) */
const plain = (markdown: string) =>
    markdown
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/`/g, '')
        // Emphasis only: underscores inside identifiers (Create_dimension) stay
        .replace(/(\*\*|__)(.+?)\1/g, '$2')
        .replace(/(^|[\s(])[*_]([^*_\s][^*_]*?)[*_](?=[\s).,;:!?]|$)/g, '$1$2')
        .replace(/\s+/g, ' ')
        .trim()

/** At most `max` characters, cut at a word, with an ellipsis */
const clip = (text: string, max: number) => {
    if (text.length <= max) return text
    const cut = text.slice(0, max - 1)
    const space = cut.lastIndexOf(' ')
    return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s.,;:–—-]+$/, '')}…`
}

export interface KbArticleDraft {
    title: string
    summary: string
    body: string
    kind: ArticleKind
}

/**
 * Title (YAML front matter `title:` or `page:`, else the leading "# " heading, which leaves the body since
 * the page shows the title, else the file name), summary (the first paragraph of prose, else the first list
 * item) and kind of a Markdown file. Front matter is for the tools that read the files, so it leaves the body.
 */
export function parseKbMarkdown(path: string, text: string): KbArticleDraft {
    let lines = text
        .replace(/^\uFEFF/, '')
        .replace(/\r\n?/g, '\n')
        .split('\n')
    let frontTitle = ''
    if (lines[0]?.trim() === '---') {
        const end = lines.findIndex((line, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(line))
        if (end > 0) {
            for (const line of lines.slice(1, end)) {
                const field = /^(title|page)\s*:\s*['"]?(.+?)['"]?\s*$/i.exec(line)
                if (field && (!frontTitle || field[1].toLowerCase() === 'title')) frontTitle = field[2]
            }
            lines = lines.slice(end + 1)
        }
    }
    let start = 0
    while (start < lines.length && !lines[start].trim()) start++
    const heading = /^#\s+(.+?)\s*#*\s*$/.exec(lines[start] ?? '')
    const title = clip(plain(frontTitle) || (heading ? plain(heading[1]) : '') || humanizeKbName(fileNameOf(path)), 200)
    const bodyLines = heading ? lines.slice(start + 1) : lines.slice(start)
    while (bodyLines.length && !bodyLines[0].trim()) bodyLines.shift()

    // The first paragraph that is prose: not a heading, list, table, quote, rule, HTML or code
    let fence: string | null = null
    let paragraph: string[] = []
    let firstItem = ''
    for (const line of bodyLines) {
        const marker = FENCE.exec(line)?.[1]
        if (marker) {
            if (!fence) fence = marker
            else if (marker[0] === fence[0] && marker.length >= fence.length) fence = null
            paragraph = []
            continue
        }
        if (fence) continue
        const trimmed = line.trim()
        if (!trimmed) {
            if (paragraph.length) break
            continue
        }
        const item = /^(?:[-*+]|\d+[.)])\s+(.+)$/.exec(trimmed)
        if (item) {
            if (paragraph.length) break
            firstItem ||= item[1]
            continue
        }
        if (/^(#|\||>|<|---|\*\*\*|___)/.test(trimmed)) {
            if (paragraph.length) break
            continue
        }
        paragraph.push(trimmed)
    }
    const summary = clip(plain(paragraph.join(' ') || firstItem), KB_SUMMARY_MAX)

    return { title, summary, body: `${bodyLines.join('\n').trimEnd()}\n`, kind: kbArticleKind(path) }
}

/** "a/b/../c.md" → "a/c.md"; null when it leaves the knowledge base */
export function resolveKbPath(fromFolder: string, target: string): string | null {
    const parts: string[] = []
    for (const part of `${fromFolder}${target}`.split('/')) {
        if (part === '' || part === '.') continue
        if (part === '..') {
            if (!parts.length) return null
            parts.pop()
        } else parts.push(part)
    }
    const resolved = parts.join('/')
    return target.endsWith('/') && resolved ? `${resolved}/` : resolved || null
}

/** The hub page for a file of an imported knowledge base (it redirects to the article or script) */
export const kbSourceHref = (productCode: string, path: string) =>
    `/knowledge/source/${productCode}/${path
        .split('/')
        .map((part) => encodeURIComponent(part))
        .join('/')}`

/**
 * Relative links between files ("../security/model.md#rules", "scripts/01.sql") point at the hub instead,
 * so they keep working in Knowledge Hub and for agents. Web links, mail links, anchors on the same page
 * and code are left alone.
 */
export function rewriteKbLinks(markdown: string, path: string, productCode: string) {
    const folder = kbFolderOf(path)
    let fence: string | null = null
    return markdown
        .split('\n')
        .map((line) => {
            const marker = FENCE.exec(line)?.[1]
            if (marker) {
                if (!fence) fence = marker
                else if (marker[0] === fence[0] && marker.length >= fence.length) fence = null
                return line
            }
            if (fence) return line
            // Outside inline code spans only: split on backticks and rewrite the even parts
            return line
                .split(/(`[^`]*`)/)
                .map((part, i) =>
                    i % 2
                        ? part
                        : part.replace(
                              /(\]\()(<?)([^)\s>]+)(>?)((?:\s+"[^"]*")?\))/g,
                              (match, open: string, lt: string, target: string, gt: string, rest: string) => {
                                  if (/^([a-z][a-z0-9+.-]*:|#|\/)/i.test(target)) return match
                                  const hash = target.indexOf('#')
                                  const file = hash === -1 ? target : target.slice(0, hash)
                                  const anchor = hash === -1 ? '' : target.slice(hash)
                                  let decoded: string
                                  try {
                                      decoded = decodeURIComponent(file)
                                  } catch {
                                      return match
                                  }
                                  const resolved = resolveKbPath(folder, decoded)
                                  if (!resolved) return match
                                  return `${open}${lt}${kbSourceHref(productCode, resolved)}${anchor}${gt}${rest}`
                              },
                          ),
                )
                .join('')
        })
        .join('\n')
}

// ── Folder articles ───────────────────────────────────────────────────────────────────────────────

/** A folder's article: its title, summary and body (the page lists its sub-articles) */
export function kbFolderDraft(productName: string, folder: string): KbArticleDraft {
    const name = humanizeKbName(folder.replace(/\/$/, '').split('/').pop() ?? folder)
    return {
        title: name,
        summary: `${name}: the documents in the ${folder} folder of the ${productName} knowledge base.`,
        body: `The \`${folder}\` folder of the ${productName} knowledge base. Its documents are the sub-articles below; its scripts are in the Library.\n`,
        kind: 'concept',
    }
}

// ── Scripts ───────────────────────────────────────────────────────────────────────────────────────

export interface KbAssetDraft {
    title: string
    summary: string
    body: string
}

/** The comment a script starts with: a SQL block comment, a Python docstring or leading line comments */
export function leadingComment(text: string): string {
    const source = text
        .replace(/^\uFEFF/, '')
        .replace(/\r\n?/g, '\n')
        .trimStart()
    const block = /^\/\*([\s\S]*?)\*\//.exec(source)
    if (block) return block[1]
    const docstring = /^(?:#![^\n]*\n\s*)?(?:#[^\n]*\n\s*)*("""|''')([\s\S]*?)\1/.exec(source)
    if (docstring) return docstring[2]
    const lines: string[] = []
    for (const line of source.split('\n')) {
        const comment = /^\s*(--|#|\/\/)(?!!)\s?(.*)$/.exec(line)
        if (!comment) break
        lines.push(comment[2])
    }
    return lines.join('\n')
}

/** Title, summary and how-to-use text of a script, from its file name and leading comment */
export function parseKbScript(path: string, text: string): KbAssetDraft {
    // Divider lines (=====, -----) are decoration: drop them, so they don't split the first paragraph
    const comment = leadingComment(text)
        .split('\n')
        .filter((line) => !/^\s*[=\-*#~]{3,}\s*$/.test(line))
        .map((line) => line.replace(/^\s{0,3}/, ''))
        .join('\n')
        .trim()
    const firstParagraph = comment.split(/\n\s*\n/)[0] ?? ''
    const name = fileNameOf(path)
    // Files without a header comment (JSON templates, small helpers) still need a summary to be published
    const fallback = `${name} from the ${kbFolderOf(path) || 'top'} folder of the knowledge base.`
    return {
        title: clip(name, 200),
        summary: clip(plain(firstParagraph), KB_SUMMARY_MAX) || fallback,
        body: [
            `From the knowledge base: \`${path}\`.`,
            ...(comment ? ['', '```text', comment.replace(/```/g, "'''"), '```'] : []),
            '',
        ].join('\n'),
    }
}
