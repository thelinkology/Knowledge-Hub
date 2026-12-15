import { CheckIcon, WarningIcon } from '@/configs/icons.config'
import { bucketState, hoursLabel, type BucketState } from '@/utils/timeTracking'
import classNames from '@/utils/classNames'
import type { ClientHours } from '@/@types/time/TimeEntry'

const BAR: Record<BucketState['state'], string> = {
    none: 'bg-gray-300',
    ok: 'bg-primary',
    low: 'bg-warning',
    over: 'bg-error',
}

/** "37.5 h left", "Running low: 8 h left", "Over by 5 h" */
export function bucketStateText({ remaining, state }: BucketState): string {
    if (state === 'none') return 'No hours bucket'
    if (state === 'over') return `Over by ${hoursLabel(-remaining)}`
    return state === 'low' ? `Running low: ${hoursLabel(remaining)} left` : `${hoursLabel(remaining)} left`
}

interface BucketMeterProps {
    hours: ClientHours
    size?: 'sm' | 'md'
}

/** How much of the client's bucket is used, all time: a bar, the hours, and in words what is left */
export default function BucketMeter({ hours, size = 'sm' }: BucketMeterProps) {
    const state = bucketState(hours)
    const percent = Math.round(state.used * 100)
    const text = bucketStateText(state)
    if (state.state === 'none')
        return (
            <p className="text-sm text-gray-500 dark:text-gray-400">
                {text} · {hoursLabel(hours.scopedMinutes)} scoped logged
            </p>
        )
    const alert = state.state !== 'ok'
    return (
        <div>
            <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                <span
                    className={classNames(
                        'inline-flex items-center gap-1 font-semibold',
                        state.state === 'over'
                            ? 'text-error'
                            : state.state === 'low'
                              ? 'text-warning'
                              : 'text-gray-900 dark:text-gray-100',
                    )}
                >
                    {alert ? (
                        <WarningIcon aria-hidden className="self-center" />
                    ) : (
                        <CheckIcon aria-hidden className="self-center text-success" />
                    )}
                    {text}
                </span>
                <span className="text-gray-500 tabular-nums dark:text-gray-400">
                    {hoursLabel(hours.scopedMinutes)} of {hoursLabel(hours.bucketMinutes)} · {percent}%
                </span>
            </div>
            <div
                role="meter"
                aria-label={`Hours bucket of ${hours.clientName}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.min(percent, 100)}
                aria-valuetext={`${percent}% used. ${text}`}
                className={classNames(
                    'overflow-hidden rounded-full bg-gray-100 dark:bg-gray-700',
                    size === 'md' ? 'h-3' : 'h-2',
                )}
            >
                <div
                    className={classNames('h-full rounded-full', BAR[state.state])}
                    style={{ width: `${Math.min(state.used, 1) * 100}%` }}
                />
            </div>
        </div>
    )
}
