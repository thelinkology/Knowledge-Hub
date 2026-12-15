'use client'

import { useId, useState } from 'react'
import Dialog from '@/components/ui/Dialog'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import Select from '@/components/ui/Select'
import { FormItem } from '@/components/ui/Form'
import { CheckIcon, LockedIcon, UploadIcon, WarningIcon } from '@/configs/icons.config'
import { uploadClientFile } from '@/services/clientFiles'
import {
    BUILD_FOLDERS,
    BUILD_FOLDER_LABEL,
    MAX_CLIENT_FILE_BYTES,
    PROJECT_FOLDERS,
    PROJECT_FOLDER_LABEL,
    fileNameOf,
    formatBytes,
    toSafeSegment,
} from '@/utils/clientFiles'
import { tryGetErrorMessage } from '@/utils/errors'
import type { ClientBuild } from '@/@types/clientFiles/ClientWorkspace'
import type { Option } from '@/@types/common'

/** Where the files go; `path` set = a new version of that file (one file, any name) */
export interface UploadTarget {
    buildId: string | null
    folder?: string
    path?: string
}

interface UploadFilesDialogProps {
    clientId: string
    builds: ClientBuild[]
    target: UploadTarget
    onClose: () => void
    /** After each kept file, to refresh the lists */
    onUploaded: () => void
}

type Result = {
    name: string
    state: 'waiting' | 'uploading' | 'done' | 'failed'
    message?: string
    warnings?: string[]
}

const PROJECT = 'project'

/**
 * Uploads files into the client's folder: project-level (docs/, sync/) or a build in progress (scripts/, pbip/,
 * docs/, tests/, or its top level). Each file is checked on the server (no secrets, no PBIP cache or local
 * settings, browser traces only in sync/); refused files say why. An existing path gets a new version.
 */
export default function UploadFilesDialog({ clientId, builds, target, onClose, onUploaded }: UploadFilesDialogProps) {
    const id = useId()
    const fixedPath = target.path
    const writableBuilds = builds.filter((b) => b.status === 'in_progress')
    const [destination, setDestination] = useState(target.buildId ?? PROJECT)
    const inBuild = destination !== PROJECT
    const folders: Option[] = [
        { value: '', label: inBuild ? 'Top level (BUILD_MANIFEST.md, README.md)' : 'Top level' },
        ...(inBuild
            ? BUILD_FOLDERS.map((f) => ({ value: f, label: BUILD_FOLDER_LABEL[f] }))
            : PROJECT_FOLDERS.map((f) => ({ value: f, label: PROJECT_FOLDER_LABEL[f] }))),
        // Opened from inside a subfolder (docs/call-notes): offer it while uploading to that build or project
        ...(target.folder && (target.buildId ?? PROJECT) === destination && target.folder.includes('/')
            ? [{ value: target.folder, label: `${target.folder}/` }]
            : []),
    ]
    const [folder, setFolder] = useState(target.folder ?? (inBuild ? 'scripts' : 'docs'))
    const [files, setFiles] = useState<File[]>([])
    const [note, setNote] = useState('')
    const [results, setResults] = useState<Result[]>([])
    const [busy, setBusy] = useState(false)

    const destinations: Option[] = [
        { value: PROJECT, label: 'Project files (outside any build)' },
        ...writableBuilds.map((b) => ({ value: b.id, label: `Build ${b.tag}${b.summary ? ` · ${b.summary}` : ''}` })),
    ]
    const pathFor = (file: File) =>
        fixedPath ?? (folder ? `${folder}/${toSafeSegment(file.name)}` : toSafeSegment(file.name))
    const tooBig = files.filter((f) => f.size > MAX_CLIENT_FILE_BYTES)
    const done = results.length > 0 && results.every((r) => r.state === 'done' || r.state === 'failed')

    const upload = async () => {
        setBusy(true)
        const queue = files.map<Result>((f) => ({ name: pathFor(f), state: 'waiting' }))
        setResults(queue)
        const update = (index: number, next: Partial<Result>) =>
            setResults((current) => current.map((r, i) => (i === index ? { ...r, ...next } : r)))
        for (const [index, file] of files.entries()) {
            update(index, { state: 'uploading' })
            try {
                const uploaded = await uploadClientFile(
                    clientId,
                    { buildId: inBuild ? destination : null, path: pathFor(file), note },
                    file,
                )
                update(index, { state: 'done', warnings: uploaded.warnings, name: uploaded.file.path })
                onUploaded()
            } catch (error) {
                update(index, { state: 'failed', message: tryGetErrorMessage(error) })
            }
        }
        setBusy(false)
    }

    return (
        <Dialog isOpen onClose={onClose} onRequestClose={busy ? undefined : onClose} closable={!busy} width={720}>
            <h5 className="mb-1">{fixedPath ? `New version of ${fileNameOf(fixedPath)}` : 'Upload files'}</h5>
            <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">
                Files are checked before they’re kept: no passwords, keys or connection strings with credentials (they
                belong in Key Vault), no PBIP <code>.pbi/cache.abf</code> or <code>localSettings.json</code>, and
                browser traces (HAR) only in <code>sync/</code>. Up to {formatBytes(MAX_CLIENT_FILE_BYTES)} a file.
            </p>

            {results.length === 0 ? (
                <>
                    {!fixedPath && (
                        <div className="grid gap-x-4 md:grid-cols-2">
                            <FormItem label="Destination" htmlFor={`${id}-destination`}>
                                <Select
                                    inputId={`${id}-destination`}
                                    options={destinations}
                                    value={destinations.find((o) => o.value === destination)}
                                    onChange={(option) => {
                                        if (!option) return
                                        setDestination(option.value)
                                        setFolder(option.value === PROJECT ? 'docs' : 'scripts')
                                    }}
                                    isSearchable={false}
                                />
                            </FormItem>
                            <FormItem label="Folder" htmlFor={`${id}-folder`}>
                                <Select
                                    inputId={`${id}-folder`}
                                    options={folders}
                                    value={folders.find((o) => o.value === folder) ?? folders[0]}
                                    onChange={(option) => option && setFolder(option.value)}
                                    isSearchable={false}
                                />
                            </FormItem>
                        </div>
                    )}
                    {!inBuild && folder === 'sync' && !fixedPath && (
                        <p className="mb-4 flex items-start gap-2 rounded-xl bg-warning-subtle p-3 text-sm text-warning">
                            <LockedIcon className="mt-0.5 shrink-0" aria-hidden />
                            Sync material (schema dumps, live definitions, the client’s PBIX, call transcripts, HAR
                            traces) is for editors and build agents only. Downloads are recorded in the audit log.
                        </p>
                    )}
                    <FormItem label={fixedPath ? 'File' : 'Files'} htmlFor={`${id}-files`}>
                        <input
                            id={`${id}-files`}
                            type="file"
                            multiple={!fixedPath}
                            onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
                            className="block w-full text-sm file:mr-3 file:rounded-xl file:border-0 file:bg-primary-subtle file:px-4 file:py-2 file:font-semibold file:text-primary"
                        />
                    </FormItem>
                    {files.length > 0 && (
                        <ul className="mb-4 space-y-1 text-sm">
                            {files.map((file) => (
                                <li key={file.name} className="flex justify-between gap-3">
                                    <code className="truncate">{pathFor(file)}</code>
                                    <span
                                        className={
                                            file.size > MAX_CLIENT_FILE_BYTES
                                                ? 'text-error'
                                                : 'text-gray-500 dark:text-gray-400'
                                        }
                                    >
                                        {formatBytes(file.size)}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                    <FormItem label="What changed (optional)" htmlFor={`${id}-note`}>
                        <Input
                            id={`${id}-note`}
                            maxLength={300}
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            placeholder="e.g. Change list C2, C4"
                        />
                    </FormItem>
                </>
            ) : (
                <ul className="space-y-3" aria-live="polite">
                    {results.map((result) => (
                        <li
                            key={result.name}
                            className="rounded-xl border border-gray-200 p-3 text-sm dark:border-gray-700"
                        >
                            <div className="flex items-center gap-2">
                                {result.state === 'done' ? (
                                    <CheckIcon className="text-success" aria-hidden />
                                ) : result.state === 'failed' ? (
                                    <WarningIcon className="text-error" aria-hidden />
                                ) : null}
                                <code className="truncate">{result.name}</code>
                                <span className="ml-auto text-gray-500 dark:text-gray-400">
                                    {
                                        {
                                            waiting: 'Waiting',
                                            uploading: 'Uploading and checking…',
                                            done: 'Kept',
                                            failed: 'Not kept',
                                        }[result.state]
                                    }
                                </span>
                            </div>
                            {result.message && <p className="mt-2 text-error">{result.message}</p>}
                            {result.warnings?.map((warning) => (
                                <p key={warning} className="mt-2 text-warning">
                                    {warning}
                                </p>
                            ))}
                        </li>
                    ))}
                </ul>
            )}

            <div className="mt-6 flex justify-end gap-2">
                {done ? (
                    <Button variant="solid" onClick={onClose}>
                        Done
                    </Button>
                ) : (
                    <>
                        <Button variant="plain" onClick={onClose} disabled={busy}>
                            Cancel
                        </Button>
                        <Button
                            variant="solid"
                            icon={<UploadIcon />}
                            loading={busy}
                            disabled={!files.length || tooBig.length > 0 || (inBuild && !writableBuilds.length)}
                            onClick={() => void upload()}
                        >
                            Upload {files.length > 1 ? `${files.length} files` : ''}
                        </Button>
                    </>
                )}
            </div>
        </Dialog>
    )
}
