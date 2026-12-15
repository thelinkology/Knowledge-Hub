import { apiAuthHandler, readQuery } from '@/server/routes/api'
import { getFileResponse } from '@/server/utils/response'
import { exportTime } from '@/server/actions/time/report'
import { TimeExportQuerySchema } from '@/@types/time/TimeEntry'

/** The hours report as an Excel workbook or a CSV file (?format=xlsx|csv, and the report's filters) */
export const GET = apiAuthHandler('clients.read', async (req) =>
    getFileResponse(await exportTime(TimeExportQuerySchema.parse(readQuery(req)))),
)
