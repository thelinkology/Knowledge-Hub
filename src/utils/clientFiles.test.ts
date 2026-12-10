import { deflateRawSync, inflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import {
    checkFileFolder,
    checkFileLocation,
    clientFileStoragePath,
    contentKindOf,
    fileFolderChoices,
    foldersInside,
    filePreviewKind,
    formatBytes,
    HAR_WARNING,
    inspectUpload,
    MAX_PREVIEW_BYTES,
    isSyncPath,
    nextBuildTag,
    normalizeFilePath,
    NOT_SCANNED_WARNING,
    readZipEntries,
    scanForSecrets,
    toSafeSegment,
} from './clientFiles'

const encode = (text: string) => new TextEncoder().encode(text)
const inflate = (data: Uint8Array) => new Uint8Array(inflateRawSync(data))

/** A minimal zip (CRCs are not checked by the reader) */
function makeZip(files: { name: string; text: string; deflate?: boolean }[]) {
    const parts: Uint8Array[] = []
    const central: Uint8Array[] = []
    let offset = 0
    for (const file of files) {
        const name = encode(file.name)
        const raw = encode(file.text)
        const data = file.deflate ? new Uint8Array(deflateRawSync(raw)) : raw
        const local = new Uint8Array(30 + name.length)
        const lv = new DataView(local.buffer)
        lv.setUint32(0, 0x04034b50, true)
        lv.setUint16(8, file.deflate ? 8 : 0, true)
        lv.setUint32(18, data.length, true)
        lv.setUint32(22, raw.length, true)
        lv.setUint16(26, name.length, true)
        local.set(name, 30)
        const header = new Uint8Array(46 + name.length)
        const cv = new DataView(header.buffer)
        cv.setUint32(0, 0x02014b50, true)
        cv.setUint16(10, file.deflate ? 8 : 0, true)
        cv.setUint32(20, data.length, true)
        cv.setUint32(24, raw.length, true)
        cv.setUint16(28, name.length, true)
        cv.setUint32(42, offset, true)
        header.set(name, 46)
        parts.push(local, data)
        central.push(header)
        offset += local.length + data.length
    }
    const directorySize = central.reduce((n, c) => n + c.length, 0)
    const end = new Uint8Array(22)
    const ev = new DataView(end.buffer)
    ev.setUint32(0, 0x06054b50, true)
    ev.setUint16(8, files.length, true)
    ev.setUint16(10, files.length, true)
    ev.setUint32(12, directorySize, true)
    ev.setUint32(16, offset, true)
    const all = [...parts, ...central, end]
    const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0))
    let at = 0
    for (const part of all) {
        out.set(part, at)
        at += part.length
    }
    return out
}

describe('paths', () => {
    it('normalises and accepts ordinary paths', () => {
        expect(normalizeFilePath(' .\\scripts\\01_gl_build.sql ')).toEqual({
            ok: true,
            path: 'scripts/01_gl_build.sql',
        })
        expect(normalizeFilePath('/docs//README.md/')).toEqual({ ok: true, path: 'docs/README.md' })
    })

    it('refuses traversal, hidden files and odd characters', () => {
        for (const bad of ['', '../x.sql', 'scripts/../x.sql', '.env', 'pbip/.pbi/cache.abf', 'a b.sql', 'x?.sql']) {
            expect(normalizeFilePath(bad).ok, bad).toBe(false)
        }
    })

    it('places files in the build and project folders', () => {
        expect(checkFileLocation(true, 'scripts/01.sql').ok).toBe(true)
        expect(checkFileLocation(true, 'BUILD_MANIFEST.md').ok).toBe(true)
        expect(checkFileLocation(true, 'sync/dump.sql').ok).toBe(false)
        expect(checkFileLocation(true, 'tests/trace.har').ok).toBe(false)
        expect(checkFileLocation(false, 'sync/trace.har').ok).toBe(true)
        expect(checkFileLocation(false, 'docs/trace.har').ok).toBe(false)
        expect(checkFileLocation(false, 'scripts/01.sql').ok).toBe(false)
        expect(checkFileLocation(false, 'decision_log.md').ok).toBe(true)
        expect(checkFileLocation(true, 'pbip/localSettings.json').ok).toBe(false)
        expect(isSyncPath(false, 'sync/a.sql')).toBe(true)
        expect(isSyncPath(true, 'sync/a.sql')).toBe(false)
    })

    it('numbers builds and builds storage paths inside the client folder', () => {
        expect(nextBuildTag([])).toBe('v01')
        expect(nextBuildTag(['v01', 'v09', 'v03'])).toBe('v10')
        expect(nextBuildTag(['v99'])).toBe('v100')
        expect(clientFileStoragePath('c1', 'v02', 'scripts/01.sql', 'u1')).toBe('c1/builds/v02/scripts/u1-01.sql')
        expect(clientFileStoragePath('c1', null, 'notes.md', 'u2')).toBe('c1/project/u2-notes.md')
    })

    it('turns picked file names into safe segments', () => {
        expect(toSafeSegment('Sync report (v2).md')).toBe('Sync_report_v2_.md')
        expect(toSafeSegment('.env')).toBe('env')
        expect(toSafeSegment('Café.sql')).toBe('Cafe_.sql')
        expect(normalizeFilePath(`docs/${toSafeSegment('a b.md')}`).ok).toBe(true)
    })

    it('formats sizes', () => {
        expect(formatBytes(512)).toBe('512 B')
        expect(formatBytes(1536)).toBe('1.5 KB')
        expect(formatBytes(50 * 1024 * 1024)).toBe('50 MB')
    })
})

describe('secret scan', () => {
    it('finds passwords, keys and tokens with their line, never the value', () => {
        const text = [
            '-- build',
            'Server=tcp:x.database.windows.net;Database=AP_Demo;User ID=svc;Password=Sup3rS3cret!;',
            "CREATE LOGIN athena WITH PASSWORD = N'Str0ng!Pass'",
            '"clientSecret": "abc8Q~abcdefghijklmnopqrstuvwxyz0123456"',
            'DefaultEndpointsProtocol=https;AccountName=x;AccountKey=' + 'A'.repeat(86) + '==',
        ].join('\n')
        const findings = scanForSecrets(text)
        expect(findings.map((f) => f.line)).toEqual([2, 3, 4, 4, 5])
        expect(JSON.stringify(findings)).not.toContain('Sup3rS3cret')
    })

    it('ignores placeholders and variables', () => {
        const text = [
            'Password=<your password>;',
            "PASSWORD = N'${SQL_PASSWORD}'",
            '@password = @pwd',
            'Pwd=****',
            '"password": ""',
            '"apiKey": "<api key>"',
            'The password = stored in Key Vault',
        ].join('\n')
        expect(scanForSecrets(text)).toEqual([])
    })
})

describe('upload inspection', () => {
    const opts = { inSync: false, inflate }

    it('accepts clean text and refuses text with a secret', () => {
        expect(inspectUpload('scripts/01.sql', encode('select 1'), opts)).toEqual({
            ok: true,
            contentKind: 'text',
            warnings: [],
        })
        const result = inspectUpload('scripts/01.sql', encode('x\nPassword=hunter22;'), opts)
        expect(result.ok).toBe(false)
        if (!result.ok) expect(result.reasons[0]).toMatch(/01\.sql contains a password .*line 2/)
    })

    it('checks zipped PBIPs: cache, local settings, and secrets inside (stored or deflated)', () => {
        const clean = makeZip([
            { name: 'Report/definition.pbir', text: '{"version":"4.0"}' },
            { name: 'Model/model.tmdl', text: 'model Model', deflate: true },
        ])
        expect(readZipEntries(clean)?.map((e) => e.name)).toEqual(['Report/definition.pbir', 'Model/model.tmdl'])
        expect(inspectUpload('pbip/report.zip', clean, opts)).toEqual({ ok: true, contentKind: 'zip', warnings: [] })

        const dirty = makeZip([
            { name: 'Model/.pbi/cache.abf', text: 'data' },
            { name: 'Report/.pbi/localSettings.json', text: '{}' },
            { name: 'Report/visual.json', text: '{"apiKey": "live-key-1234567"}', deflate: true },
        ])
        const result = inspectUpload('pbip/report.zip', dirty, opts)
        expect(result.ok).toBe(false)
        if (!result.ok) {
            expect(result.reasons).toHaveLength(2)
            expect(result.reasons[0]).toMatch(/cache\.abf.*localSettings\.json/)
            expect(result.reasons[1]).toMatch(/Report\/visual\.json contains a secret/)
        }
    })

    it('allows browser traces only in sync, with a warning', () => {
        const har = encode('{"log":{"entries":[]}}')
        expect(inspectUpload('sync/trace.har', har, { inSync: true, inflate })).toEqual({
            ok: true,
            contentKind: 'text',
            warnings: [HAR_WARNING],
        })
        const zipped = makeZip([{ name: 'trace.har', text: '{}' }])
        expect(inspectUpload('docs/traces.zip', zipped, opts).ok).toBe(false)
    })

    it('warns that binary files were not checked', () => {
        const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x00, 0xff])
        expect(contentKindOf(pdf)).toBe('binary')
        expect(inspectUpload('docs/a.pdf', pdf, opts)).toEqual({
            ok: true,
            contentKind: 'binary',
            warnings: [NOT_SCANNED_WARNING],
        })
    })
})

describe('file preview', () => {
    it('renders Markdown, sandboxes HTML and shows other text as-is', () => {
        expect(filePreviewKind('README.md', 'text', 100)).toBe('markdown')
        expect(filePreviewKind('docs/v01_Mockup.HTML', 'text', 100)).toBe('html')
        expect(filePreviewKind('scripts/01_cto_build.sql', 'text', 100)).toBe('text')
    })

    it('shows images whatever their kind', () => {
        expect(filePreviewKind('docs/palette.png', 'binary', 100)).toBe('image')
    })

    it('offers only the download for zips, binaries and large text', () => {
        expect(filePreviewKind('pbip/report.zip', 'zip', 100)).toBeNull()
        expect(filePreviewKind('docs/spec.pdf', 'binary', 100)).toBeNull()
        expect(filePreviewKind('scripts/02_data.sql', 'text', MAX_PREVIEW_BYTES + 1)).toBeNull()
    })
})

describe('moving files between folders', () => {
    it('allows the standard folders, their subfolders and the top level', () => {
        expect(checkFileFolder(true, 'docs/call-notes')).toEqual({ ok: true, folder: 'docs/call-notes' })
        expect(checkFileFolder(true, '')).toEqual({ ok: true, folder: '' })
        expect(checkFileFolder(false, 'sync\\schema')).toEqual({ ok: true, folder: 'sync/schema' })
    })

    it('refuses folders a build or the project doesn’t have', () => {
        expect(checkFileFolder(true, 'sync').ok).toBe(false)
        expect(checkFileFolder(false, 'scripts').ok).toBe(false)
        expect(checkFileFolder(true, 'docs/../x').ok).toBe(false)
    })

    it('offers the standard folders plus those in use', () => {
        expect(fileFolderChoices(true, ['README.md', 'docs/notes/a.md', 'scripts/01.sql'])).toEqual([
            'docs',
            'docs/notes',
            'pbip',
            'scripts',
            'tests',
        ])
        expect(fileFolderChoices(false, [])).toEqual(['docs', 'sync'])
    })
})

describe('file browser folders', () => {
    const files = [
        { path: 'README.md', sizeBytes: 10 },
        { path: 'docs/a.md', sizeBytes: 100 },
        { path: 'docs/call-notes/b.md', sizeBytes: 50 },
        { path: 'docs/call-notes/2026/c.md', sizeBytes: 5 },
        { path: 'scripts/01.sql', sizeBytes: 1000 },
    ]

    it('lists the folders directly inside, counting everything below them', () => {
        expect(foldersInside(files, '')).toEqual([
            { path: 'docs', name: 'docs', fileCount: 3, sizeBytes: 155 },
            { path: 'scripts', name: 'scripts', fileCount: 1, sizeBytes: 1000 },
        ])
        expect(foldersInside(files, 'docs')).toEqual([
            { path: 'docs/call-notes', name: 'call-notes', fileCount: 2, sizeBytes: 55 },
        ])
        expect(foldersInside(files, 'scripts')).toEqual([])
    })

    it('shows standard folders even when empty, only at their own level', () => {
        expect(
            foldersInside(files, '', ['docs', 'pbip', 'scripts', 'tests']).map((f) => [f.name, f.fileCount]),
        ).toEqual([
            ['docs', 3],
            ['pbip', 0],
            ['scripts', 1],
            ['tests', 0],
        ])
        expect(foldersInside(files, 'docs', ['pbip'])).toHaveLength(1)
    })
})
