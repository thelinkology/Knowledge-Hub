import { strToU8, zipSync } from 'fflate'
import { daysBetween } from '@/utils/calendar'

/*
 * Tables as files people open in Excel: CSV (one table) and .xlsx (a sheet per table, with real numbers and dates, a
 * bold header that stays in view, and filters). An .xlsx is a zip of XML parts (OOXML); only what Excel needs to open
 * it is written.
 */

export type SheetValue = string | number | null

export interface SheetColumn {
    header: string
    /** 'date' takes YYYY-MM-DD, 'hours' a number shown with two decimals */
    type?: 'text' | 'number' | 'hours' | 'date' | 'percent'
    /** In characters */
    width?: number
}

export interface Sheet {
    /** The tab's name */
    name: string
    columns: SheetColumn[]
    rows: SheetValue[][]
}

// ── CSV ───────────────────────────────────────────────────────────────────────────────────────────

/** Text a spreadsheet would run as a formula is kept as text (a leading '), so a description can't do anything */
const asText = (value: string) => (/^[=+\-@\t\r]/.test(value) ? `'${value}` : value)

function csvCell(value: SheetValue): string {
    if (value === null) return ''
    if (typeof value === 'number') return String(value)
    const text = asText(value)
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/** The table as CSV, with the mark that makes Excel read it as UTF-8 */
export const toCsv = ({ columns, rows }: Sheet) =>
    `﻿${[columns.map((c) => c.header), ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`

// ── XLSX ──────────────────────────────────────────────────────────────────────────────────────────

const escapeXml = (text: string) =>
    text
        // Control characters aren't allowed in XML at all
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')

/** 0 → A, 25 → Z, 26 → AA */
export function columnName(index: number): string {
    let name = ''
    for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name
    return name
}

/** Excel counts days from 30 Dec 1899 */
const excelDate = (day: string) => daysBetween('1899-12-30', day)

/** Places in the style list below (cellXfs) */
const STYLE = { text: 0, header: 1, hours: 2, date: 3, percent: 4, number: 0 } as const

const STYLES = `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="yyyy\\-mm\\-dd"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE9EDF5"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="5"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="165" applyNumberFormat="1"/><xf numFmtId="9" applyNumberFormat="1"/></cellXfs></styleSheet>`

function cellXml(value: SheetValue, ref: string, type: SheetColumn['type'] = 'text'): string {
    if (value === null || value === '') return ''
    if (type === 'date' && typeof value === 'string') {
        return `<c r="${ref}" s="${STYLE.date}"><v>${excelDate(value)}</v></c>`
    }
    if (typeof value === 'number') return `<c r="${ref}" s="${STYLE[type]}"><v>${value}</v></c>`
    return textXml(value, ref)
}

/** Text is stored as text, so nothing in it runs as a formula */
const textXml = (value: string, ref: string, style: number = STYLE.text) =>
    `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`

function sheetXml({ columns, rows }: Sheet): string {
    const lastColumn = columnName(columns.length - 1)
    const cols = columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width ?? 14}" customWidth="1"/>`)
    const header = columns.map((c, i) => textXml(c.header, `${columnName(i)}1`, STYLE.header))
    const body = rows.map(
        (row, r) =>
            `<row r="${r + 2}">${row.map((value, i) => cellXml(value, `${columnName(i)}${r + 2}`, columns[i]?.type)).join('')}</row>`,
    )
    return `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols.join('')}</cols><sheetData><row r="1">${header.join('')}</row>${body.join('')}</sheetData>${rows.length ? `<autoFilter ref="A1:${lastColumn}${rows.length + 1}"/>` : ''}</worksheet>`
}

/** Tab names: 31 characters at most, without \ / ? * [ ] : and never twice */
function sheetNames(sheets: readonly Sheet[]): string[] {
    const taken = new Set<string>()
    return sheets.map(({ name }) => {
        const base =
            name
                .replace(/[\\/?*[\]:]/g, ' ')
                .trim()
                .slice(0, 31) || 'Sheet'
        let unique = base
        for (let n = 2; taken.has(unique.toLowerCase()); n++) unique = `${base.slice(0, 31 - ` ${n}`.length)} ${n}`
        taken.add(unique.toLowerCase())
        return unique
    })
}

/** The tables as an Excel workbook, one sheet each */
export function toXlsx(sheets: readonly Sheet[]): Uint8Array {
    const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
    const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml'
    const names = sheetNames(sheets)
    const each = (part: (n: number, i: number) => string) => sheets.map((_, i) => part(i + 1, i)).join('')
    const parts: Record<string, string> = {
        '[Content_Types].xml': `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/>${each((n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${TYPE}.worksheet+xml"/>`)}</Types>`,
        '_rels/.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
        'xl/workbook.xml': `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}"><sheets>${each((n, i) => `<sheet name="${escapeXml(names[i])}" sheetId="${n}" r:id="rId${n}"/>`)}</sheets></workbook>`,
        'xl/_rels/workbook.xml.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${each((n) => `<Relationship Id="rId${n}" Type="${REL}/worksheet" Target="worksheets/sheet${n}.xml"/>`)}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
        'xl/styles.xml': STYLES,
    }
    sheets.forEach((sheet, i) => (parts[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(sheet)))
    return zipSync(Object.fromEntries(Object.entries(parts).map(([path, xml]) => [path, strToU8(XML + xml)])))
}
