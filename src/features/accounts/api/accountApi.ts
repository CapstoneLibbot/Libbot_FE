import { httpClient } from '@/services/http/client'
import type { PaginatedData } from '@/types/api'
import type {
  AccountCreateRequest,
  AccountProfileUpdateRequest,
  AccountRecord,
  AccountQueryParams,
  AccountUpdateRequest,
} from '../types/account'

export const accountApi = {
  getAccounts: (params: AccountQueryParams): Promise<PaginatedData<AccountRecord>> =>
    httpClient.get<PaginatedData<AccountRecord>>('/accounts', { params }),

  getAccountById: (id: string): Promise<AccountRecord> =>
    httpClient.get<AccountRecord>(`/accounts/${encodeURIComponent(id)}`),

  createAccount: (payload: AccountCreateRequest): Promise<AccountRecord> =>
    httpClient.post<AccountRecord>('/accounts', payload),

  updateAccount: (id: string, payload: AccountUpdateRequest): Promise<AccountRecord> =>
    httpClient.put<AccountRecord>(`/accounts/${encodeURIComponent(id)}`, payload),

  getMyAccount: (): Promise<AccountRecord> =>
    httpClient.get<AccountRecord>('/auth/me'),

  updateMyAccount: (payload: AccountProfileUpdateRequest): Promise<AccountRecord> =>
    httpClient.put<AccountRecord>('/auth/me', payload),
}
