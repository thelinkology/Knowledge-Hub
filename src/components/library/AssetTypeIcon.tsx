import FileTypeIcon, { type FileType } from '@/components/clients/workspace/FileTypeIcon'
import navigationIcon from '@/configs/icons.config'
import { assetKindIcon, assetKindLabel, codeLanguageLabel, type AssetSummary } from '@/@types/library/Asset'

/** A snippet's language on the page: a short tag and a colour of its own */
const LANGUAGE_TYPES: Record<string, Pick<FileType, 'tone' | 'tag'>> = {
    sql: { tone: 'text-file-code', tag: 'SQL' },
    dax: { tone: 'text-file-archive', tag: 'DAX' },
    m: { tone: 'text-file-text', tag: 'M' },
    python: { tone: 'text-file-doc', tag: 'PY' },
    powershell: { tone: 'text-file-web', tag: 'PS1' },
    json: { tone: 'text-file-slides', tag: 'JSON' },
    yaml: { tone: 'text-file-other', tag: 'YAML' },
    csharp: { tone: 'text-file-web', tag: 'C#' },
    javascript: { tone: 'text-file-archive', tag: 'JS' },
}

/** Without a snippet language: the kind's own colour and glyph */
const KIND_TONES: Record<AssetSummary['kind'], string> = {
    script: 'text-file-code',
    reference_architecture: 'text-file-web',
    demo_asset: 'text-file-slides',
    component: 'text-file-text',
    template: 'text-file-doc',
}

/** How a library asset looks as a file: its snippet's language (SQL, DAX, PY…) or, failing that, its kind */
export function assetFileType({ kind, codeLanguage }: Pick<AssetSummary, 'kind' | 'codeLanguage'>): FileType {
    const language = LANGUAGE_TYPES[codeLanguage]
    if (language) return { ...language, label: `${assetKindLabel[kind]}, ${codeLanguageLabel[codeLanguage]}` }
    return { tone: KIND_TONES[kind], label: assetKindLabel[kind], glyph: navigationIcon[assetKindIcon[kind]] }
}

interface AssetTypeIconProps {
    asset: Pick<AssetSummary, 'kind' | 'codeLanguage'>
    size?: 'sm' | 'md' | 'lg'
    className?: string
}

/** A library asset's type at a glance, drawn like a file in the client file browser */
export default function AssetTypeIcon({ asset, size, className }: AssetTypeIconProps) {
    return <FileTypeIcon type={assetFileType(asset)} size={size} className={className} />
}
