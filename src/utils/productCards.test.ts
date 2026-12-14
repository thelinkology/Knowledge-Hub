import { describe, expect, it } from 'vitest'
import { defaultCardImage, isBuiltInCardImage, productCardImage, productCardImagePath } from './productCards'

describe('product card images', () => {
    it('knows the built-in illustrations', () => {
        expect(isBuiltInCardImage('/product-cards/power-bi.png')).toBe(true)
        expect(isBuiltInCardImage('/product-cards/unknown.png')).toBe(false)
        expect(isBuiltInCardImage('/api/media/0b0e3c1a-7c9f-4a51-9d55-6b1f8f0c2d11')).toBe(false)
    })

    it('finds the illustration made for a product code', () => {
        expect(defaultCardImage('fabric')).toBe(productCardImagePath('microsoft-fabric'))
        expect(defaultCardImage(' Power-BI ')).toBe(productCardImagePath('power-bi'))
        expect(defaultCardImage('sap')).toBe('')
    })

    it('prefers a picked image, then the code’s own, then an older link, then initials', () => {
        const picked = productCardImagePath('ai-copilot')
        expect(productCardImage({ code: 'acterys', logoUrl: picked })).toBe(picked)
        expect(productCardImage({ code: 'acterys', logoUrl: '/api/media/0b0e3c1a-7c9f-4a51-9d55-6b1f8f0c2d11' })).toBe(
            productCardImagePath('acterys'),
        )
        expect(productCardImage({ code: 'sap', logoUrl: 'https://example.com/sap.png' })).toBe(
            'https://example.com/sap.png',
        )
        expect(productCardImage({ code: 'sap', logoUrl: '' })).toBe('')
    })
})
