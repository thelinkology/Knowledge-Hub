import 'server-only'
import { supabaseAdmin } from './admin'
import { ServiceUnavailableError } from '@/@types/errors'

/**
 * Images used in articles, library assets and BRDs live in the private 'knowledge-media' bucket
 * (migration 20261105000100). The server decides every path and checks access; browsers upload and
 * view only through short-lived signed URLs.
 */
export const KNOWLEDGE_MEDIA_BUCKET = 'knowledge-media'
/** Images are viewed for as long as an article is open, so their links last an hour */
const MEDIA_URL_SECONDS = 60 * 60

/**
 * A one-time URL the browser uploads the file to directly (large files never pass through our
 * functions, which have a small body limit on Vercel). The path is chosen by the server.
 */
export async function createMediaUploadUrl(path: string) {
    const { data, error } = await supabaseAdmin().storage.from(KNOWLEDGE_MEDIA_BUCKET).createSignedUploadUrl(path)
    if (error || !data) {
        console.error('[storage] media upload url', error)
        throw new ServiceUnavailableError('Uploads aren’t available right now. Please try again.', 'UPLOAD_FAILED')
    }
    return data.signedUrl
}

/** The uploaded bytes (to check the file really is what its name says), or null if it isn't there */
export async function downloadMedia(path: string): Promise<Uint8Array | null> {
    const { data, error } = await supabaseAdmin().storage.from(KNOWLEDGE_MEDIA_BUCKET).download(path)
    if (error || !data) return null
    return new Uint8Array(await data.arrayBuffer())
}

export async function removeMedia(paths: string[]) {
    if (!paths.length) return
    const { error } = await supabaseAdmin().storage.from(KNOWLEDGE_MEDIA_BUCKET).remove(paths)
    if (error) console.error('[storage] remove media', error)
}

export async function getMediaSignedUrl(path: string) {
    const { data, error } = await supabaseAdmin()
        .storage.from(KNOWLEDGE_MEDIA_BUCKET)
        .createSignedUrl(path, MEDIA_URL_SECONDS)
    if (error || !data) {
        console.error('[storage] media url', error)
        throw new ServiceUnavailableError('The image couldn’t be loaded right now.', 'MEDIA_FAILED')
    }
    return data.signedUrl
}

/**
 * Each client's own folder in the private 'client-files' bucket (migration 20261208000100): builds,
 * project documents and sync material. Paths are chosen by the server (utils/clientFiles); every upload is a
 * new object, so versions are never overwritten.
 */
export const CLIENT_FILES_BUCKET = 'client-files'
/** Downloads start straight away, so their links are short-lived */
export const CLIENT_FILE_URL_SECONDS = 5 * 60

export async function createClientFileUploadUrl(path: string) {
    const { data, error } = await supabaseAdmin().storage.from(CLIENT_FILES_BUCKET).createSignedUploadUrl(path)
    if (error || !data) {
        console.error('[storage] client file upload url', error)
        throw new ServiceUnavailableError('Uploads aren’t available right now. Please try again.', 'UPLOAD_FAILED')
    }
    return data.signedUrl
}

/** The stored bytes, or null if they aren't there */
export async function downloadClientFile(path: string): Promise<Uint8Array | null> {
    const { data, error } = await supabaseAdmin().storage.from(CLIENT_FILES_BUCKET).download(path)
    if (error || !data) return null
    return new Uint8Array(await data.arrayBuffer())
}

export async function removeClientFiles(paths: string[]) {
    // The storage API removes up to 1,000 objects per call
    for (let i = 0; i < paths.length; i += 1000) {
        const { error } = await supabaseAdmin()
            .storage.from(CLIENT_FILES_BUCKET)
            .remove(paths.slice(i, i + 1000))
        if (error) console.error('[storage] remove client files', error)
    }
}

/** A short-lived link that downloads the file (always as an attachment, never rendered) under `fileName` */
export async function getClientFileDownloadUrl(path: string, fileName: string) {
    const { data, error } = await supabaseAdmin()
        .storage.from(CLIENT_FILES_BUCKET)
        .createSignedUrl(path, CLIENT_FILE_URL_SECONDS, { download: fileName })
    if (error || !data) {
        console.error('[storage] client file url', error)
        throw new ServiceUnavailableError('The file can’t be downloaded right now. Please try again.', 'FILE_FAILED')
    }
    return data.signedUrl
}

/**
 * Signed links that show many stored files at once (comment screenshots), in one storage call: object path → link.
 * Still served as attachments, so a link opened on its own downloads; an <img> shows it all the same. Signing is
 * an extra: on failure the map is empty and callers fall back to the download route. Call only after authorising.
 */
export async function getClientFilePreviewUrls(paths: string[], seconds: number): Promise<Map<string, string>> {
    const links = new Map<string, string>()
    // One call for up to 1,000 objects (an issue's comments rarely carry more)
    for (let i = 0; i < paths.length; i += 1000) {
        const { data, error } = await supabaseAdmin()
            .storage.from(CLIENT_FILES_BUCKET)
            .createSignedUrls(paths.slice(i, i + 1000), seconds, { download: true })
        if (error || !data) {
            console.error('[storage] client file preview urls', error)
            return links
        }
        for (const item of data) if (item.path && item.signedUrl && !item.error) links.set(item.path, item.signedUrl)
    }
    return links
}

/**
 * Product knowledge bases, file for file as imported (migration 20261209000100), in the private 'kb-files'
 * bucket at <product id>/<sha256> (utils/kbFiles): the same content is one object, so a path that keeps its
 * content keeps its object.
 */
export const KB_FILES_BUCKET = 'kb-files'
/** A knowledge base sync downloads a few hundred files, so its links last a quarter of an hour */
export const KB_FILE_URL_SECONDS = 15 * 60

/** An upload URL for an import. Overwrites: an object's content is its name, so a re-upload changes nothing */
export async function createKbFileUploadUrl(path: string) {
    const { data, error } = await supabaseAdmin()
        .storage.from(KB_FILES_BUCKET)
        .createSignedUploadUrl(path, { upsert: true })
    if (error || !data) {
        console.error('[storage] kb file upload url', error)
        throw new ServiceUnavailableError('Uploads aren’t available right now. Please try again.', 'UPLOAD_FAILED')
    }
    return data.signedUrl
}

/** The stored bytes, or null if they aren't there */
export async function downloadKbFile(path: string): Promise<Uint8Array | null> {
    const { data, error } = await supabaseAdmin().storage.from(KB_FILES_BUCKET).download(path)
    if (error || !data) return null
    return new Uint8Array(await data.arrayBuffer())
}

export async function removeKbFiles(paths: string[]) {
    for (let i = 0; i < paths.length; i += 1000) {
        const { error } = await supabaseAdmin()
            .storage.from(KB_FILES_BUCKET)
            .remove(paths.slice(i, i + 1000))
        if (error) console.error('[storage] remove kb files', error)
    }
}

/** Short-lived download links (always attachments) for many objects at once: object path → link */
export async function getKbFileDownloadUrls(paths: string[]): Promise<Map<string, string>> {
    const links = new Map<string, string>()
    for (let i = 0; i < paths.length; i += 1000) {
        const { data, error } = await supabaseAdmin()
            .storage.from(KB_FILES_BUCKET)
            .createSignedUrls(paths.slice(i, i + 1000), KB_FILE_URL_SECONDS, { download: true })
        if (error || !data) {
            console.error('[storage] kb file urls', error)
            throw new ServiceUnavailableError(
                'The knowledge base can’t be downloaded right now. Please try again.',
                'FILE_FAILED',
            )
        }
        for (const item of data) if (item.path && item.signedUrl) links.set(item.path, item.signedUrl)
    }
    return links
}
