import type { ReactNode } from 'react'
import { ImageIcon, TableIcon, TextLinesIcon } from '@/configs/icons.config'
import { extensionOf } from '@/utils/clientFiles'
import classNames from '@/utils/classNames'

export interface FileType {
    /** Fill colour (a `text-file-*` token class: the page is drawn in currentColor) */
    tone: string
    /** Screen-reader name */
    label: string
    /** On the page: a short tag (PDF, SQL) or a glyph (a table for spreadsheets) */
    tag?: string
    glyph?: ReactNode
}

const SHEET: FileType = { tone: 'text-file-sheet', label: 'Excel workbook', glyph: <TableIcon /> }
const IMAGE: FileType = { tone: 'text-file-image', label: 'Image', glyph: <ImageIcon /> }
const HTML: FileType = { tone: 'text-file-web', label: 'HTML page', tag: 'HTML' }
const SCRIPT = (tag: string): FileType => ({ tone: 'text-file-code', label: 'Script', tag })

const TYPES: Record<string, FileType> = {
    pdf: { tone: 'text-file-pdf', label: 'PDF', tag: 'PDF' },
    html: HTML,
    htm: HTML,
    sql: { tone: 'text-file-code', label: 'SQL script', tag: 'SQL' },
    md: { tone: 'text-file-text', label: 'Markdown', tag: 'MD' },
    txt: { tone: 'text-file-text', label: 'Text', glyph: <TextLinesIcon /> },
    csv: { tone: 'text-file-sheet', label: 'CSV', tag: 'CSV' },
    xlsx: SHEET,
    xls: SHEET,
    docx: { tone: 'text-file-doc', label: 'Word document', glyph: <TextLinesIcon /> },
    pptx: { tone: 'text-file-slides', label: 'PowerPoint', tag: 'PPT' },
    zip: { tone: 'text-file-archive', label: 'Zip archive', tag: 'ZIP' },
    json: { tone: 'text-file-code', label: 'JSON', tag: 'JSON' },
    png: IMAGE,
    jpg: IMAGE,
    jpeg: IMAGE,
    gif: IMAGE,
    webp: IMAGE,
    svg: IMAGE,
    py: SCRIPT('PY'),
    ps1: SCRIPT('PS1'),
    dax: SCRIPT('DAX'),
}

const OTHER: FileType = { tone: 'text-file-other', label: 'File', glyph: <TextLinesIcon /> }

export const fileTypeOf = (path: string): FileType => TYPES[extensionOf(path)] ?? OTHER

interface FileTypeIconProps {
    /** The file's path or name: its extension picks the type */
    path?: string
    /** A type chosen by the caller instead (a library asset's kind or language) */
    type?: FileType
    /** sm 24×32 (lists), md 32×40 (tiles), lg 48×60 (icon grids) */
    size?: 'sm' | 'md' | 'lg'
    className?: string
}

const PAGE_SIZE = { sm: 'h-8 w-6', md: 'h-10 w-8', lg: 'h-15 w-12' }
const GLYPH_SIZE = { sm: 'text-xs', md: 'text-base', lg: 'text-2xl' }
const tagSize = (size: 'sm' | 'md' | 'lg', tag: string | undefined) => {
    const long = !!tag && tag.length > 3
    if (size === 'sm') return 'text-[6px]'
    if (size === 'lg') return long ? 'text-[10px]' : 'text-xs'
    return long ? 'text-[7px]' : 'text-[8px]'
}

/**
 * A file's type at a glance: a coloured page with a folded corner, marked with the type (PDF, SQL) or a
 * glyph (a table for spreadsheets, a picture for images). Named for screen readers.
 */
export default function FileTypeIcon({ path = '', type, size = 'md', className }: FileTypeIconProps) {
    const { tone, label, tag, glyph } = type ?? fileTypeOf(path)
    return (
        <span
            role="img"
            aria-label={label}
            className={classNames('relative inline-block shrink-0', PAGE_SIZE[size], tone, className)}
        >
            <svg viewBox="0 0 32 40" className="absolute inset-0 h-full w-full" aria-hidden>
                <path d="M4 0h18l10 10v26a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4V4a4 4 0 0 1 4-4z" fill="currentColor" />
                <path d="M22 0v7a3 3 0 0 0 3 3h7z" fill="white" fillOpacity={0.45} />
            </svg>
            <span
                aria-hidden
                className={classNames(
                    'absolute inset-x-0 bottom-[14%] flex justify-center leading-none font-bold text-white',
                    glyph ? GLYPH_SIZE[size] : tagSize(size, tag),
                )}
            >
                {glyph ?? tag}
            </span>
        </span>
    )
}
