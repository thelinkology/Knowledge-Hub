import '@/assets/styles/app.css'
import { Inter } from 'next/font/google'
import type { Metadata, Viewport } from 'next'
import EmotionRegistry from '@/components/template/Theme/EmotionRegistry'
import ThemeProvider from '@/components/template/Theme/ThemeProvider'
import SWRAppConfig from '@/components/swr/SWRAppConfig'
import { getTheme } from '@/server/actions/theme'
import { themeConfig } from '@/configs/theme.config'
import { portalName, portalShortName, portalTagline } from '@/configs/app.config'
import classNames from '@/utils/classNames'
import type { ProviderProps } from '@/@types/common'

const bodyFont = Inter({ subsets: ['latin'], variable: '--font-body', display: 'swap' })

export const metadata: Metadata = {
    title: { default: portalName, template: `%s · ${portalShortName}` },
    description: `${portalName} — ${portalTagline} Client knowledge, reusable assets and BRDs in one place.`,
    // The Seek mark (scripts/generate-brand-assets.mjs makes these, and the web manifest's icons)
    icons: { icon: '/icon.svg', apple: '/apple-icon.png' },
    openGraph: {
        title: portalName,
        description: portalTagline,
        images: [{ url: '/brand/og-image.png', width: 1200, height: 630, alt: portalName }],
    },
}

export const viewport: Viewport = {
    themeColor: [
        { media: '(prefers-color-scheme: dark)', color: '#0b1222' },
        { media: '(prefers-color-scheme: light)', color: '#f5f7fb' },
    ],
}

export default async function RootLayout({ children }: ProviderProps) {
    const theme = await getTheme()
    const mode = theme.mode ?? themeConfig.mode
    return (
        <html
            lang="en"
            className={classNames(bodyFont.variable, mode === 'dark' && 'dark')}
            style={{ colorScheme: mode }}
            suppressHydrationWarning
        >
            <body>
                <EmotionRegistry>
                    <ThemeProvider theme={theme}>
                        <SWRAppConfig>{children}</SWRAppConfig>
                    </ThemeProvider>
                </EmotionRegistry>
            </body>
        </html>
    )
}
