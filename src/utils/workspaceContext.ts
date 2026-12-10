import { formatBytes } from '@/utils/clientFiles'
import { buildStatusLabel, type BuildStatus } from '@/@types/clientFiles/ClientWorkspace'

/*
 * The working context a build session (Claude Code, through a personal API key) starts from, as one
 * Markdown document: general instructions, the client's additional instructions, builds, the latest build's
 * files, project files and the decision log. Pure: server/actions/integrations/workspace.ts loads the data.
 */

export interface WorkspaceContextLayer {
    /** 0 = nothing written yet */
    version: number
    body: string
}

export interface WorkspaceContextBuild {
    id: string
    tag: string
    status: BuildStatus
    summary: string
    /** The product code, or null */
    productCode: string | null
    createdAt: Date
}

export interface WorkspaceContextFile {
    id: string
    /** null = project level */
    buildId: string | null
    path: string
    currentVersion: number
    sizeBytes: number
}

export interface WorkspaceContextInput {
    clientName: string
    productName: string
    general: WorkspaceContextLayer
    client: WorkspaceContextLayer
    builds: readonly WorkspaceContextBuild[]
    /** Files in use (deleted ones left out) */
    files: readonly WorkspaceContextFile[]
    /** decision_log.md (utils/decisionLog) */
    decisionLog: string
    /**
     * This client's workspace endpoints, e.g. https://hub.example.com/api/v1/clients/contoso; '' leaves out the
     * API help (Chat reads the context through its own tools)
     */
    apiBase: string
    /** The product knowledge base's files, e.g. https://hub.example.com/api/v1/knowledge/kb/acterys */
    kbUrl: string
}

/** The newest build, by when it was made (so v100 comes after v99) */
export const latestBuild = <T extends { createdAt: Date }>(builds: readonly T[]): T | null =>
    builds.reduce<T | null>((latest, b) => (!latest || b.createdAt > latest.createdAt ? b : latest), null)

const FENCE = /^\s{0,3}(`{3,}|~{3,})/

/**
 * Every heading `levels` down (never past h6), so an embedded document sits under its section. Lines inside
 * fenced code blocks are left alone: `# comment` in a script is not a heading.
 */
export function demoteHeadings(markdown: string, levels = 1) {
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
            const heading = fence ? null : /^(#{1,6}) /.exec(line)
            if (!heading) return line
            const depth = Math.min(6, heading[1].length + levels)
            return `${'#'.repeat(depth)}${line.slice(heading[1].length)}`
        })
        .join('\n')
}

const cell = (value: string) =>
    value
        .replace(/\r?\n+/g, ' ')
        .replace(/\|/g, '\\|')
        .trim() || '—'

const layer = (title: string, { version, body }: WorkspaceContextLayer, empty: string) => [
    `## ${title}${version ? ` (version ${version})` : ''}`,
    '',
    // Under a level-2 section: the body's h1 becomes h3
    body.trim() ? demoteHeadings(body.trim(), 2) : `_${empty}_`,
]

const fileLines = (files: readonly WorkspaceContextFile[]) =>
    files.length
        ? files.map((f) => `- \`${f.path}\` (v${f.currentVersion}, ${formatBytes(f.sizeBytes)}) · id \`${f.id}\``)
        : ['_None yet._']

export function composeWorkspaceContextMarkdown(input: WorkspaceContextInput) {
    const builds = [...input.builds].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    const latest = builds[0] ?? null
    const lines = [
        `# Working context: ${input.clientName} · ${input.productName}`,
        '',
        'Read in order. The general instructions apply to every client; the client’s additional instructions add to them and win where they differ.',
        '',
        ...layer(`General instructions: ${input.productName}`, input.general, 'No general instructions yet.'),
        '',
        ...layer(`${input.clientName}: additional instructions`, input.client, 'No client-specific instructions yet.'),
        '',
        '## Builds',
        '',
        ...(builds.length
            ? [
                  '| Build | Status | Product | Summary | Id |',
                  '|---|---|---|---|---|',
                  ...builds.map(
                      (b) =>
                          `| ${b.tag} | ${buildStatusLabel[b.status]} | ${b.productCode ?? '—'} | ${cell(b.summary)} | \`${b.id}\` |`,
                  ),
              ]
            : ['_No builds yet. Create v01 to start._']),
        '',
        ...(latest
            ? [
                  `## Latest build: ${latest.tag} (${buildStatusLabel[latest.status].toLowerCase()})`,
                  '',
                  ...fileLines(input.files.filter((f) => f.buildId === latest.id)),
                  '',
              ]
            : []),
        '## Project files',
        '',
        ...fileLines(input.files.filter((f) => !f.buildId)),
        '',
        demoteHeadings(input.decisionLog.trimEnd()),
        '',
        ...(input.apiBase ? apiHelp(input.apiBase, input.kbUrl) : []),
    ]
    return `${lines.join('\n')}\n`
}

/** How to act on this workspace through the API (personal key in `x-api-key`, JSON bodies) */
const apiHelp = (base: string, kbUrl: string) => [
    '## Working through the API',
    '',
    `Send your key in the \`x-api-key\` header. Base: \`${base}\``,
    '',
    '| Do | Call | Body (JSON) |',
    '|---|---|---|',
    '| Read this document again | `GET /context?product=<code>` | |',
    '| List builds and files, with ids | `GET /files` | |',
    '| Download a file | `GET /files/<fileId>/download[?version=N]` → `{ url }` (5 minutes, no key needed) | |',
    '| Start a build | `POST /builds` | `{ "tag": "", "productId": "<id>", "summary": "…" }` (empty tag = next number) |',
    '| Deliver a build (freezes it) | `PATCH /builds/<buildId>` | `{ "summary": "…", "status": "delivered" }` |',
    '| Upload, step 1 | `POST /files/prepare` | `{ "buildId": "<id>" or null, "path": "scripts/load.py", "sizeBytes": 1234 }` → `{ path, storagePath, uploadUrl }` |',
    '| Upload, step 2 | `PUT <uploadUrl>`, raw bytes, `Content-Type: application/octet-stream` (no key) | |',
    '| Upload, step 3 | `POST /files` | `{ "buildId": …, "path": "<path from step 1>", "storagePath": "…", "note": "…" }` |',
    '| Read the decision log | `GET /decisions` | |',
    '| Record a decision | `POST /decisions` | `{ "title": "…", "details": "…", "decidedBy": "<a role, not a name>", "decidedOn": "YYYY-MM-DD" or null, "source": "…", "status": "agreed", "buildId": null, "expectedVersion": null }` |',
    '| Change a decision | `PUT /decisions/<decisionId>` | the same, with `expectedVersion` = its current version |',
    '',
    `The product knowledge base comes from the hub too: \`python kb_sync.py\` in the working folder copies it into kb/ (\`GET ${kbUrl}\` lists every file with its SHA-256, a download link and the KB revision to record in BUILD_MANIFEST.md). Not there? Search the hub: \`GET ${kbUrl.replace(/\/kb\/[^/]+$/, '/search')}?q=<words>&product=<code>\`. Never read the knowledge base from anywhere else.`,
    '',
    'Build files go at the top level (BUILD_MANIFEST.md) or in scripts/, pbip/, docs/ or tests/; project files in docs/ or sync/. Every upload is checked: no secrets (passwords live only in Key Vault), no `.pbi/cache.abf` or `localSettings.json` in PBIP zips, browser traces (.har) only in sync/. Uploading to an existing path adds a version; delivered builds are frozen.',
]
