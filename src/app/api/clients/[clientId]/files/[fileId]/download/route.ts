import { NextResponse } from 'next/server'
import { apiAuthHandler, readId } from '@/server/routes/api'
import { getClientFileDownload } from '@/server/actions/clientFiles'
import { DataError } from '@/@types/errors'

/** Downloads the current version, or `?version=N`, through a short-lived signed URL */
export const GET = apiAuthHandler<{ clientId: string; fileId: string }>('clients.read', async (req, ctx, user) => {
    const params = await ctx.params
    const raw = req.nextUrl.searchParams.get('version')
    const version = raw === null ? undefined : Number(raw)
    if (version !== undefined && !(Number.isInteger(version) && version > 0)) {
        throw new DataError('That version isn’t valid.', 'INVALID_VERSION')
    }
    const { url } = await getClientFileDownload(
        user,
        readId(params.clientId, 'client'),
        readId(params.fileId, 'file'),
        version,
    )
    return NextResponse.redirect(url, { status: 302, headers: { 'Cache-Control': 'no-store' } })
})
