const BASE = 'https://return-to.invalid'

/**
 * Only same-site paths may be used as a destination after signing in (no open redirects). Browsers drop tabs and
 * line breaks from URLs and read "\" as "/", so "/\t/evil.example" would become "//evil.example": the value must
 * be plain, and must still resolve to this site once parsed.
 */
export function isSafeReturnPath(value: string | null | undefined): value is string {
    if (!value || value.length > 500 || !value.startsWith('/')) return false
    if (/[\u0000-\u001f\u007f\\\s]/.test(value) || value.startsWith('//')) return false
    try {
        return new URL(value, BASE).origin === BASE
    } catch {
        return false
    }
}

export const safeReturnPath = (value: string | null | undefined, fallback: string) =>
    isSafeReturnPath(value) ? value : fallback
