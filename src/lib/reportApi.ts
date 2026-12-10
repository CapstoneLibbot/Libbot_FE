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

export interface PatrolReportPose {
  x: number
  y: number
  theta?: number
}

export interface PatrolReportSummary {
  job_id?: string
  execution_id?: string | null
  runtime_id?: string
  map_id?: string | null
  map_name?: string | null
  status?: string
  started_at_utc?: string | null
  completed_at_utc?: string | null
  duration_sec?: number
  planned_endpoints?: number
  visited_endpoints?: number
  skipped_endpoints?: number
  planned_paths?: number
  covered_paths?: number
  coverage_percent?: number
  total_distance_m?: number
  battery_start_pct?: number | null
  battery_end_pct?: number | null
  anomaly_counts?: {
    fallen_books?: number
    obstacles_avoided?: number
    obstacles_blocking?: number
    leaning_books?: number
    other_warnings?: number
  }
  total_evidence_images?: number
}

export interface PatrolReportPathItem {
  path_id?: string | null
  from_endpoint_id?: string | null
  from_endpoint_name?: string | null
  to_endpoint_id?: string | null
  to_endpoint_name?: string | null
  status?: string | null
  duration_sec?: number | null
  actual_distance_m?: number | null
  avoided_obstacles_count?: number | null
  failure_message?: string | null
  covered_at_utc?: string | null
}

export interface PatrolReportObservationItem {
  evidence_id?: string
  object_key?: string | null
  upload_status?: string
  category?: string
  severity?: string
  path_id?: string | null
  nearest_endpoint_name?: string | null
  robot_pose?: PatrolReportPose | null
  object_pose?: PatrolReportPose | null
  object_label?: string | null
  confidence?: number | null
  qr_code?: string | null
  sensor_sources?: string[] | null
  message?: string | null
  resolution_status?: 'OPEN' | 'RESOLVED' | 'IGNORED' | string
  classification_error?: string | null
  observed_at_utc?: string
  observed_at?: string
}

export interface PatrolReportImageItem {
  evidence_id?: string
  object_key?: string | null
  category?: string | null
  observed_at_utc?: string | null
  observed_at?: string | null
}

export interface PatrolReportDetail extends PatrolReportListItem {
  data: {
    schema_version?: string
    summary?: PatrolReportSummary
    paths?: PatrolReportPathItem[]
    images?: PatrolReportImageItem[]
    observations?: PatrolReportObservationItem[]
    diagnostics?: {
      amcl_relocalize_count?: number
      collision_brake_count?: number
      failed_uploads_count?: number
    }
    [key: string]: unknown
  } | null
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await authenticatedFetch(`${API_BASE_URL}${path}`, init)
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
    requestJson<ReportPage<InventoryReportListItem>>(`/api/reports/inventory?page=${page}&pageSize=${pageSize}`),
  getInventoryReport: (reportId: string) =>
    requestJson<InventoryReportDetail>(`/api/reports/inventory/${encodeURIComponent(reportId)}`),
  getPatrolReports: (page: number, pageSize = 25) =>
    requestJson<ReportPage<PatrolReportListItem>>(`/api/reports/patrol?page=${page}&pageSize=${pageSize}`),
  getPatrolReport: (reportId: string) =>
    requestJson<PatrolReportDetail>(`/api/reports/patrol/${encodeURIComponent(reportId)}`),
  getPatrolEvidenceDownloadUrl: (evidenceId: string, jobId: string) =>
    requestJson<{ downloadUrl?: string; url?: string }>(
      `/api/workflow-data/patrol/evidence/${encodeURIComponent(evidenceId)}/download-url?jobId=${encodeURIComponent(jobId)}`,
    ),
  resolvePatrolObservation: (reportId: string, evidenceId: string, resolutionStatus: 'OPEN' | 'RESOLVED' | 'IGNORED') =>
    requestJson<{ reportId: string; evidenceId: string; resolutionStatus: string }>(
      `/api/reports/patrol/${encodeURIComponent(reportId)}/observations/${encodeURIComponent(evidenceId)}/resolve`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resolutionStatus }),
      },
    ),
}
