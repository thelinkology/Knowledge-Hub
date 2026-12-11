import { OPEN_ISSUE_STATUSES, type IssueStatus } from '@/@types/issues/ClientIssue'

/** ISS-001 */
export const issueCode = (number: number) => `ISS-${String(number).padStart(3, '0')}`

/** Still being worked on (not resolved or closed) */
export const isIssueOpen = (status: IssueStatus) => OPEN_ISSUE_STATUSES.includes(status)

/** "YYYY-MM-DD" before `today` (YYYY-MM-DD) on something not done */
export const isOverdue = (dueOn: string | null, done: boolean, today: string) => !done && !!dueOn && dueOn < today
