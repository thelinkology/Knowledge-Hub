'use client'

import { useState } from 'react'
import { useSWRConfig } from 'swr'
import Button from '@/components/ui/Button'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import { RestoreIcon, SubmitIcon } from '@/configs/icons.config'
import { apiSubmitTimesheet, apiWithdrawTimesheet, isTimeKey, useSWRTimer } from '@/services/time'
import { hoursLabel, sumMinutes, weekRange } from '@/utils/timeTracking'
import { tryGetErrorMessage } from '@/utils/errors'
import type { TimeWeek } from '@/@types/time/TimeEntry'

/** Sends the signed-in person's week for approval, or takes it back while it waits; nothing once it is approved */
export default function SubmitTimesheet({ week }: { week: TimeWeek }) {
    const { mutate } = useSWRConfig()
    const timer = useSWRTimer()
    const [asking, setAsking] = useState(false)
    const [busy, setBusy] = useState(false)
    const minutes = sumMinutes(week.entries)
    const status = week.timesheet?.status

    const run = async (call: () => Promise<unknown>, done: string, failed: string) => {
        setBusy(true)
        try {
            await call()
            toastSuccess(done)
        } catch (error) {
            toastError(`${failed} ${tryGetErrorMessage(error)}`)
        } finally {
            // Also after a refusal: the week isn't what was on screen (an approver may have decided it meanwhile)
            await mutate(isTimeKey)
            setAsking(false)
            setBusy(false)
        }
    }

    if (status === 'approved') return null
    if (status === 'pending')
        return (
            <Button
                size="sm"
                icon={<RestoreIcon />}
                loading={busy}
                onClick={() =>
                    void run(
                        () => apiWithdrawTimesheet(week.start),
                        'Timesheet withdrawn. You can change your hours again.',
                        'The timesheet couldn’t be withdrawn.',
                    )
                }
            >
                Withdraw
            </Button>
        )
    return (
        <>
            <Button
                size="sm"
                variant="solid"
                icon={<SubmitIcon />}
                disabled={!minutes}
                title={minutes ? undefined : 'Add your hours first'}
                onClick={() => setAsking(true)}
            >
                {status === 'returned' ? 'Submit again' : 'Submit for approval'}
            </Button>
            <ConfirmDialog
                isOpen={asking}
                onClose={() => setAsking(false)}
                title={`Submit ${hoursLabel(minutes)} for approval?`}
                confirmText="Submit"
                loading={busy}
                onConfirm={() =>
                    void run(
                        () => apiSubmitTimesheet(week.start),
                        'Timesheet submitted for approval.',
                        'The timesheet couldn’t be submitted.',
                    )
                }
            >
                <p>
                    Your hours for {weekRange(week.start)} go to the approvers. They can’t change while they wait; you
                    can withdraw them until they’re approved.
                </p>
                {timer.data && (
                    <p className="mt-2">
                        Your timer is still running. If its time belongs to this week, stop it before you submit.
                    </p>
                )}
            </ConfirmDialog>
        </>
    )
}
