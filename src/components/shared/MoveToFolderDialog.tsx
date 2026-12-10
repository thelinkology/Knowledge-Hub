'use client'

import { useId, useState } from 'react'
import Input from '@/components/ui/Input'
import Select from '@/components/ui/Select'
import { FormItem } from '@/components/ui/Form'
import { toastError } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import { folderName, normalizeFolder, type FolderCheck } from '@/utils/folders'
import type { Option } from '@/@types/common'

interface MoveToFolderDialogProps {
    /** What is moved: "Generator script", "docs/notes.md" */
    itemName: string
    currentFolder: string
    /** The folders it may go to (and that a new one can be made in) */
    folders: string[]
    /** The top level ('' ), when it's allowed: "Library (no folder)", "Top of the build" */
    rootLabel?: string
    /** Checks the chosen or new folder before sending it (the server checks again) */
    check?: (folder: string) => FolderCheck
    /** An example new folder name that the rules accept */
    newFolderExample?: string
    onMove: (folder: string) => Promise<void>
    onClose: () => void
}

const ROOT = '\u0000root'

/** Picks a folder for an item, or makes a new one inside the chosen folder */
export default function MoveToFolderDialog({
    itemName,
    currentFolder,
    folders,
    rootLabel,
    check = normalizeFolder,
    newFolderExample = 'Call notes',
    onMove,
    onClose,
}: MoveToFolderDialogProps) {
    const id = useId()
    const options: Option[] = [
        ...(rootLabel ? [{ value: ROOT, label: rootLabel }] : []),
        ...folders.map((folder) => ({
            value: folder,
            // Indented by depth, so the tree reads in a flat list
            label: `${' '.repeat(folder.split('/').length - 1)}${folderName(folder)}`,
        })),
    ]
    const initial = currentFolder && folders.includes(currentFolder) ? currentFolder : rootLabel ? ROOT : folders[0]
    const [parent, setParent] = useState<string>(initial ?? ROOT)
    const [newName, setNewName] = useState('')
    const [moving, setMoving] = useState(false)

    const base = parent === ROOT ? '' : parent
    const target = newName.trim() ? `${base ? `${base}/` : ''}${newName}` : base
    const result = check(target)
    const unchanged = result.ok && result.folder === currentFolder

    const move = async () => {
        if (!result.ok || unchanged) return
        setMoving(true)
        try {
            await onMove(result.folder)
            onClose()
        } catch (error) {
            toastError(`${itemName} couldn’t be moved.`, error)
            setMoving(false)
        }
    }

    return (
        <ConfirmDialog
            isOpen
            onClose={onClose}
            type="info"
            title={`Move ${itemName}`}
            confirmText="Move"
            onConfirm={() => void move()}
            confirmButtonProps={{ disabled: !result.ok || unchanged }}
            loading={moving}
            width={560}
        >
            <FormItem label="Move to" htmlFor={`${id}-folder`}>
                <Select
                    inputId={`${id}-folder`}
                    options={options}
                    value={options.find((o) => o.value === parent) ?? null}
                    onChange={(option) => option && setParent(option.value)}
                    placeholder="Choose a folder"
                />
            </FormItem>
            <FormItem
                label="New folder inside it (optional)"
                htmlFor={`${id}-new`}
                invalid={!result.ok}
                errorMessage={result.ok ? undefined : result.reason}
                className="mb-2"
            >
                <Input
                    id={`${id}-new`}
                    value={newName}
                    maxLength={120}
                    placeholder={`e.g. ${newFolderExample}`}
                    onChange={(e) => setNewName(e.target.value)}
                />
            </FormItem>
            <p className="text-xs text-gray-500 dark:text-gray-400">
                {result.ok
                    ? unchanged
                        ? 'It’s already there.'
                        : `It will be in: ${result.folder || rootLabel || 'the top level'}`
                    : ' '}
            </p>
        </ConfirmDialog>
    )
}
