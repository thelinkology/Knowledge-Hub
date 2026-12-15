import Tag from '@/components/ui/Tag'
import { timesheetStatusLabel, type TimesheetStatus } from '@/@types/time/TimeEntry'

const TAG_CLASS: Record<TimesheetStatus, string> = {
    pending: 'bg-gold-subtle text-gold dark:bg-gold-subtle dark:text-gold',
    approved: 'bg-success-subtle text-success dark:bg-success-subtle dark:text-success',
    returned: 'bg-error-subtle text-error dark:bg-error-subtle dark:text-error',
}

/** Where a submitted timesheet stands */
export default function ApprovalTag({ status }: { status: TimesheetStatus }) {
    return (
        <Tag className={`border-transparent whitespace-nowrap ${TAG_CLASS[status]}`}>
            {timesheetStatusLabel[status]}
        </Tag>
    )
}
