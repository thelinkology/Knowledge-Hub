import 'server-only'
import { importedFolderOf } from '@/utils/folders'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { check, toAppError, unwrap, unwrapMaybe } from '@/server/data/supabase/errors'
import { recordAudit } from '@/server/actions/audit'
import { assertPermission } from '@/server/actions/auth'
import { getProducts } from '@/server/actions/products'
import { canEdit } from '@/server/actions/knowledge'
import { inClientScope } from '@/utils/clientScope'
import { hasPermission } from '@/@types/auth/Roles'
import { DataError, NotFoundError } from '@/@types/errors'
import { getArticlePath, getAssetPath } from '@/configs/app.config'
import { normalizeFilePath, scanForSecrets } from '@/utils/clientFiles'
import {
    classifyKbFile,
    KB_ARTICLE_MAX_BODY,
    kbFolderChain,
    kbFolderDraft,
    kbTags,
    parseKbMarkdown,
    parseKbScript,
    rewriteKbLinks,
    type KbArticleDraft,
} from '@/utils/kbImport'
import type { SessionUser } from '@/@types/auth/SessionUser'
import type { Product } from '@/@types/products/Product'
import type { KbImportFileInput, KbImportResult } from '@/@types/knowledge/KbImport'

/*
 * Imports one file of a product knowledge base (utils/kbImport decides what it becomes). Importing the same
 * path again updates the same article (a new version, so it can be rolled back) or asset; a file that
 * didn't change changes nothing. New items are drafts in the product's locked collection. Administrators
 * only (the route checks the personal key; this checks the permission again).
 */

const sameTags = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((t, i) => t === b[i])

async function findProduct(value: string): Promise<Product> {
    const wanted = value.toLowerCase()
    const product = (await getProducts()).find((p) => p.id === wanted || p.code === wanted)
    if (!product) throw new NotFoundError(`No product matches “${value}”.`, 'PRODUCT_NOT_FOUND')
    return product
}

/** The product's knowledge base collection (locked, draft), made on the first import */
async function kbCollection(admin: SessionUser, product: Product, create: boolean): Promise<string | null> {
    const db = supabaseAdmin()
    const existing = unwrapMaybe(
        await db.from('collections').select('id').eq('source', product.code).maybeSingle(),
        'find the knowledge base',
    )
    if (existing || !create) return existing?.id ?? null
    const inserted = unwrap(
        await db
            .from('collections')
            .insert({
                title: `${product.name} knowledge base`,
                summary: `How we build, deploy and run ${product.name} solutions. Imported from the knowledge base files; change the files, then import again.`,
                product_id: product.id,
                status: 'draft',
                locked: true,
                source: product.code,
                created_by: admin.id,
            })
            .select('id')
            .single(),
        'create the knowledge base',
    )
    await recordAudit(admin, 'collection.created', 'collection', inserted.id, { source: product.code })
    return inserted.id
}

async function nextPosition(collectionId: string, parentId: string | null) {
    let query = supabaseAdmin().from('articles').select('position').eq('collection_id', collectionId)
    query = parentId ? query.eq('parent_id', parentId) : query.is('parent_id', null)
    const last = unwrapMaybe(
        await query.order('position', { ascending: false }).limit(1).maybeSingle(),
        'place the article',
    )
    return (last?.position ?? -1) + 1
}

/** A new draft article with its first version */
async function insertArticle(
    admin: SessionUser,
    collectionId: string,
    parentId: string | null,
    product: Product,
    path: string,
    draft: KbArticleDraft,
) {
    const db = supabaseAdmin()
    const inserted = unwrap(
        await db
            .from('articles')
            .insert({
                title: draft.title,
                summary: draft.summary,
                body: draft.body,
                kind: draft.kind,
                audience: 'internal',
                collection_id: collectionId,
                parent_id: parentId,
                product_id: product.id,
                tags: kbTags(product.code, path),
                status: 'draft',
                position: await nextPosition(collectionId, parentId),
                source_path: path,
                created_by: admin.id,
                updated_by: admin.id,
            })
            .select('id')
            .single(),
        'import the article',
    )
    check(
        await db.from('article_revisions').insert({
            article_id: inserted.id,
            version: 1,
            title: draft.title,
            summary: draft.summary,
            body: draft.body,
            saved_by: admin.id,
        }),
        'import the article',
    )
    return inserted.id
}

/** The folder articles a file goes under (made when missing); the deepest one's id, or null at the top */
async function folderParent(
    admin: SessionUser,
    collectionId: string | null,
    product: Product,
    path: string,
    create: boolean,
): Promise<string | null> {
    let parentId: string | null = null
    for (const folder of kbFolderChain(path)) {
        if (!collectionId) return null
        const existing = unwrapMaybe(
            await supabaseAdmin()
                .from('articles')
                .select('id')
                .eq('collection_id', collectionId)
                .eq('source_path', folder)
                .maybeSingle(),
            'find the folder',
        )
        if (existing) parentId = existing.id
        else if (!create) return null
        else
            parentId = await insertArticle(
                admin,
                collectionId,
                parentId,
                product,
                folder,
                kbFolderDraft(product.name, folder),
            )
    }
    return parentId
}

const skipped = (path: string, reason: string): KbImportResult => ({
    path,
    outcome: 'skipped',
    type: null,
    id: null,
    url: null,
    reason,
})

async function importArticle(
    admin: SessionUser,
    product: Product,
    path: string,
    content: string,
    dryRun: boolean,
): Promise<KbImportResult> {
    const parsed = parseKbMarkdown(path, content)
    const draft = { ...parsed, body: rewriteKbLinks(parsed.body, path, product.code) }
    if (draft.body.length > KB_ARTICLE_MAX_BODY) {
        return skipped(
            path,
            'No article: too long (200,000 characters). Claude Code still gets the file; split it to make it readable in the hub.',
        )
    }
    const collectionId = await kbCollection(admin, product, !dryRun)
    const parentId = await folderParent(admin, collectionId, product, path, !dryRun)
    const tags = kbTags(product.code, path)
    const existing = collectionId
        ? unwrapMaybe(
              await supabaseAdmin()
                  .from('articles')
                  .select('id, title, summary, body, kind, tags, parent_id')
                  .eq('collection_id', collectionId)
                  .eq('source_path', path)
                  .maybeSingle(),
              'find the article',
          )
        : null

    if (!existing) {
        if (dryRun || !collectionId) return { path, outcome: 'created', type: 'article', id: null, url: null }
        const id = await insertArticle(admin, collectionId, parentId, product, path, draft)
        await recordAudit(admin, 'kb.imported', 'article', id, { path, product: product.code, outcome: 'created' })
        return { path, outcome: 'created', type: 'article', id, url: getArticlePath(id) }
    }

    const unchanged =
        existing.title === draft.title &&
        existing.summary === draft.summary &&
        existing.body === draft.body &&
        existing.kind === draft.kind &&
        sameTags(existing.tags, tags) &&
        (dryRun || existing.parent_id === parentId)
    const result = { path, type: 'article' as const, id: existing.id, url: getArticlePath(existing.id) }
    if (unchanged) return { ...result, outcome: 'unchanged' }
    if (dryRun) return { ...result, outcome: 'updated' }
    // A new version (the article's status, audience and client stay as an administrator set them)
    const saved = await supabaseAdmin().rpc('save_article', {
        p_article_id: existing.id,
        p_fields: {
            title: draft.title,
            summary: draft.summary,
            body: draft.body,
            kind: draft.kind,
            tags,
            parentId,
        },
        p_saved_by: admin.id,
        p_expected_version: null as unknown as number,
    })
    if (saved.error) throw toAppError(saved.error, 'import the article')
    await recordAudit(admin, 'kb.imported', 'article', existing.id, { path, product: product.code, outcome: 'updated' })
    return { ...result, outcome: 'updated' }
}

async function importAsset(
    admin: SessionUser,
    product: Product,
    path: string,
    content: string,
    codeLanguage: string,
    dryRun: boolean,
): Promise<KbImportResult> {
    const draft = parseKbScript(path, content)
    const tags = kbTags(product.code, path)
    const db = supabaseAdmin()
    const existing = unwrapMaybe(
        await db
            .from('library_assets')
            .select('id, title, summary, body, code, code_language, tags')
            .eq('product_id', product.id)
            .eq('source_path', path)
            .maybeSingle(),
        'find the script',
    )
    const fields = {
        title: draft.title,
        summary: draft.summary,
        body: draft.body,
        code: content,
        code_language: codeLanguage,
        tags,
    }

    if (!existing) {
        if (dryRun) return { path, outcome: 'created', type: 'asset', id: null, url: null }
        const inserted = unwrap(
            await db
                .from('library_assets')
                .insert({
                    ...fields,
                    // Data shapes (JSON, DAX measures) are templates to copy; the rest are scripts to run
                    kind: codeLanguage === 'json' || codeLanguage === 'dax' ? 'template' : 'script',
                    product_id: product.id,
                    // Filed like the knowledge base (an administrator may move it; re-imports keep the folder)
                    folder: importedFolderOf(path),
                    status: 'draft',
                    source_path: path,
                    created_by: admin.id,
                    updated_by: admin.id,
                })
                .select('id')
                .single(),
            'import the script',
        )
        await recordAudit(admin, 'kb.imported', 'asset', inserted.id, {
            path,
            product: product.code,
            outcome: 'created',
        })
        return { path, outcome: 'created', type: 'asset', id: inserted.id, url: getAssetPath(inserted.id) }
    }

    const unchanged =
        existing.title === fields.title &&
        existing.summary === fields.summary &&
        existing.body === fields.body &&
        existing.code === fields.code &&
        existing.code_language === fields.code_language &&
        sameTags(existing.tags, tags)
    const result = { path, type: 'asset' as const, id: existing.id, url: getAssetPath(existing.id) }
    if (unchanged) return { ...result, outcome: 'unchanged' }
    if (dryRun) return { ...result, outcome: 'updated' }
    check(
        await db
            .from('library_assets')
            .update({ ...fields, updated_by: admin.id })
            .eq('id', existing.id),
        'import the script',
    )
    await recordAudit(admin, 'kb.imported', 'asset', existing.id, { path, product: product.code, outcome: 'updated' })
    return { ...result, outcome: 'updated' }
}

/**
 * Imports one file. Files that can't be imported (binary, too long, containing what looks like a secret)
 * come back as `skipped` with the reason, so a whole folder can be sent without stopping.
 */
export async function importKbFile(admin: SessionUser, input: KbImportFileInput): Promise<KbImportResult> {
    assertPermission(admin, 'settings.manage')
    const product = await findProduct(input.product)
    const normalized = normalizeFilePath(input.path)
    if (!normalized.ok) throw new DataError(normalized.reason, 'INVALID_PATH')
    const path = normalized.path

    const kind = classifyKbFile(path, input.content.length)
    if (kind.type === 'skip') return skipped(path, kind.reason)
    if (input.content.includes('\u0000')) return skipped(path, 'Not a text file.')
    // No secrets in the hub (Athena rule): passwords live only in Key Vault
    const secrets = scanForSecrets(input.content)
    if (secrets.length) {
        const where = secrets.map((s) => `${s.label} (line ${s.line})`).join(', ')
        return skipped(
            path,
            `Looks like it contains a secret: ${where}. Replace it with a placeholder, then import again.`,
        )
    }

    return kind.type === 'article'
        ? importArticle(admin, product, path, input.content, input.dryRun)
        : importAsset(admin, product, path, input.content, kind.codeLanguage, input.dryRun)
}

/**
 * Where a link between imported files leads (kbSourceHref): the article, or the library script, made from
 * `path` — if this person may see it (drafts for editors only; the library for those who read it).
 * null otherwise, exactly as for a file that was never imported.
 */
export async function findKbSourceHref(user: SessionUser, productCode: string, path: string): Promise<string | null> {
    const db = supabaseAdmin()
    const collection = unwrapMaybe(
        await db.from('collections').select('id, product_id').eq('source', productCode).maybeSingle(),
        'find the knowledge base',
    )
    if (!collection) return null
    const article = unwrapMaybe(
        await db
            .from('articles')
            .select('id, status, audience, client_id')
            .eq('collection_id', collection.id)
            .in('source_path', path.endsWith('/') ? [path] : [path, `${path}/`])
            .limit(1)
            .maybeSingle(),
        'find the article',
    )
    if (article) {
        const visible =
            (canEdit(user) || (article.status === 'published' && article.audience === 'customer')) &&
            inClientScope(user.clientIds, article.client_id)
        return visible ? getArticlePath(article.id) : null
    }
    if (!collection.product_id || !hasPermission(user.role, 'library.read')) return null
    const asset = unwrapMaybe(
        await db
            .from('library_assets')
            .select('id, status')
            .eq('product_id', collection.product_id)
            .eq('source_path', path)
            .maybeSingle(),
        'find the script',
    )
    return asset && (canEdit(user) || asset.status === 'published') ? getAssetPath(asset.id) : null
}
