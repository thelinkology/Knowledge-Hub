'use client'

import { useState } from 'react'
import { useServerInsertedHTML } from 'next/navigation'
import createCache from '@emotion/cache'
import { CacheProvider } from '@emotion/react'
import type { ProviderProps } from '@/@types/common'

/** An Emotion cache that remembers which styles were added since the last `flush` */
function createRegistry() {
    const cache = createCache({ key: 'css' })
    // Collect the styles on the server instead of rendering a <style> beside each component
    cache.compat = true
    const insert = cache.insert
    let added: string[] = []
    cache.insert = (...args) => {
        const { name } = args[1]
        if (cache.inserted[name] === undefined) added.push(name)
        return insert(...args)
    }
    const flush = () => {
        const names = added
        added = []
        return names
    }
    return { cache, flush }
}

/**
 * Puts Emotion's styles (react-select uses it) in the page's HTML ahead of the content that needs them. Without
 * this, Emotion renders a <style> beside each Select and moves them away once, when it starts: a page that streams
 * in after that (loading.tsx shows while the database answers) keeps them, and React reports a hydration mismatch.
 */
export default function EmotionRegistry({ children }: ProviderProps) {
    const [{ cache, flush }] = useState(createRegistry)

    useServerInsertedHTML(() => {
        const names = flush()
        // `true` = already in the page; only text is CSS
        const css = names.map((name) => cache.inserted[name]).filter((style) => typeof style === 'string')
        if (css.length === 0) return null
        return (
            <style
                key={cache.key}
                data-emotion={`${cache.key} ${names.join(' ')}`}
                dangerouslySetInnerHTML={{ __html: css.join('') }}
            />
        )
    })

    return <CacheProvider value={cache}>{children}</CacheProvider>
}
