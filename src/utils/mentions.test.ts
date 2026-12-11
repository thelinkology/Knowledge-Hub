import { describe, expect, it } from 'vitest'
import { findMentions, insertMention, mentionQueryAt, splitMentions, suggestPeople } from './mentions'

const people = [
    { id: 'a', name: 'Ann' },
    { id: 'al', name: 'Ann Lee' },
    { id: 'b', name: 'Bob Stone' },
]

describe('findMentions', () => {
    it('finds each person once, preferring the longest name', () => {
        expect(findMentions('@Ann Lee can you look? cc @bob stone and @Ann Lee again', people)).toEqual(['al', 'b'])
        expect(findMentions('Thanks @Ann!', people)).toEqual(['a'])
    })

    it('ignores emails, partial words and unknown names', () => {
        expect(findMentions('mail ann@Ann.com', people)).toEqual([])
        expect(findMentions('@Annabel and @Bobby', people)).toEqual([])
        expect(findMentions('@Nobody here', people)).toEqual([])
        expect(findMentions('@Ann', [])).toEqual([])
    })
})

describe('splitMentions', () => {
    it('cuts the text around mentions', () => {
        expect(splitMentions('Hi @Ann Lee, see (@Bob Stone)', people)).toEqual([
            { text: 'Hi ' },
            { text: '@Ann Lee', personId: 'al' },
            { text: ', see (' },
            { text: '@Bob Stone', personId: 'b' },
            { text: ')' },
        ])
        expect(splitMentions('No mentions', people)).toEqual([{ text: 'No mentions' }])
        expect(splitMentions('', people)).toEqual([])
    })
})

describe('typing a mention', () => {
    it('finds the mention before the caret', () => {
        expect(mentionQueryAt('Hello @An', 9)).toEqual({ start: 6, query: 'An' })
        expect(mentionQueryAt('@', 1)).toEqual({ start: 0, query: '' })
        expect(mentionQueryAt('Hello @Ann Le', 13)).toEqual({ start: 6, query: 'Ann Le' })
        expect(mentionQueryAt('mail me@x', 9)).toBeNull()
        expect(mentionQueryAt('@Ann\nnext', 9)).toBeNull()
        expect(mentionQueryAt('no at', 5)).toBeNull()
    })

    it('suggests people by first name or any word', () => {
        expect(suggestPeople(people, 'an').map((p) => p.id)).toEqual(['a', 'al'])
        expect(suggestPeople(people, 'stone').map((p) => p.id)).toEqual(['b'])
        expect(suggestPeople(people, '').map((p) => p.id)).toEqual(['a', 'al', 'b'])
        expect(suggestPeople(people, 'zz')).toEqual([])
    })

    it('inserts the chosen name', () => {
        expect(insertMention('Hi @An thanks', 3, 6, 'Ann Lee')).toEqual({ value: 'Hi @Ann Lee  thanks', caret: 12 })
    })
})
