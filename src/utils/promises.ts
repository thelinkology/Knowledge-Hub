/**
 * Runs independent steps at once (reads only: every step runs even when another fails) and returns their results in
 * order. When more than one step fails, the error thrown is the earliest step's, as if they had run one after
 * another, not whichever failed first in time: put the check that must win (say, "not found" before "invalid
 * input") first.
 */
export async function allInOrder<const T extends readonly unknown[]>(
    steps: T,
): Promise<{ -readonly [K in keyof T]: Awaited<T[K]> }> {
    const settled = await Promise.allSettled(steps)
    for (const result of settled) if (result.status === 'rejected') throw result.reason
    return settled.map((result) => (result as PromiseFulfilledResult<unknown>).value) as {
        -readonly [K in keyof T]: Awaited<T[K]>
    }
}

/** A signed link already handed out, and when it stops working (ms since the epoch) */
export interface SignedLink {
    url: string
    expiresAt: number
}

/**
 * Keeps showing the link already handed out for an object while it has at least `marginMs` left, so loading a list
 * again doesn't swap every image's address (and download every image again). Returns the link to show.
 */
export function reuseSignedLink(
    links: Map<string, SignedLink>,
    id: string,
    url: string | null | undefined,
    now: number,
    lifetimeMs: number,
    marginMs: number,
): string | null {
    if (!url) return null
    const known = links.get(id)
    if (known && known.expiresAt - marginMs > now) return known.url
    links.set(id, { url, expiresAt: now + lifetimeMs })
    return url
}
