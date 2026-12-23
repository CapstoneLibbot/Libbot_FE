import { authenticatedFetch } from '@/services/http/authTokens'
import { unwrapBaseResponse } from '@/services/http/unwrapBaseResponse'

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
  totalTilted?: number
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
  reviewStatus?: string
  isTilted?: boolean
  result: unknown
}

export function inventoryDetailResultStatus(detail: InventoryReportDetailItem): string | null {
  return readInventoryDetailResult(detail.result)
}

function readInventoryDetailResult(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return null
    try {
      return readInventoryDetailResult(JSON.parse(trimmed))
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error
      return trimmed.toUpperCase()
    }
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value).toUpperCase()
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null

  const record = value as Record<string, unknown>
  const readProperty = (name: string) => Object.entries(record)
    .find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1]
  const nestedResult = readProperty('result')
  if (nestedResult !== undefined) return readInventoryDetailResult(nestedResult)

  const status = readProperty('status') ?? readProperty('legacy_detail_status')
  return status === undefined ? null : readInventoryDetailResult(status)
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

export interface PatrolReportEndpointItem {
  id: string
  sequence: number
  endpointId: string | null
  endpointName: string | null
  status: 'CAPTURED' | 'FAILED' | string
  failureReason: string | null
  objectKey: string | null
  imageUrl: string | null
  capturedAtUtc: string | null
}

export interface PatrolReportDetail extends PatrolReportListItem {
  robotId?: string | null
  robotName?: string | null
  mapId?: string | null
  mapName?: string | null
  totalEndpoints?: number
  capturedCount?: number
  failedCount?: number
  startedAtUtc?: string | null
  completedAtUtc?: string | null
  durationSec?: number | null
  items?: PatrolReportEndpointItem[]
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
  return unwrapBaseResponse<T>(payload)
}

async function findReportIdByJobId(
  jobId: string,
  getReports: (page: number, pageSize: number) => Promise<ReportPage<{ reportId: string; jobId: string }>>,
): Promise<string | null> {
  const pageSize = 100
  let page = 1

  while (true) {
    const result = await getReports(page, pageSize)
    const report = result.items.find((item) => item.jobId.toLowerCase() === jobId.toLowerCase())
    if (report) return report.reportId
    if (result.items.length === 0 || page * result.pageSize >= result.total) return null
    page += 1
  }
}

export interface ReportQueryFilters {
  robotId?: string
  mapId?: string
  floorId?: string
  fromUtc?: string
  toUtc?: string
}

export interface JobHistoryFilters extends ReportQueryFilters {
  status?: string
  search?: string
}

export interface JobHistoryPage {
  items: Array<{
    id: string
    name: string
    status: string
    priority: number | string
    robotId?: string
    mapId?: string | null
    workflowId?: string
    createdAtUtc: string
  }>
  page: number
  pageSize: number
  totalCount: number
  totalPages: number
}

function buildQuery(
  page: number,
  pageSize: number,
  filters?: ReportQueryFilters & { status?: string; search?: string },
): string {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  })
  if (filters?.robotId) params.set('robotId', filters.robotId)
  if (filters?.mapId) params.set('mapId', filters.mapId)
  if (filters?.floorId) params.set('floorId', filters.floorId)
  if (filters?.fromUtc) params.set('fromUtc', filters.fromUtc)
  if (filters?.toUtc) params.set('toUtc', filters.toUtc)
  if (filters?.status) params.set('status', filters.status)
  if (filters?.search?.trim()) params.set('search', filters.search.trim())
  return params.toString()
}

export const reportApi = {
  getInventoryReports: (page: number, pageSize = 25, filters?: ReportQueryFilters) =>
    get<ReportPage<InventoryReportListItem>>(
      `/api/reports/inventory?${buildQuery(page, pageSize, filters)}`,
    ),
  getInventoryReport: (reportId: string) =>
    get<InventoryReportDetail>(`/api/reports/inventory/${encodeURIComponent(reportId)}`),
  findInventoryReportIdByJobId: (jobId: string) =>
    findReportIdByJobId(jobId, (p, ps) => reportApi.getInventoryReports(p, ps)),
  getPatrolReports: (page: number, pageSize = 25, filters?: ReportQueryFilters) =>
    get<ReportPage<PatrolReportListItem>>(
      `/api/reports/patrol?${buildQuery(page, pageSize, filters)}`,
    ),
  getPatrolReport: (reportId: string) =>
    get<PatrolReportDetail>(`/api/reports/patrol/${encodeURIComponent(reportId)}`),
  getPatrolReportByJobId: (jobId: string) =>
    get<PatrolReportDetail>(`/api/workflow-data/patrol/reports/${encodeURIComponent(jobId)}`),
  findPatrolReportIdByJobId: (jobId: string) =>
    findReportIdByJobId(jobId, (p, ps) => reportApi.getPatrolReports(p, ps)),
  reviewInventoryItems: async (
    jobId: string,
    body: {
      decision: 'APPROVE' | 'REJECT'
      detailIds?: string[]
      shelfId?: string
      levelNumber?: number
      note?: string
    },
  ) => {
    const response = await authenticatedFetch(
      `${API_BASE_URL}/api/workflow-data/inventory/reports/${encodeURIComponent(jobId)}/review-items`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    )
    const text = await response.text()
    const payload = text ? JSON.parse(text) : {}
    if (!response.ok) {
      throw new Error((payload as { message?: string }).message ?? `Request failed (${response.status})`)
    }
    return unwrapBaseResponse<{ updatedCount?: number }>(payload)
  },
  getPatrolImageUrl: (jobId: string, evidenceId: string) =>
    get<{ downloadUrl: string }>(`/api/workflow-data/patrol/evidence/${encodeURIComponent(evidenceId)}/download-url?jobId=${encodeURIComponent(jobId)}`),
  getJobsHistory: (page: number, pageSize = 20, filters?: JobHistoryFilters) =>
    get<JobHistoryPage>(`/api/jobs?${buildQuery(page, pageSize, filters)}`),
}
