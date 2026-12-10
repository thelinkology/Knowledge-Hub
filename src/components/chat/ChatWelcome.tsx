'use client'

import navigationIcon from '@/configs/icons.config'
import type { NavigationIconKey } from '@/configs/icons.config'

interface Suggestion {
    text: string
    icon: NavigationIconKey
    /** Icon colour (light and dark) */
    tone: string
}

const SUGGESTIONS: Suggestion[] = [
    {
        text: 'Where does the latest build stand for each active client?',
        icon: 'clients',
        tone: 'text-emerald-600 dark:text-emerald-400',
    },
    {
        text: 'Which decisions are still open, and who needs to make them?',
        icon: 'decisions',
        tone: 'text-amber-600 dark:text-amber-400',
    },
    {
        text: 'Find the setup steps for the GL planning pattern in the knowledge base',
        icon: 'knowledge',
        tone: 'text-primary',
    },
    {
        text: 'Which library scripts can I reuse for a budget approval workflow?',
        icon: 'script',
        tone: 'text-violet-600 dark:text-violet-400',
    },
]

interface ChatWelcomeProps {
    name: string
    disabled: boolean
    onAsk: (question: string) => void
}

/** A new chat: the greeting and a few questions to start from */
export default function ChatWelcome({ name, disabled, onAsk }: ChatWelcomeProps) {
    const firstName = name.trim().split(/\s+/)[0] || 'there'
    return (
        <div className="mx-auto flex w-full max-w-4xl flex-col justify-center px-2 py-8 sm:px-6 lg:py-12">
            <h2 className="text-4xl font-semibold tracking-tight sm:text-5xl">
                <span className="bg-gradient-to-r from-primary via-violet-500 to-rose-400 bg-clip-text text-transparent">
                    Hello, {firstName}
                </span>
            </h2>
            <p className="mt-2 text-2xl text-gray-800 sm:text-3xl dark:text-gray-100">How can I help you today?</p>
            <p className="mt-3 max-w-2xl text-sm text-gray-500 dark:text-gray-400">
                Ask about the knowledge base, the library or any client: builds, files, decisions, tasks, intakes and
                BRDs. Answers link to the pages they come from.
            </p>
            <ul className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {SUGGESTIONS.map((s) => (
                    <li key={s.text}>
                        <button
                            type="button"
                            disabled={disabled}
                            onClick={() => onAsk(s.text)}
                            className="group flex h-full min-h-40 w-full flex-col justify-between rounded-2xl bg-gray-100 p-5 text-left text-gray-800 transition-colors hover:bg-gray-200 focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700"
                        >
                            <span className="text-[15px] leading-6">{s.text}</span>
                            <span
                                aria-hidden
                                className={`mt-6 flex h-10 w-10 items-center justify-center rounded-full bg-white text-xl shadow-sm dark:bg-gray-900 ${s.tone}`}
                            >
                                {navigationIcon[s.icon]}
                            </span>
                        </button>
                    </li>
                ))}
            </ul>
        </div>
    )
}
