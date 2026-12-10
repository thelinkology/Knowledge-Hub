import type { IconType } from 'react-icons'
import { ImageIcon, TableIcon, TextLinesIcon } from '@/configs/icons.config'
import { extensionOf } from '@/utils/clientFiles'
import classNames from '@/utils/classNames'

interface FileType {
    /** Fill colour (a `text-file-*` token class: the page is drawn in currentColor) */
    tone: string
    /** Screen-reader name */
    label: string
    /** On the page: a short tag (PDF, SQL) or a glyph (a table for spreadsheets) */
    tag?: string
    glyph?: IconType
}

const SHEET: FileType = { tone: 'text-file-sheet', label: 'Excel workbook', glyph: TableIcon }
const IMAGE: FileType = { tone: 'text-file-image', label: 'Image', glyph: ImageIcon }
const HTML: FileType = { tone: 'text-file-web', label: 'HTML page', tag: 'HTML' }
const SCRIPT = (tag: string): FileType => ({ tone: 'text-file-code', label: 'Script', tag })

const TYPES: Record<string, FileType> = {
    pdf: { tone: 'text-file-pdf', label: 'PDF', tag: 'PDF' },
    html: HTML,
    htm: HTML,
    sql: { tone: 'text-file-code', label: 'SQL script', tag: 'SQL' },
    md: { tone: 'text-file-text', label: 'Markdown', tag: 'MD' },
    txt: { tone: 'text-file-text', label: 'Text', glyph: TextLinesIcon },
    csv: { tone: 'text-file-sheet', label: 'CSV', tag: 'CSV' },
    xlsx: SHEET,
    xls: SHEET,
    docx: { tone: 'text-file-doc', label: 'Word document', glyph: TextLinesIcon },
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

const OTHER: FileType = { tone: 'text-file-other', label: 'File', glyph: TextLinesIcon }

export const fileTypeOf = (path: string): FileType => TYPES[extensionOf(path)] ?? OTHER

interface FileTypeIconProps {
    path: string
    size?: 'sm' | 'md'
    className?: string
}

/**
 * A file's type at a glance: a coloured page with a folded corner, marked with the type (PDF, SQL) or a
 * glyph (a table for spreadsheets, a picture for images). Named for screen readers.
 */
export default function FileTypeIcon({ path, size = 'md', className }: FileTypeIconProps) {
    const { tone, label, tag, glyph: Glyph } = fileTypeOf(path)
    return (
        <span
            role="img"
            aria-label={label}
            className={classNames(
                'relative inline-block shrink-0',
                size === 'sm' ? 'h-8 w-6' : 'h-10 w-8',
                tone,
                className,
            )}
        >
            <svg viewBox="0 0 32 40" className="absolute inset-0 h-full w-full" aria-hidden>
                <path d="M4 0h18l10 10v26a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4V4a4 4 0 0 1 4-4z" fill="currentColor" />
                <path d="M22 0v7a3 3 0 0 0 3 3h7z" fill="white" fillOpacity={0.45} />
            </svg>
            <span
                aria-hidden
                className={classNames(
                    'absolute inset-x-0 bottom-[14%] flex justify-center leading-none font-bold text-white',
                    size === 'sm' ? 'text-[6px]' : tag && tag.length > 3 ? 'text-[7px]' : 'text-[8px]',
                )}
            >
                {Glyph ? <Glyph className={size === 'sm' ? 'text-xs' : 'text-base'} /> : tag}
            </span>
        </span>
    )
}
