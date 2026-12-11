import { describe, expect, it } from 'vitest'
import { allInOrder, reuseSignedLink, type SignedLink } from './promises'

const later = <T>(value: T, ms: number) => new Promise<T>((resolve) => setTimeout(() => resolve(value), ms))
const failLater = (error: Error, ms: number) => new Promise<never>((_, reject) => setTimeout(() => reject(error), ms))

describe('allInOrder', () => {
    it('returns every result in order', async () => {
        const [a, b, c] = await allInOrder([later(1, 5), Promise.resolve('two'), later(true, 1)])
        expect([a, b, c]).toEqual([1, 'two', true])
    })

    it('throws the earliest step’s error, not the one that failed first', async () => {
        const first = new Error('not found')
        const second = new Error('invalid')
        await expect(allInOrder([failLater(first, 10), failLater(second, 1)])).rejects.toBe(first)
    })

    it('throws a later step’s error when the earlier ones succeed', async () => {
        const second = new Error('invalid')
        await expect(allInOrder([later('ok', 5), failLater(second, 1)])).rejects.toBe(second)
    })

    it('waits for every step before throwing', async () => {
        let finished = false
        const slow = later(null, 10).then(() => {
            finished = true
        })
        await expect(allInOrder([Promise.reject(new Error('x')), slow])).rejects.toThrow('x')
        expect(finished).toBe(true)
    })
})

describe('reuseSignedLink', () => {
    const HOUR = 60 * 60 * 1000
    const MARGIN = 10 * 60 * 1000

    it('keeps the link already handed out while it has time left', () => {
        const links = new Map<string, SignedLink>()
        expect(reuseSignedLink(links, 'a', 'https://x/1', 0, HOUR, MARGIN)).toBe('https://x/1')
        expect(reuseSignedLink(links, 'a', 'https://x/2', HOUR - MARGIN - 1, HOUR, MARGIN)).toBe('https://x/1')
    })

    it('takes the new link once the old one is about to stop working', () => {
        const links = new Map<string, SignedLink>()
        reuseSignedLink(links, 'a', 'https://x/1', 0, HOUR, MARGIN)
        expect(reuseSignedLink(links, 'a', 'https://x/2', HOUR - MARGIN, HOUR, MARGIN)).toBe('https://x/2')
        expect(links.get('a')).toEqual({ url: 'https://x/2', expiresAt: 2 * HOUR - MARGIN })
    })

    it('has no link for an object without one', () => {
        const links = new Map<string, SignedLink>()
        expect(reuseSignedLink(links, 'a', null, 0, HOUR, MARGIN)).toBeNull()
        expect(reuseSignedLink(links, 'b', undefined, 0, HOUR, MARGIN)).toBeNull()
        expect(links.size).toBe(0)
    })

    it('keeps links per object', () => {
        const links = new Map<string, SignedLink>()
        reuseSignedLink(links, 'a', 'https://x/a', 0, HOUR, MARGIN)
        expect(reuseSignedLink(links, 'b', 'https://x/b', 1, HOUR, MARGIN)).toBe('https://x/b')
    })
})
