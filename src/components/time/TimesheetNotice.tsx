import { CommentIcon, LockedIcon, SuccessIcon } from '@/configs/icons.config'
import classNames from '@/utils/classNames'
import type { Timesheet } from '@/@types/time/TimeEntry'

const LOOK = {
    pending: { icon: LockedIcon, className: 'bg-gold-subtle', iconClass: 'text-gold' },
    approved: { icon: SuccessIcon, className: 'bg-success-subtle', iconClass: 'text-success' },
    returned: { icon: CommentIcon, className: 'bg-error-subtle', iconClass: 'text-error' },
}

/** What a submitted week means for the person's hours, and what to do next */
export default function TimesheetNotice({ timesheet }: { timesheet: Timesheet }) {
    const { status, decidedByName, note } = timesheet
    const who = decidedByName ?? 'an approver'
    const { icon: Icon, className, iconClass } = LOOK[status]
    return (
        <div
            className={classNames(
                'mb-4 flex items-start gap-3 rounded-2xl px-4 py-3 text-sm text-gray-900 dark:text-gray-100',
                className,
            )}
        >
            <Icon aria-hidden className={classNames('mt-0.5 shrink-0 text-lg', iconClass)} />
            {status === 'pending' && (
                <p>
                    <b>Waiting for approval.</b> The hours can’t change meanwhile. To correct something, withdraw the
                    timesheet, make the change and submit it again.
                </p>
            )}
            {status === 'approved' && (
                <p>
                    <b>Approved by {who}.</b> These hours are final. If something is wrong, ask an approver to send the
                    week back to you.
                </p>
            )}
            {status === 'returned' && (
                <div className="min-w-0">
                    <p>
                        <b>Sent back by {who}.</b> Make the changes below, then submit it again.
                    </p>
                    <p className="mt-1 break-words whitespace-pre-line">“{note}”</p>
                </div>
            )}
        </div>
    )
}
