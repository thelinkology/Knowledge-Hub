'use client'

import { useId, useState } from 'react'
import Dialog from '@/components/ui/Dialog'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import ApprovalTag from './ApprovalTag'
import TimesheetSummary from './TimesheetSummary'
import { ApproveIcon } from '@/configs/icons.config'
import { useSWRTimesheet } from '@/services/time'
import { hoursLabel, weekRange } from '@/utils/timeTracking'
import { formatDateTime } from '@/utils/dates'
import { tryGetErrorMessage } from '@/utils/errors'
import { ReturnNoteSchema, type DecideTimesheetInput, type TeamTimesheet } from '@/@types/time/TimeEntry'

interface ReviewTimesheetDialogProps {
    timesheet: TeamTimesheet
    /** Approves it or sends it back; false = it didn't work, the dialog stays */
    onDecide: (timesheet: TeamTimesheet, input: DecideTimesheetInput) => Promise<boolean>
    onClose: () => void
}

/** Someone's submitted week in full, for an approver to approve or send back with a note */
export default function ReviewTimesheetDialog({ timesheet, onDecide, onClose }: ReviewTimesheetDialogProps) {
    const noteId = useId()
    const detail = useSWRTimesheet(timesheet.id)
    /** The note being written to send it back; null = not sending it back */
    const [note, setNote] = useState<string | null>(null)
    const [noteError, setNoteError] = useState<string | null>(null)
    const [busy, setBusy] = useState<'approve' | 'return' | null>(null)
    const { status, scopedMinutes, otherMinutes } = timesheet

    const decide = async (input: DecideTimesheetInput) => {
        setBusy(input.decision)
        const ok = await onDecide(timesheet, input)
        if (ok) onClose()
        else setBusy(null)
    }

    const sendBack = () => {
        if (note === null) return setNote('')
        const parsed = ReturnNoteSchema.safeParse(note)
        if (!parsed.success) return setNoteError(parsed.error.issues[0].message)
        void decide({ decision: 'return', note: parsed.data })
    }

    return (
        <Dialog isOpen onClose={onClose} onRequestClose={busy ? undefined : onClose} closable={!busy} width={960}>
            <div className="mb-4 pr-8">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <h4>{timesheet.personName}</h4>
                    <ApprovalTag status={status} />
                </div>
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                    {weekRange(timesheet.weekStart)} · {hoursLabel(scopedMinutes)} scoped
                    {otherMinutes > 0 && `, ${hoursLabel(otherMinutes)} not scoped`} · submitted{' '}
                    {formatDateTime(timesheet.submittedAt)}
                </p>
                {timesheet.decidedAt && (
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                        {status === 'approved' ? 'Approved' : 'Sent back'} by {timesheet.decidedByName},{' '}
                        {formatDateTime(timesheet.decidedAt)}
                        {timesheet.note && <span className="block break-words">“{timesheet.note}”</span>}
                    </p>
                )}
            </div>

            {detail.error && !detail.data ? (
                <ErrorState
                    title="Couldn’t load this timesheet"
                    message={tryGetErrorMessage(detail.error)}
                    onRetry={() => void detail.mutate()}
                />
            ) : !detail.data ? (
                <Loading loading message="Loading the hours…" />
            ) : (
                <div className="max-h-[55vh] overflow-y-auto">
                    <TimesheetSummary start={timesheet.weekStart} entries={detail.data.entries} />
                </div>
            )}

            {note !== null && (
                <div className="mt-4">
                    <label htmlFor={noteId} className="mb-1.5 block text-sm font-semibold">
                        What needs to change?
                    </label>
                    <Input
                        id={noteId}
                        textArea
                        rows={3}
                        maxLength={500}
                        autoFocus
                        value={note}
                        invalid={!!noteError}
                        aria-describedby={noteError ? `${noteId}-error` : undefined}
                        placeholder={`${timesheet.personName} sees this on their timesheet`}
                        onChange={(e) => {
                            setNote(e.target.value)
                            setNoteError(null)
                        }}
                    />
                    {noteError && (
                        <p id={`${noteId}-error`} role="alert" className="mt-1 text-sm text-error">
                            {noteError}
                        </p>
                    )}
                </div>
            )}

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button variant="plain" disabled={!!busy} onClick={note === null ? onClose : () => setNote(null)}>
                    {note === null ? 'Close' : 'Cancel'}
                </Button>
                {status !== 'returned' && (
                    <Button
                        variant={note === null ? 'default' : 'solid'}
                        loading={busy === 'return'}
                        disabled={busy === 'approve'}
                        onClick={sendBack}
                    >
                        {note === null ? 'Send back…' : 'Send back'}
                    </Button>
                )}
                {status === 'pending' && note === null && (
                    <Button
                        variant="solid"
                        icon={<ApproveIcon />}
                        loading={busy === 'approve'}
                        // Approve what has been seen
                        disabled={!detail.data || busy === 'return'}
                        onClick={() => void decide({ decision: 'approve' })}
                    >
                        Approve
                    </Button>
                )}
            </div>
        </Dialog>
    )
}
