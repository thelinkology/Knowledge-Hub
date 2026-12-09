/*
 * What a consultant pastes to work on one client with Claude Code: the working folder setup (PowerShell), the
 * folder's CLAUDE.md and the prompts for each step of a build. Pure, so the client page and tests share it.
 * Nothing here holds the API key: it stays in the KH_API_KEY environment variable (set once per laptop from
 * My profile).
 */

export interface ClaudeCodeSetupInput {
    clientName: string
    /** The client's slug (letters, digits and hyphens): the API path and the folder name */
    clientSlug: string
    productCode: string
    productName: string
    /** The hub's agent API base, e.g. https://hub.example.com/api/v1 */
    apiBase: string
    /** The consultant's synced copy of the product knowledge base */
    kbFolder: string
    /** The folder that holds one working folder per client */
    workRoot: string
}

export interface ClaudeCodePrompt {
    id: string
    title: string
    /** When to use it */
    when: string
    text: string
}

export const DEFAULT_CLAUDE_CODE_WORK_ROOT = 'C:\\Work\\clients'

/** A path as typed: trimmed, without surrounding quotes or a trailing slash */
export function cleanWindowsPath(path: string): string {
    const trimmed = path
        .trim()
        .replace(/^["']+|["']+$/g, '')
        .trim()
    return trimmed.length > 3 ? trimmed.replace(/[\\/]+$/, '') : trimmed
}

/** A PowerShell single-quoted string: nothing inside is expanded; a quote is doubled */
export const psQuote = (value: string) => `'${value.replace(/'/g, "''")}'`

/** "C:\Work\clients" + "contoso" */
export const workFolderOf = (workRoot: string, slug: string) => `${cleanWindowsPath(workRoot)}\\${slug}`

/** The URL Claude Code reads first in every session */
export const contextPathOf = (slug: string, productCode: string) =>
    `$KH_API/clients/${slug}/context?product=${encodeURIComponent(productCode)}`

/**
 * A name on one line. Client names are typed by editors and end up in a script someone else runs: a line break
 * would turn the rest of the name into a command.
 */
export const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()

/** The working folder's CLAUDE.md: Claude Code reads it at the start of every session */
export function composeClaudeMd(input: ClaudeCodeSetupInput): string {
    const name = oneLine(input.clientName)
    return [
        `# ${name}: working folder`,
        '',
        `- Client in the Knowledge Hub: \`${input.clientSlug}\`, product \`${input.productCode}\` (${input.productName}).`,
        '- Hub API: base URL in the `KH_API` environment variable, key in `KH_API_KEY`, sent as the `x-api-key` header. Never print, echo or write the key.',
        `- Start every session by loading \`GET ${contextPathOf(input.clientSlug, input.productCode)}\` and following the instructions in it. The hub, not this folder or the chat history, is the source of truth for instructions, decisions and builds.`,
        `- \`kb/\` is a working copy of the ${input.productName} knowledge base. Read it and run its tools here; never change the synced original.`,
        '- Put generated output under `out/<build tag>/` with the same folders as the hub build (scripts/, pbip/, docs/, tests/), then upload it to the hub.',
        '- Put sync material from the client (schema dumps, definitions, their report, transcripts) in `sync/` and upload it to the project sync/ folder.',
        '- On Windows use `python` (not `python3`) and PowerShell syntax.',
        '',
    ].join('\n')
}

/** A CLAUDE.md line that would end the PowerShell here-string early gets a leading space */
const hereStringSafe = (text: string) => text.replace(/^'@/gm, " '@")

/**
 * The PowerShell that sets up (or refreshes) a client's working folder: copies the knowledge base into kb/
 * (keeping files the generators changed), writes CLAUDE.md and opens the folder in VS Code. Safe to run again.
 */
export function composeSetupScript(input: ClaudeCodeSetupInput): string {
    const work = workFolderOf(input.workRoot, input.clientSlug)
    const kb = cleanWindowsPath(input.kbFolder)
    return [
        `# ${oneLine(input.clientName)} (${oneLine(input.productName)}): set up the Claude Code working folder.`,
        '# Paste into PowerShell. Safe to run again: it refreshes the knowledge base copy and CLAUDE.md.',
        `$work = ${psQuote(work)}`,
        `$kb = ${psQuote(kb)}`,
        "if (-not $env:KH_API_KEY) { Write-Warning 'KH_API_KEY is not set: create a Claude Code key on My profile, run its setx lines, then open a new PowerShell window.' }",
        `if ($env:KH_API -ne ${psQuote(input.apiBase)}) { Write-Warning ${psQuote(`KH_API should be ${input.apiBase}: run the setx lines from My profile again.`)} }`,
        'if (-not (Test-Path -LiteralPath $kb)) { Write-Error "Knowledge base folder not found: $kb"; return }',
        'New-Item -ItemType Directory -Force -Path $work, (Join-Path $work "out"), (Join-Path $work "sync") | Out-Null',
        '# /XO keeps files the generators changed in the copy',
        'robocopy $kb (Join-Path $work "kb") /E /XO /XD .git /NFL /NDL /NJH /NJS /NP | Out-Null',
        'if ($LASTEXITCODE -ge 8) { Write-Error "Copying the knowledge base failed (robocopy exit code $LASTEXITCODE)."; return }',
        "@'",
        hereStringSafe(composeClaudeMd(input)).replace(/\n$/, ''),
        "'@ | Set-Content -LiteralPath (Join-Path $work 'CLAUDE.md') -Encoding utf8",
        'if (Get-Command code -ErrorAction SilentlyContinue) { code $work } else { Write-Host "Ready. Open $work in VS Code (File > Open Folder)." }',
    ].join('\n')
}

/** The prompts for each step of a build, in order. <…> = what the consultant fills in */
export function composeClaudeCodePrompts(input: ClaudeCodeSetupInput): ClaudeCodePrompt[] {
    const context = `GET ${contextPathOf(input.clientSlug, input.productCode)}`
    return [
        {
            id: 'start',
            title: 'Start a session',
            when: 'At the start of every session.',
            text: `Load ${input.clientName}'s context from the hub as CLAUDE.md says (${context}) and read it fully, then kb/README.md. Tell me which instructions you loaded (general and client, with versions), the latest build, the open decisions, and only the intake questions the instructions and decision log don't already answer.`,
        },
        {
            id: 'decisions',
            title: 'Record decisions',
            when: 'After intake answers, a call or an email that settles something.',
            text: 'Record these as decisions in the hub, status agreed, decided by <role, not a name>, source <meeting or email, date>:\n- <decision>\n- <decision>\nList the D-numbers.',
        },
        {
            id: 'sync',
            title: 'Sync an existing project',
            when: "Existing projects only, before anything is built. Put the client's material in sync/ first.",
            text: "This is an existing project. The sync material is in sync/ (schema dump, object definitions, the client's report, transcripts). Upload it to the hub's project sync/ folder, then write the sync report as the instructions describe and upload it to project docs/. Stop and list the conflicts and blocking items for me to decide.",
        },
        {
            id: 'mockup',
            title: 'Start a build and make the mock-up',
            when: 'Before any report is built.',
            text: "Start the next build in the hub with summary \"<what this build is for>\". Then make the HTML mock-up of the report for each audience (pages, visuals per page, navigation), following the knowledge base's report design and branding standards and the client's branding. Save it in out/<build tag>/docs/ and open it. Don't build the report yet.",
        },
        {
            id: 'build',
            title: 'Build the slice',
            when: 'Once the mock-up is agreed.',
            text: 'Mock-up approved. Build slice <n>: <what>. Use the knowledge base generators in kb/ with a spec for this client, validate the PBIP, and put the results in out/<build tag>/ (scripts/, and pbip/ zipped without .pbi/cache.abf and .pbi/localSettings.json). Show me the run order and what each script does.',
        },
        {
            id: 'upload',
            title: 'Tests, manifest and upload',
            when: 'When the slice is built and reviewed.',
            text: 'Write the test script and expected results in out/<build tag>/tests/, a README with the run order, and BUILD_MANIFEST.md with provenance headers, SHA-256s and the decision IDs. Upload everything in out/<build tag> to the build in the hub and list what was uploaded.',
        },
        {
            id: 'changes',
            title: 'Change list from a review call',
            when: 'After a review call with the client.',
            text: "Here's the transcript of the review call:\n<paste the transcript>\nGive me the numbered change list (C1, C2 …), marking ambiguous items and conflicts with the decision log. Don't build yet.",
        },
        {
            id: 'next-build',
            title: 'Next build from the change list',
            when: 'Once the change list is answered.',
            text: '<C1, C2> agreed; <C3> later. Record the decisions, start the next build from <build tag>, make the changes with version comments and tagged lines, and upload it.',
        },
        {
            id: 'deliver',
            title: 'Deliver a build',
            when: 'When the client has received the build. It is frozen from then on.',
            text: 'Mark build <build tag> delivered in the hub with summary "<what the client received>".',
        },
        {
            id: 'audit',
            title: 'Audit a build',
            when: 'Before delivery, or when asked.',
            text: 'Audit build <build tag> against the instructions: PASS / FAIL per item with file and line.',
        },
        {
            id: 'resume',
            title: 'Pick up where you left off',
            when: 'In a new session, or after a break.',
            text: `Load ${input.clientName}'s context from the hub again (${context}) and tell me where we are: the latest build and its status, what is uploaded, the open decisions, and what was planned next.`,
        },
    ]
}
