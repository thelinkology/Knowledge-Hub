'use client'

import classNames from '../utils/classNames'
import { useTabs } from './context'
import useCallbackRef from '../hooks/useCallbackRef'
import type { CommonProps } from '../@types/common'
import type { TabsValue } from './context'
import type { FocusEventHandler, KeyboardEvent, PointerEventHandler, ReactNode, Ref } from 'react'

export interface TabNavProps extends CommonProps {
    disabled?: boolean
    icon?: string | ReactNode
    ref?: Ref<HTMLDivElement>
    value: TabsValue
    /** Hover and focus: e.g. start loading a tab's code before it is chosen */
    onPointerEnter?: PointerEventHandler<HTMLDivElement>
    onFocus?: FocusEventHandler<HTMLDivElement>
    /** Every click (or Enter / Space) on this tab, also when it's already chosen: e.g. go back to the top of what it shows */
    onPick?: () => void
}

const TabNav = (props: TabNavProps) => {
    const { value: valueProp, disabled, className, icon, children, ref, onPick, ...rest } = props

    const { value, onValueChange, variant } = useTabs()
    const isSelected = valueProp === value

    const onTabNavClick = useCallbackRef(() => {
        if (!isSelected && !disabled) {
            onValueChange?.(valueProp)
        }
    })

    const onTabNavPick = useCallbackRef(() => {
        if (!disabled) onPick?.()
        onTabNavClick()
    })

    const onTabNavKeyDown = useCallbackRef((event: KeyboardEvent<HTMLDivElement>) => {
        if (!disabled && (event.key === 'Enter' || event.key === ' ')) onPick?.()
        onTabNavClick()
    })

    const tabNavClass = classNames(
        'tab-nav',
        `tab-nav-${variant}`,
        isSelected && `tab-nav-active`,
        isSelected && variant !== 'pill' && `text-primary`,
        isSelected && variant === 'underline' && `border-primary`,
        isSelected && variant === 'pill' && `bg-primary text-neutral`,
        disabled && 'tab-nav-disabled',
        !disabled && !isSelected && `hover:text-primary`,
        className,
    )

    return (
        <div
            ref={ref}
            className={tabNavClass}
            role="tab"
            aria-selected={isSelected}
            tabIndex={0}
            onClick={onTabNavPick}
            onKeyDown={onTabNavKeyDown}
            {...rest}
        >
            {icon && <div className="tab-nav-icon">{icon}</div>}
            {children}
        </div>
    )
}

export default TabNav
