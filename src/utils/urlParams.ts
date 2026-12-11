/*
 * View choices kept in the address (?tab=tasks&view=gantt&who=me), so they survive a reload and can be shared.
 * The page's other params stay as they are; a choice at its default is left out, so plain links stay plain.
 */

/** Changes to the query: a value sets the param; null, undefined, '' or the param's default removes it */
export type SearchParamChanges = Record<string, string | null | undefined>

/** `pathname` with the query `search` ("?tab=tasks" or "") after `changes`; no "?" when nothing is left */
export function withSearchParams(
    pathname: string,
    search: string,
    changes: SearchParamChanges,
    defaults: Record<string, string> = {},
): string {
    const params = new URLSearchParams(search)
    for (const [key, value] of Object.entries(changes)) {
        if (value && value !== defaults[key]) params.set(key, value)
        else params.delete(key)
    }
    const query = params.toString()
    return query ? `${pathname}?${query}` : pathname
}

/** The param's value when it is one of `choices` (any non-empty value when `choices` is null), else `fallback` */
export function readChoice<T extends string>(value: string | null, choices: readonly T[] | null, fallback: T): T {
    if (!value) return fallback
    if (!choices) return value as T
    return (choices as readonly string[]).includes(value) ? (value as T) : fallback
}
