import { z } from 'zod'
import type { SessionUser } from '@/@types/auth/SessionUser'

/*
 * The read-only agent API (/api/v1, Copilot Studio). Responses are plain JSON with Markdown text; dates are
 * ISO strings; `url` is an absolute link to the page in Knowledge Hub that an agent can cite.
 */

/**
 * The authenticated key: its id and the clients it may read besides shared knowledge (null = every
 * client; an empty list = shared knowledge only)
 */
export interface AgentContext {
    keyId: string
    clientIds: string[] | null
    /**
     * A personal key (Claude Code): the consultant it acts as, who may use the client workspace endpoints.
     * null for a Copilot Studio key (published knowledge only).
     */
    owner: SessionUser | null
}

export interface AgentClientRef {
    id: string
    slug: string
    name: string
}

export interface AgentProductRef {
    id: string
    code: string
    name: string
}

export interface AgentSearchResult {
    id: string
    type: 'article' | 'asset'
    title: string
    summary: string
    /** The matching passage, matched words in **bold** */
    snippet: string
    kind: string
    /** null = shared knowledge (applies to every client) */
    client: AgentClientRef | null
    product: AgentProductRef | null
    updatedAt: string
    url: string
}

export interface AgentArticle {
    id: string
    title: string
    summary: string
    kind: string
    audience: string
    client: AgentClientRef | null
    product: AgentProductRef | null
    tags: string[]
    updatedAt: string
    url: string
    /** The article body (Markdown) */
    content: string
    /** The article it sits under in the table of contents (published only), or null at the top level */
    parent: AgentArticleRef | null
    /** Its published sub-articles, in reading order */
    children: (AgentArticleRef & { summary: string })[]
}

export interface AgentArticleRef {
    id: string
    title: string
    url: string
}

export interface AgentAsset {
    id: string
    title: string
    summary: string
    kind: string
    client: AgentClientRef | null
    product: AgentProductRef | null
    tags: string[]
    updatedAt: string
    url: string
    /** How to use it (Markdown) */
    content: string
    /** An optional snippet (script, DAX, JSON flow …) */
    code: string
    codeLanguage: string
    /** Where the asset lives (repository, SharePoint …), or '' */
    link: string
    /**
     * A reference architecture's diagram as Markdown (views, components by kind, connections, build sequence
     * with guidance, notes), or '' when it has no diagram
     */
    diagramMarkdown: string
}

export interface AgentClient {
    id: string
    slug: string
    name: string
    industry: string
    summary: string
    status: string
}

/** Empty query parameters (`client=`) count as not given: connectors often send every parameter */
const optionalText = (max: number) =>
    z.preprocess(
        (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
        z.string().trim().max(max).optional(),
    )

/** GET /api/v1/knowledge/search */
export const AgentSearchQuerySchema = z.object({
    q: z.string().trim().min(1, 'Give a search query in `q`.').max(200),
    /** A client slug or id */
    client: optionalText(80),
    /** A product code or id */
    product: optionalText(60),
    type: z.preprocess(
        (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
        z.enum(['all', 'article', 'asset']).default('all'),
    ),
    limit: z.preprocess(
        (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
        z.coerce.number().int().min(1).max(25).default(8),
    ),
})
export type AgentSearchQuery = z.infer<typeof AgentSearchQuerySchema>

// ── Client workspace (personal keys only: Claude Code acting as a consultant) ─────────────────────────

/** GET /api/v1/clients/{client}/context */
export const AgentContextQuerySchema = z.object({
    /** A product code or id; empty = the product of the client's latest build */
    product: optionalText(60),
})
export type AgentContextQuery = z.infer<typeof AgentContextQuerySchema>

export interface AgentWorkspaceBuildRef {
    id: string
    tag: string
    status: string
    summary: string
}

/** Everything a build session starts from, as one Markdown document plus the ids to act on */
export interface AgentWorkspaceContext {
    client: AgentClientRef
    product: AgentProductRef
    /** The versions the Markdown holds (0 = nothing written yet) */
    instructionsVersions: { general: number; client: number }
    /** The newest build, or null before the first */
    latestBuild: AgentWorkspaceBuildRef | null
    /**
     * In reading order: general instructions, the client's additional instructions, builds, the latest
     * build's files, project files, the decision log
     */
    markdown: string
}

/** GET /api/v1/clients/{client}/files/{fileId}/download */
export interface AgentFileDownload {
    /** A signed link, valid for `expiresInSeconds`; needs no API key */
    url: string
    fileName: string
    version: number
    expiresInSeconds: number
}

// ── Product knowledge base files (personal keys only: what Claude Code copies into kb/) ───────────────

/** GET /api/v1/knowledge/kb/{product}: every file of the product's knowledge base, as imported */
export interface AgentKbManifest {
    product: AgentProductRef
    /** Changes whenever any file does (12 hex characters): record it in BUILD_MANIFEST.md */
    revision: string
    /** When the newest file was imported */
    importedAt: string
    fileCount: number
    totalBytes: number
    /** How long the download links last */
    expiresInSeconds: number
    files: AgentKbFile[]
}

export interface AgentKbFile {
    /** "tools/gl/gen_v2_sql.py" */
    path: string
    sha256: string
    sizeBytes: number
    updatedAt: string
    /** A signed link to the file's bytes; needs no API key */
    downloadUrl: string
    /** Its page in the hub (the article or library script made from it), or null */
    url: string | null
}
