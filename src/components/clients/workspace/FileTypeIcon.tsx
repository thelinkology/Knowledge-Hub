import type { IconType } from 'react-icons'
import {
    CodeFileIcon,
    CsvFileIcon,
    FileIcon,
    HtmlFileIcon,
    ImageIcon,
    JsonFileIcon,
    MarkdownFileIcon,
    PdfFileIcon,
    SlidesFileIcon,
    SpreadsheetFileIcon,
    SqlFileIcon,
    WordFileIcon,
    ZipFileIcon,
} from '@/configs/icons.config'
import { extensionOf } from '@/utils/clientFiles'
import classNames from '@/utils/classNames'

interface FileType {
    icon: IconType
    /** Token colours only */
    tone: string
    label: string
}

const TYPES: Record<string, FileType> = {
    pdf: { icon: PdfFileIcon, tone: 'bg-error-subtle text-error', label: 'PDF' },
    html: { icon: HtmlFileIcon, tone: 'bg-primary-subtle text-primary', label: 'HTML page' },
    htm: { icon: HtmlFileIcon, tone: 'bg-primary-subtle text-primary', label: 'HTML page' },
    sql: { icon: SqlFileIcon, tone: 'bg-info-subtle text-info', label: 'SQL script' },
    md: {
        icon: MarkdownFileIcon,
        tone: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200',
        label: 'Markdown',
    },
    csv: { icon: CsvFileIcon, tone: 'bg-success-subtle text-success', label: 'CSV' },
    xlsx: { icon: SpreadsheetFileIcon, tone: 'bg-success-subtle text-success', label: 'Excel workbook' },
    xls: { icon: SpreadsheetFileIcon, tone: 'bg-success-subtle text-success', label: 'Excel workbook' },
    docx: { icon: WordFileIcon, tone: 'bg-info-subtle text-info', label: 'Word document' },
    pptx: { icon: SlidesFileIcon, tone: 'bg-warning-subtle text-warning', label: 'PowerPoint' },
    zip: { icon: ZipFileIcon, tone: 'bg-gold-subtle text-gold', label: 'Zip archive' },
    json: { icon: JsonFileIcon, tone: 'bg-gold-subtle text-gold', label: 'JSON' },
    png: { icon: ImageIcon, tone: 'bg-success-subtle text-success', label: 'Image' },
    jpg: { icon: ImageIcon, tone: 'bg-success-subtle text-success', label: 'Image' },
    jpeg: { icon: ImageIcon, tone: 'bg-success-subtle text-success', label: 'Image' },
    gif: { icon: ImageIcon, tone: 'bg-success-subtle text-success', label: 'Image' },
    webp: { icon: ImageIcon, tone: 'bg-success-subtle text-success', label: 'Image' },
    py: { icon: CodeFileIcon, tone: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200', label: 'Script' },
    ps1: { icon: CodeFileIcon, tone: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200', label: 'Script' },
    dax: { icon: CodeFileIcon, tone: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200', label: 'Script' },
}

const OTHER: FileType = {
    icon: FileIcon,
    tone: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300',
    label: 'File',
}

export const fileTypeOf = (path: string): FileType => TYPES[extensionOf(path)] ?? OTHER

interface FileTypeIconProps {
    path: string
    size?: 'sm' | 'md'
    className?: string
}

/** A file's type at a glance: a tinted tile with the type's icon (named for screen readers) */
export default function FileTypeIcon({ path, size = 'md', className }: FileTypeIconProps) {
    const { icon: Icon, tone, label } = fileTypeOf(path)
    return (
        <span
            role="img"
            aria-label={label}
            className={classNames(
                'flex shrink-0 items-center justify-center rounded-lg',
                size === 'sm' ? 'h-8 w-8 text-lg' : 'h-10 w-10 text-2xl',
                tone,
                className,
            )}
        >
            <Icon aria-hidden />
        </span>
    )
}
