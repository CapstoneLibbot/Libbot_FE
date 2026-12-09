import axios, {
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from 'axios'

import { ENV } from '@/config/env'

const ACCESS_TOKEN_KEY = 'access_token'
const REFRESH_TOKEN_KEY = 'refresh_token'
const AUTH_USERNAME_KEY = 'auth_username'

type TokenPair = {
  accessToken: string
  refreshToken: string
}

export interface AuthSession {
  id: string | null
  username: string | null
  fullName: string | null
  role: string | number | null
}

type RefreshResponse = {
  data?: TokenPair
  Data?: TokenPair
  success?: boolean
  Success?: boolean
}

type RetriableRequest = InternalAxiosRequestConfig & {
  _authRetry?: boolean
}

let refreshPromise: Promise<string | null> | null = null

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_TOKEN_KEY)
}

export function getAuthSession(): AuthSession | null {
  return parseAuthSession(getAccessToken(), localStorage.getItem(AUTH_USERNAME_KEY))
}

export function parseAuthSession(
  token: string | null,
  fallbackUsername: string | null = null,
): AuthSession | null {
  if (!token) return null

  const claims = decodeTokenClaims(token)
  if (!claims) return null

  const roleClaim = findClaim(claims, [
    'role',
    'roles',
    'http://schemas.microsoft.com/ws/2008/06/identity/claims/role',
  ])
  const roleValue = Array.isArray(roleClaim) ? roleClaim[0] : roleClaim
  const role = typeof roleValue === 'string' || typeof roleValue === 'number'
    ? roleValue
    : null

  return {
    id: asString(findClaim(claims, [
      'id',
      'sub',
      'uid',
      'userid',
      'user_id',
      'accountid',
      'account_id',
      'nameid',
      'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier',
    ])),
    username: asString(findClaim(claims, [
      'username',
      'user_name',
      'unique_name',
      'preferred_username',
      'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name',
    ])) ?? fallbackUsername,
    fullName: asString(findClaim(claims, ['fullname', 'full_name', 'given_name'])),
    role,
  }
}

export function isAdminRole(role: AuthSession['role']): boolean {
  return role === 1 || role?.toString().toLocaleLowerCase() === '1'
    || role?.toString().toLocaleLowerCase() === 'admin'
}

export function isLibrarianRole(role: AuthSession['role']): boolean {
  return role === 2 || role?.toString().toLocaleLowerCase() === '2'
    || role?.toString().toLocaleLowerCase() === 'librarian'
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_TOKEN_KEY)
}

export function storeTokenPair(tokens: TokenPair): void {
  localStorage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken)
  localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken)
}

export function storeAuthenticatedUsername(username: string): void {
  localStorage.setItem(AUTH_USERNAME_KEY, username)
}

export function clearAuthTokens(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY)
  localStorage.removeItem(REFRESH_TOKEN_KEY)
  localStorage.removeItem(AUTH_USERNAME_KEY)
}

export function expireClientSession(): void {
  clearAuthTokens()
  if (window.location.pathname !== '/login') window.location.replace('/login')
}

export async function getSignalRAccessToken(forceRefresh = false): Promise<string> {
  const currentToken = getAccessToken()
  if (!currentToken) return ''

  if (!forceRefresh && !isAccessTokenExpiring(currentToken)) return currentToken

  const refreshedToken = await refreshAccessToken()
  if (!refreshedToken) {
    expireClientSession()
    return ''
  }
  return refreshedToken
}

export function attachAuthInterceptors(client: AxiosInstance): void {
  client.interceptors.request.use((config) => {
    const token = getAccessToken()
    if (token) config.headers.Authorization = `Bearer ${token}`
    return config
  })

  client.interceptors.response.use(
    (response) => response,
    async (error: unknown) => {
      if (!axios.isAxiosError(error) || error.response?.status !== 401 || !error.config) {
        return Promise.reject(error)
      }

      const request = error.config as RetriableRequest
      if (request._authRetry || isAuthEndpoint(request.url ?? '')) {
        return Promise.reject(error)
      }

      request._authRetry = true
      let accessToken: string | null
      try {
        accessToken = await refreshAccessToken()
      } catch {
        return Promise.reject(error)
      }

      if (!accessToken) {
        expireClientSession()
        return Promise.reject(error)
      }

      request.headers.Authorization = `Bearer ${accessToken}`
      return client.request(request)
    },
  )
}

export async function authenticatedFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const requestInput = resolveAuthenticatedFetchInput(input)
  const url = requestInput instanceof Request ? requestInput.url : String(requestInput)
  const makeHeaders = (token?: string | null) => {
    const headers = new Headers(requestInput instanceof Request ? requestInput.headers : undefined)
    new Headers(init.headers).forEach((value, key) => headers.set(key, value))
    if (token) headers.set('Authorization', `Bearer ${token}`)
    return headers
  }
  const makeInput = () => requestInput instanceof Request ? requestInput.clone() : requestInput
  const firstResponse = await fetch(makeInput(), { ...init, headers: makeHeaders(getAccessToken()) })

  if (firstResponse.status !== 401 || isAuthEndpoint(url)) return firstResponse

  let accessToken: string | null
  try {
    accessToken = await refreshAccessToken()
  } catch {
    return firstResponse
  }

  if (!accessToken) {
    expireClientSession()
    return firstResponse
  }

  return fetch(makeInput(), { ...init, headers: makeHeaders(accessToken) })
}

function resolveAuthenticatedFetchInput(input: RequestInfo | URL): RequestInfo | URL {
  if (input instanceof Request) return input

  const url = String(input)
  if (!url.startsWith('/api/')) return input

  const apiOrigin = ENV.API_BASE_URL
    .replace(/\/$/, '')
    .replace(/\/api$/i, '')
  return `${apiOrigin}${url}`
}

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise

  const refreshToken = getRefreshToken()
  if (!refreshToken) return null

  const pending = (async () => {
    try {
      const response = await axios.post<RefreshResponse>(
        `${ENV.API_BASE_URL}/auth/refresh`,
        { refreshToken },
        { timeout: 15000, headers: { 'Content-Type': 'application/json' } },
      )
      const envelope = response.data
      const tokens = envelope.data ?? envelope.Data ?? envelope as unknown as TokenPair
      if (envelope.success === false || envelope.Success === false
        || !tokens.accessToken || !tokens.refreshToken) {
        throw new Error('Refresh endpoint returned no token pair.')
      }

      storeTokenPair(tokens)
      return tokens.accessToken
    } catch (error) {
      const currentRefreshToken = getRefreshToken()
      if (currentRefreshToken && currentRefreshToken !== refreshToken) return getAccessToken()

      if (axios.isAxiosError(error) && [400, 401, 403].includes(error.response?.status ?? 0)) {
        clearAuthTokens()
        return null
      }
      throw error
    }
  })().finally(() => {
    refreshPromise = null
  })

  refreshPromise = pending
  return pending
}

function isAuthEndpoint(url: string): boolean {
  return /\/auth\/(?:login|refresh|logout)(?:[/?]|$)/i.test(url)
}

function isAccessTokenExpiring(token: string): boolean {
  try {
    const payload = token.split('.')[1]
    if (!payload) return false
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    const claims = JSON.parse(atob(base64)) as { exp?: number }
    return typeof claims.exp === 'number' && claims.exp * 1000 - Date.now() <= 60_000
  } catch {
    return false
  }
}

function decodeTokenClaims(token: string): Record<string, unknown> | null {
  try {
    const encodedPayload = token.split('.')[1]
    if (!encodedPayload) return null
    const base64 = encodedPayload.replace(/-/g, '+').replace(/_/g, '/')
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))
    const claims: unknown = JSON.parse(new TextDecoder().decode(bytes))
    return claims && typeof claims === 'object' && !Array.isArray(claims)
      ? claims as Record<string, unknown>
      : null
  } catch {
    return null
  }
}

function findClaim(claims: Record<string, unknown>, names: string[]): unknown {
  const normalizedNames = new Set(names.map((name) => name.toLocaleLowerCase()))
  const match = Object.entries(claims).find(([name]) =>
    normalizedNames.has(name.toLocaleLowerCase()),
  )
  return match?.[1]
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}
