/*
 * The client decision log: codes (D-001) and the Markdown export (decision_log.md), as the Athena build
 * manifests link to it. Pure, shared by the browser (export) and the server.
 */

/** "D-001" */
export const decisionCode = (number: number) => `D-${String(number).padStart(3, '0')}`

export interface DecisionLogEntry {
    number: number
    title: string
    details: string
    decidedBy: string
    decidedOn: string | null
    source: string
    status: string
    buildTag: string | null
    version: number
}

/** A table cell: one line, pipes escaped */
const cell = (value: string) =>
    value
        .replace(/\r?\n+/g, ' ')
        .replace(/\|/g, '\\|')
        .trim() || '—'

/** decision_log.md: one table row per decision (in number order), then the details of those that have any */
export function composeDecisionLogMarkdown(clientName: string, entries: readonly DecisionLogEntry[], today: string) {
    const sorted = [...entries].sort((a, b) => a.number - b.number)
    const lines = [
        `# Decision log: ${clientName}`,
        '',
        `Exported ${today} from Knowledge Hub. Every change is versioned there; this file is a copy.`,
        '',
        '| ID | Decision | Status | Who | Date | Source | Build | Version |',
        '|---|---|---|---|---|---|---|---|',
        ...sorted.map(
            (e) =>
                `| ${decisionCode(e.number)} | ${cell(e.title)} | ${cell(e.status)} | ${cell(e.decidedBy)} | ${cell(e.decidedOn ?? '')} | ${cell(e.source)} | ${cell(e.buildTag ?? '')} | ${e.version} |`,
        ),
    ]
    const detailed = sorted.filter((e) => e.details.trim())
    if (detailed.length) {
        lines.push('', '## Details')
        for (const e of detailed) lines.push('', `### ${decisionCode(e.number)}: ${e.title}`, '', e.details.trim())
    }
    return `${lines.join('\n')}\n`
}
