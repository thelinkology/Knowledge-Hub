import UserAvatar from '@/components/shared/UserAvatar'
import classNames from '@/utils/classNames'

interface AvatarStackProps {
    people: { id: string; name: string }[]
    /** People beyond those shown, for "+3"; defaults to those not shown */
    total?: number
    /** How many avatars to show before "+n" */
    max?: number
    size?: number
    className?: string
}

/** Overlapping avatars with "+n" for the rest; the names are read out (and shown on hover) */
export default function AvatarStack({
    people,
    total = people.length,
    max = 4,
    size = 28,
    className,
}: AvatarStackProps) {
    const shown = people.slice(0, max)
    const more = Math.max(0, total - shown.length)
    const names = people.map((p) => p.name).join(', ')
    if (!total) return null
    return (
        <span
            className={classNames('inline-flex items-center', className)}
            title={more ? `${names} and ${more} more` : names}
        >
            <span className="sr-only">{more ? `${names} and ${more} more` : names}</span>
            {shown.map((person, i) => (
                <UserAvatar
                    key={person.id}
                    userId={person.id}
                    name={person.name}
                    size={size}
                    className={classNames('ring-2 ring-white dark:ring-gray-900', i > 0 && '-ml-2')}
                />
            ))}
            {more > 0 && (
                <span
                    aria-hidden
                    className="-ml-2 inline-flex items-center justify-center rounded-full bg-gray-200 font-semibold text-gray-700 ring-2 ring-white dark:bg-gray-700 dark:text-gray-200 dark:ring-gray-900"
                    style={{ width: size, height: size, fontSize: Math.max(10, size * 0.36) }}
                >
                    +{more}
                </span>
            )}
        </span>
    )
}
