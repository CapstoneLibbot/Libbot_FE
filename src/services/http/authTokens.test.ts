import { describe, expect, it } from 'vitest'

import {
  isAdminRole,
  isLibrarianRole,
  parseAuthSession,
} from './authTokens'

function makeToken(claims: Record<string, unknown>) {
  const bytes = new TextEncoder().encode(JSON.stringify(claims))
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('')
  const payload = btoa(binary)
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
  return `header.${payload}.signature`
}

describe('parseAuthSession', () => {
  it('reads the account identity and numeric role claims', () => {
    expect(parseAuthSession(makeToken({
      sub: 'account-123',
      username: 'thuthu',
      role: 2,
    }))).toEqual({
      id: 'account-123',
      username: 'thuthu',
      fullName: null,
      role: 2,
    })
  })

  it('supports .NET claims, text roles, and login username fallback', () => {
    const session = parseAuthSession(makeToken({
      'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier': 'account-456',
      'http://schemas.microsoft.com/ws/2008/06/identity/claims/role': 'Admin',
    }), 'admin-login')

    expect(session).toMatchObject({ id: 'account-456', username: 'admin-login', role: 'Admin' })
    expect(isAdminRole(session?.role ?? null)).toBe(true)
    expect(isLibrarianRole('Librarian')).toBe(true)
  })

  it('returns null for missing or malformed tokens', () => {
    expect(parseAuthSession(null)).toBeNull()
    expect(parseAuthSession('not-a-jwt')).toBeNull()
  })
})
