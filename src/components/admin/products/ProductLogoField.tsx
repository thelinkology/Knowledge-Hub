'use client'

import { useFormContext, useWatch } from 'react-hook-form'
import { FormItem } from '@/components/ui/Form'
import ProductLogo from '@/components/shared/ProductLogo'
import { CheckIcon } from '@/configs/icons.config'
import { PRODUCT_CARD_IMAGES, defaultCardImage, isBuiltInCardImage, productCardImagePath } from '@/utils/productCards'
import classNames from '@/utils/classNames'
import type { ProductInput } from '@/@types/products/Product'
import type { ReactNode } from 'react'

/**
 * The product's image on "Browse by product" cards: one of the built-in illustrations (utils/productCards), or
 * Automatic — the one made for the product's code, else its initials in its colour. An image uploaded or linked
 * before images were built in stays offered until another is picked.
 */
export default function ProductLogoField() {
    const {
        setValue,
        formState: { errors },
    } = useFormContext<ProductInput>()
    const [name, code, theme, logoUrl] = useWatch<ProductInput, ['name', 'code', 'theme', 'logoUrl']>({
        name: ['name', 'code', 'theme', 'logoUrl'],
    })
    const pick = (url: string) => setValue('logoUrl', url, { shouldDirty: true, shouldValidate: true })
    const current = logoUrl ?? ''
    const automatic = defaultCardImage(code ?? '')
    const older = current && !isBuiltInCardImage(current) ? current : ''

    return (
        <FormItem label="Card image" invalid={!!errors.logoUrl} errorMessage={errors.logoUrl?.message}>
            <div role="radiogroup" aria-label="Card image" className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                <Choice label="Automatic" selected={current === ''} onPick={() => pick('')}>
                    {automatic ? (
                        <img src={automatic} alt="" className="max-h-12 max-w-full object-contain" />
                    ) : (
                        <ProductLogo product={{ name: name?.trim() || 'Product', theme, logoUrl: '' }} size={36} />
                    )}
                </Choice>
                {older && (
                    <Choice label="Current image" selected onPick={() => pick(older)}>
                        <img src={older} alt="" className="max-h-12 max-w-full object-contain" />
                    </Choice>
                )}
                {PRODUCT_CARD_IMAGES.map((image) => {
                    const path = productCardImagePath(image.key)
                    return (
                        <Choice
                            key={image.key}
                            label={image.label}
                            selected={current === path}
                            onPick={() => pick(path)}
                        >
                            <img src={path} alt="" className="max-h-12 max-w-full object-contain" loading="lazy" />
                        </Choice>
                    )
                })}
            </div>
            <p className="mt-2 text-xs text-gray-500">
                Shown centred under the card’s text on Home and Knowledge. Automatic uses the illustration made for this
                product’s code{automatic ? '' : ' (there isn’t one for this code yet, so the card shows its initials)'}.
            </p>
        </FormItem>
    )
}

function Choice({
    label,
    selected,
    onPick,
    children,
}: {
    label: string
    selected: boolean
    onPick: () => void
    children: ReactNode
}) {
    return (
        <button
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={onPick}
            className={classNames(
                'relative flex flex-col items-center gap-1 rounded-xl border bg-white p-2 text-center transition-colors focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none dark:bg-gray-800',
                selected
                    ? 'border-primary ring-1 ring-primary'
                    : 'border-gray-200 hover:border-gray-300 dark:border-gray-700 dark:hover:border-gray-600',
            )}
        >
            <span className="flex h-12 w-full items-center justify-center">{children}</span>
            <span className="line-clamp-1 text-xs text-gray-600 dark:text-gray-300">{label}</span>
            {selected && (
                <CheckIcon
                    aria-hidden
                    className="absolute top-1 right-1 rounded-full bg-primary-solid p-0.5 text-sm text-on-primary-solid"
                />
            )}
        </button>
    )
}
