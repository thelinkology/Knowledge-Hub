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
