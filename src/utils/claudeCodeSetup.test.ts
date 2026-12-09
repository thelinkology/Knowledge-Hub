import { describe, expect, it } from 'vitest'
import {
    cleanWindowsPath,
    composeClaudeCodePrompts,
    composeClaudeMd,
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
    kbFolder: 'C:\\Web App\\Acterys',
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
    it('names the client, the context call and the rules, never a key', () => {
        const md = composeClaudeMd(input)
        expect(md).toContain('# Contoso: working folder')
        expect(md).toContain('`GET $KH_API/clients/contoso/context?product=acterys`')
        expect(md).toContain('Never print, echo or write the key')
        expect(md).not.toMatch(/kh_[A-Za-z0-9]/)
    })
})

describe('composeSetupScript', () => {
    const script = composeSetupScript(input)

    it('uses single-quoted paths so nothing in them is expanded', () => {
        expect(script).toContain("$work = 'C:\\Work\\clients\\contoso'")
        expect(script).toContain("$kb = 'C:\\Web App\\Acterys'")
    })

    it('copies the knowledge base without overwriting newer files, then writes CLAUDE.md', () => {
        expect(script).toMatch(/robocopy \$kb \(Join-Path \$work "kb"\) \/E \/XO/)
        expect(script).toContain("'@ | Set-Content -LiteralPath (Join-Path $work 'CLAUDE.md') -Encoding utf8")
        expect(script).toContain('# Contoso: working folder')
    })

    it('warns when the key or the hub address is not set up, and opens VS Code', () => {
        expect(script).toContain('if (-not $env:KH_API_KEY)')
        expect(script).toContain("if ($env:KH_API -ne 'https://hub.example.com/api/v1')")
        expect(script).toContain('code $work')
    })

    it('keeps names on one line, so a client name can never become a command', () => {
        const odd = composeSetupScript({ ...input, clientName: "Contoso\nRemove-Item C:\\ -Recurse\n'@ x" })
        const lines = odd.split('\n')
        expect(lines.some((line) => line.startsWith('Remove-Item'))).toBe(false)
        expect(lines[0]).toBe(
            "# Contoso Remove-Item C:\\ -Recurse '@ x (Acterys): set up the Claude Code working folder.",
        )
        // Exactly one line closes the here-string, and it is the Set-Content line
        // Exactly one line closes the here-string, and it is the Set-Content line
        expect(lines.filter((line) => line.startsWith("'@"))).toHaveLength(1)
        expect(lines.filter((line) => line.startsWith("'@"))[0]).toContain('Set-Content')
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
            'upload',
            'changes',
            'next-build',
            'deliver',
            'audit',
            'resume',
        ])
    })

    it("starts from the client's context", () => {
        expect(prompts[0].text).toContain('GET $KH_API/clients/contoso/context?product=acterys')
        expect(prompts[0].text).toContain("Contoso's context")
    })
})
