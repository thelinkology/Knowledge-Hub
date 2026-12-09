import { describe, expect, it } from 'vitest'
import {
    classifyKbFile,
    humanizeKbName,
    kbArticleKind,
    kbFolderChain,
    kbFolderDraft,
    kbSourceHref,
    kbTags,
    leadingComment,
    parseKbMarkdown,
    parseKbScript,
    resolveKbPath,
    rewriteKbLinks,
} from './kbImport'

describe('classifyKbFile', () => {
    it('imports Markdown as articles and scripts as library assets', () => {
        expect(classifyKbFile('database/01_create_dimension.md', 9000)).toEqual({ type: 'article' })
        expect(classifyKbFile('scripts/demo/demo_build.sql', 9000)).toEqual({ type: 'asset', codeLanguage: 'sql' })
        expect(classifyKbFile('tools/gl/rule_guard.py', 9000)).toEqual({ type: 'asset', codeLanguage: 'python' })
        expect(classifyKbFile('power_bi/templates/landing.dax', 10)).toEqual({ type: 'asset', codeLanguage: 'dax' })
    })

    it('skips what doesn’t fit or isn’t text, and says why', () => {
        expect(classifyKbFile('scripts/gl/02_sample_data.sql', 800_000)).toMatchObject({ type: 'skip' })
        expect(classifyKbFile('solutions/x/dictionary/measures.md', 218_000)).toMatchObject({ type: 'skip' })
        expect(classifyKbFile('tools/samples/bg.png', 10)).toEqual({
            type: 'skip',
            reason: 'No article or script (.png): only Markdown and scripts become those. Claude Code still gets the file.',
        })
        expect(classifyKbFile('report/.pbi/cache.abf', 10)).toMatchObject({ type: 'skip' })
        expect(classifyKbFile('report/.pbi/localSettings.json', 10)).toMatchObject({ type: 'skip' })
        expect(classifyKbFile('tools/__pycache__/x.py', 10)).toMatchObject({ type: 'skip' })
    })
})

describe('paths, names and tags', () => {
    it('lists the folders a file sits under, at most four deep', () => {
        expect(kbFolderChain('README.md')).toEqual([])
        expect(kbFolderChain('power_bi/templates/README.md')).toEqual(['power_bi/', 'power_bi/templates/'])
        expect(kbFolderChain('a/b/c/d/e/f.md')).toEqual(['a/', 'a/b/', 'a/b/c/', 'a/b/c/d/'])
    })

    it('humanizes folder and file names', () => {
        expect(humanizeKbName('power_bi')).toBe('Power BI')
        expect(humanizeKbName('gl_planning_v2')).toBe('GL Planning V2')
        expect(humanizeKbName('pbip_generation.md')).toBe('PBIP Generation')
    })

    it('tags with the product, kb and the top folder', () => {
        expect(kbTags('acterys', 'power_bi/x.md')).toEqual(['acterys', 'kb', 'power-bi'])
        expect(kbTags('acterys', 'README.md')).toEqual(['acterys', 'kb'])
    })

    it('resolves relative paths without leaving the knowledge base', () => {
        expect(resolveKbPath('database/', '../security/model.md')).toBe('security/model.md')
        expect(resolveKbPath('database/', './02.md')).toBe('database/02.md')
        expect(resolveKbPath('database/', '../../x.md')).toBeNull()
        expect(resolveKbPath('', 'tools/')).toBe('tools/')
    })

    it('guesses the article kind', () => {
        expect(kbArticleKind('security/save_error_errline_257.md')).toBe('troubleshooting')
        expect(kbArticleKind('standards/naming_conventions.md')).toBe('best_practice')
        expect(kbArticleKind('database/03_create_cube.md')).toBe('reference')
        expect(kbArticleKind('power_bi/pbip_generation.md')).toBe('how_to')
        expect(kbArticleKind('modeller/overview.md')).toBe('concept')
    })
})

describe('parseKbMarkdown', () => {
    it('takes the title from the leading heading and the summary from the first prose', () => {
        const md =
            '\uFEFF\r\n# 01 – Create Dimension (`OLAP.Create_dimension`)\r\n\r\n> note\r\n\r\nStep 1 of the **Acterys** deployment.\r\nCreates a [dimension](02.md).\r\n\r\n## Signature\r\n'
        const draft = parseKbMarkdown('database/01_create_dimension.md', md)
        expect(draft.title).toBe('01 – Create Dimension (OLAP.Create_dimension)')
        expect(draft.summary).toBe('Step 1 of the Acterys deployment. Creates a dimension.')
        expect(draft.body.startsWith('> note\n')).toBe(true)
        expect(draft.body).not.toContain('# 01')
        expect(draft.kind).toBe('reference')
    })

    it('falls back to the file name, and skips code when looking for prose', () => {
        const draft = parseKbMarkdown('modeller/overview.md', '```\nnot this\n```\n\n- nor this\n\nThis one.')
        expect(draft.title).toBe('Overview')
        expect(draft.summary).toBe('This one.')
    })

    it('takes the title from front matter, which leaves the body, and a list item when there is no prose', () => {
        const md =
            '---\npage: Analyze - Cost Drivers\nlayout: wide\n---\n## Walkthrough\n\n1. Pick the **scenario**.\n2. Read.\n'
        const draft = parseKbMarkdown('solutions/gl/content/pages/analyze.md', md)
        expect(draft.title).toBe('Analyze - Cost Drivers')
        expect(draft.summary).toBe('Pick the scenario.')
        expect(draft.body.startsWith('## Walkthrough')).toBe(true)
        expect(draft.body).not.toContain('layout')
    })

    it('keeps summaries short', () => {
        const draft = parseKbMarkdown('a.md', `# T\n\n${'word '.repeat(200)}`)
        expect(draft.summary.length).toBeLessThanOrEqual(300)
        expect(draft.summary.endsWith('…')).toBe(true)
    })
})

describe('rewriteKbLinks', () => {
    it('points relative links at the hub, keeping anchors and titles', () => {
        const md =
            'See [Add](add_columns.md), [rules](../security/rules.md#rule-15 "Rules") and [script](../scripts/01%20build.sql).'
        expect(rewriteKbLinks(md, 'database/01.md', 'acterys')).toBe(
            'See [Add](/knowledge/source/acterys/database/add_columns.md), [rules](/knowledge/source/acterys/security/rules.md#rule-15 "Rules") and [script](/knowledge/source/acterys/scripts/01%20build.sql).',
        )
    })

    it('leaves web links, anchors, absolute paths, escapes and code alone', () => {
        const md = [
            '[web](https://acterys.com) [mail](mailto:a@b.c) [here](#top) [abs](/x) [out](../../x.md)',
            '`[code](a.md)` and ```[x](b.md)```',
            '```md',
            '[fenced](c.md)',
            '```',
        ].join('\n')
        expect(rewriteKbLinks(md, 'database/01.md', 'acterys')).toBe(md)
    })

    it('builds hub links with each segment encoded', () => {
        expect(kbSourceHref('acterys', 'a b/c#d.md')).toBe('/knowledge/source/acterys/a%20b/c%23d.md')
    })
})

describe('folders and scripts', () => {
    it('describes a folder', () => {
        const folder = kbFolderDraft('Acterys', 'solutions/gl_planning/')
        expect(folder.title).toBe('GL Planning')
        expect(folder.summary).toContain('solutions/gl_planning/')
        expect(folder.body.split(/\s+/).length).toBeGreaterThan(10)
    })

    it('reads the leading comment of SQL, Python and line-commented scripts', () => {
        expect(leadingComment('/* ===\n   DEMO BUILD\n   === */\nSELECT 1').trim()).toContain('DEMO BUILD')
        expect(leadingComment('#!/usr/bin/env python\n"""Guard for rules.\n\nMore."""\nimport re')).toBe(
            'Guard for rules.\n\nMore.',
        )
        expect(leadingComment('-- Removes the demo\n-- Run in dev\nDROP x')).toBe('Removes the demo\nRun in dev')
        expect(leadingComment('SELECT 1')).toBe('')
    })

    it('makes a script’s title, summary and body', () => {
        const draft = parseKbScript(
            'scripts/demo/demo_build.sql',
            '/* =====\n   DEMO BUILD – Acterys back end\n   ---------\n   Builds a small model.\n\n   Step two.\n   ===== */\nSELECT 1',
        )
        expect(draft.title).toBe('demo_build.sql')
        expect(draft.summary).toBe('DEMO BUILD – Acterys back end Builds a small model.')
        expect(draft.body).toContain('`scripts/demo/demo_build.sql`')
        expect(draft.body).toContain('```text\nDEMO BUILD')
        expect(parseKbScript('tools/adf/template.json', '{"a": 1}').summary).toBe(
            'template.json from the tools/adf/ folder of the knowledge base.',
        )
    })
})
