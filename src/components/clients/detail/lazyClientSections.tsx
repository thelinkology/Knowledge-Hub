'use client'

import dynamic from 'next/dynamic'
import Loading from '@/components/shared/Loading'
import type { ClientTab } from '@/configs/app.config'

/*
 * The client page's sections, each loaded on its own when it is first opened. The page itself then carries only
 * the header and the Overview: the text editor (instructions, decisions, edit form), the Gantt and the calendar
 * stay out of it until someone opens them. Hovering or focusing a section's tab starts the download early
 * (`preloadClientTab`), so a click rarely waits.
 */

const loaders = {
    tasks: () => import('@/components/clients/tabs/ClientTasksTab'),
    issues: () => import('@/components/clients/tabs/ClientIssuesTab'),
    time: () => import('@/components/clients/tabs/ClientTimeTab'),
    calendar: () => import('@/components/clients/tabs/ClientCalendarTab'),
    activity: () => import('@/components/clients/tabs/ClientActivityTab'),
    instructions: () => import('@/components/clients/tabs/ClientInstructionsTab'),
    decisions: () => import('@/components/clients/tabs/ClientDecisionsTab'),
    files: () => import('@/components/clients/tabs/ClientFilesTab'),
    intakes: () => import('@/components/clients/tabs/ClientIntakesTab'),
    brds: () => import('@/components/clients/tabs/ClientBrdsTab'),
    knowledge: () => import('@/components/clients/tabs/ClientKnowledgeTab'),
    library: () => import('@/components/clients/tabs/ClientLibraryTab'),
} satisfies Partial<Record<ClientTab, () => Promise<unknown>>>

const loadEditForm = () => import('./ClientEditForm')
const loadClaudeCode = () => import('@/components/clients/workspace/ClaudeCodeDialog')

const loading = () => <Loading loading message="Opening…" />

export const ClientTasksTab = dynamic(loaders.tasks, { loading })
export const ClientIssuesTab = dynamic(loaders.issues, { loading })
export const ClientTimeTab = dynamic(loaders.time, { loading })
export const ClientCalendarTab = dynamic(loaders.calendar, { loading })
export const ClientActivityTab = dynamic(loaders.activity, { loading })
export const ClientInstructionsTab = dynamic(loaders.instructions, { loading })
export const ClientDecisionsTab = dynamic(loaders.decisions, { loading })
export const ClientFilesTab = dynamic(loaders.files, { loading })
export const ClientIntakesTab = dynamic(loaders.intakes, { loading })
export const ClientBrdsTab = dynamic(loaders.brds, { loading })
export const ClientKnowledgeTab = dynamic(loaders.knowledge, { loading })
export const ClientLibraryTab = dynamic(loaders.library, { loading })
export const ClientEditForm = dynamic(loadEditForm, { loading })
/** A dialog: nothing is shown while its code loads */
export const ClaudeCodeDialog = dynamic(loadClaudeCode)

/** Starts loading a section's code (a hover or focus on its tab); the browser keeps it for the click */
export function preloadClientTab(tab: ClientTab) {
    if (tab in loaders) void loaders[tab as keyof typeof loaders]()
}

/** Starts loading the edit form or the Claude Code dialog (a hover on their buttons) */
export const preloadClientAction = (action: 'edit' | 'claudeCode') =>
    void (action === 'edit' ? loadEditForm() : loadClaudeCode())
