#!/usr/bin/env node
/*
 * Imports a product knowledge base folder (Markdown docs + scripts) into Knowledge Hub, one file per request.
 * Running it again updates what changed (articles get a new version) and leaves the rest alone. New items
 * are drafts: an administrator publishes them. Needs an administrator's personal API key (My profile).
 *
 *   KH_API=https://<hub>/api/v1 KH_API_KEY=kh_… node scripts/import-kb.mjs "C:/Web App/Acterys" --product=acterys [--dry-run]
 *
 * Reads only files; sends only Markdown and scripts (the server decides again and skips the rest).
 */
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
        notes.push(`skipped  ${path}: not Markdown or a script`)
        continue
    }
    if ((await stat(file)).size > 1_000_000) {
        counts.skipped++
        notes.push(`skipped  ${path}: over 1 MB`)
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
    `\n${dryRun ? 'Dry run: nothing was changed. ' : ''}${counts.created} new, ${counts.updated} updated, ${counts.unchanged} unchanged, ${counts.skipped} skipped, ${counts.failed} failed.`,
)
process.exit(counts.failed ? 1 : 0)
