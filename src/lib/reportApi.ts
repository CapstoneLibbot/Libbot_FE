import { authenticatedFetch } from '@/services/http/authTokens'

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
  status: string
  result: unknown
}

export interface InventoryReportDetail extends InventoryReportListItem {
  data: Record<string, unknown> | null
  details: InventoryReportDetailItem[]
}

export interface PatrolReportListItem {
  reportId: string
  jobId: string
  jobName: string | null
  status: string
  createdAtUtc: string
}

export interface PatrolReportDetail extends PatrolReportListItem {
  data: {
    images?: { evidence_id?: string; object_key?: string; category?: string; observed_at?: string }[]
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
  const response = await authenticatedFetch(path)
  if (!response.ok) {
    let message = `Request failed (${response.status})`
    try {
      const payload = await response.json() as { message?: string; title?: string; detail?: string }
      message = payload.message ?? payload.detail ?? payload.title ?? message
    } catch {
      // Keep the HTTP status message when the server response is not JSON.
    }
    throw new Error(message)
  }
  return response.json() as Promise<T>
}

export const reportApi = {
  getInventoryReports: (page: number, pageSize = 25) =>
    get<ReportPage<InventoryReportListItem>>(`/api/reports/inventory?page=${page}&pageSize=${pageSize}`),
  getInventoryReport: (reportId: string) =>
    get<InventoryReportDetail>(`/api/reports/inventory/${encodeURIComponent(reportId)}`),
  getPatrolReports: (page: number, pageSize = 25) =>
    get<ReportPage<PatrolReportListItem>>(`/api/reports/patrol?page=${page}&pageSize=${pageSize}`),
  getPatrolReport: (reportId: string) =>
    get<PatrolReportDetail>(`/api/reports/patrol/${encodeURIComponent(reportId)}`),
}
