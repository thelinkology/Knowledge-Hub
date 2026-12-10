import { describe, expect, it } from 'vitest'
import {
    composeWorkspaceContextMarkdown,
    demoteHeadings,
    latestBuild,
    type WorkspaceContextInput,
} from './workspaceContext'

const build = (tag: string, createdAt: string, extra: Partial<WorkspaceContextInput['builds'][number]> = {}) => ({
    id: `id-${tag}`,
    tag,
    status: 'in_progress' as const,
    summary: '',
    productCode: 'acterys',
    createdAt: new Date(createdAt),
    ...extra,
})

const input = (overrides: Partial<WorkspaceContextInput> = {}): WorkspaceContextInput => ({
    clientName: 'Contoso',
    productName: 'Acterys',
    general: { version: 3, body: '# Rules\n\nNo secrets.' },
    client: { version: 0, body: '' },
    builds: [],
    files: [],
    decisionLog: '# Decision log: Contoso\n\n| ID |\n|---|\n',
    apiBase: 'https://hub.example.com/api/v1/clients/contoso',
    kbUrl: 'https://hub.example.com/api/v1/knowledge/kb/acterys',
    ...overrides,
})

describe('demoteHeadings', () => {
    it('moves headings down, never past h6, leaving non-headings alone', () => {
        expect(demoteHeadings('# A\n## B\n###### F\n#hashtag\ntext')).toBe('## A\n### B\n###### F\n#hashtag\ntext')
        expect(demoteHeadings('# A\n##### E', 2)).toBe('### A\n###### E')
    })

    it('leaves comments in fenced code alone', () => {
        const md = '# Setup\n```bash\n# install\npip install x\n```\n## After\n~~~\n# still code\n~~~'
        expect(demoteHeadings(md)).toBe(
            '## Setup\n```bash\n# install\npip install x\n```\n### After\n~~~\n# still code\n~~~',
        )
    })

    it('only closes a fence with the same marker, at least as long', () => {
        expect(demoteHeadings('````\n```\n# code\n````\n# out')).toBe('````\n```\n# code\n````\n## out')
    })
})

describe('latestBuild', () => {
    it('picks the newest by creation, not by tag', () => {
        const builds = [build('v99', '2026-01-01'), build('v100', '2026-02-01'), build('v98', '2025-12-01')]
        expect(latestBuild(builds)?.tag).toBe('v100')
        expect(latestBuild([])).toBeNull()
    })
})

describe('composeWorkspaceContextMarkdown', () => {
    it('puts the general instructions before the client’s, with versions', () => {
        const md = composeWorkspaceContextMarkdown(input({ client: { version: 2, body: 'Use EU tenant.' } }))
        const general = md.indexOf('## General instructions: Acterys (version 3)')
        const client = md.indexOf('## Contoso: additional instructions (version 2)')
        expect(general).toBeGreaterThan(-1)
        expect(client).toBeGreaterThan(general)
        expect(md).toContain('### Rules')
        expect(md).toContain('Use EU tenant.')
    })

    it('says when there is nothing yet', () => {
        const md = composeWorkspaceContextMarkdown(input({ general: { version: 0, body: '' } }))
        expect(md).toContain('## General instructions: Acterys\n\n_No general instructions yet._')
        expect(md).toContain('_No client-specific instructions yet._')
        expect(md).toContain('_No builds yet. Create v01 to start._')
        expect(md).not.toContain('## Latest build')
    })

    it('lists builds newest first and the latest build’s files apart from project files', () => {
        const md = composeWorkspaceContextMarkdown(
            input({
                builds: [
                    build('v01', '2026-01-01', { status: 'delivered', summary: 'First | cut' }),
                    build('v02', '2026-02-01'),
                ],
                files: [
                    { id: 'f1', buildId: 'id-v02', path: 'BUILD_MANIFEST.md', currentVersion: 2, sizeBytes: 2048 },
                    { id: 'f2', buildId: 'id-v01', path: 'scripts/old.py', currentVersion: 1, sizeBytes: 10 },
                    { id: 'f3', buildId: null, path: 'docs/scope.md', currentVersion: 1, sizeBytes: 10 },
                ],
            }),
        )
        expect(md.indexOf('| v02 |')).toBeLessThan(md.indexOf('| v01 |'))
        expect(md).toContain('| v01 | Delivered | acterys | First \\| cut | `id-v01` |')
        const latest = md.slice(md.indexOf('## Latest build: v02 (in progress)'), md.indexOf('## Project files'))
        expect(latest).toContain('`BUILD_MANIFEST.md` (v2, 2.0 KB) · id `f1`')
        expect(latest).not.toContain('old.py')
        expect(md.slice(md.indexOf('## Project files'))).toContain('`docs/scope.md`')
    })

    it('ends with the decision log one level down, then how to use the API', () => {
        const md = composeWorkspaceContextMarkdown(input())
        expect(md).toContain('## Decision log: Contoso\n\n| ID |\n|---|\n\n## Working through the API')
        expect(md).toContain('Base: `https://hub.example.com/api/v1/clients/contoso`')
    })

    it('leaves out the API help without an API base (Chat)', () => {
        const md = composeWorkspaceContextMarkdown(input({ apiBase: '' }))
        expect(md).toContain('## Decision log: Contoso')
        expect(md).not.toContain('Working through the API')
        expect(md).not.toContain('kb_sync.py')
    })
})
