import { describe, expect, it } from 'vitest'
import {
    kbFileProblem,
    kbFileStoragePath,
    kbRevisionSource,
    MAX_KB_FILE_BYTES,
    planKbImport,
    shortKbRevision,
} from './kbFiles'

const sha = (c: string) => c.repeat(64)

describe('kbFileProblem', () => {
    const ok = { path: 'tools/gl/gen_v2_sql.py', sha256: sha('a'), sizeBytes: 10 }

    it('accepts any file type the knowledge base holds', () => {
        expect(kbFileProblem(ok)).toBeNull()
        expect(kbFileProblem({ ...ok, path: 'solutions/gl_planning_v2/kinetiq_palette.png' })).toBeNull()
        expect(kbFileProblem({ ...ok, path: 'tools/fabric/test_extract/intm_cost.csv' })).toBeNull()
    })

    it('refuses paths that could leave the folder, hidden files and tooling', () => {
        expect(kbFileProblem({ ...ok, path: '../secrets.txt' })).not.toBeNull()
        expect(kbFileProblem({ ...ok, path: 'tools/.env' })).not.toBeNull()
        expect(kbFileProblem({ ...ok, path: 'a/__pycache__/x.pyc' })).toBe('Tooling or local file.')
        expect(kbFileProblem({ ...ok, path: 'report/localSettings.json' })).toBe('Tooling or local file.')
    })

    it('wants the path exactly as stored', () => {
        expect(kbFileProblem({ ...ok, path: 'tools\\gl\\gen_v2_sql.py' })).toBe(
            'Send the path as tools/gl/gen_v2_sql.py.',
        )
    })

    it('checks the hash and the size', () => {
        expect(kbFileProblem({ ...ok, sha256: 'ABC' })).not.toBeNull()
        expect(kbFileProblem({ ...ok, sizeBytes: MAX_KB_FILE_BYTES + 1 })).toBe('Too big (50 MB at most).')
    })
})

describe('planKbImport', () => {
    it('sorts files into added, changed, removed and unchanged', () => {
        const current = [
            { path: 'README.md', sha256: sha('a') },
            { path: 'tools/old.py', sha256: sha('b') },
            { path: 'standards/build_process.md', sha256: sha('c') },
        ]
        const incoming = [
            { path: 'README.md', sha256: sha('a') },
            { path: 'standards/build_process.md', sha256: sha('d') },
            { path: 'KB_CHANGELOG.md', sha256: sha('e') },
        ]
        expect(planKbImport(current, incoming)).toEqual({
            added: ['KB_CHANGELOG.md'],
            changed: ['standards/build_process.md'],
            removed: ['tools/old.py'],
            unchanged: 1,
        })
    })
})

describe('revision', () => {
    it('does not depend on the order files are listed in, and changes with any file', () => {
        const a = [
            { path: 'b.md', sha256: sha('1') },
            { path: 'a.md', sha256: sha('2') },
        ]
        expect(kbRevisionSource(a)).toBe(kbRevisionSource([...a].reverse()))
        expect(kbRevisionSource(a)).toBe(`a.md ${sha('2')}\nb.md ${sha('1')}\n`)
        expect(kbRevisionSource(a)).not.toBe(kbRevisionSource([a[0], { path: 'a.md', sha256: sha('3') }]))
        expect(shortKbRevision(sha('f'))).toBe('ffffffffffff')
    })

    it('stores content once per product', () => {
        expect(kbFileStoragePath('p1', sha('a'))).toBe(`p1/${sha('a')}`)
    })
})
