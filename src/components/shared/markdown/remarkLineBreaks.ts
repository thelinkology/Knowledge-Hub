import type { Root, RootContent } from 'mdast'

/** "a\nb" as text, break, text */
const splitLines = (text: string): RootContent[] =>
    text
        .split(/\r?\n/)
        .flatMap((value, i): RootContent[] => [
            ...(i > 0 ? [{ type: 'break' as const }] : []),
            ...(value ? [{ type: 'text' as const, value }] : []),
        ])

/**
 * Shows a single line break as one (Markdown joins such lines into a paragraph), so text reads the way it was
 * typed: the visual editor shows those breaks too. For short notes, not for hard-wrapped documents.
 */
export default function remarkLineBreaks() {
    return (tree: Root) => {
        const visit = (node: Root | RootContent) => {
            if (!('children' in node)) return
            const children = node.children as RootContent[]
            children.forEach(visit)
            node.children = children.flatMap((child) =>
                child.type === 'text' ? splitLines(child.value) : [child],
            ) as typeof node.children
        }
        visit(tree)
    }
}
