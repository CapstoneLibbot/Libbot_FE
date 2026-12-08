import { httpClient } from '@/services/http/client'
import type { PaginatedData } from '@/types/api'
import type { AccountCreateRequest, AccountRecord, AccountQueryParams } from '../types/account'

export const accountApi = {
  getAccounts: (params: AccountQueryParams): Promise<PaginatedData<AccountRecord>> =>
    httpClient.get<PaginatedData<AccountRecord>>('/accounts', { params }),

  getAccountById: (id: string): Promise<AccountRecord> =>
    httpClient.get<AccountRecord>(`/accounts/${encodeURIComponent(id)}`),

  createAccount: (payload: AccountCreateRequest): Promise<AccountRecord> =>
    httpClient.post<AccountRecord>('/accounts', payload),
}
