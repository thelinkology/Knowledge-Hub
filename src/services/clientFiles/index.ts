import useSWR, { type SWRConfiguration } from 'swr'
import api, { ApiError } from '@/services/api'
import { tryParseDate } from '@/utils/parse'
import type {
    ClientBuild,
    ClientFile,
    ClientFilePreview,
    ClientFileVersion,
    ClientWorkspaceFiles,
    CreateBuildInput,
    PreparedClientFile,
    UpdateBuildInput,
    UploadedClientFile,
} from '@/@types/clientFiles/ClientWorkspace'

// ── Date revivers (JSON has strings) ──

const ensureBuild = (b: ClientBuild): ClientBuild => ({
    ...b,
    createdAt: tryParseDate(b.createdAt) as Date,
    updatedAt: tryParseDate(b.updatedAt) as Date,
})

const ensureFile = (f: ClientFile): ClientFile => ({
    ...f,
    updatedAt: tryParseDate(f.updatedAt) as Date,
    deletedAt: tryParseDate(f.deletedAt),
})

const ensureVersion = (v: ClientFileVersion): ClientFileVersion => ({
    ...v,
    createdAt: tryParseDate(v.createdAt) as Date,
})

const base = (clientId: string) => `/clients/${clientId}`

// ── Builds and files ──

export const getClientFilesUrl = (clientId: string) => `${base(clientId)}/files`

/** The client's builds and files (page-local: the Builds & files tab reads it directly) */
export const useSWRClientFiles = (clientId: string, config?: SWRConfiguration<ClientWorkspaceFiles>) =>
    useSWR(
        getClientFilesUrl(clientId),
        async () => {
            const data = await api.fetchJson<ClientWorkspaceFiles>({ method: 'get', url: getClientFilesUrl(clientId) })
            return { builds: data.builds.map(ensureBuild), files: data.files.map(ensureFile) }
        },
        config,
    )

export const apiCreateBuild = async (clientId: string, input: CreateBuildInput) =>
    ensureBuild(await api.fetchJson<ClientBuild>({ method: 'post', url: `${base(clientId)}/builds`, data: input }))

export const apiUpdateBuild = async (clientId: string, buildId: string, input: UpdateBuildInput) =>
    ensureBuild(
        await api.fetchJson<ClientBuild>({ method: 'put', url: `${base(clientId)}/builds/${buildId}`, data: input }),
    )

export const apiDeleteBuild = (clientId: string, buildId: string) =>
    api.fetchJson<void>({ method: 'delete', url: `${base(clientId)}/builds/${buildId}` })

/**
 * Uploads one file to the client's folder: the server checks where it goes and hands out a one-time URL, the
 * bytes go straight to storage, then the server checks them (secrets, PBIP cache, HAR) and keeps them as the
 * file's next version. The only other place the browser sends data is the signed URL the server just issued.
 */
export async function uploadClientFile(
    clientId: string,
    target: { buildId: string | null; path: string; note?: string },
    file: File,
): Promise<UploadedClientFile> {
    const prepared = await api.fetchJson<PreparedClientFile>({
        method: 'post',
        url: `${getClientFilesUrl(clientId)}/prepare`,
        data: { buildId: target.buildId, path: target.path, sizeBytes: file.size },
    })
    const response = await fetch(prepared.uploadUrl, {
        method: 'PUT',
        headers: { 'content-type': 'application/octet-stream', 'x-upsert': 'false' },
        body: file,
    })
    if (!response.ok) {
        throw new ApiError(
            'The file didn’t upload. Check your connection and try again.',
            response.status,
            'UPLOAD_FAILED',
            null,
        )
    }
    const uploaded = await api.fetchJson<UploadedClientFile>({
        method: 'post',
        url: getClientFilesUrl(clientId),
        data: {
            buildId: target.buildId,
            path: prepared.path,
            storagePath: prepared.storagePath,
            note: target.note ?? '',
        },
        // The server reads the bytes back and checks them
        timeout: 120_000,
    })
    return { ...uploaded, file: ensureFile(uploaded.file) }
}

const fileUrl = (clientId: string, fileId: string) => `${getClientFilesUrl(clientId)}/${fileId}`

/** A plain link (the route redirects to a short-lived download URL) */
export const getClientFileDownloadHref = (clientId: string, fileId: string, version?: number) =>
    `/api${fileUrl(clientId, fileId)}/download${version ? `?version=${version}` : ''}`

export const apiDeleteClientFile = (clientId: string, fileId: string, permanent = false) =>
    api.fetchJson<void>({ method: 'delete', url: `${fileUrl(clientId, fileId)}${permanent ? '?permanent=1' : ''}` })

export const apiUndeleteClientFile = async (clientId: string, fileId: string) =>
    ensureFile(await api.fetchJson<ClientFile>({ method: 'post', url: `${fileUrl(clientId, fileId)}/undelete` }))

/** Moves the file to another folder of its build or the project ('' = top level) */
export const apiMoveClientFile = async (clientId: string, fileId: string, folder: string) =>
    ensureFile(
        await api.fetchJson<ClientFile>({ method: 'post', url: `${fileUrl(clientId, fileId)}/move`, data: { folder } }),
    )

export const useSWRClientFileVersions = (clientId: string, fileId: string | null) =>
    useSWR(fileId ? `${fileUrl(clientId, fileId)}/versions` : null, async () =>
        (
            await api.fetchJson<ClientFileVersion[]>({ method: 'get', url: `${fileUrl(clientId, fileId!)}/versions` })
        ).map(ensureVersion),
    )

/** The current version's text for the preview dialog (fetched only while it is open) */
export const useSWRClientFilePreview = (clientId: string, fileId: string | null) =>
    useSWR(fileId ? `${fileUrl(clientId, fileId)}/preview` : null, () =>
        api.fetchJson<ClientFilePreview>({ method: 'get', url: `${fileUrl(clientId, fileId!)}/preview` }),
    )

export const apiRestoreClientFileVersion = async (clientId: string, fileId: string, versionId: string) =>
    ensureFile(
        await api.fetchJson<ClientFile>({ method: 'post', url: `${fileUrl(clientId, fileId)}/versions/${versionId}` }),
    )
