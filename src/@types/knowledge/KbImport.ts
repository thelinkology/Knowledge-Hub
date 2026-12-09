import { z } from 'zod'

/*
 * Importing a product knowledge base kept as files (scripts/import-kb.mjs sends one file per request to
 * POST /api/v1/knowledge/import with an administrator's personal key). Markdown becomes articles in the
 * product's locked collection, folders its table of contents, scripts library assets; all start as drafts.
 */

/** POST /api/v1/knowledge/import */
export const KbImportFileSchema = z.object({
    /** The product code ("acterys") or id */
    product: z.string().trim().min(1).max(60),
    /** The file's path inside the knowledge base ("power_bi/pbip_generation.md") */
    path: z.string().trim().min(1).max(300),
    /** The file's text (UTF-8) */
    content: z.string().max(1_000_000, 'That file is too big to import (1,000,000 characters at most).'),
    /** Say what would happen, change nothing */
    dryRun: z.boolean().default(false),
})
export type KbImportFileInput = z.infer<typeof KbImportFileSchema>

export type KbImportOutcome = 'created' | 'updated' | 'unchanged' | 'skipped'

export interface KbImportResult {
    path: string
    outcome: KbImportOutcome
    /** What the file is in the hub (null when skipped) */
    type: 'article' | 'asset' | null
    id: string | null
    /** The hub page (null when skipped or in a dry run of a new file) */
    url: string | null
    /** Why it was skipped */
    reason?: string
}

// ── The knowledge base's files, exactly as they are (kb_files): what Claude Code copies into kb/ ─────

const KbFileEntrySchema = z.object({
    /** As in the knowledge base, with forward slashes ("tools/gl/gen_v2_sql.py") */
    path: z.string().trim().min(1).max(300),
    /** Of the file's bytes, lowercase hex */
    sha256: z.string().trim().toLowerCase().length(64),
    sizeBytes: z.number().int().min(0),
})

/**
 * POST /api/v1/knowledge/kb/{product}/prepare (step 1) and POST /api/v1/knowledge/kb/{product} (step 3):
 * EVERY file of the knowledge base. Step 3 removes from the hub the files the list leaves out.
 */
export const KbFilesImportSchema = z.object({
    files: z
        .array(KbFileEntrySchema)
        .max(5000, 'A knowledge base can have 5,000 files at most.')
        .refine((files) => new Set(files.map((f) => f.path)).size === files.length, 'Each path once.'),
})
export type KbFilesImportInput = z.infer<typeof KbFilesImportSchema>

export interface KbFileRefusal {
    path: string
    reason: string
}

/** Step 1: what would change, and where to upload the content the hub doesn't have yet (step 2: PUT) */
export interface KbFilesImportPlan {
    added: string[]
    changed: string[]
    removed: string[]
    unchanged: number
    /** One per new content (files with the same bytes share it); PUT the bytes, no key needed */
    uploads: { sha256: string; uploadUrl: string }[]
    refused: KbFileRefusal[]
}

/** Step 3: what the hub now holds */
export interface KbFilesImportResult {
    added: string[]
    changed: string[]
    removed: string[]
    unchanged: number
    /** Not kept (a secret, an upload that didn't arrive or doesn't match its SHA-256 …), with the reason */
    refused: KbFileRefusal[]
    fileCount: number
    /** See utils/kbFiles kbRevisionSource; the first 12 characters */
    revision: string
}
