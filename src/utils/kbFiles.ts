import { normalizeFilePath } from '@/utils/clientFiles'
import { isKbToolingPath } from '@/utils/kbImport'

/*
 * A product knowledge base kept file for file in the hub (kb_files + the 'kb-files' bucket), so Claude Code
 * copies it from the hub instead of from someone's synced folder. Pure: which files an import may keep, where
 * their bytes go, what an import changes, and the revision a build records. server/actions/knowledge/kbFiles
 * does the writing; scripts/import-kb.mjs sends the files.
 */

/** Per file (the bucket's limit) */
export const MAX_KB_FILE_BYTES = 50 * 1024 * 1024
/** Per knowledge base (the Acterys KB is about 270 files) */
export const MAX_KB_FILES = 5000

export interface KbFileEntry {
    path: string
    sha256: string
    sizeBytes: number
}

/** Where a file's bytes are stored: by content, so a file that keeps its content keeps its object */
export const kbFileStoragePath = (productId: string, sha256: string) => `${productId}/${sha256}`

/** Why the hub can't keep a file of a knowledge base, or null when it can */
export function kbFileProblem(entry: KbFileEntry): string | null {
    const normalized = normalizeFilePath(entry.path)
    if (!normalized.ok) return normalized.reason
    if (normalized.path !== entry.path) return `Send the path as ${normalized.path}.`
    if (isKbToolingPath(entry.path)) return 'Tooling or local file.'
    if (!/^[0-9a-f]{64}$/.test(entry.sha256)) return 'The SHA-256 must be 64 lowercase hex characters.'
    if (entry.sizeBytes > MAX_KB_FILE_BYTES) return 'Too big (50 MB at most).'
    return null
}

export interface KbImportPlan {
    added: string[]
    changed: string[]
    /** In the hub, no longer in the knowledge base */
    removed: string[]
    unchanged: number
}

/** What importing `incoming` (the whole knowledge base) changes in what the hub holds (`current`) */
export function planKbImport(
    current: readonly Pick<KbFileEntry, 'path' | 'sha256'>[],
    incoming: readonly Pick<KbFileEntry, 'path' | 'sha256'>[],
): KbImportPlan {
    const held = new Map(current.map((f) => [f.path, f.sha256]))
    const sent = new Set(incoming.map((f) => f.path))
    const plan: KbImportPlan = { added: [], changed: [], removed: [], unchanged: 0 }
    for (const file of incoming) {
        const sha = held.get(file.path)
        if (sha === undefined) plan.added.push(file.path)
        else if (sha !== file.sha256) plan.changed.push(file.path)
        else plan.unchanged++
    }
    plan.removed = current.map((f) => f.path).filter((path) => !sent.has(path))
    return plan
}

/**
 * The text a knowledge base's revision is the SHA-256 of: one "path sha256" line per file, sorted by path.
 * The same files give the same revision wherever it is computed (the hub, kb/.hub_manifest.json).
 */
export const kbRevisionSource = (files: readonly Pick<KbFileEntry, 'path' | 'sha256'>[]) =>
    [...files]
        .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
        .map((f) => `${f.path} ${f.sha256}\n`)
        .join('')

/** A revision as people quote it (BUILD_MANIFEST.md): the first 12 hex characters */
export const shortKbRevision = (sha256: string) => sha256.slice(0, 12)
