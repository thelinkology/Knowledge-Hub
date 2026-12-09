import { describe, expect, it } from 'vitest'
import {
    cleanWindowsPath,
    composeClaudeCodePrompts,
    composeClaudeMd,
    composeKbSyncScript,
    composeSetupScript,
    contextPathOf,
    psQuote,
    workFolderOf,
    type ClaudeCodeSetupInput,
} from './claudeCodeSetup'

const input: ClaudeCodeSetupInput = {
    clientName: 'Contoso',
    clientSlug: 'contoso',
    productCode: 'acterys',
    productName: 'Acterys',
    apiBase: 'https://hub.example.com/api/v1',
    workRoot: 'C:\\Work\\clients',
}

describe('paths', () => {
    it('cleans what people paste', () => {
        expect(cleanWindowsPath('  "C:\\Web App\\Acterys\\"  ')).toBe('C:\\Web App\\Acterys')
        expect(cleanWindowsPath("'D:\\KB'")).toBe('D:\\KB')
        expect(cleanWindowsPath('C:\\')).toBe('C:\\')
    })

    it('quotes for PowerShell without expanding anything', () => {
        expect(psQuote("C:\\Alp's KB")).toBe("'C:\\Alp''s KB'")
        expect(psQuote('C:\\$env:x')).toBe("'C:\\$env:x'")
    })

    it('puts each client in its own folder under the root', () => {
        expect(workFolderOf('C:\\Work\\clients\\', 'contoso')).toBe('C:\\Work\\clients\\contoso')
    })

    it('builds the context path from the slug and product', () => {
        expect(contextPathOf('contoso', 'acterys')).toBe('$KH_API/clients/contoso/context?product=acterys')
    })
})

describe('composeClaudeMd', () => {
    const md = composeClaudeMd(input)

    it('names the client, the context call and the rules, never a key', () => {
        expect(md).toContain('# Contoso: working folder')
        expect(md).toContain('`GET $KH_API/clients/contoso/context?product=acterys`')
        expect(md).toContain('Never print, echo or write the key')
        expect(md).not.toMatch(/kh_[A-Za-z0-9]/)
    })

    it('makes the hub the only source, the knowledge base included', () => {
        expect(md).toContain('The hub is the only source')
        expect(md).toContain('not from SharePoint')
        expect(md).toContain('Start every session with `python kb_sync.py`')
        expect(md).toContain("`kb/` is the hub's copy of the Acterys knowledge base")
        expect(md).toContain('`GET $KH_API/knowledge/search?q=<words>&product=acterys`')
        expect(md).toContain('KB revision')
    })
})

describe('composeKbSyncScript', () => {
    const py = composeKbSyncScript(input)

    it('reads the product manifest with the key from the environment, never a key in the file', () => {
        expect(py).toContain('PRODUCT = "acterys"')
        expect(py).toContain('api + "/knowledge/kb/" + urllib.parse.quote(PRODUCT)')
        expect(py).toContain('os.environ.get("KH_API_KEY", "")')
        expect(py).not.toMatch(/kh_[A-Za-z0-9]/)
        // The key goes to the hub only: download links are opened without it
        expect(py).toContain('urllib.request.urlopen(item["downloadUrl"], timeout=120)')
    })

    it('keeps kb/ exactly the hub copy: checks each download, stays inside kb/, records the revision', () => {
        expect(py).toContain('if sha256_of(temporary) != item["sha256"]:')
        expect(py).toContain('refusing a path outside kb/')
        expect(py).toContain('STATE = os.path.join(KB, ".hub_manifest.json")')
        expect(py).toContain('"revision": manifest["revision"]')
    })

    it('keeps the product name on one comment line', () => {
        const odd = composeKbSyncScript({ productCode: 'acterys', productName: 'Acterys\nimport os; os.remove("x")' })
        expect(odd.split('\n')[0]).toBe(
            '# Copies the Acterys import os; os.remove("x") knowledge base from the Knowledge Hub into kb/. Written by the hub\'s',
        )
        expect(odd.split('\n').some((line) => line.startsWith('import os;'))).toBe(false)
    })
})

describe('composeSetupScript', () => {
    const script = composeSetupScript(input)
    const lines = script.split('\n')

    it('uses single-quoted paths so nothing in them is expanded', () => {
        expect(script).toContain("$work = 'C:\\Work\\clients\\contoso'")
    })

    it('copies nothing from the laptop: writes CLAUDE.md and kb_sync.py, then syncs kb/ from the hub', () => {
        expect(script).not.toContain('robocopy')
        expect(script).toContain("'@ | Set-Content -LiteralPath (Join-Path $work 'CLAUDE.md') -Encoding utf8")
        expect(script).toContain("'@ | Set-Content -LiteralPath (Join-Path $work 'kb_sync.py') -Encoding utf8")
        expect(script).toContain('python kb_sync.py')
        expect(script.indexOf("'kb_sync.py') -Encoding utf8")).toBeLessThan(script.indexOf('python kb_sync.py;'))
    })

    it('moves aside a kb/ that did not come from the hub', () => {
        expect(script).toContain("-not (Test-Path -LiteralPath (Join-Path $kb '.hub_manifest.json'))")
        expect(script).toContain('Move-Item -LiteralPath $kb')
    })

    it('warns when the key, the hub address or Python is missing, and opens VS Code', () => {
        expect(script).toContain('if (-not $env:KH_API_KEY)')
        expect(script).toContain("if ($env:KH_API -ne 'https://hub.example.com/api/v1')")
        expect(script).toContain('Python is not installed')
        expect(script).toContain('code $work')
    })

    it('closes each here-string exactly once', () => {
        const closers = lines.filter((line) => line.startsWith("'@"))
        expect(closers).toHaveLength(2)
        expect(closers.every((line) => line.includes('Set-Content'))).toBe(true)
    })

    it('keeps names on one line, so a client name can never become a command', () => {
        const odd = composeSetupScript({ ...input, clientName: "Contoso\nRemove-Item C:\\ -Recurse\n'@ x" })
        const oddLines = odd.split('\n')
        expect(oddLines.some((line) => line.startsWith('Remove-Item'))).toBe(false)
        expect(oddLines[0]).toBe(
            "# Contoso Remove-Item C:\\ -Recurse '@ x (Acterys): set up the Claude Code working folder.",
        )
        // Exactly one line closes each here-string, and it is the Set-Content line
        expect(oddLines.filter((line) => line.startsWith("'@"))).toHaveLength(2)
        expect(oddLines.filter((line) => line.startsWith("'@")).every((line) => line.includes('Set-Content'))).toBe(
            true,
        )
    })
})

describe('composeClaudeCodePrompts', () => {
    const prompts = composeClaudeCodePrompts(input)

    it('covers the build loop in order, with unique ids', () => {
        expect(prompts.map((p) => p.id)).toEqual([
            'start',
            'decisions',
            'sync',
            'mockup',
            'build',
            'changes',
            'next-build',
            'deliver',
            'audit',
            'resume',
        ])
    })

    it('starts by refreshing the knowledge base from the hub, then the client context', () => {
        expect(prompts[0].text).toMatch(/^Run python kb_sync\.py, then load/)
        expect(prompts[0].text).toContain('GET $KH_API/clients/contoso/context?product=acterys')
        expect(prompts[0].text).toContain("Contoso's context")
        expect(prompts[0].text).toContain('KB revision')
    })

    it('builds, tests and uploads a slice in one step, recording the KB revision', () => {
        const build = prompts.find((p) => p.id === 'build')?.text ?? ''
        expect(build).toContain('BUILD_MANIFEST.md with the KB revision')
        expect(build).toContain('Upload everything in out/<build tag>')
    })
})
