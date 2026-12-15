import Tag from '@/components/ui/Tag'

/** Whether hours come out of the client's bucket */
export default function ScopeTag({ scoped }: { scoped: boolean }) {
    return (
        <Tag
            className={
                scoped
                    ? 'border-transparent bg-primary-subtle whitespace-nowrap text-primary dark:bg-primary-subtle dark:text-primary'
                    : 'border-transparent bg-gold-subtle whitespace-nowrap text-gold dark:bg-gold-subtle dark:text-gold'
            }
        >
            {scoped ? 'Scoped' : 'Not scoped'}
        </Tag>
    )
}
