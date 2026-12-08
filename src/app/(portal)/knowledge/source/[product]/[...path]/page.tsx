import { notFound, redirect } from 'next/navigation'
import { findKbSourceHref } from '@/server/actions/knowledge/kbImport'
import { requirePagePermission } from '@/server/actions/auth'

interface KbSourcePageProps {
    params: Promise<{ product: string; path: string[] }>
}

/**
 * A link between files of an imported knowledge base (utils/kbImport.kbSourceHref): goes to the article or
 * library script made from that file, or 404 when there is none this person may see.
 */
export default async function KbSourcePage({ params }: KbSourcePageProps) {
    const user = await requirePagePermission('knowledge.read')
    const { product, path } = await params
    // Imported paths only use letters, digits, '.', '_' and '-', so decoding (if Next hasn't) changes nothing
    const segments = path.map((segment) => {
        try {
            return decodeURIComponent(segment)
        } catch {
            return ''
        }
    })
    if (!/^[a-z0-9][a-z0-9_-]{0,39}$/.test(product) || segments.some((s) => !s || s === '..')) notFound()
    const href = await findKbSourceHref(user, product, segments.join('/'))
    if (!href) notFound()
    redirect(href)
}
