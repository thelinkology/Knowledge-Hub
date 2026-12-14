import { describe, expect, it } from 'vitest'
import { ViewAsSchema } from './ViewAs'

const CLIENT = '0b0e3c1a-7c9f-4a51-9d55-6b1f8f0c2d11'

describe('ViewAsSchema', () => {
    it('needs a client for a client account', () => {
        expect(ViewAsSchema.safeParse({ role: 'viewer', clientIds: [] }).success).toBe(false)
        expect(ViewAsSchema.safeParse({ role: 'viewer', clientIds: [CLIENT] }).success).toBe(true)
    })

    it('views as an editor without clients', () => {
        expect(ViewAsSchema.parse({ role: 'editor' })).toEqual({ role: 'editor', clientIds: [] })
    })

    it('never views as an administrator, or with malformed ids', () => {
        expect(ViewAsSchema.safeParse({ role: 'admin', clientIds: [] }).success).toBe(false)
        expect(ViewAsSchema.safeParse({ role: 'viewer', clientIds: ['contoso'] }).success).toBe(false)
    })
})
