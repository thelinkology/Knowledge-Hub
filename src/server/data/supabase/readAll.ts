import 'server-only'
import type { PostgrestSingleResponse } from '@supabase/supabase-js'
import { unwrap } from '@/server/data/supabase/errors'

/** Supabase answers with at most this many rows, whatever the query's limit */
const PAGE = 1000

/**
 * Every row of a list, a page at a time, where a cut-off list would be wrong (an export, totals, a picker). `page`
 * runs the query for rows `from` to `to` (`.range(from, to)`), in an order that ends with a unique column.
 */
export async function readAll<T>(
    page: (from: number, to: number) => PromiseLike<PostgrestSingleResponse<T[]>>,
    context: string,
): Promise<T[]> {
    const rows: T[] = []
    for (;;) {
        const next = unwrap(await page(rows.length, rows.length + PAGE - 1), context)
        rows.push(...next)
        if (next.length < PAGE) return rows
    }
}
