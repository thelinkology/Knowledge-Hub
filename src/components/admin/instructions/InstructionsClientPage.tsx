'use client'

import { useState } from 'react'
import PageHeader from '@/components/shared/PageHeader'
import EmptyState from '@/components/shared/EmptyState'
import Loading from '@/components/shared/Loading'
import ProductInstructions from '@/components/instructions/ProductInstructions'
import ProductSwitcher from '@/components/instructions/ProductSwitcher'
import navigationIcon from '@/configs/icons.config'
import { homePath } from '@/configs/app.config'
import { useProductsStore } from '@/stores/AppStores'
import { usePageBreadcrumbs } from '@/utils/hooks/useBreadcrumbs'

/** Administrators: the general instructions agents follow for each product, versioned */
export default function InstructionsClientPage() {
    usePageBreadcrumbs([{ label: 'Home', href: homePath }, { label: 'Agent instructions' }])
    const products = useProductsStore((s) => s.data)
    const active = (products ?? []).filter((p) => p.active)
    const [picked, setPicked] = useState<string | null>(null)
    const product = active.find((p) => p.id === picked) ?? active[0]

    return (
        <>
            <PageHeader
                eyebrow="Administration"
                title="Agent instructions"
                description="The general instructions Copilot Studio and Claude follow for each product. Each client adds its own on the client’s Instructions tab. Every save is a version you can restore."
            />
            {!products ? (
                <Loading loading message="Loading products…" />
            ) : !product ? (
                <EmptyState
                    icon={navigationIcon.products}
                    title="No active products"
                    description="Add or activate a product in Administration › Products first."
                />
            ) : (
                <>
                    <ProductSwitcher products={active} value={product.id} onChange={setPicked} />
                    <ProductInstructions key={product.id} productId={product.id} productName={product.name} />
                </>
            )}
        </>
    )
}
