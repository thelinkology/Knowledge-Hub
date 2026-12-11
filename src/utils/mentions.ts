/*
 * @mentions in comments (tasks and issues). A mention is "@" + a person's display name, at the start of the
 * text or after a space or punctuation, and not followed by a letter or digit. The server finds who was
 * mentioned (findMentions) for the activity log's "Show mentioned only"; the browser shows mentions in bold
 * (splitMentions) and suggests names while typing (mentionQueryAt + insertMention).
 */

export interface MentionPerson {
    id: string
    name: string
}

export interface MentionSegment {
    text: string
    /** The person mentioned, when this segment is a mention */
    personId?: string
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** One pattern for all names, longest first (so "@Ann Lee" wins over "@Ann") */
function mentionPattern(people: readonly MentionPerson[]) {
    const names = [...new Set(people.map((p) => p.name.trim()).filter(Boolean))].sort((a, b) => b.length - a.length)
    if (!names.length) return null
    return new RegExp(`(^|[^\\p{L}\\p{N}_@])@(${names.map(escapeRegExp).join('|')})(?![\\p{L}\\p{N}_])`, 'giu')
}

const personByName = (people: readonly MentionPerson[], name: string) =>
    people.find((p) => p.name.trim().toLowerCase() === name.toLowerCase())

/** The ids of the people `body` mentions, each once, in order of first mention */
export function findMentions(body: string, people: readonly MentionPerson[]): string[] {
    const pattern = mentionPattern(people)
    if (!pattern) return []
    const ids: string[] = []
    for (const match of body.matchAll(pattern)) {
        const person = personByName(people, match[2])
        if (person && !ids.includes(person.id)) ids.push(person.id)
    }
    return ids
}

/** `body` cut into plain text and mentions, for showing mentions in bold */
export function splitMentions(body: string, people: readonly MentionPerson[]): MentionSegment[] {
    const pattern = mentionPattern(people)
    if (!pattern) return body ? [{ text: body }] : []
    const segments: MentionSegment[] = []
    let last = 0
    for (const match of body.matchAll(pattern)) {
        const at = (match.index ?? 0) + match[1].length
        const person = personByName(people, match[2])
        if (!person) continue
        if (at > last) segments.push({ text: body.slice(last, at) })
        segments.push({ text: `@${match[2]}`, personId: person.id })
        last = at + 1 + match[2].length
    }
    if (last < body.length) segments.push({ text: body.slice(last) })
    return segments
}

/**
 * The mention being typed just before `caret`: "@" at the start or after whitespace, then up to 30
 * characters on the same line. null when the caret isn't in one.
 */
export function mentionQueryAt(text: string, caret: number): { start: number; query: string } | null {
    const before = text.slice(0, caret)
    const at = before.lastIndexOf('@')
    if (at < 0 || (at > 0 && !/\s/.test(before[at - 1]))) return null
    const query = before.slice(at + 1)
    if (query.length > 30 || /[\n@]/.test(query) || /^\s/.test(query)) return null
    return { start: at, query }
}

/** People whose name starts with (or has a word starting with) `query`, best first, at most `limit` */
export function suggestPeople(people: readonly MentionPerson[], query: string, limit = 6): MentionPerson[] {
    const q = query.trim().toLowerCase()
    const scored = people
        .map((person) => {
            const name = person.name.toLowerCase()
            const score = !q ? 1 : name.startsWith(q) ? 0 : name.split(/\s+/).some((w) => w.startsWith(q)) ? 1 : -1
            return { person, score }
        })
        .filter((s) => s.score >= 0)
        .sort((a, b) => a.score - b.score || a.person.name.localeCompare(b.person.name))
    return scored.slice(0, limit).map((s) => s.person)
}

/** Replaces the mention being typed (from `start` to `caret`) with "@Name " */
export function insertMention(text: string, start: number, caret: number, name: string) {
    const inserted = `@${name} `
    return { value: text.slice(0, start) + inserted + text.slice(caret), caret: start + inserted.length }
}
