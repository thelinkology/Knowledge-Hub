import classNames from '@/utils/classNames'
import { portalShortName } from '@/configs/app.config'
import type { CommonProps } from '@/@types/common'

export interface LogoProps extends CommonProps {
    type?: 'full' | 'streamline'
    mode?: 'light' | 'dark'
    imgClass?: string
    /** Height of the mark in px */
    size?: number
}

/*
 * Seek: a magnifying glass with Athena's A in the lens (searching the knowledge base). The lens is a ring (two
 * circles, evenodd) with its handle; the A is the accent. Same shapes as scripts/generate-brand-assets.mjs,
 * which makes the favicon, app icons and lockups in public/ — keep the two in step.
 */
const circle = (cx: number, cy: number, r: number) =>
    `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`
const MARK_BODY = `${circle(27, 27, 19)}${circle(27, 27, 13)}M38.17 43.83L53.17 58.83L58.83 53.17L43.83 38.17Z`
const MARK_ACCENT = 'M27 17L35.5 36H31L27 27L23 36H18.5Z'

interface LogoMarkProps {
    size?: number
    className?: string
    /** `tile` (default): the app icon, a white glass on the purple tile. `plain`: the glass alone in the brand ink */
    variant?: 'tile' | 'plain'
}

/** The brand mark */
export function LogoMark({ size = 32, className, variant = 'tile' }: LogoMarkProps) {
    if (variant === 'plain') {
        return (
            <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden>
                <path d={MARK_BODY} fill="var(--brand-ink)" fillRule="evenodd" />
                <path d={MARK_ACCENT} fill="var(--brand-accent)" />
            </svg>
        )
    }
    return (
        <span
            aria-hidden
            className={classNames('brand-tile', className)}
            style={{ width: size, height: size, borderRadius: Math.round(size * 0.26) }}
        >
            <svg viewBox="0 0 64 64" width={Math.round(size * 0.74)} height={Math.round(size * 0.74)}>
                <path d={MARK_BODY} fill="var(--brand-on-tile)" fillRule="evenodd" />
                <path d={MARK_ACCENT} fill="var(--brand-ink-on-tile)" />
            </svg>
        </span>
    )
}

const Logo = ({ type = 'full', className, imgClass, size = 32, style }: LogoProps) => (
    <div className={classNames('logo flex items-center gap-2.5', className)} style={style}>
        <LogoMark size={size} className={imgClass} />
        {type === 'full' && (
            <span className="text-[15px] leading-tight font-bold text-gray-900 dark:text-gray-50">
                {portalShortName}
            </span>
        )}
    </div>
)

export default Logo
