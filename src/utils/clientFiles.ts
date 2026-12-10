/*
 * Client workspace files: where a file may go in a client's folder, and what the server checks before it
 * keeps an upload (no secrets, no PBIP cache or local settings, browser traces only in sync/). Pure, so the
 * server and the tests share it; the server passes its own `inflate` (node:zlib) for zipped files.
 *
 * Folder layout (bucket 'client-files'), one folder per client:
 *   <client id>/project/sync/…          sync material: schema dumps, live definitions, the client's PBIX,
 *                                        call transcripts, HAR traces (editors and build agents only)
 *   <client id>/project/docs/…           project documents (sync reports, documentation packs)
 *   <client id>/builds/<tag>/scripts/…   one numbered build (v01, v02 …): scripts/, pbip/, docs/, tests/,
 *                                        plus BUILD_MANIFEST.md and README.md at its top level
 */

import { allFolders, isInFolder, parentFolderOf, type FolderCheck } from '@/utils/folders'

export const MAX_CLIENT_FILE_BYTES = 50 * 1024 * 1024

/** The folders inside a build */
export const BUILD_FOLDERS = ['scripts', 'pbip', 'docs', 'tests'] as const
/** The folders at project level (outside any build) */
export const PROJECT_FOLDERS = ['docs', 'sync'] as const

export const BUILD_FOLDER_LABEL: Record<(typeof BUILD_FOLDERS)[number], string> = {
    scripts: 'scripts/ (SQL)',
    pbip: 'pbip/ (zipped PBIP)',
    docs: 'docs/',
    tests: 'tests/',
}

export const PROJECT_FOLDER_LABEL: Record<(typeof PROJECT_FOLDERS)[number], string> = {
    docs: 'docs/ (sync reports, documentation)',
    sync: 'sync/ (schema dumps, PBIX, transcripts — editors only)',
}

const SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/
const MAX_DEPTH = 8

export type PathCheck = { ok: true; path: string } | { ok: false; reason: string }

/**
 * A relative path in a client folder: "scripts/01_gl_build.sql". Backslashes become slashes; segments are
 * letters, digits, '.', '_', '-' and never start with '.' (no "..", no hidden files such as .pbi or .env).
 */
export function normalizeFilePath(raw: string): PathCheck {
    const path = raw
        .trim()
        .replace(/\\/g, '/')
        .replace(/\/{2,}/g, '/')
        .replace(/^(\.\/)+/, '')
        .replace(/^\/+|\/+$/g, '')
    if (!path) return { ok: false, reason: 'Give the file a name.' }
    if (path.length > 300) return { ok: false, reason: 'That path is too long (300 characters at most).' }
    const segments = path.split('/')
    if (segments.length > MAX_DEPTH) return { ok: false, reason: `Folders can be ${MAX_DEPTH} levels deep at most.` }
    const bad = segments.find((segment) => !SEGMENT.test(segment))
    if (bad !== undefined) {
        return {
            ok: false,
            reason: `“${bad}” can’t be used in a file path. Use letters, digits, '.', '_' and '-', and don’t start a name with a dot.`,
        }
    }
    return { ok: true, path }
}

export const fileNameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)

/** A picked file's name as a path segment: "Sync report (v2).md" → "Sync_report_v2_.md" */
export function toSafeSegment(name: string) {
    const safe = name
        .normalize('NFKD')
        .replace(/[^A-Za-z0-9._-]+/g, '_')
        .replace(/^[.-]+/, '')
        .slice(0, 120)
    return safe || 'file'
}
export const folderOf = (path: string) => (path.includes('/') ? path.slice(0, path.indexOf('/')) : '')
export const extensionOf = (path: string) =>
    fileNameOf(path)
        .toLowerCase()
        .match(/\.([a-z0-9]+)$/)?.[1] ?? ''

/**
 * Whether files may be moved into `folder` ('' = the top level): the same rules as uploading there
 * (a build's scripts/ pbip/ docs/ tests/, the project's docs/ sync/, and their subfolders).
 */
export function checkFileFolder(inBuild: boolean, folder: string): FolderCheck {
    if (!folder.trim()) return { ok: true, folder: '' }
    const normalized = normalizeFilePath(folder)
    if (!normalized.ok) return normalized
    if (normalized.path.split('/').length >= MAX_DEPTH) {
        return { ok: false, reason: `Folders can be ${MAX_DEPTH - 1} levels deep at most.` }
    }
    const location = checkFileLocation(inBuild, `${normalized.path}/file`)
    return location.ok ? { ok: true, folder: normalized.path } : location
}

/** The folders files can be moved to: the standard ones, plus every subfolder already in use */
export function fileFolderChoices(inBuild: boolean, paths: readonly string[]): string[] {
    const standard: readonly string[] = inBuild ? BUILD_FOLDERS : PROJECT_FOLDERS
    return allFolders([...standard, ...paths.map(parentFolderOf)])
}

/** "1 file", "3 files", "Empty" */
export const fileCountLabel = (count: number) => (count === 0 ? 'Empty' : `${count} ${count === 1 ? 'file' : 'files'}`)

/** A folder as the file browser shows it: how many files are in it or below, and their total size */
export interface FileFolderSummary {
    path: string
    name: string
    fileCount: number
    sizeBytes: number
}

/**
 * The folders directly inside `parent` (`''` = the top of a build or the project folder), from the files'
 * paths. `always` adds folders that show even when empty (a build's standard folders), as full paths.
 */
export function foldersInside(
    files: readonly { path: string; sizeBytes: number }[],
    parent: string,
    always: readonly string[] = [],
): FileFolderSummary[] {
    const found = new Map<string, FileFolderSummary>()
    for (const path of always) {
        if (parentFolderOf(path) === parent)
            found.set(path, { path, name: path.slice(path.lastIndexOf('/') + 1), fileCount: 0, sizeBytes: 0 })
    }
    for (const file of files) {
        const folder = parentFolderOf(file.path)
        if (!folder || folder === parent || !isInFolder(folder, parent)) continue
        const name = (parent ? folder.slice(parent.length + 1) : folder).split('/')[0]
        const path = parent ? `${parent}/${name}` : name
        const entry = found.get(path) ?? { path, name, fileCount: 0, sizeBytes: 0 }
        entry.fileCount += 1
        entry.sizeBytes += file.sizeBytes
        found.set(path, entry)
    }
    return [...found.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
}

/** How a file opens in the preview: rendered Markdown, a sandboxed HTML page, plain text, or an image */
export type FilePreviewKind = 'markdown' | 'html' | 'text' | 'image'

/** Text is previewed through our server, so it stays well under a function response's size limit */
export const MAX_PREVIEW_BYTES = 3 * 1024 * 1024

const PREVIEW_IMAGES = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp'])

/** What the preview can show for a file, or null when it can only be downloaded (zip, binary, too large) */
export function filePreviewKind(path: string, contentKind: ContentKind, sizeBytes: number): FilePreviewKind | null {
    const extension = extensionOf(path)
    if (PREVIEW_IMAGES.has(extension)) return 'image'
    if (contentKind !== 'text' || sizeBytes > MAX_PREVIEW_BYTES) return null
    if (extension === 'md' || extension === 'markdown') return 'markdown'
    if (extension === 'html' || extension === 'htm') return 'html'
    return 'text'
}

/** Sync material: project-level files under sync/ */
export const isSyncPath = (inBuild: boolean, path: string) => !inBuild && folderOf(path) === 'sync'

const isHar = (path: string) => extensionOf(path) === 'har'

/** Files that must never be stored (PBIP cache and local settings hold data and credentials) */
const FORBIDDEN_FILES = [/(^|\/)cache\.abf$/i, /(^|\/)localSettings\.json$/i]

/** Whether `path` may go in a build (inBuild) or at project level */
export function checkFileLocation(inBuild: boolean, path: string): { ok: true } | { ok: false; reason: string } {
    const folder = folderOf(path)
    if (FORBIDDEN_FILES.some((pattern) => pattern.test(path))) {
        return {
            ok: false,
            reason: 'PBIP cache (cache.abf) and local settings (localSettings.json) are never stored: they hold data and credentials.',
        }
    }
    if (inBuild) {
        if (folder && !(BUILD_FOLDERS as readonly string[]).includes(folder)) {
            return {
                ok: false,
                reason: `Files in a build go in ${BUILD_FOLDERS.map((f) => `${f}/`).join(', ')} or at the build’s top level (BUILD_MANIFEST.md, README.md).`,
            }
        }
        if (isHar(path)) return { ok: false, reason: 'Browser traces (HAR) go only in the project’s sync/ folder.' }
        return { ok: true }
    }
    if (folder && !(PROJECT_FOLDERS as readonly string[]).includes(folder)) {
        return {
            ok: false,
            reason: 'Project files go in docs/ or sync/ (or at the top level). Build deliverables go in a build.',
        }
    }
    if (isHar(path) && folder !== 'sync') {
        return { ok: false, reason: 'Browser traces (HAR) go only in the project’s sync/ folder.' }
    }
    return { ok: true }
}

/** The next build tag: v01, v02 … (v100 after v99) */
export function nextBuildTag(tags: readonly string[]): string {
    const highest = Math.max(0, ...tags.map((tag) => Number(/^v(\d+)$/.exec(tag)?.[1] ?? 0)))
    return `v${String(highest + 1).padStart(2, '0')}`
}

export const BUILD_TAG_PATTERN = /^v[0-9]{2,3}$/

/**
 * Where a version's bytes live in the bucket. Every upload gets a new object (`objectId`), so versions are
 * never overwritten and any of them can be made current again.
 */
export function clientFileStoragePath(clientId: string, buildTag: string | null, path: string, objectId: string) {
    const folder = buildTag ? `builds/${buildTag}` : 'project'
    const dir = path.includes('/') ? `${path.slice(0, path.lastIndexOf('/'))}/` : ''
    return `${clientId}/${folder}/${dir}${objectId}-${fileNameOf(path)}`
}

/** "12.4 KB" */
export function formatBytes(bytes: number) {
    if (bytes < 1024) return `${bytes} B`
    const units = ['KB', 'MB', 'GB']
    let value = bytes / 1024
    let unit = 0
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024
        unit++
    }
    return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`
}

// ── Secrets ───────────────────────────────────────────────────────────────────────────────────────

export interface SecretFinding {
    /** What was found, for the message ("a password in a connection string"); never the secret itself */
    label: string
    line: number
}

interface SecretRule {
    label: string
    pattern: RegExp
}

/*
 * Values that are clearly not a secret: empty, <placeholder>, ${variable}, @sqlVariable, ****, "...",
 * "changeme", "your-password" …
 */
const PLACEHOLDER =
    /^(?:|<[^>]*>|\$\{[^}]*\}|\$\([^)]*\)|\$\w+|\{\{[^}]*\}\}|@\w+|%\w+%?|\*+|x{3,}|\.{3,}|…|\[[^\]]*\]|changeme|change-me|placeholder|password|secret|redacted|sanitized|todo|null|none|undefined|(?:your|my)[-_ ]?\w*|replace[-_ ]?\w*|enter[-_ ]?\w*)$/i

const SECRET_RULES: SecretRule[] = [
    { label: 'a private key', pattern: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/g },
    {
        label: 'a password (connection string or SQL login)',
        // Quoted values may have spaces around '=' (T-SQL); bare values may not (so prose isn't flagged)
        pattern:
            /(?<=^|[\s;"'(,])(?:password|pwd)(?:\s*=\s*(?=N?['"<])|=)(?<value>N?'[^'\r\n]*'|"[^"\r\n]*"|<[^>\r\n]*>|[^\s;"',)]+)/gi,
    },
    { label: 'a storage account key', pattern: /AccountKey\s*=\s*(?<value>[A-Za-z0-9+/]{40,}={0,2})/gi },
    { label: 'a SAS token signature', pattern: /[?&]sig=(?<value>[A-Za-z0-9%+/=]{20,})/g },
    {
        label: 'a Microsoft Entra client secret',
        pattern: /(?<![A-Za-z0-9_~.-])[A-Za-z0-9_~.-]{3}\dQ~[A-Za-z0-9_~.-]{31,34}(?![A-Za-z0-9_~.-])/g,
    },
    {
        label: 'a secret, key or token in settings',
        pattern:
            /["'](?:password|pwd|client_?secret|api_?key|access_?token|refresh_?token|secret|shared_?access_?key|sas_?token|connection_?string)["']\s*:\s*["'](?<value>[^"'\r\n]{6,})["']/gi,
    },
    {
        label: 'a bearer token',
        pattern: /Authorization["']?\s*[:=]\s*["']?Bearer\s+(?<value>[A-Za-z0-9._~+/=-]{20,})/gi,
    },
    { label: 'an AWS access key', pattern: /\bAKIA[0-9A-Z]{16}\b/g },
    { label: 'a GitHub token', pattern: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g },
    { label: 'a Slack token', pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}/g },
    { label: 'a signed token (JWT)', pattern: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g },
    { label: 'a Knowledge Hub API key', pattern: /\bkh_[A-Za-z0-9_-]{43}\b/g },
]

const unquote = (value: string) =>
    value
        .replace(/^N?'(.*)'$/s, '$1')
        .replace(/^"(.*)"$/s, '$1')
        .trim()

const MAX_FINDINGS = 20

/** Passwords, keys and tokens in a text (secret values are never returned). Placeholders are ignored. */
export function scanForSecrets(text: string): SecretFinding[] {
    const findings: SecretFinding[] = []
    for (const rule of SECRET_RULES) {
        for (const match of text.matchAll(rule.pattern)) {
            const value = match.groups?.value
            if (value !== undefined && PLACEHOLDER.test(unquote(value))) continue
            const line = text.slice(0, match.index).split('\n').length
            findings.push({ label: rule.label, line })
            if (findings.length >= MAX_FINDINGS) return sortFindings(findings)
        }
    }
    return sortFindings(findings)
}

const sortFindings = (findings: SecretFinding[]) => findings.sort((a, b) => a.line - b.line)

// ── Zip archives (zipped PBIP, PBIX, Office files) ────────────────────────────────────────────────

export interface ZipEntry {
    name: string
    /** 0 = stored, 8 = deflated */
    method: number
    compressedSize: number
    size: number
    localHeaderOffset: number
    encrypted: boolean
}

const EOCD = 0x06054b50
const CENTRAL = 0x02014b50
const LOCAL = 0x04034b50

/** The entries of a zip from its central directory, or null when it can't be read (damaged, ZIP64) */
export function readZipEntries(bytes: Uint8Array): ZipEntry[] | null {
    if (bytes.length < 22) return null
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const lowest = Math.max(0, bytes.length - 22 - 0xffff)
    let eocd = -1
    for (let i = bytes.length - 22; i >= lowest; i--) {
        if (view.getUint32(i, true) === EOCD) {
            eocd = i
            break
        }
    }
    if (eocd < 0) return null
    const count = view.getUint16(eocd + 10, true)
    const directorySize = view.getUint32(eocd + 12, true)
    const directoryOffset = view.getUint32(eocd + 16, true)
    if (count === 0xffff || directoryOffset === 0xffffffff || directoryOffset + directorySize > bytes.length) {
        return null
    }
    const decoder = new TextDecoder()
    const entries: ZipEntry[] = []
    let p = directoryOffset
    for (let n = 0; n < count; n++) {
        if (p + 46 > bytes.length || view.getUint32(p, true) !== CENTRAL) return null
        const nameLength = view.getUint16(p + 28, true)
        const entry: ZipEntry = {
            name: decoder.decode(bytes.subarray(p + 46, p + 46 + nameLength)).replace(/\\/g, '/'),
            method: view.getUint16(p + 10, true),
            compressedSize: view.getUint32(p + 20, true),
            size: view.getUint32(p + 24, true),
            localHeaderOffset: view.getUint32(p + 42, true),
            encrypted: (view.getUint16(p + 8, true) & 1) === 1,
        }
        if (entry.size === 0xffffffff || entry.compressedSize === 0xffffffff) return null
        entries.push(entry)
        p += 46 + nameLength + view.getUint16(p + 30, true) + view.getUint16(p + 32, true)
    }
    return entries
}

/** An entry's compressed bytes, or null if the archive is damaged */
function zipEntryBytes(bytes: Uint8Array, entry: ZipEntry): Uint8Array | null {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const offset = entry.localHeaderOffset
    if (offset + 30 > bytes.length || view.getUint32(offset, true) !== LOCAL) return null
    const start = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true)
    const end = start + entry.compressedSize
    return end > bytes.length ? null : bytes.subarray(start, end)
}

// ── Checking an upload ────────────────────────────────────────────────────────────────────────────

/** Text inside archives that is worth scanning (PBIP definitions, SQL, settings, notes) */
const SCANNED_ENTRY_EXTENSIONS = new Set([
    'sql', 'md', 'txt', 'json', 'pbir', 'pbism', 'pbip', 'platform', 'tmdl', 'bim', 'dax', 'm', 'pq', 'py', 'ps1',
    'psm1', 'sh', 'yml', 'yaml', 'xml', 'config', 'ini', 'har', 'js', 'ts', 'csv',
]) // prettier-ignore

const MAX_SCANNED_ENTRY_BYTES = 10 * 1024 * 1024
const MAX_SCANNED_ARCHIVE_BYTES = 60 * 1024 * 1024

export type ContentKind = 'text' | 'zip' | 'binary'

export function contentKindOf(bytes: Uint8Array): ContentKind {
    if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 3 || bytes[2] === 5)) return 'zip'
    if (bytes.length > 0 && !bytes.subarray(0, 65536).includes(0)) {
        try {
            new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, 65536))
            return 'text'
        } catch {
            // A multi-byte character cut at the 64 KB boundary: decode the whole file to be sure
            try {
                new TextDecoder('utf-8', { fatal: true }).decode(bytes)
                return 'text'
            } catch {
                return 'binary'
            }
        }
    }
    return 'binary'
}

export const HAR_WARNING =
    'This is a browser trace (HAR). Keep it only in this sync folder, delete it once the cause is recorded, and have any key used during the trace rotated.'
export const NOT_SCANNED_WARNING =
    'This file couldn’t be checked for secrets (it isn’t text or a zip). Make sure it holds no passwords or keys.'
export const PARTLY_SCANNED_WARNING =
    'Some files in the archive were too big to check for secrets. Make sure they hold no passwords or keys.'

export type UploadInspection =
    { ok: true; contentKind: ContentKind; warnings: string[] } | { ok: false; reasons: string[] }

const describeFindings = (where: string, findings: SecretFinding[]) =>
    `${where} contains ${[...new Set(findings.map((f) => f.label))].join(', ')} (line ${findings
        .slice(0, 5)
        .map((f) => f.line)
        .join(', ')}${findings.length > 5 ? ' …' : ''}).`

/**
 * Everything the server checks in an upload's bytes before keeping it: no secrets (text, and text inside zip
 * archives), no PBIP cache or local settings in an archive, browser traces only in sync/. `inflate` decompresses
 * a deflated zip entry (the server passes node:zlib's inflateRawSync).
 */
export function inspectUpload(
    path: string,
    bytes: Uint8Array,
    { inSync, inflate }: { inSync: boolean; inflate: (data: Uint8Array) => Uint8Array },
): UploadInspection {
    const fix =
        'Remove it (passwords and keys belong in Key Vault, never in the hub), then upload again. If a real key was shared, have it rotated.'
    const warnings: string[] = isHar(path) ? [HAR_WARNING] : []
    const kind = contentKindOf(bytes)

    if (kind === 'text') {
        const findings = scanForSecrets(new TextDecoder().decode(bytes))
        return findings.length
            ? { ok: false, reasons: [`${describeFindings(fileNameOf(path), findings)} ${fix}`] }
            : { ok: true, contentKind: kind, warnings }
    }
    if (kind === 'binary') return { ok: true, contentKind: kind, warnings: [...warnings, NOT_SCANNED_WARNING] }

    const entries = readZipEntries(bytes)
    if (!entries) {
        return { ok: false, reasons: ['That archive can’t be read (damaged, or ZIP64). Zip it again and re-upload.'] }
    }
    const reasons: string[] = []
    if (entries.some((e) => e.encrypted)) {
        reasons.push('Password-protected archives can’t be checked. Upload it without a password.')
    }
    const forbidden = entries.filter((e) => FORBIDDEN_FILES.some((pattern) => pattern.test(e.name)))
    if (forbidden.length) {
        reasons.push(
            `The archive contains ${forbidden.map((e) => e.name).join(', ')}. Exclude .pbi/cache.abf and .pbi/localSettings.json before zipping a PBIP.`,
        )
    }
    if (!inSync && entries.some((e) => isHar(e.name))) {
        reasons.push('The archive contains a browser trace (HAR). Traces go only in the project’s sync/ folder.')
    }
    if (inSync && entries.some((e) => isHar(e.name)) && !warnings.includes(HAR_WARNING)) warnings.push(HAR_WARNING)

    let scanned = 0
    let skipped = false
    for (const entry of entries) {
        if (entry.encrypted || entry.name.endsWith('/') || !SCANNED_ENTRY_EXTENSIONS.has(extensionOf(entry.name))) {
            continue
        }
        if (entry.size > MAX_SCANNED_ENTRY_BYTES || scanned + entry.size > MAX_SCANNED_ARCHIVE_BYTES) {
            skipped = true
            continue
        }
        const raw = zipEntryBytes(bytes, entry)
        let data: Uint8Array | null = null
        try {
            data = !raw ? null : entry.method === 0 ? raw : entry.method === 8 ? inflate(raw) : null
        } catch {
            data = null
        }
        if (!data) {
            skipped = true
            continue
        }
        scanned += data.length
        const findings = scanForSecrets(new TextDecoder().decode(data))
        if (findings.length) reasons.push(`${describeFindings(entry.name, findings)} ${fix}`)
    }
    if (reasons.length) return { ok: false, reasons }
    return { ok: true, contentKind: kind, warnings: skipped ? [...warnings, PARTLY_SCANNED_WARNING] : warnings }
}
