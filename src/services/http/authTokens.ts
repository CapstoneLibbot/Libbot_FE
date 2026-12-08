import axios, {
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from 'axios'

import { ENV } from '@/config/env'

const ACCESS_TOKEN_KEY = 'access_token'
const REFRESH_TOKEN_KEY = 'refresh_token'

type TokenPair = {
  accessToken: string
  refreshToken: string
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

export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_TOKEN_KEY)
}

export function storeTokenPair(tokens: TokenPair): void {
  localStorage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken)
  localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken)
}

export function clearAuthTokens(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY)
  localStorage.removeItem(REFRESH_TOKEN_KEY)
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
  const url = input instanceof Request ? input.url : String(input)
  const makeHeaders = (token?: string | null) => {
    const headers = new Headers(input instanceof Request ? input.headers : undefined)
    new Headers(init.headers).forEach((value, key) => headers.set(key, value))
    if (token) headers.set('Authorization', `Bearer ${token}`)
    return headers
  }
  const makeInput = () => input instanceof Request ? input.clone() : input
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
