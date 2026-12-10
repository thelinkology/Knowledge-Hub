import { describe, expect, it } from 'vitest'
import {
    allFolders,
    folderName,
    folderTrail,
    importedFolderOf,
    isInFolder,
    normalizeFolder,
    parentFolderOf,
    subFolders,
} from './folders'

describe('folders', () => {
    it('normalizes typed folders', () => {
        expect(normalizeFolder('  Power  BI / Templates /')).toEqual({ ok: true, folder: 'Power BI/Templates' })
        expect(normalizeFolder('')).toEqual({ ok: true, folder: '' })
        expect(normalizeFolder('a\\b')).toEqual({ ok: true, folder: 'a/b' })
        expect(normalizeFolder('a/b/c/d/e').ok).toBe(false)
        expect(normalizeFolder('x'.repeat(61)).ok).toBe(false)
    })

    it('splits paths', () => {
        expect(parentFolderOf('docs/notes/call.md')).toBe('docs/notes')
        expect(parentFolderOf('README.md')).toBe('')
        expect(folderName('Power BI/Templates')).toBe('Templates')
        expect(folderTrail('a/b/c')).toEqual(['a', 'a/b', 'a/b/c'])
        expect(folderTrail('')).toEqual([])
        expect(isInFolder('a/b', 'a')).toBe(true)
        expect(isInFolder('ab', 'a')).toBe(false)
        expect(isInFolder('anything', '')).toBe(true)
    })

    it('lists the folders inside a folder with their item counts', () => {
        const items = ['Power BI', 'Power BI/Templates', 'Power BI/Templates', 'Fabric', '', 'Fabric/Notebooks/Spark']
        expect(subFolders(items, '')).toEqual([
            { path: 'Fabric', name: 'Fabric', count: 2 },
            { path: 'Power BI', name: 'Power BI', count: 3 },
        ])
        expect(subFolders(items, 'Fabric')).toEqual([{ path: 'Fabric/Notebooks', name: 'Notebooks', count: 1 }])
        expect(allFolders(items)).toEqual([
            'Fabric',
            'Fabric/Notebooks',
            'Fabric/Notebooks/Spark',
            'Power BI',
            'Power BI/Templates',
        ])
    })

    it('files imported scripts by their folder, four levels at most', () => {
        expect(importedFolderOf('tools/gl/gen_v2_sql.py')).toBe('tools/gl')
        expect(importedFolderOf('a/b/c/d/e/f.sql')).toBe('a/b/c/d')
        expect(importedFolderOf('README.md')).toBe('')
    })
})
