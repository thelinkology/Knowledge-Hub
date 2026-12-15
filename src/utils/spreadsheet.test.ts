import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import { columnName, toCsv, toXlsx, type Sheet } from './spreadsheet'

const sheet: Sheet = {
    name: 'Entries',
    columns: [
        { header: 'Date', type: 'date' },
        { header: 'Client' },
        { header: 'Hours', type: 'hours' },
        { header: 'Description', width: 40 },
    ],
    rows: [
        ['2026-12-14', 'Smith & Sons, "Ltd"', 7.5, '=HYPERLINK("http://x")'],
        ['2026-12-15', 'Café', -1, null],
    ],
}

describe('toCsv', () => {
    it('quotes what needs it, keeps numbers, and never leaves a formula', () => {
        expect(toCsv(sheet)).toBe(
            '﻿Date,Client,Hours,Description\r\n' +
                `2026-12-14,"Smith & Sons, ""Ltd""",7.5,"'=HYPERLINK(""http://x"")"\r\n` +
                '2026-12-15,Café,-1,\r\n',
        )
    })
})

describe('toXlsx', () => {
    const read = (sheets: Sheet[]) =>
        Object.fromEntries(Object.entries(unzipSync(toXlsx(sheets))).map(([path, bytes]) => [path, strFromU8(bytes)]))

    it('names columns like Excel', () =>
        expect([0, 25, 26, 51, 52, 701, 702].map(columnName)).toEqual(['A', 'Z', 'AA', 'AZ', 'BA', 'ZZ', 'AAA']))

    it('writes dates and hours as numbers, and text as text', () => {
        const xml = read([sheet])['xl/worksheets/sheet1.xml']
        expect(xml).toContain('<c r="A2" s="3"><v>46370</v></c>') // 14 Dec 2026
        expect(xml).toContain('<c r="C2" s="2"><v>7.5</v></c>')
        expect(xml).toContain('Smith &amp; Sons, &quot;Ltd&quot;')
        expect(xml).toContain('=HYPERLINK(')
        expect(xml).not.toContain('<f>')
        expect(xml).not.toContain('r="D3"')
        expect(xml).toContain('<autoFilter ref="A1:D3"/>')
    })

    it('gives every sheet a part and a valid, unique name', () => {
        const parts = read([
            { ...sheet, name: 'By client/task: hours and minutes of everyone' },
            { ...sheet, name: 'By client/task: hours and minutes of everyone' },
            { ...sheet, name: 'Empty', rows: [] },
        ])
        const names = [...parts['xl/workbook.xml'].matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1])
        expect(names).toHaveLength(3)
        expect(new Set(names).size).toBe(3)
        for (const name of names) expect(name.length).toBeLessThanOrEqual(31)
        expect(parts['xl/worksheets/sheet3.xml']).not.toContain('autoFilter')
        expect(Object.keys(parts).filter((p) => p.startsWith('xl/worksheets/'))).toHaveLength(3)
    })
})
