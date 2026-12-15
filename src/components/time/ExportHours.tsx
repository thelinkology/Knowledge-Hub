'use client'

import Button from '@/components/ui/Button'
import Dropdown from '@/components/ui/Dropdown'
import { DownloadIcon, SpreadsheetIcon, TableIcon } from '@/configs/icons.config'
import { toastInfo } from '@/components/ui/toast/toast'
import { getTimeExportHref } from '@/services/time'
import type { TimeExportFormat, TimeReportQuery } from '@/@types/time/TimeEntry'

interface ExportHoursProps {
    query: TimeReportQuery
    disabled?: boolean
}

const FORMATS: { format: TimeExportFormat; label: string; hint: string; icon: typeof TableIcon }[] = [
    {
        format: 'xlsx',
        label: 'Excel workbook',
        hint: 'Totals by client, task and person, and every entry',
        icon: SpreadsheetIcon,
    },
    { format: 'csv', label: 'CSV file', hint: 'Every entry, one row each', icon: TableIcon },
]

/** Downloads what the report shows, with the same filters */
export default function ExportHours({ query, disabled }: ExportHoursProps) {
    const download = (format: TimeExportFormat) => {
        // The server names the file (Content-Disposition), so the page stays where it is
        const link = document.createElement('a')
        link.href = getTimeExportHref(query, format)
        link.download = ''
        link.click()
        toastInfo('Preparing the file. Your browser saves it when it is ready.')
    }
    return (
        <Dropdown
            placement="bottom-end"
            disabled={disabled}
            renderTitle={
                <Button size="sm" icon={<DownloadIcon />} disabled={disabled}>
                    Export
                </Button>
            }
        >
            {FORMATS.map(({ format, label, hint, icon: Icon }) => (
                <Dropdown.Item key={format} eventKey={format} className="h-auto py-2" onClick={() => download(format)}>
                    <span className="flex items-center gap-3 text-left">
                        <Icon aria-hidden className="shrink-0 text-xl text-primary" />
                        <span>
                            <span className="block font-semibold">{label}</span>
                            <span className="block text-xs font-normal text-gray-500 dark:text-gray-400">{hint}</span>
                        </span>
                    </span>
                </Dropdown.Item>
            ))}
        </Dropdown>
    )
}
