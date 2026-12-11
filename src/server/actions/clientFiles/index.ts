import 'server-only'
import { createHash, randomUUID } from 'node:crypto'
import { inflateRawSync } from 'node:zlib'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { check, toAppError, unwrap, unwrapMaybe } from '@/server/data/supabase/errors'
import {
    createClientFileUploadUrl,
    downloadClientFile,
    getClientFileDownloadUrl,
    removeClientFiles,
} from '@/server/data/supabase/storage'
import { recordAudit } from '@/server/actions/audit'
import { recordActivity } from '@/server/actions/activity'
import { findClient } from '@/server/actions/clients'
import { knownProductIds } from '@/server/actions/products'
import { ConflictError, DataError, NotFoundError } from '@/@types/errors'
import {
    checkFileFolder,
    checkFileLocation,
    clientFileStoragePath,
    fileNameOf,
    filePreviewKind,
    inspectUpload,
    isSyncPath,
    MAX_CLIENT_FILE_BYTES,
    nextBuildTag,
    normalizeFilePath,
} from '@/utils/clientFiles'
import type { SessionUser } from '@/@types/auth/SessionUser'
import type {
    BuildStatus,
    ClientBuild,
    ClientFile,
    ClientFilePreview,
    ClientFileVersion,
    ClientWorkspaceFiles,
    ConfirmClientFileInput,
    ContentKind,
    CreateBuildInput,
    MoveClientFileInput,
    PrepareClientFileInput,
    PreparedClientFile,
    UpdateBuildInput,
    UploadedClientFile,
} from '@/@types/clientFiles/ClientWorkspace'

/*
 * Each client's own folder (bucket 'client-files'): numbered builds and project-level files, every file
 * versioned. Uploads go straight to storage through a one-time URL (Vercel's body limit), then the server
 * reads the bytes back and checks them (utils/clientFiles.inspectUpload: no secrets, no PBIP cache or local
 * settings, browser traces only in sync/) before keeping them. Callers have checked `clients.read` (reads) or
 * `clients.manage` (writes); the routes do.
 */

// ── Mapping ───────────────────────────────────────────────────────────────────────────────────────

const BUILD_SELECT = 'id, tag, product_id, summary, status, created_at, updated_at, creator:profiles(display_name)'

interface BuildRow {
    id: string
    tag: string
    product_id: string | null
    summary: string
    status: BuildStatus
    created_at: string
    updated_at: string
    creator: { display_name: string } | null
}

const mapBuild = (row: BuildRow): ClientBuild => ({
    id: row.id,
    tag: row.tag,
    productId: row.product_id,
    summary: row.summary,
    status: row.status,
    createdByName: row.creator?.display_name ?? null,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
})

const VERSION_FIELDS =
    'id, version, storage_path, size_bytes, sha256, content_kind, note, warnings, restored_from, created_at, uploader:profiles(display_name)'

interface VersionRow {
    id: string
    version: number
    storage_path: string
    size_bytes: number
    sha256: string
    content_kind: string
    note: string
    warnings: string[]
    restored_from: number | null
    created_at: string
    uploader: { display_name: string } | null
}

const mapVersion = (row: VersionRow): ClientFileVersion => ({
    id: row.id,
    version: row.version,
    sizeBytes: Number(row.size_bytes),
    sha256: row.sha256,
    contentKind: row.content_kind as ContentKind,
    note: row.note,
    warnings: row.warnings,
    restoredFrom: row.restored_from,
    uploadedByName: row.uploader?.display_name ?? null,
    createdAt: new Date(row.created_at),
})

const FILE_SELECT = `id, build_id, path, is_sync, current_version, deleted_at, updated_at, current:client_file_versions!client_files_current_version_id_fkey(${VERSION_FIELDS})`

interface FileRow {
    id: string
    build_id: string | null
    path: string
    is_sync: boolean | null
    current_version: number
    deleted_at: string | null
    updated_at: string
    current: VersionRow | null
}

const mapFile = (row: FileRow): ClientFile => ({
    id: row.id,
    buildId: row.build_id,
    path: row.path,
    isSync: !!row.is_sync,
    currentVersion: row.current_version,
    sizeBytes: Number(row.current?.size_bytes ?? 0),
    sha256: row.current?.sha256 ?? '',
    contentKind: (row.current?.content_kind ?? 'binary') as ContentKind,
    warnings: row.current?.warnings ?? [],
    updatedAt: new Date(row.current?.created_at ?? row.updated_at),
    updatedByName: row.current?.uploader?.display_name ?? null,
    deletedAt: row.deleted_at ? new Date(row.deleted_at) : null,
})

// ── Lookups ───────────────────────────────────────────────────────────────────────────────────────

async function assertClient(clientId: string) {
    const client = await findClient(clientId)
    if (!client) throw new NotFoundError('That client doesn’t exist.', 'CLIENT_NOT_FOUND')
    return client
}

async function loadBuild(clientId: string, buildId: string) {
    const row = unwrapMaybe(
        await supabaseAdmin()
            .from('client_builds')
            .select(BUILD_SELECT)
            .eq('id', buildId)
            .eq('client_id', clientId)
            .maybeSingle(),
        'load the build',
    )
    if (!row) throw new NotFoundError('That build doesn’t exist.', 'BUILD_NOT_FOUND')
    return mapBuild(row as unknown as BuildRow)
}

const frozen = () =>
    new ConflictError(
        'That build is delivered (or superseded), so its files can’t change. Start the next build for changes.',
        'BUILD_FROZEN',
    )

async function loadFile(clientId: string, fileId: string): Promise<ClientFile> {
    const row = unwrapMaybe(
        await supabaseAdmin()
            .from('client_files')
            .select(FILE_SELECT)
            .eq('id', fileId)
            .eq('client_id', clientId)
            .maybeSingle(),
        'load the file',
    )
    if (!row) throw new NotFoundError('That file doesn’t exist.', 'FILE_NOT_FOUND')
    return mapFile(row as unknown as FileRow)
}

/** The file's build (null at project level), refusing changes to a frozen build */
async function assertFileWritable(clientId: string, file: ClientFile) {
    if (!file.buildId) return null
    const build = await loadBuild(clientId, file.buildId)
    if (build.status !== 'in_progress') throw frozen()
    return build
}

// ── Builds and files ──────────────────────────────────────────────────────────────────────────────

/** Every build (newest first) and every file, deleted ones included (they show greyed out) */
export async function getClientWorkspaceFiles(clientId: string): Promise<ClientWorkspaceFiles> {
    await assertClient(clientId)
    const db = supabaseAdmin()
    const [builds, files] = await Promise.all([
        db.from('client_builds').select(BUILD_SELECT).eq('client_id', clientId).order('tag', { ascending: false }),
        db.from('client_files').select(FILE_SELECT).eq('client_id', clientId).order('path').limit(5000),
    ])
    return {
        builds: unwrap(builds, 'load the builds').map((row) => mapBuild(row as unknown as BuildRow)),
        files: unwrap(files, 'load the files').map((row) => mapFile(row as unknown as FileRow)),
    }
}

export async function createBuild(user: SessionUser, clientId: string, input: CreateBuildInput): Promise<ClientBuild> {
    await assertClient(clientId)
    if (input.productId && !(await knownProductIds([input.productId])).length) {
        throw new DataError('That product doesn’t exist.', 'PRODUCT_NOT_FOUND')
    }
    const existing = unwrap(
        await supabaseAdmin().from('client_builds').select('tag').eq('client_id', clientId),
        'load the builds',
    ).map((b) => b.tag)
    const tag = input.tag || nextBuildTag(existing)
    if (existing.includes(tag)) throw new ConflictError(`There’s already a build ${tag}.`, 'BUILD_EXISTS')
    const inserted = unwrap(
        await supabaseAdmin()
            .from('client_builds')
            .insert({
                client_id: clientId,
                tag,
                product_id: input.productId,
                summary: input.summary,
                created_by: user.id,
            })
            .select('id')
            .single(),
        'create the build',
    )
    await recordAudit(user, 'client_build.created', 'client', clientId, { tag })
    await recordActivity(user, {
        clientId,
        area: 'build',
        action: 'started',
        subjectId: inserted.id,
        subjectLabel: tag,
        details: { title: input.summary },
    })
    return loadBuild(clientId, inserted.id)
}

export async function updateBuild(
    user: SessionUser,
    clientId: string,
    buildId: string,
    input: UpdateBuildInput,
): Promise<ClientBuild> {
    const build = await loadBuild(clientId, buildId)
    check(
        await supabaseAdmin()
            .from('client_builds')
            .update({ summary: input.summary, status: input.status })
            .eq('id', buildId),
        'save the build',
    )
    if (build.status !== input.status) {
        await recordAudit(user, 'client_build.status', 'client', clientId, {
            tag: build.tag,
            from: build.status,
            to: input.status,
        })
        await recordActivity(user, {
            clientId,
            area: 'build',
            action: input.status === 'delivered' ? 'delivered' : 'status_changed',
            subjectId: buildId,
            subjectLabel: build.tag,
            details: { from: build.status, to: input.status },
        })
    }
    return loadBuild(clientId, buildId)
}

/** Deletes a build that is still in progress, with its files and every version's bytes */
export async function deleteBuild(user: SessionUser, clientId: string, buildId: string) {
    const build = await loadBuild(clientId, buildId)
    if (build.status !== 'in_progress') {
        throw new ConflictError('Only builds in progress can be deleted. Mark it superseded instead.', 'BUILD_FROZEN')
    }
    const files = unwrap(
        await supabaseAdmin().from('client_files').select('id').eq('build_id', buildId),
        'load the build’s files',
    )
    const paths = await storagePathsOf(files.map((f) => f.id))
    check(await supabaseAdmin().from('client_builds').delete().eq('id', buildId), 'delete the build')
    await removeClientFiles(paths)
    await recordAudit(user, 'client_build.deleted', 'client', clientId, { tag: build.tag, files: files.length })
}

async function storagePathsOf(fileIds: string[]) {
    if (!fileIds.length) return []
    const rows = unwrap(
        await supabaseAdmin().from('client_file_versions').select('storage_path').in('file_id', fileIds),
        'load the file versions',
    )
    return [...new Set(rows.map((r) => r.storage_path))]
}

/** Where an upload may go: the path, the build (null at project level) and whether it is sync material */
async function resolveTarget(clientId: string, buildId: string | null, rawPath: string) {
    const normalized = normalizeFilePath(rawPath)
    if (!normalized.ok) throw new DataError(normalized.reason, 'INVALID_PATH')
    const location = checkFileLocation(!!buildId, normalized.path)
    if (!location.ok) throw new DataError(location.reason, 'INVALID_PATH')
    const build = buildId ? await loadBuild(clientId, buildId) : null
    if (build && build.status !== 'in_progress') throw frozen()
    return { path: normalized.path, build, inSync: isSyncPath(!!buildId, normalized.path) }
}

/** Step 1: checks where the file goes, returns a one-time upload URL for a path the server chooses */
export async function prepareClientFileUpload(
    clientId: string,
    input: PrepareClientFileInput,
): Promise<PreparedClientFile> {
    await assertClient(clientId)
    const { path, build } = await resolveTarget(clientId, input.buildId, input.path)
    const storagePath = clientFileStoragePath(clientId, build?.tag ?? null, path, randomUUID())
    return { path, storagePath, uploadUrl: await createClientFileUploadUrl(storagePath) }
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'

/**
 * Step 2: reads the stored bytes back, checks them and keeps them as the file's next version. A refused
 * upload is removed from storage, and the reasons say what to fix.
 */
export async function confirmClientFileUpload(
    user: SessionUser,
    clientId: string,
    input: ConfirmClientFileInput,
): Promise<UploadedClientFile> {
    await assertClient(clientId)
    const { path, build, inSync } = await resolveTarget(clientId, input.buildId, input.path)

    // Only a path this server issued for exactly this file (fresh object id, same folder and name)
    const issued = clientFileStoragePath(clientId, build?.tag ?? null, path, '\0')
    const [prefix, suffix] = issued.split('\0')
    const objectId =
        input.storagePath.startsWith(prefix) && input.storagePath.endsWith(suffix)
            ? input.storagePath.slice(prefix.length, input.storagePath.length - suffix.length)
            : ''
    if (!new RegExp(`^${UUID}$`).test(objectId)) throw new DataError('That upload isn’t for this file.', 'INVALID_FILE')
    const reused = unwrapMaybe(
        await supabaseAdmin()
            .from('client_file_versions')
            .select('id')
            .eq('storage_path', input.storagePath)
            .limit(1)
            .maybeSingle(),
        'check the upload',
    )
    if (reused) throw new ConflictError('That upload was already saved.', 'UPLOAD_SAVED')

    const bytes = await downloadClientFile(input.storagePath)
    if (!bytes) throw new DataError('The upload didn’t arrive. Please try again.', 'UPLOAD_MISSING')
    const reject = async (reason: string) => {
        await removeClientFiles([input.storagePath])
        return new DataError(reason, 'FILE_REFUSED')
    }
    if (!bytes.length) throw await reject('That file is empty.')
    if (bytes.length > MAX_CLIENT_FILE_BYTES) throw await reject('That file is too big. The limit is 50 MB.')

    const inspection = inspectUpload(path, bytes, { inSync, inflate: (data) => new Uint8Array(inflateRawSync(data)) })
    if (!inspection.ok) throw await reject(`${fileNameOf(path)} wasn’t kept. ${inspection.reasons.join(' ')}`)

    const { data, error } = await supabaseAdmin().rpc('add_client_file_version', {
        p_client_id: clientId,
        // null, not undefined: an undefined argument is left out of the call and the function isn't found
        p_build_id: (build?.id ?? null) as string,
        p_path: path,
        p_storage_path: input.storagePath,
        p_size_bytes: bytes.length,
        p_sha256: createHash('sha256').update(bytes).digest('hex'),
        p_content_kind: inspection.contentKind,
        p_note: input.note,
        p_warnings: inspection.warnings,
        p_restored_from: null as unknown as number,
        p_uploaded_by: user.id,
    })
    if (error) {
        await removeClientFiles([input.storagePath])
        throw toAppError(error, 'save the file')
    }
    const saved = data as { fileId: string; version: number }
    await recordAudit(user, 'client_file.uploaded', 'client', clientId, {
        path,
        build: build?.tag ?? null,
        version: saved.version,
        sync: inSync,
    })
    await recordActivity(user, {
        clientId,
        area: 'file',
        action: 'uploaded',
        subjectId: saved.fileId,
        subjectLabel: path,
        details: { path, build: build?.tag ?? null, version: saved.version },
    })
    return { file: await loadFile(clientId, saved.fileId), warnings: inspection.warnings }
}

export async function getClientFileVersions(clientId: string, fileId: string): Promise<ClientFileVersion[]> {
    await loadFile(clientId, fileId)
    return unwrap(
        await supabaseAdmin()
            .from('client_file_versions')
            .select(VERSION_FIELDS)
            .eq('file_id', fileId)
            .order('version', { ascending: false })
            .limit(500),
        'load the versions',
    ).map((row) => mapVersion(row as unknown as VersionRow))
}

/**
 * A short-lived download link for the current version, or `version`, with the name it downloads as. Sync
 * material downloads are audited.
 */
export async function getClientFileDownload(user: SessionUser, clientId: string, fileId: string, version?: number) {
    const file = await loadFile(clientId, fileId)
    const wanted = version ?? file.currentVersion
    const storagePath = await versionStoragePath(fileId, wanted)
    if (file.isSync) {
        await recordAudit(user, 'client_file.downloaded', 'client', clientId, { path: file.path, version: wanted })
    }
    const name = fileNameOf(file.path)
    const fileName = wanted === file.currentVersion ? name : name.replace(/(\.[^.]*)?$/, `.v${wanted}$1`)
    return { url: await getClientFileDownloadUrl(storagePath, fileName), fileName, version: wanted }
}

/** The current version's text for the preview dialog (Markdown, HTML or plain text; images use the download link) */
export async function getClientFilePreview(
    user: SessionUser,
    clientId: string,
    fileId: string,
): Promise<ClientFilePreview> {
    const file = await loadFile(clientId, fileId)
    const kind = filePreviewKind(file.path, file.contentKind, file.sizeBytes)
    if (!kind || kind === 'image') {
        throw new DataError('This file can’t be previewed. Download it instead.', 'NOT_PREVIEWABLE')
    }
    const bytes = await downloadClientFile(await versionStoragePath(fileId, file.currentVersion))
    if (!bytes) throw new NotFoundError('The file’s content is missing. Upload it again.', 'FILE_CONTENT_MISSING')
    if (file.isSync) {
        // Reading sync material is recorded the same way as downloading it
        await recordAudit(user, 'client_file.downloaded', 'client', clientId, {
            path: file.path,
            version: file.currentVersion,
            preview: true,
        })
    }
    return { path: file.path, version: file.currentVersion, kind, text: new TextDecoder('utf-8').decode(bytes) }
}

async function versionStoragePath(fileId: string, version: number) {
    const row = unwrapMaybe(
        await supabaseAdmin()
            .from('client_file_versions')
            .select('storage_path')
            .eq('file_id', fileId)
            .eq('version', version)
            .maybeSingle(),
        'find the version',
    )
    if (!row) throw new NotFoundError('That version doesn’t exist.', 'VERSION_NOT_FOUND')
    return row.storage_path
}

/** Makes an earlier version current again, as a new version (history is never rewritten) */
export async function restoreClientFileVersion(
    user: SessionUser,
    clientId: string,
    fileId: string,
    versionId: string,
): Promise<ClientFile> {
    const file = await loadFile(clientId, fileId)
    await assertFileWritable(clientId, file)
    const version = unwrapMaybe(
        await supabaseAdmin()
            .from('client_file_versions')
            .select('version, storage_path, size_bytes, sha256, content_kind, warnings')
            .eq('id', versionId)
            .eq('file_id', fileId)
            .maybeSingle(),
        'find the version',
    )
    if (!version) throw new NotFoundError('That version doesn’t exist.', 'VERSION_NOT_FOUND')
    const { error } = await supabaseAdmin().rpc('add_client_file_version', {
        p_client_id: clientId,
        p_build_id: file.buildId as string,
        p_path: file.path,
        p_storage_path: version.storage_path,
        p_size_bytes: version.size_bytes,
        p_sha256: version.sha256,
        p_content_kind: version.content_kind,
        p_note: `Restored version ${version.version}`,
        p_warnings: version.warnings,
        p_restored_from: version.version,
        p_uploaded_by: user.id,
    })
    if (error) throw toAppError(error, 'restore the version')
    await recordAudit(user, 'client_file.restored', 'client', clientId, {
        path: file.path,
        version: version.version,
    })
    return loadFile(clientId, fileId)
}

/**
 * Deletes a file. By default it can be brought back (its versions are kept); `permanent` removes every
 * version's bytes for good (e.g. a browser trace once its cause is recorded).
 */
export async function deleteClientFile(user: SessionUser, clientId: string, fileId: string, permanent: boolean) {
    const file = await loadFile(clientId, fileId)
    await assertFileWritable(clientId, file)
    if (permanent) {
        const paths = await storagePathsOf([fileId])
        check(await supabaseAdmin().from('client_files').delete().eq('id', fileId), 'delete the file')
        await removeClientFiles(paths)
    } else {
        check(
            await supabaseAdmin()
                .from('client_files')
                .update({ deleted_at: new Date().toISOString() })
                .eq('id', fileId),
            'delete the file',
        )
    }
    await recordAudit(user, permanent ? 'client_file.purged' : 'client_file.deleted', 'client', clientId, {
        path: file.path,
        sync: file.isSync,
    })
    await recordActivity(user, {
        clientId,
        area: 'file',
        action: 'deleted',
        subjectId: fileId,
        subjectLabel: file.path,
        details: { path: file.path },
    })
}

/**
 * Moves a file to another folder of the same build (or of the project), keeping its name and every version.
 * The folder follows the upload rules; a frozen build doesn't change.
 */
export async function moveClientFile(
    user: SessionUser,
    clientId: string,
    fileId: string,
    input: MoveClientFileInput,
): Promise<ClientFile> {
    const file = await loadFile(clientId, fileId)
    await assertFileWritable(clientId, file)
    const folder = checkFileFolder(!!file.buildId, input.folder)
    if (!folder.ok) throw new DataError(folder.reason, 'INVALID_FOLDER')
    const path = folder.folder ? `${folder.folder}/${fileNameOf(file.path)}` : fileNameOf(file.path)
    if (path === file.path) return file
    const located = checkFileLocation(!!file.buildId, path)
    if (!located.ok) throw new DataError(located.reason, 'INVALID_LOCATION')
    const { error } = await supabaseAdmin().from('client_files').update({ path }).eq('id', fileId)
    if (error?.code === '23505') {
        throw new ConflictError(
            `A file called ${fileNameOf(path)} is already in that folder (perhaps deleted). Rename one of them first.`,
            'FILE_EXISTS',
        )
    }
    if (error) throw toAppError(error, 'move the file')
    await recordAudit(user, 'client_file.moved', 'client', clientId, { from: file.path, to: path })
    await recordActivity(user, {
        clientId,
        area: 'file',
        action: 'moved',
        subjectId: fileId,
        subjectLabel: path,
        details: { path: file.path, to: path },
    })
    return loadFile(clientId, fileId)
}

/** Brings a deleted file back (its current version as before) */
export async function undeleteClientFile(user: SessionUser, clientId: string, fileId: string): Promise<ClientFile> {
    const file = await loadFile(clientId, fileId)
    await assertFileWritable(clientId, file)
    check(await supabaseAdmin().from('client_files').update({ deleted_at: null }).eq('id', fileId), 'restore the file')
    await recordAudit(user, 'client_file.undeleted', 'client', clientId, { path: file.path })
    return loadFile(clientId, fileId)
}
