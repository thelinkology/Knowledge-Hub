import 'server-only'
import { createHash } from 'node:crypto'
import { inflateRawSync } from 'node:zlib'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { toAppError, unwrap, unwrapMaybe } from '@/server/data/supabase/errors'
import {
    createKbFileUploadUrl,
    downloadKbFile,
    getKbFileDownloadUrls,
    KB_FILE_URL_SECONDS,
    removeKbFiles,
} from '@/server/data/supabase/storage'
import { recordAudit } from '@/server/actions/audit'
import { assertPermission } from '@/server/actions/auth'
import { getProducts } from '@/server/actions/products'
import { ForbiddenError, NotFoundError } from '@/@types/errors'
import { getArticlePath, getAssetPath } from '@/configs/app.config'
import { inspectUpload } from '@/utils/clientFiles'
import {
    kbFileProblem,
    kbFileStoragePath,
    kbRevisionSource,
    MAX_KB_FILE_BYTES,
    planKbImport,
    shortKbRevision,
    type KbFileEntry,
} from '@/utils/kbFiles'
import type { SessionUser } from '@/@types/auth/SessionUser'
import type { Product } from '@/@types/products/Product'
import type { AgentContext, AgentKbManifest } from '@/@types/integrations/AgentApi'
import type {
    KbFileRefusal,
    KbFilesImportInput,
    KbFilesImportPlan,
    KbFilesImportResult,
} from '@/@types/knowledge/KbImport'

/*
 * A product knowledge base kept file for file in the hub (migration 20261209000100), next to the articles
 * and library scripts the import makes for people to read. Administrators import it (scripts/import-kb.mjs:
 * prepare → upload → commit, always the whole knowledge base); consultants' Claude Code copies it into the
 * client's working folder (kb_sync.py → the manifest). Nothing else changes it.
 */

interface KbFileRow {
    path: string
    sha256: string
    size_bytes: number
    content_kind: string
    updated_at: string
}

async function findProduct(value: string): Promise<Product> {
    const wanted = value.toLowerCase()
    const product = (await getProducts()).find((p) => p.id === wanted || p.code === wanted)
    if (!product) throw new NotFoundError(`No product matches “${value}”.`, 'PRODUCT_NOT_FOUND')
    return product
}

async function loadKbFiles(productId: string): Promise<KbFileRow[]> {
    return unwrap(
        await supabaseAdmin()
            .from('kb_files')
            .select('path, sha256, size_bytes, content_kind, updated_at')
            .eq('product_id', productId)
            .order('path')
            .limit(10_000),
        'load the knowledge base files',
    )
}

/** `work` over `items`, `size` at a time (storage calls: a few hundred files per import) */
async function inBatches<T, R>(items: readonly T[], size: number, work: (item: T) => Promise<R>): Promise<R[]> {
    const results: R[] = []
    for (let i = 0; i < items.length; i += size)
        results.push(...(await Promise.all(items.slice(i, i + size).map(work))))
    return results
}

const revisionOf = (files: readonly Pick<KbFileEntry, 'path' | 'sha256'>[]) =>
    shortKbRevision(createHash('sha256').update(kbRevisionSource(files)).digest('hex'))

/** The files the hub can keep, and the others with the reason */
function screen(input: KbFilesImportInput) {
    const accepted: KbFileEntry[] = []
    const refused: KbFileRefusal[] = []
    for (const file of input.files) {
        const problem = kbFileProblem(file)
        if (problem) refused.push({ path: file.path, reason: problem })
        else accepted.push(file)
    }
    return { accepted, refused }
}

/**
 * Step 1 of an import: what would change, and an upload link for each content the hub doesn't hold yet.
 * Changes nothing (a dry run stops here).
 */
export async function prepareKbFilesImport(
    admin: SessionUser,
    productValue: string,
    input: KbFilesImportInput,
): Promise<KbFilesImportPlan> {
    assertPermission(admin, 'settings.manage')
    const product = await findProduct(productValue)
    const { accepted, refused } = screen(input)
    const current = await loadKbFiles(product.id)
    const plan = planKbImport(current, accepted)
    const held = new Set(current.map((f) => f.sha256))
    const needed = [...new Set(accepted.map((f) => f.sha256))].filter((sha) => !held.has(sha))
    const uploads = await inBatches(needed, 10, async (sha256) => ({
        sha256,
        uploadUrl: await createKbFileUploadUrl(kbFileStoragePath(product.id, sha256)),
    }))
    return { ...plan, uploads, refused }
}

/**
 * Step 3: makes the hub's copy exactly `input.files`. New content is read back and checked (its SHA-256, size
 * and, for text, no secrets) before it is kept; files the list leaves out are removed. Audited.
 */
export async function commitKbFilesImport(
    admin: SessionUser,
    productValue: string,
    input: KbFilesImportInput,
): Promise<KbFilesImportResult> {
    assertPermission(admin, 'settings.manage')
    const product = await findProduct(productValue)
    const screened = screen(input)
    const refused = [...screened.refused]
    const current = await loadKbFiles(product.id)
    const heldShas = new Set(current.map((f) => f.sha256))

    // Content the hub doesn't hold yet: read back what was uploaded and check it (once per content)
    const fresh = new Map<string, KbFileEntry>()
    for (const file of screened.accepted)
        if (!heldShas.has(file.sha256) && !fresh.has(file.sha256)) fresh.set(file.sha256, file)
    const verdicts = new Map<string, { ok: true; kind: string } | { ok: false; reason: string }>()
    const rejectedObjects: string[] = []
    await inBatches([...fresh.values()], 8, async (file) => {
        const objectPath = kbFileStoragePath(product.id, file.sha256)
        const bytes = await downloadKbFile(objectPath)
        if (!bytes) return verdicts.set(file.sha256, { ok: false, reason: 'The upload didn’t arrive. Import again.' })
        const reject = (reason: string) => {
            rejectedObjects.push(objectPath)
            verdicts.set(file.sha256, { ok: false, reason })
        }
        if (createHash('sha256').update(bytes).digest('hex') !== file.sha256 || bytes.length !== file.sizeBytes) {
            return reject('The uploaded bytes don’t match the SHA-256 and size sent. Import again.')
        }
        if (bytes.length > MAX_KB_FILE_BYTES) return reject('Too big (50 MB at most).')
        const inspection = inspectUpload(file.path, bytes, {
            inSync: false,
            inflate: (data) => new Uint8Array(inflateRawSync(data)),
        })
        if (!inspection.ok) return reject(inspection.reasons.join(' '))
        verdicts.set(file.sha256, { ok: true, kind: inspection.contentKind })
    })

    const keptKind = new Map<string, string>()
    const kept: KbFileEntry[] = []
    for (const file of screened.accepted) {
        const verdict = verdicts.get(file.sha256)
        if (verdict && !verdict.ok) refused.push({ path: file.path, reason: verdict.reason })
        else {
            kept.push(file)
            if (verdict?.ok) keptKind.set(file.sha256, verdict.kind)
        }
    }

    // Content already held keeps the kind it was checked as
    for (const row of current) if (!keptKind.has(row.sha256)) keptKind.set(row.sha256, row.content_kind)
    const plan = planKbImport(current, kept)
    // All or nothing (replace_kb_files): the hub never holds half an import
    const replaced = await supabaseAdmin().rpc('replace_kb_files', {
        p_product_id: product.id,
        p_files: kept.map((f) => ({
            path: f.path,
            sha256: f.sha256,
            sizeBytes: f.sizeBytes,
            contentKind: keptKind.get(f.sha256) ?? 'binary',
        })),
        p_imported_by: admin.id,
    })
    if (replaced.error) throw toAppError(replaced.error, 'import the knowledge base files')

    // Objects nothing points at any more: replaced or removed content, and refused uploads
    const stillHeld = new Set(kept.map((f) => f.sha256))
    const orphans = [...heldShas].filter((sha) => !stillHeld.has(sha)).map((sha) => kbFileStoragePath(product.id, sha))
    await removeKbFiles([...new Set([...orphans, ...rejectedObjects])])

    if (plan.added.length || plan.changed.length || plan.removed.length) {
        await recordAudit(admin, 'kb.files_imported', 'product', product.id, {
            product: product.code,
            added: plan.added.length,
            changed: plan.changed.length,
            removed: plan.removed.length,
            refused: refused.length,
        })
    }
    return { ...plan, refused, fileCount: kept.length, revision: revisionOf(kept) }
}

/**
 * What a consultant's Claude Code copies into the client's working folder (kb/): every file of the product's
 * knowledge base with a short-lived download link, and the revision a build records. Personal keys only.
 */
export async function agentGetKbManifest(
    agent: AgentContext,
    productValue: string,
    origin: string,
): Promise<AgentKbManifest> {
    if (!agent.owner) {
        throw new ForbiddenError(
            'The knowledge base files need a personal API key (made on My profile). This key reads published knowledge only.',
            'PERSONAL_KEY_REQUIRED',
        )
    }
    const product = await findProduct(productValue)
    const rows = await loadKbFiles(product.id)
    if (!rows.length) {
        throw new NotFoundError(
            `The ${product.name} knowledge base hasn’t been imported into the hub yet. Ask an administrator to import it (scripts/import-kb.mjs).`,
            'KB_NOT_IMPORTED',
        )
    }
    const db = supabaseAdmin()
    const [links, collection, assets] = await Promise.all([
        getKbFileDownloadUrls([...new Set(rows.map((r) => kbFileStoragePath(product.id, r.sha256)))]),
        db
            .from('collections')
            .select('id')
            .eq('source', product.code)
            .maybeSingle()
            .then((result) => unwrapMaybe(result, 'load the knowledge base')),
        db
            .from('library_assets')
            .select('id, source_path')
            .eq('product_id', product.id)
            .not('source_path', 'is', null)
            .limit(10_000)
            .then((result) => unwrap(result, 'load the knowledge base')),
    ])
    const articles = collection
        ? unwrap(
              await db
                  .from('articles')
                  .select('id, source_path')
                  .eq('collection_id', collection.id)
                  .not('source_path', 'is', null)
                  .limit(10_000),
              'load the knowledge base',
          )
        : []
    const pages = new Map<string, string>()
    for (const a of assets) if (a.source_path) pages.set(a.source_path, `${origin}${getAssetPath(a.id)}`)
    for (const a of articles) if (a.source_path) pages.set(a.source_path, `${origin}${getArticlePath(a.id)}`)

    return {
        product: { id: product.id, code: product.code, name: product.name },
        revision: revisionOf(rows),
        importedAt: new Date(Math.max(...rows.map((r) => new Date(r.updated_at).getTime()))).toISOString(),
        fileCount: rows.length,
        totalBytes: rows.reduce((sum, r) => sum + r.size_bytes, 0),
        expiresInSeconds: KB_FILE_URL_SECONDS,
        files: rows.map((r) => ({
            path: r.path,
            sha256: r.sha256,
            sizeBytes: r.size_bytes,
            updatedAt: new Date(r.updated_at).toISOString(),
            downloadUrl: links.get(kbFileStoragePath(product.id, r.sha256)) ?? '',
            url: pages.get(r.path) ?? null,
        })),
    }
}
