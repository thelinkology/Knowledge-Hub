/*
 * What a consultant pastes to work on one client with Claude Code: the working folder setup (PowerShell), the
 * folder's CLAUDE.md, kb_sync.py (copies the product knowledge base from the hub into kb/) and the prompts for
 * each step of a build. Pure, so the client page and tests share it. The hub is the only source: instructions,
 * decisions, builds and the knowledge base all come from it. Nothing here holds the API key: it stays in the
 * KH_API_KEY environment variable (set once per laptop from My profile).
 */

export interface ClaudeCodeSetupInput {
    clientName: string
    /** The client's slug (letters, digits and hyphens): the API path and the folder name */
    clientSlug: string
    /** Letters, digits and hyphens (products' code rule) */
    productCode: string
    productName: string
    /** The hub's agent API base, e.g. https://hub.example.com/api/v1 */
    apiBase: string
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

/** The script in each working folder that copies the knowledge base from the hub into kb/ */
export const KB_SYNC_FILE = 'kb_sync.py'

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
    const product = oneLine(input.productName)
    return [
        `# ${name}: working folder`,
        '',
        `- Client in the Knowledge Hub: \`${input.clientSlug}\`, product \`${input.productCode}\` (${product}).`,
        '- Hub API: base URL in the `KH_API` environment variable, key in `KH_API_KEY`, sent as the `x-api-key` header. Never print, echo or write the key.',
        '- **The hub is the only source.** Instructions, decisions, builds and the knowledge base all come from it: not from SharePoint, another folder on this laptop, your memory or the chat history.',
        `- Start every session with \`python ${KB_SYNC_FILE}\`, then load \`GET ${contextPathOf(input.clientSlug, input.productCode)}\` and follow the instructions in it.`,
        `- \`kb/\` is the hub's copy of the ${product} knowledge base; \`python ${KB_SYNC_FILE}\` refreshes it and prints its revision. Read it and run its tools there, but never edit it: the next sync puts changed files back. Improvements go in a KB change proposal.`,
        `- Not in kb/? Search the hub: \`GET $KH_API/knowledge/search?q=<words>&product=${encodeURIComponent(input.productCode)}\`. If the hub doesn't have it either, say so; don't fill the gap from elsewhere.`,
        '- Every BUILD_MANIFEST.md records the KB revision (`revision` in `kb/.hub_manifest.json`) and the instructions versions.',
        "- Keep the client's spec files in `spec/`. Put generated output under `out/<build tag>/` with the same folders as the hub build (scripts/, pbip/, docs/, tests/), never in kb/, then upload it to the hub.",
        '- Put sync material from the client (schema dumps, definitions, their report, transcripts) in `sync/` and upload it to the project sync/ folder.',
        '- On Windows use `python` (not `python3`) and PowerShell syntax.',
        '',
    ].join('\n')
}

/**
 * kb_sync.py: copies the product's knowledge base from the hub into kb/ (only files that differ), puts back
 * files changed in kb/, removes files the hub no longer has, and records the revision in kb/.hub_manifest.json.
 * Python's standard library only; the key goes to the hub only (download links need none) and is never printed.
 */
export function composeKbSyncScript(input: Pick<ClaudeCodeSetupInput, 'productCode' | 'productName'>): string {
    return `# Copies the ${oneLine(input.productName)} knowledge base from the Knowledge Hub into kb/. Written by the hub's
# Claude Code panel; run it at the start of every session:   python ${KB_SYNC_FILE}
#
# Only files that differ are downloaded. Files changed in kb/ are put back and files the hub no longer has are
# removed: kb/ is always exactly the hub's copy. Needs KH_API and KH_API_KEY (My profile); the key is sent to
# the hub only and never printed.
import hashlib
import json
import os
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

PRODUCT = ${JSON.stringify(input.productCode)}
HERE = os.path.dirname(os.path.abspath(__file__))
KB = os.path.join(HERE, "kb")
STATE = os.path.join(KB, ".hub_manifest.json")


def fail(message):
    print("kb_sync: " + message, file=sys.stderr)
    sys.exit(1)


def sha256_of(path):
    digest = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def local_path(relative):
    target = os.path.normpath(os.path.join(KB, *relative.split("/")))
    if os.path.commonpath([os.path.normpath(KB), target]) != os.path.normpath(KB):
        fail("refusing a path outside kb/: " + relative)
    return target


def hub_error(error):
    try:
        return json.loads(error.read().decode("utf-8")).get("error", "")
    except Exception:
        return ""


def load_manifest():
    api = os.environ.get("KH_API", "").rstrip("/")
    key = os.environ.get("KH_API_KEY", "")
    if not api or not key:
        fail("KH_API and KH_API_KEY are not set. Create a Claude Code key on My profile, run its setx lines, then open a new terminal.")
    request = urllib.request.Request(
        api + "/knowledge/kb/" + urllib.parse.quote(PRODUCT),
        headers={"x-api-key": key, "accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        fail("the hub answered %s: %s" % (error.code, hub_error(error)))
    except urllib.error.URLError as error:
        fail("the hub could not be reached (%s)." % error.reason)


def download(item, target):
    if not item.get("downloadUrl"):
        fail("the hub gave no download link for " + item["path"] + ". Run kb_sync again.")
    os.makedirs(os.path.dirname(target), exist_ok=True)
    handle, temporary = tempfile.mkstemp(dir=os.path.dirname(target), prefix=".kb_sync_")
    try:
        with os.fdopen(handle, "wb") as out:
            with urllib.request.urlopen(item["downloadUrl"], timeout=120) as response:
                while True:
                    chunk = response.read(1 << 20)
                    if not chunk:
                        break
                    out.write(chunk)
        if sha256_of(temporary) != item["sha256"]:
            fail(item["path"] + " didn't download completely. Run kb_sync again.")
        os.replace(temporary, target)
    except urllib.error.URLError as error:
        fail("downloading %s failed (%s). Run kb_sync again." % (item["path"], getattr(error, "reason", error)))
    finally:
        if os.path.exists(temporary):
            os.remove(temporary)


def main():
    manifest = load_manifest()
    previous = {}
    try:
        with open(STATE, encoding="utf-8") as f:
            previous = {item["path"]: item["sha256"] for item in json.load(f).get("files", [])}
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        previous = {}

    os.makedirs(KB, exist_ok=True)
    counts = {"added": 0, "updated": 0, "restored": 0, "removed": 0, "unchanged": 0}
    for item in manifest["files"]:
        target = local_path(item["path"])
        if os.path.exists(target):
            if sha256_of(target) == item["sha256"]:
                counts["unchanged"] += 1
                continue
            # The hub's file didn't change since the last sync, so it was changed here
            counts["restored" if previous.get(item["path"]) == item["sha256"] else "updated"] += 1
        else:
            counts["added"] += 1
        download(item, target)

    current = {item["path"] for item in manifest["files"]}
    for relative in previous:
        target = local_path(relative)
        if relative not in current and os.path.isfile(target):
            os.remove(target)
            counts["removed"] += 1

    state = {
        "product": manifest["product"]["code"],
        "revision": manifest["revision"],
        "importedAt": manifest["importedAt"],
        "syncedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "files": [{"path": i["path"], "sha256": i["sha256"], "url": i.get("url")} for i in manifest["files"]],
    }
    with open(STATE, "w", encoding="utf-8") as f:
        json.dump(state, f, indent=1)
    print(
        "KB revision %s (%s, %d files, imported %s): %d added, %d updated, %d put back (changed in kb/), %d removed, %d unchanged."
        % (
            manifest["revision"],
            manifest["product"]["name"],
            manifest["fileCount"],
            manifest["importedAt"][:10],
            counts["added"],
            counts["updated"],
            counts["restored"],
            counts["removed"],
            counts["unchanged"],
        )
    )


if __name__ == "__main__":
    main()
`
}

/** A line that would end the PowerShell here-string early gets a leading space (none in what we write) */
const hereStringSafe = (text: string) => text.replace(/^'@/gm, " '@")

/** A file written by the setup script through a literal here-string (nothing inside is expanded) */
const writeFileLines = (text: string, fileName: string) => [
    "@'",
    hereStringSafe(text).replace(/\n$/, ''),
    `'@ | Set-Content -LiteralPath (Join-Path $work ${psQuote(fileName)}) -Encoding utf8`,
]

/**
 * The PowerShell that sets up (or refreshes) a client's working folder: writes CLAUDE.md and kb_sync.py, copies
 * the knowledge base from the hub into kb/ and opens the folder in VS Code. A kb/ copied from somewhere else
 * before (no kb/.hub_manifest.json) is moved aside, so kb/ holds the hub's copy only. Safe to run again.
 */
export function composeSetupScript(input: ClaudeCodeSetupInput): string {
    const work = workFolderOf(input.workRoot, input.clientSlug)
    return [
        `# ${oneLine(input.clientName)} (${oneLine(input.productName)}): set up the Claude Code working folder.`,
        '# Paste into PowerShell. Safe to run again: it refreshes CLAUDE.md, kb_sync.py and the knowledge base copy.',
        `$work = ${psQuote(work)}`,
        "if (-not $env:KH_API_KEY) { Write-Warning 'KH_API_KEY is not set: create a Claude Code key on My profile, run its setx lines, then open a new PowerShell window.' }",
        `if ($env:KH_API -ne ${psQuote(input.apiBase)}) { Write-Warning ${psQuote(`KH_API should be ${input.apiBase}: run the setx lines from My profile again.`)} }`,
        "New-Item -ItemType Directory -Force -Path $work, (Join-Path $work 'out'), (Join-Path $work 'sync'), (Join-Path $work 'spec') | Out-Null",
        '# A kb/ that did not come from the hub is moved aside: kb/ must be the hub copy only',
        "$kb = Join-Path $work 'kb'",
        'if ((Test-Path -LiteralPath $kb) -and -not (Test-Path -LiteralPath (Join-Path $kb \'.hub_manifest.json\'))) { $old = "$kb.local-$(Get-Date -Format yyyyMMdd-HHmm)"; Move-Item -LiteralPath $kb -Destination $old; Write-Host "Moved the old kb folder to $old (the knowledge base now comes from the hub)." }',
        ...writeFileLines(composeClaudeMd(input), 'CLAUDE.md'),
        ...writeFileLines(composeKbSyncScript(input), KB_SYNC_FILE),
        `if (Get-Command python -ErrorAction SilentlyContinue) { Push-Location -LiteralPath $work; python ${KB_SYNC_FILE}; Pop-Location } else { Write-Warning 'Python is not installed: install Python 3, then run this again (the knowledge base tools need it too).' }`,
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
            text: `Run python ${KB_SYNC_FILE}, then load ${input.clientName}'s context from the hub as CLAUDE.md says (${context}) and read it fully, then kb/README.md. Tell me the KB revision, which instructions you loaded (general and client, with versions), the latest build, the open decisions, and only the intake questions the instructions and decision log don't already answer.`,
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
            text: "Start the next build in the hub with summary \"<what this build is for>\". Then make the HTML mock-up of the report for each audience (pages, visuals per page, navigation), following the knowledge base's report design and branding standards in kb/ and the client's branding. Save it in out/<build tag>/docs/ and open it. Don't build the report yet.",
        },
        {
            id: 'build',
            title: 'Build, test and upload the slice',
            when: 'Once the mock-up is agreed. Nothing to decide until it is uploaded.',
            text: "Mock-up approved. Build slice <n>: <what>. Use the knowledge base generators in kb/ with this client's spec in spec/ and write their output to out/<build tag>/ (scripts/, and pbip/ zipped without .pbi/cache.abf and .pbi/localSettings.json); validate the PBIP. Then write the test script and expected results in tests/, a README with the run order, and BUILD_MANIFEST.md with the KB revision, provenance headers, SHA-256s, the decision IDs and anything built on placeholders. Upload everything in out/<build tag> to the build in the hub, and the spec files to its docs/. Tell me the run order, which kb/ files you used, what was uploaded and what is still untested.",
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
            text: `<C1, C2> agreed; <C3> later. Run python ${KB_SYNC_FILE} first and tell me if the KB revision changed since <build tag>. Then record the decisions, start the next build from <build tag>, make the changes with version comments and tagged lines, and upload it.`,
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
            text: 'Audit build <build tag> against the instructions and the knowledge base in kb/: PASS / FAIL per item with file and line.',
        },
        {
            id: 'resume',
            title: 'Pick up where you left off',
            when: 'In a new session, or after a break.',
            text: `Run python ${KB_SYNC_FILE}, load ${input.clientName}'s context from the hub again (${context}) and tell me where we are: the KB revision (and whether it changed since the latest build), the latest build and its status, what is uploaded, the open decisions, and what was planned next.`,
        },
    ]
}
