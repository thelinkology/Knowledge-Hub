import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import MarkdownContent from './MarkdownContent'
import { getOutline } from '@/utils/articleValidation'

const render = (markdown: string, props: Record<string, unknown> = {}) =>
    renderToStaticMarkup(createElement(MarkdownContent, props as { children: string }, markdown))

describe('Markdown rendering', () => {
    it('turns a video link on its own line into a click-to-play player (nothing loads until play)', () => {
        for (const markdown of [
            '![Cells](https://youtu.be/dQw4w9WgXcQ)',
            'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        ]) {
            const html = render(markdown)
            expect(html).toContain('Play video')
            expect(html).not.toContain('<iframe')
            expect(html).not.toContain('<p><figure')
        }
    })

    it('keeps a video inside a sentence as a link, and other links as links', () => {
        expect(render('Watch ![this](https://youtu.be/dQw4w9WgXcQ) first')).toContain(
            'href="https://www.youtube.com/watch?v=dQw4w9WgXcQ"',
        )
        expect(render('https://youtube.com/')).toContain('<a href="https://youtube.com/"')
    })

    it('captions images and renders tables and callouts', () => {
        expect(render('![A cell](/api/media/abc "Figure 1")')).toMatch(
            /<figure><img[^>]+src="\/api\/media\/abc"[^>]*><figcaption>Figure 1<\/figcaption><\/figure>/,
        )
        expect(render('| a | b |\n|---|---|\n| 1 | 2 |')).toContain('<table>')
        const tip = render('> [!TIP]\n> Draw a diagram first.')
        expect(tip).toContain('callout-tip')
        expect(tip).toContain('Draw a diagram first.')
        expect(tip).not.toContain('[!TIP]')
    })

    it('joins single line breaks, or shows them as typed when asked (code and lists untouched)', () => {
        const markdown = 'First **line**\nSecond\\\nThird\n\n- a\n- b\n\n```\nx\ny\n```'
        expect(render(markdown).match(/<br\/>/g)).toHaveLength(1)
        const html = render(markdown, { lineBreaks: true })
        expect(html).toMatch(/<strong>line<\/strong><br\/>\s*Second<br\/>\s*Third<\/p>/)
        expect(html.match(/<br\/>/g)).toHaveLength(2)
        expect(html).toContain('x\ny')
    })

    it('never renders raw HTML or script links', () => {
        const html = render('<script>alert(1)</script>\n\n[x](javascript:alert(1))\n\n<img src=x onerror=alert(1)>')
        expect(html).not.toContain('<script')
        expect(html).not.toContain('javascript:')
        expect(html).not.toMatch(/<img[^>]*onerror/)
    })

    it('gives headings ids for the outline when asked (unique per document)', () => {
        const html = render('## Set up the gateway\n\n## Set up the gateway', { headingIds: true })
        expect(html).toContain('<h2 id="set-up-the-gateway">')
        expect(html).toContain('<h2 id="set-up-the-gateway-1">')
        expect(render('## Plain')).toContain('<h2>Plain</h2>')
    })

    it('gives headings the ids “In this article” links to, formatting included', () => {
        const markdown = '## **Key** capabilities\n\n### Use `write-back`\n\n## [See](https://x.example) also'
        const html = render(markdown, { headingIds: true })
        for (const { id } of getOutline(markdown)) expect(html).toContain(`id="${id}"`)
        expect(getOutline(markdown).map((h) => h.id)).toEqual(['key-capabilities', 'use-write-back', 'see-also'])
    })

    it('opens links to this app in the same tab and external links in a new one', () => {
        expect(render('[An article](/knowledge/articles/abc)')).not.toContain('target="_blank"')
        expect(render('[Docs](https://learn.microsoft.com)')).toContain('target="_blank"')
    })
})
