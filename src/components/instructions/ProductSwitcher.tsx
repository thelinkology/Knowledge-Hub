'use client'

import Segment from '@/components/ui/Segment'
import type { Product } from '@/@types/products/Product'

interface ProductSwitcherProps {
    products: Product[]
    value: string | null
    onChange: (productId: string) => void
}

/** Picks the product whose instructions are shown (hidden when there is only one) */
export default function ProductSwitcher({ products, value, onChange }: ProductSwitcherProps) {
    if (products.length < 2) return null
    return (
        <Segment
            size="sm"
            value={value ?? undefined}
            onChange={(next) => {
                if (typeof next === 'string' && next) onChange(next)
            }}
            aria-label="Product"
            className="mb-4"
        >
            {products.map((product) => (
                <Segment.Item key={product.id} value={product.id} type="button">
                    {product.name}
                </Segment.Item>
            ))}
        </Segment>
    )
}
