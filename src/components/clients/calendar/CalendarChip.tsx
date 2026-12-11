import { CheckIcon, IssueIcon } from '@/configs/icons.config'
import navigationIcon from '@/configs/icons.config'
import { eventKindAccentClass, eventKindChipClass, eventKindLabel } from '@/@types/calendar/ClientEvent'
import { shortTime } from '@/utils/calendar'
import classNames from '@/utils/classNames'
import dayjs from 'dayjs'
import type { CalendarOccurrence } from './calendarItems'

interface CalendarChipProps {
    occurrence: CalendarOccurrence
    onOpen: (occurrence: CalendarOccurrence) => void
    /** The bar continues from the previous / into the next week (its ends are squared off) */
    continuesBefore?: boolean
    continuesAfter?: boolean
    /** A block in the week or day time grid: the time on its own line */
    block?: boolean
    className?: string
    style?: React.CSSProperties
}

/** What a screen reader hears for an occurrence */
export function describeOccurrence({ item, startsOn, endsOn }: CalendarOccurrence) {
    const when =
        startsOn === endsOn
            ? dayjs(startsOn).format('dddd D MMMM')
            : `${dayjs(startsOn).format('D MMMM')} to ${dayjs(endsOn).format('D MMMM')}`
    if (item.source.kind === 'due') {
        const { due } = item.source
        return `${due.kind === 'task' ? 'Task' : 'Issue'} ${due.code} due ${when}: ${due.title}${due.done ? ' (done)' : ''}`
    }
    const time = item.startTime && item.endTime ? `, ${item.startTime} to ${item.endTime}` : ', all day'
    return `${eventKindLabel[item.source.event.kind]}: ${item.title}, ${when}${time}`
}

/** An event (or a due date) on the calendar; opening it edits the event or goes to the task or issue */
export default function CalendarChip({
    occurrence,
    onOpen,
    continuesBefore,
    continuesAfter,
    block,
    className,
    style,
}: CalendarChipProps) {
    const { item } = occurrence
    const due = item.source.kind === 'due' ? item.source.due : null
    const kind = item.source.kind === 'event' ? item.source.event.kind : null
    return (
        <button
            type="button"
            onClick={(e) => {
                e.stopPropagation()
                onOpen(occurrence)
            }}
            aria-label={describeOccurrence(occurrence)}
            title={describeOccurrence(occurrence)}
            style={style}
            className={classNames(
                'pointer-events-auto flex min-w-0 overflow-hidden text-left text-xs transition hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary dark:hover:brightness-125',
                block
                    ? 'flex-col items-stretch gap-0.5 rounded-lg border-l-4 px-2 py-1'
                    : 'items-center gap-1 px-2 py-1',
                !block && (continuesBefore ? 'rounded-l-none' : 'rounded-l-lg'),
                !block && (continuesAfter ? 'rounded-r-none' : 'rounded-r-lg'),
                kind
                    ? [eventKindChipClass[kind], block && eventKindAccentClass[kind]]
                    : 'border border-dashed border-gray-300 bg-white text-gray-700 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-200',
                due?.done && 'opacity-60',
                className,
            )}
        >
            {due && (
                <span aria-hidden className="shrink-0 text-sm text-gray-500">
                    {due.done ? <CheckIcon /> : due.kind === 'issue' ? <IssueIcon /> : navigationIcon.tasks}
                </span>
            )}
            {item.startTime && !block && <span className="shrink-0">{shortTime(item.startTime)}</span>}
            {block && item.startTime && item.endTime && (
                <span className="truncate opacity-80">
                    {shortTime(item.startTime)} – {shortTime(item.endTime)}
                </span>
            )}
            <span className={classNames('truncate font-semibold', due?.done && 'line-through')}>{item.title}</span>
        </button>
    )
}
