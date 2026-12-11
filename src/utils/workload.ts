import { WORK_STAGES, type WorkItem, type WorkStage } from '@/@types/workload/Workload'
import type { TaskStatus } from '@/@types/tasks/ClientTask'
import type { IssueStatus } from '@/@types/issues/ClientIssue'

/** A task's column as a workload stage (the same four) */
export const taskStage = (status: TaskStatus): WorkStage => status

/** An issue's status as a workload stage: waiting on the client counts as "in review / waiting" */
export const issueStage = (status: IssueStatus): WorkStage =>
    status === 'open'
        ? 'todo'
        : status === 'in_progress'
          ? 'in_progress'
          : status === 'waiting_on_client'
            ? 'in_review'
            : 'done'

export interface PersonWorkload {
    /** null = nobody (the "Unassigned" card) */
    personId: string | null
    name: string
    notDone: number
    done: number
    /** 0–100, rounded down (so 99.6% isn't shown as done) */
    percentDone: number
    byStage: Record<WorkStage, WorkItem[]>
    /** Not done and past its due date */
    overdue: WorkItem[]
}

const emptyStages = (): Record<WorkStage, WorkItem[]> =>
    Object.fromEntries(WORK_STAGES.map((stage) => [stage, []])) as unknown as Record<WorkStage, WorkItem[]>

/** Overdue first, then by due date (none last), then code */
const byUrgency = (a: WorkItem, b: WorkItem) =>
    (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999') || a.code.localeCompare(b.code)

/**
 * One card per person (by name), with "Unassigned" first when anything is: an item assigned to several
 * people counts for each of them. People with nothing assigned keep an empty card.
 */
export function buildWorkload(
    items: readonly WorkItem[],
    people: readonly { id: string; name: string }[],
    today: string,
): PersonWorkload[] {
    const cards = new Map<string | null, PersonWorkload>()
    const card = (personId: string | null, name: string) => {
        let found = cards.get(personId)
        if (!found) {
            found = { personId, name, notDone: 0, done: 0, percentDone: 0, byStage: emptyStages(), overdue: [] }
            cards.set(personId, found)
        }
        return found
    }
    for (const person of [...people].sort((a, b) => a.name.localeCompare(b.name))) card(person.id, person.name)

    for (const item of items) {
        const owners = item.assigneeIds.length ? item.assigneeIds : [null]
        for (const owner of owners) {
            // Someone assigned who no longer works on clients still gets a card
            const target = card(owner, owner === null ? 'Unassigned' : (cards.get(owner)?.name ?? 'Former team member'))
            target.byStage[item.stage].push(item)
            if (item.stage === 'done') target.done++
            else {
                target.notDone++
                if (item.dueOn && item.dueOn < today) target.overdue.push(item)
            }
        }
    }

    const result = [...cards.values()]
    for (const c of result) {
        const total = c.done + c.notDone
        c.percentDone = total ? Math.floor((c.done / total) * 100) : 0
        for (const stage of WORK_STAGES) c.byStage[stage].sort(byUrgency)
        c.overdue.sort(byUrgency)
    }
    const unassigned = result.filter((c) => c.personId === null)
    return [...unassigned, ...result.filter((c) => c.personId !== null)]
}
