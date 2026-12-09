#!/usr/bin/env node
/*
 * Imports a product knowledge base folder into Knowledge Hub, in two parts:
 *
 *   1. Articles and library scripts for people and Copilot Studio to read: Markdown and scripts, one file per
 *      request. Running it again updates what changed (articles get a new version) and leaves the rest alone.
 *      New items are drafts: an administrator publishes them.
 *   2. The files themselves, every one of them, exactly as they are: what consultants' Claude Code copies into
 *      a client's working folder (kb_sync.py). Only new content is uploaded; files no longer in the folder are
 *      removed from the hub. Skipped if any upload fails, so the hub never holds half a knowledge base.
 *
 * Needs an administrator's personal API key (My profile).
 *
 *   KH_API=https://<hub>/api/v1 KH_API_KEY=kh_… node scripts/import-kb.mjs "C:/Web App/Acterys" --product=acterys [--dry-run]
 */
import { createHash } from 'node:crypto'
import { readdir, readFile, stat } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'

const TEXT = new Set(['md', 'sql', 'py', 'dax', 'json', 'ps1', 'sh', 'yml', 'yaml', 'm', 'pq', 'tmdl'])
const SKIP_DIRS = new Set([
    '.git',
    '.github',
    '.vscode',
    '.idea',
    'node_modules',
    '__pycache__',
    '.venv',
    'venv',
    '.pbi',
])

const args = process.argv.slice(2)
const root = args.find((a) => !a.startsWith('--'))
const product = args.find((a) => a.startsWith('--product='))?.slice('--product='.length)
const dryRun = args.includes('--dry-run')
const api = process.env.KH_API?.replace(/\/+$/, '')
const key = process.env.KH_API_KEY

if (!root || !product || !api || !key) {
    console.error(
        'Usage: KH_API=https://<hub>/api/v1 KH_API_KEY=kh_… node scripts/import-kb.mjs <folder> --product=<code> [--dry-run]',
    )
    process.exit(2)
}

async function* walk(dir) {
    for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
        if (entry.isDirectory()) {
            if (!SKIP_DIRS.has(entry.name)) yield* walk(join(dir, entry.name))
        } else if (entry.isFile()) yield join(dir, entry.name)
    }
}

const counts = { created: 0, updated: 0, unchanged: 0, skipped: 0, failed: 0 }
const notes = []

for await (const file of walk(root)) {
    const path = relative(root, file).split(sep).join('/')
    const ext = path.includes('.') ? path.slice(path.lastIndexOf('.') + 1).toLowerCase() : ''
    if (!TEXT.has(ext)) {
        counts.skipped++
        notes.push(`no page  ${path}: not Markdown or a script (the files part below still sends it)`)
        continue
    }
    if ((await stat(file)).size > 1_000_000) {
        counts.skipped++
        notes.push(`no page  ${path}: over 1 MB (the files part below still sends it)`)
        continue
    }
    const content = await readFile(file, 'utf8')
    try {
        const response = await fetch(`${api}/knowledge/import`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-api-key': key },
            body: JSON.stringify({ product, path, content, dryRun }),
        })
        const body = await response.json().catch(() => ({}))
        if (!response.ok) {
            counts.failed++
            notes.push(`FAILED   ${path}: ${body.error ?? response.status}`)
            if (response.status === 401 || response.status === 403) break
            continue
        }
        counts[body.outcome]++
        if (body.outcome === 'skipped') notes.push(`skipped  ${path}: ${body.reason}`)
        else if (body.outcome !== 'unchanged') console.log(`${body.outcome.padEnd(9)}${path}`)
    } catch (error) {
        counts.failed++
        notes.push(`FAILED   ${path}: ${error.message}`)
    }
}

if (notes.length) console.log(`\n${notes.join('\n')}`)
console.log(
    `\nArticles and scripts: ${dryRun ? 'dry run, nothing was changed. ' : ''}${counts.created} new, ${counts.updated} updated, ${counts.unchanged} unchanged, ${counts.skipped} skipped, ${counts.failed} failed.`,
)

// ── 2. The files themselves (what Claude Code copies into kb/) ─────────────────────────────────────

async function call(path, body) {
    const response = await fetch(`${api}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': key },
        body: JSON.stringify(body),
    })
    const json = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(json.error ?? `HTTP ${response.status}`)
    return json
}

const list = (label, paths) => paths.forEach((path) => console.log(`${label.padEnd(9)}${path}`))
const base = `/knowledge/kb/${encodeURIComponent(product)}`
let filesFailed = false

console.log('\nFiles (what Claude Code copies into kb/):')
try {
    const files = []
    for await (const file of walk(root)) {
        const path = relative(root, file).split(sep).join('/')
        // Hidden files (.gitignore, .DS_Store) are never part of a knowledge base
        if (path.split('/').some((segment) => segment.startsWith('.'))) continue
        const bytes = await readFile(file)
        files.push({ path, sha256: createHash('sha256').update(bytes).digest('hex'), sizeBytes: bytes.length, file })
    }
    const entries = files.map(({ path, sha256, sizeBytes }) => ({ path, sha256, sizeBytes }))
    const plan = await call(`${base}/prepare`, { files: entries })
    list('new', plan.added)
    list('updated', plan.changed)
    list('removed', plan.removed)
    if (dryRun) {
        for (const r of plan.refused) console.log(`refused  ${r.path}: ${r.reason}`)
        console.log(
            `Dry run, nothing was changed: ${plan.added.length} new, ${plan.changed.length} updated, ${plan.removed.length} removed, ${plan.unchanged} unchanged, ${plan.refused.length} refused.`,
        )
    } else {
        for (const upload of plan.uploads) {
            const file = files.find((f) => f.sha256 === upload.sha256)
            const response = await fetch(upload.uploadUrl, {
                method: 'PUT',
                headers: { 'content-type': 'application/octet-stream' },
                body: await readFile(file.file),
            })
            if (!response.ok) throw new Error(`uploading ${file.path} failed (HTTP ${response.status})`)
        }
        const result = await call(base, { files: entries })
        for (const r of result.refused) console.log(`refused  ${r.path}: ${r.reason}`)
        console.log(
            `${result.added.length} new, ${result.changed.length} updated, ${result.removed.length} removed, ${result.unchanged} unchanged, ${result.refused.length} refused. The hub holds ${result.fileCount} files, revision ${result.revision}.`,
        )
    }
} catch (error) {
    filesFailed = true
    console.log(`FAILED   ${error.message}. Run the import again (only what differs is sent).`)
}
process.exit(counts.failed || filesFailed ? 1 : 0)
