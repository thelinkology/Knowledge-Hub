import { describe, expect, it } from 'vitest'
import { readChoice, withSearchParams } from './urlParams'

describe('withSearchParams', () => {
    it('adds a param and keeps the ones already there', () => {
        expect(withSearchParams('/clients/c1', '?tab=tasks', { view: 'gantt' })).toBe(
            '/clients/c1?tab=tasks&view=gantt',
        )
    })

    it('replaces a param in place', () => {
        expect(withSearchParams('/clients/c1', '?tab=tasks&view=board&who=me', { view: 'gantt' })).toBe(
            '/clients/c1?tab=tasks&view=gantt&who=me',
        )
    })

    it('drops a param set back to its default, or to null, undefined or empty', () => {
        const search = '?tab=tasks&view=gantt&who=me&cal=week'
        expect(withSearchParams('/x', search, { view: 'board' }, { view: 'board' })).toBe(
            '/x?tab=tasks&who=me&cal=week',
        )
        expect(withSearchParams('/x', search, { who: null, cal: undefined, view: '' })).toBe('/x?tab=tasks')
    })

    it('leaves no "?" when nothing is left', () => {
        expect(withSearchParams('/issues', '?state=resolved', { state: 'open' }, { state: 'open' })).toBe('/issues')
        expect(withSearchParams('/issues', '', {})).toBe('/issues')
    })

    it('encodes values', () => {
        expect(withSearchParams('/x', '', { q: 'a b&c' })).toBe('/x?q=a+b%26c')
    })
})

describe('readChoice', () => {
    const views = ['board', 'gantt'] as const

    it('keeps a known choice', () => {
        expect(readChoice('gantt', views, 'board')).toBe('gantt')
    })

    it('falls back when missing or unknown', () => {
        expect(readChoice(null, views, 'board')).toBe('board')
        expect(readChoice('', views, 'board')).toBe('board')
        expect(readChoice('timeline', views, 'board')).toBe('board')
    })

    it('takes any value when there is no fixed list', () => {
        expect(readChoice('user-1', null, '')).toBe('user-1')
        expect(readChoice(null, null, '')).toBe('')
    })
})
