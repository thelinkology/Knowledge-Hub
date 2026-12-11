import { useMemo } from 'react'
import { splitMentions, type MentionPerson } from '@/utils/mentions'
import classNames from '@/utils/classNames'

interface MentionTextProps {
    text: string
    /** The people who may be mentioned (their mentions show in bold) */
    people: readonly MentionPerson[]
    className?: string
}

/** Plain text with its line breaks and @mentions in bold; never rendered as HTML */
export default function MentionText({ text, people, className }: MentionTextProps) {
    const segments = useMemo(() => splitMentions(text, people), [text, people])
    return (
        <p className={classNames('text-sm break-words whitespace-pre-wrap', className)}>
            {segments.map((segment, i) =>
                segment.personId ? (
                    <strong key={i} className="font-semibold text-gray-900 dark:text-gray-100">
                        {segment.text}
                    </strong>
                ) : (
                    <span key={i}>{segment.text}</span>
                ),
            )}
        </p>
    )
}
