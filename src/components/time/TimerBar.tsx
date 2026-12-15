'use client'

import { useEffect, useId, useState } from 'react'
import Button from '@/components/ui/Button'
import Card from '@/components/ui/Card'
import Input from '@/components/ui/Input'
import Switcher from '@/components/ui/Switcher'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import TaskPicker from './TaskPicker'
import useTimeChanges from './useTimeChanges'
import { AddIcon, DeleteIcon, StartIcon, StopIcon } from '@/configs/icons.config'
import { apiDiscardTimer, apiSaveTimer, apiStopTimer, useSWRTimer } from '@/services/time'
import { formatElapsed, formatHours } from '@/utils/timeTracking'
import { tryGetErrorMessage } from '@/utils/errors'
import type { RunningTimer, TimerInput, TimeTask } from '@/@types/time/TimeEntry'

/** The running time, counting; each second renders only this */
export function Elapsed({ since }: { since: Date }) {
    const [now, setNow] = useState<number | null>(null)
    useEffect(() => {
        const tick = () => setNow(Date.now())
        tick()
        const timer = setInterval(tick, 1000)
        return () => clearInterval(timer)
    }, [since])
    // Nothing until the browser's clock is known: the server's would differ
    return <>{now === null ? '…' : formatElapsed((now - since.getTime()) / 1000)}</>
}

interface TimerBarProps {
    /** The person's own date: a stopped timer is logged on it */
    today: string
    onAddTime: () => void
}

/** The timer: what you are working on, the clock, and start or stop. Beside it, adding time by hand */
export default function TimerBar({ today, onAddTime }: TimerBarProps) {
    const timer = useSWRTimer()
    const running = timer.data ?? null
    return (
        <TimerForm
            // Starting, stopping or another tab's timer begins a fresh form
            key={running?.startedAt.getTime() ?? 'idle'}
            running={running}
            today={today}
            onTimer={(next) => void timer.mutate(next, { revalidate: false })}
            onLost={() => void timer.mutate()}
            onAddTime={onAddTime}
        />
    )
}

interface TimerFormProps extends TimerBarProps {
    running: RunningTimer | null
    onTimer: (timer: RunningTimer | null) => void
    /** The timer isn't what this shows any more (another tab): load it again */
    onLost: () => void
}

function TimerForm({ running, today, onTimer, onLost, onAddTime }: TimerFormProps) {
    const id = useId()
    const { placed } = useTimeChanges()
    const [task, setTask] = useState<TimeTask | null>(running?.task ?? null)
    const [note, setNote] = useState(running?.note ?? '')
    const [scoped, setScoped] = useState(running?.scoped ?? true)
    const [problem, setProblem] = useState<string | null>(null)
    const [busy, setBusy] = useState<'toggle' | 'discard' | null>(null)
    const [discarding, setDiscarding] = useState(false)

    /** Changes what the running timer is for, as it is changed here */
    const update = async (changes: Partial<TimerInput>) => {
        if (!running || !task) return
        const input = { taskId: task.id, note, scoped, ...changes }
        if (input.taskId === running.task.id && input.note === running.note && input.scoped === running.scoped) return
        try {
            onTimer(await apiSaveTimer(input, true))
        } catch (error) {
            toastError('The timer couldn’t be changed.', error)
            onLost()
        }
    }

    const start = async () => {
        if (!task) {
            setProblem('Pick the task you are working on first.')
            return
        }
        setBusy('toggle')
        try {
            onTimer(await apiSaveTimer({ taskId: task.id, note, scoped }, false))
        } catch (error) {
            toastError(`The timer couldn’t be started. ${tryGetErrorMessage(error)}`)
            onLost()
            setBusy(null)
        }
    }

    const stop = async () => {
        if (!running) return
        setBusy('toggle')
        try {
            // A description still being typed goes into the entry too
            if (note.trim() !== running.note) await apiSaveTimer({ taskId: running.task.id, note, scoped }, true)
            const entry = await apiStopTimer(today)
            placed(entry)
            toastSuccess(`${formatHours(entry.minutes)} logged on ${entry.task.code}.`)
            onTimer(null)
        } catch (error) {
            toastError(`The timer couldn’t be stopped. ${tryGetErrorMessage(error)}`)
            onLost()
            setBusy(null)
        }
    }

    const discard = async () => {
        setBusy('discard')
        try {
            await apiDiscardTimer()
            onTimer(null)
        } catch (error) {
            toastError('The timer couldn’t be discarded.', error)
            setBusy(null)
        }
    }

    return (
        <Card bodyClass="p-4">
            <div className="grid items-center gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto]">
                <Input
                    aria-label="What are you working on?"
                    placeholder="What are you working on?"
                    maxLength={500}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    onBlur={() => void update({ note: note.trim() })}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' && !running) void start()
                    }}
                />
                <TaskPicker
                    aria-label="Task"
                    value={task}
                    invalid={!!problem}
                    onChange={(next) => {
                        setTask(next)
                        setProblem(null)
                        void update({ taskId: next.id })
                    }}
                />
                <div className="flex items-center gap-2" title="Scoped hours come out of the client’s hours bucket">
                    <Switcher
                        id={`${id}-scoped`}
                        checked={scoped}
                        onChange={(checked) => {
                            setScoped(checked)
                            void update({ scoped: checked })
                        }}
                    />
                    <label htmlFor={`${id}-scoped`} className="text-sm font-semibold">
                        Scoped
                    </label>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <span
                        role="timer"
                        aria-label="Time running"
                        className="min-w-24 text-center text-xl font-bold text-gray-900 tabular-nums dark:text-gray-50"
                    >
                        {running ? <Elapsed since={running.startedAt} /> : '0:00:00'}
                    </span>
                    {running ? (
                        <>
                            <Button
                                variant="solid"
                                icon={<StopIcon />}
                                className="bg-error hover:bg-error"
                                loading={busy === 'toggle'}
                                disabled={busy === 'discard'}
                                onClick={() => void stop()}
                            >
                                Stop
                            </Button>
                            <Button
                                variant="plain"
                                icon={<DeleteIcon />}
                                aria-label="Discard the timer"
                                title="Discard the timer"
                                disabled={!!busy}
                                onClick={() => setDiscarding(true)}
                            />
                        </>
                    ) : (
                        <>
                            <Button
                                variant="solid"
                                icon={<StartIcon />}
                                loading={busy === 'toggle'}
                                onClick={() => void start()}
                            >
                                Start
                            </Button>
                            <Button icon={<AddIcon />} onClick={onAddTime}>
                                Add time
                            </Button>
                        </>
                    )}
                </div>
            </div>
            {problem && (
                <p role="alert" className="mt-2 text-sm text-error">
                    {problem}
                </p>
            )}
            <ConfirmDialog
                isOpen={discarding}
                onClose={() => setDiscarding(false)}
                type="danger"
                title="Discard the timer?"
                confirmText="Discard"
                cancelText="Keep running"
                loading={busy === 'discard'}
                onConfirm={() => void discard()}
            >
                It stops and its time isn’t logged.
            </ConfirmDialog>
        </Card>
    )
}
