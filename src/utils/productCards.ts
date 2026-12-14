/*
 * The illustrations "Browse by product" cards show. They're built in (public/product-cards/<key>.png, drawn from
 * public/product-cards/src/<key>.svg), so a card never waits for an upload: a product shows the one its
 * administrator picked (stored as its path in `products.logo_url`), else the one made for its code, else an
 * image linked before images were built in, else its initials.
 */

export const PRODUCT_CARD_IMAGES = [
    { key: 'acterys', label: 'Acterys' },
    { key: 'bpp', label: 'BPP' },
    { key: 'microsoft-fabric', label: 'Microsoft Fabric' },
    { key: 'power-bi', label: 'Power BI' },
    { key: 'power-platform', label: 'Power Platform' },
    { key: 'ai-copilot', label: 'AI & Copilot' },
    { key: 'data-warehouse', label: 'Data warehouse' },
    { key: 'erp-finance', label: 'ERP & finance' },
    { key: 'excel-modelling', label: 'Excel modelling' },
    { key: 'generic-analytics', label: 'Analytics' },
    { key: 'integration-api', label: 'Integration & APIs' },
    { key: 'security-governance', label: 'Security & governance' },
] as const

export type ProductCardImageKey = (typeof PRODUCT_CARD_IMAGES)[number]['key']

export const productCardImagePath = (key: ProductCardImageKey) => `/product-cards/${key}.png`

const BUILT_IN = new Set<string>(PRODUCT_CARD_IMAGES.map((image) => productCardImagePath(image.key)))

/** A built-in illustration's path (what a picked image is stored as) */
export const isBuiltInCardImage = (url: string) => BUILT_IN.has(url)

/** The illustration made for a product code (codes as they're typed in Administration → Products) */
const IMAGE_FOR_CODE: Record<string, ProductCardImageKey> = {
    acterys: 'acterys',
    bpp: 'bpp',
    fabric: 'microsoft-fabric',
    'microsoft-fabric': 'microsoft-fabric',
    'power-bi': 'power-bi',
    powerbi: 'power-bi',
    'power-platform': 'power-platform',
    powerplatform: 'power-platform',
}

/** The built-in illustration for this product code, if there is one */
export const defaultCardImage = (code: string): string => {
    const key = IMAGE_FOR_CODE[code.trim().toLowerCase()]
    return key ? productCardImagePath(key) : ''
}

/** What the product's card shows: a picked built-in image, the code's own, an older linked image, or '' (initials) */
export function productCardImage(product: { code: string; logoUrl: string }): string {
    if (isBuiltInCardImage(product.logoUrl)) return product.logoUrl
    return defaultCardImage(product.code) || product.logoUrl
}
