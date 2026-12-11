import type { MetadataRoute } from 'next'
import { portalName, portalShortName, portalTagline } from '@/configs/app.config'

/** The web app manifest: name and the Seek mark icons (public/, from scripts/generate-brand-assets.mjs) */
export default function manifest(): MetadataRoute.Manifest {
    return {
        name: portalName,
        short_name: portalShortName,
        description: portalTagline,
        start_url: '/',
        display: 'standalone',
        background_color: '#f5f7fb',
        theme_color: '#8454fc',
        icons: [
            { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
            { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: '/brand/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
    }
}
