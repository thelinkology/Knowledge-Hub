import type { Metadata } from 'next'
import { requirePagePermission } from '@/server/actions/auth'
import InstructionsClientPage from '@/components/admin/instructions/InstructionsClientPage'

export const metadata: Metadata = { title: 'Agent instructions' }

export default async function InstructionsPage() {
    await requirePagePermission('settings.manage')
    return <InstructionsClientPage />
}
