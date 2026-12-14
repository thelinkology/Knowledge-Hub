import type { ArticleSummary } from '@/@types/knowledge/Article'
import type { BrdSummary } from '@/@types/brds/Brd'
import type { ClientSummary } from '@/@types/clients/Client'
import type { EventKind } from '@/@types/calendar/ClientEvent'

/** An open task or issue (Home's work list: the person's, or the company's) */
export interface HomeWorkItem {
    kind: 'task' | 'issue'
    id: string
    /** T-012 / ISS-003 */
    code: string
    title: string
    clientId: string
    clientName: string
    /** As the team says it (In review, Waiting on client …) */
    statusLabel: string
    /** YYYY-MM-DD */
    dueOn: string | null
    /** The company's list only: who it's assigned to (empty: nobody) */
    assignees?: string[]
}

/** Home's figures and work list: the person's own, or the whole company's (the team only) */
export const HOME_SCOPES = ['me', 'company'] as const
export type HomeScope = (typeof HOME_SCOPES)[number]

/** Open tasks and issues (assigned to the person, or across the company): the first few to show, and the totals */
export interface HomeMyWork {
    items: HomeWorkItem[]
    openTasks: number
    openIssues: number
    /** Of those, due before today */
    overdue: number
}

/** One thing in Home's "Coming up": an event's occurrence, or a task's or issue's due date */
export interface HomeAgendaItem {
    /** Unique per occurrence */
    key: string
    kind: 'event' | 'task' | 'issue'
    id: string
    title: string
    /** T-012 / ISS-003; null for events */
    code: string | null
    clientId: string
    clientName: string
    /** YYYY-MM-DD */
    startsOn: string
    endsOn: string
    /** HH:mm, or null for all day (and for due dates) */
    startTime: string | null
    endTime: string | null
    eventKind: EventKind | null
}

/** A client account's issues (their clients'), by status */
export interface HomeIssueCounts {
    /** Every issue not resolved or closed */
    open: number
    waiting: number
    inProgress: number
    /** Resolved or closed in the last RESOLVED_WINDOW_DAYS days */
    resolvedRecently: number
}

/** The home page */
export interface HomeOverview {
    /** The server's today (YYYY-MM-DD), so "overdue" and "today" agree with the server */
    today: string
    counts: { articles: number; assets: number; clients: number; intakes: number; drafts: number }
    recentArticles: ArticleSummary[]
    recentClients: ClientSummary[]
    /** Editors only */
    recentBrds: BrdSummary[]
    /** The team (clients.read): tasks and issues assigned to the person; null for client accounts */
    myWork: HomeMyWork | null
    /** The team: every client's open tasks and issues (Home's "Company" view); null for client accounts */
    companyWork: HomeMyWork | null
    /** The team: the next COMING_UP_DAYS days across clients */
    comingUp: HomeAgendaItem[]
    /** Client accounts: their clients' issues by status; null for the team */
    issueCounts: HomeIssueCounts | null
}
