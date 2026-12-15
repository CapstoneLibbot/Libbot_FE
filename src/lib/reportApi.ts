import { authenticatedFetch } from '@/services/http/authTokens'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '')
  .replace(/\/$/, '')
  .replace(/\/api$/i, '')

export interface ReportPage<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

export interface InventoryReportListItem {
  reportId: string
  jobId: string
  jobName: string | null
  scopeType: string
  totalShelves: number
  totalBooksScanned: number
  totalAvailable: number
  totalMisplaced: number
  totalMissing: number
  createdAtUtc: string
  status?: number | string
}

export interface InventoryReportDetailItem {
  id: string
  bookItemId: string | null
  qrCode: string | null
  expectedShelfLevelId: string | null
  expectedShelf: string | null
  expectedLevelNumber: number | null
  detectedShelfLevelId: string | null
  detectedShelf: string | null
  detectedLevelNumber: number | null
  status: 'Process' | 'Complete' | 'Fail'
  result: unknown
}

export function inventoryDetailResultStatus(detail: InventoryReportDetailItem): string | null {
  if (!detail.result || typeof detail.result !== 'object' || Array.isArray(detail.result)) return null
  const result = detail.result as Record<string, unknown>
  const status = result.status ?? result.Status ?? result.legacy_detail_status
  return typeof status === 'string' ? status.toUpperCase() : null
}

export interface InventoryReportDetail extends InventoryReportListItem {
  data: Record<string, unknown> | null
  details: InventoryReportDetailItem[]
}

export interface PatrolReportListItem {
  reportId: string
  jobId: string
  jobName: string | null
  status: number | string
  createdAtUtc: string
}

export interface PatrolReportDetail extends PatrolReportListItem {
  data: {
    images?: { evidence_id?: string; object_key?: string; category?: string; endpoint_name?: string; observed_at?: string }[]
    observations?: {
      evidence_id?: string
      category?: string
      object_label?: string
      confidence?: number | null
      upload_status?: string
      observed_at?: string
      classification_error?: string | null
    }[]
    [key: string]: unknown
  } | null
}

async function get<T>(path: string): Promise<T> {
  const response = await authenticatedFetch(`${API_BASE_URL}${path}`)
  const body = await response.text()
  let payload: unknown
  try {
    payload = JSON.parse(body)
  } catch {
    if (response.ok) {
      throw new Error('API báo cáo trả về HTML thay vì JSON. Kiểm tra VITE_API_BASE_URL và cấu hình proxy API.')
    }
    throw new Error(`Request failed (${response.status})`)
  }

  if (!response.ok) {
    let message = `Request failed (${response.status})`
    const errorPayload = payload as { message?: string; title?: string; detail?: string }
    message = errorPayload.message ?? errorPayload.detail ?? errorPayload.title ?? message
    throw new Error(message)
  }
  return payload as T
}

export const reportApi = {
  getInventoryReports: (page: number, pageSize = 25) =>
    get<ReportPage<InventoryReportListItem>>(
      `/api/reports/inventory?page=${page}&pageSize=${pageSize}&sortBy=createdAtUtc&sortOrder=desc`,
    ),
  getInventoryReport: (reportId: string) =>
    get<InventoryReportDetail>(`/api/reports/inventory/${encodeURIComponent(reportId)}`),
  getPatrolReports: (page: number, pageSize = 25) =>
    get<ReportPage<PatrolReportListItem>>(
      `/api/reports/patrol?page=${page}&pageSize=${pageSize}&sortBy=createdAtUtc&sortOrder=desc`,
    ),
  getPatrolReport: (reportId: string) =>
    get<PatrolReportDetail>(`/api/reports/patrol/${encodeURIComponent(reportId)}`),
  getPatrolImageUrl: (jobId: string, evidenceId: string) =>
    get<{ downloadUrl: string }>(`/api/workflow-data/patrol/evidence/${encodeURIComponent(evidenceId)}/download-url?jobId=${encodeURIComponent(jobId)}`),
}
