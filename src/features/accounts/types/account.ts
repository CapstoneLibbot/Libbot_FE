import type { PaginationParams } from '@/types/api'

export interface AccountRecord {
  id: string
  email: string
  fullName: string
  username: string
  role: string | number
  phone: string | null
  status: string | number
  createdAtUtc: string
  updatedAtUtc: string
  lastLoginAtUtc: string | null
}

export interface AccountCreateRequest {
  email: string
  fullName: string
  password: string
  role: number
  username: string
  phone: string
  status: number
}

export interface AccountUpdateRequest {
  email: string
  fullName: string
  role: number
  username: string
  phone: string
  status: number
}

export interface AccountProfileUpdateRequest {
  email: string
  fullName: string
  username: string
  phone: string
}

export interface AccountQueryParams extends PaginationParams {}
