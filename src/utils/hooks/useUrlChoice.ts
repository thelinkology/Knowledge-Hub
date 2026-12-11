'use client'

import { useCallback } from 'react'
import { useSearchParams } from 'next/navigation'
import { readChoice, withSearchParams, type SearchParamChanges } from '@/utils/urlParams'

/**
 * Changes the address's query in place (`history.replaceState`: no navigation, no server round trip); the
 * page's other params stay and `useSearchParams()` sees the change
 */
export function writeSearchParams(changes: SearchParamChanges, defaults?: Record<string, string>) {
    const { pathname, search } = window.location
    window.history.replaceState(null, '', withSearchParams(pathname, search, changes, defaults))
}

/**
 * A view choice kept in the address (`?name=value`), so it survives a reload, Back and a shared link. An
 * unknown value reads as `fallback` (any value when `choices` is null); choosing `fallback` drops the param.
 */
export default function useUrlChoice<T extends string>(
    name: string,
    choices: readonly T[] | null,
    fallback: T,
): [T, (next: T) => void] {
    const searchParams = useSearchParams()
    const value = readChoice(searchParams.get(name), choices, fallback)
    const choose = useCallback((next: T) => writeSearchParams({ [name]: next }, { [name]: fallback }), [name, fallback])
    return [value, choose]
}
