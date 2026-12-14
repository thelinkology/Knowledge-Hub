'use client'

import { useState } from 'react'
import Button from '@/components/ui/Button'
import { toastError } from '@/components/ui/toast/toast'
import ViewAsDialog from './ViewAsDialog'
import { ViewIcon } from '@/configs/icons.config'
import { homePath } from '@/configs/app.config'
import { apiStopViewAs } from '@/services/misc'
import { roleLabel } from '@/@types/auth/Roles'
import useSession from '@/utils/hooks/useSession'
import { tryGetErrorMessage } from '@/utils/errors'

/** While an administrator views the hub as someone else: who, as which role, and the way back */
export default function ViewAsBanner() {
    const { user } = useSession()
    const [changing, setChanging] = useState(false)
    const [stopping, setStopping] = useState(false)
    const viewingAs = user?.viewingAs
    if (!user || !viewingAs) return null

    const stop = async () => {
        setStopping(true)
        try {
            await apiStopViewAs()
            window.location.assign(homePath)
        } catch (error) {
            toastError(tryGetErrorMessage(error), error)
            setStopping(false)
        }
    }

    return (
        <div
            role="status"
            className="no-print border-b border-warning/40 bg-warning-subtle px-4 py-2 text-sm text-gray-900 dark:text-gray-100"
        >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <ViewIcon aria-hidden className="shrink-0 text-lg text-warning" />
                <p className="min-w-0 flex-1">
                    <span className="font-semibold">
                        Viewing as {roleLabel[viewingAs.role]}
                        {viewingAs.clientNames.length > 0 && ` · ${viewingAs.clientNames.join(', ')}`}
                    </span>
                    <span className="text-gray-700 dark:text-gray-300">
                        {' '}
                        — signed in as {user.name} (Administrator). Read-only: nothing can be changed until you stop.
                    </span>
                </p>
                <div className="flex shrink-0 gap-2">
                    <Button size="xs" onClick={() => setChanging(true)}>
                        Change
                    </Button>
                    <Button size="xs" variant="solid" loading={stopping} onClick={() => void stop()}>
                        Stop viewing as
                    </Button>
                </div>
            </div>
            {changing && <ViewAsDialog current={viewingAs} onClose={() => setChanging(false)} />}
        </div>
    )
}
