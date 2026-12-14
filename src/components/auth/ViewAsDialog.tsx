'use client'

import { useId, useState } from 'react'
import Segment from '@/components/ui/Segment'
import { FormItem } from '@/components/ui/Form'
import { toastError } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import ClientsPicker from '@/components/shared/ClientsPicker'
import { homePath } from '@/configs/app.config'
import { apiStartViewAs } from '@/services/misc'
import { roleDescription, roleLabel } from '@/@types/auth/Roles'
import { VIEW_AS_HOURS, VIEW_AS_ROLES, type ViewAsRole, type ViewingAs } from '@/@types/auth/ViewAs'
import { tryGetErrorMessage } from '@/utils/errors'

interface ViewAsDialogProps {
    /** The view already on, to change it */
    current?: ViewingAs
    onClose: () => void
}

/**
 * Administrators: pick a role (and, for a client account, its clients) and see the hub as they do. The server
 * keeps it to administrators and makes everything read-only until they stop.
 */
export default function ViewAsDialog({ current, onClose }: ViewAsDialogProps) {
    const id = useId()
    const [role, setRole] = useState<ViewAsRole>(current?.role ?? 'viewer')
    const [clientIds, setClientIds] = useState<string[]>(current?.clientIds ?? [])
    const [saving, setSaving] = useState(false)
    const ready = role !== 'viewer' || clientIds.length > 0

    const start = async () => {
        setSaving(true)
        try {
            await apiStartViewAs({ role, clientIds: role === 'viewer' ? clientIds : [] })
            // A full load: every page and cached list is read again as the chosen role
            window.location.assign(homePath)
        } catch (error) {
            toastError(tryGetErrorMessage(error), error)
            setSaving(false)
        }
    }

    return (
        <ConfirmDialog
            isOpen
            onClose={onClose}
            type="info"
            title="View as"
            confirmText={role === 'viewer' ? 'View as this client' : `View as ${roleLabel[role].toLowerCase()}`}
            onConfirm={() => void start()}
            confirmButtonProps={{ disabled: !ready, loading: saving }}
        >
            <p className="mb-4 text-sm text-gray-600 dark:text-gray-300">
                See the hub exactly as someone with this role sees it. Nothing can be changed while you view as someone;
                a banner at the top lets you stop. It ends by itself after {VIEW_AS_HOURS} hours or when you sign out.
            </p>
            <FormItem label="Role" className="mb-4">
                <Segment
                    value={role}
                    onChange={(value) =>
                        typeof value === 'string' &&
                        (VIEW_AS_ROLES as readonly string[]).includes(value) &&
                        setRole(value as ViewAsRole)
                    }
                    aria-label="Role"
                >
                    {VIEW_AS_ROLES.map((r) => (
                        <Segment.Item key={r} value={r} type="button">
                            {roleLabel[r]}
                        </Segment.Item>
                    ))}
                </Segment>
                <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{roleDescription[role]}</p>
            </FormItem>
            {role === 'viewer' && (
                <FormItem label="Client" htmlFor={`${id}-clients`} className="mb-2">
                    <ClientsPicker
                        inputId={`${id}-clients`}
                        value={clientIds}
                        onChange={setClientIds}
                        placeholder="Pick the client to view as"
                    />
                    <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                        A client account assigned to several clients sees all of theirs: pick more than one to check
                        that.
                    </p>
                </FormItem>
            )}
        </ConfirmDialog>
    )
}
