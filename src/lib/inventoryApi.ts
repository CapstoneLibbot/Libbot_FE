import { authenticatedFetch } from '@/services/http/authTokens'

export type InventoryRuntime = 'real' | 'sim'

export interface InventoryScanRequest {
  jobId: string
  runtimeId: InventoryRuntime
  qrCode: string
  shelfCode?: string
  levelNumber?: 1 | 2
}

export interface InventoryScanResult {
  barcode: string
  qrCode?: string
  shelfCode: string | null
  shelfLevelId: string | null
  levelNumber?: number | null
  known: boolean
  misplaced: boolean
  expectedShelfCode: string | null
  runtimeId: InventoryRuntime
  scannedAt: string
  status?: string
}

export interface InventoryReportRequest {
  jobId: string
  runtimeId: InventoryRuntime
  scopeType: 'SHELF' | 'AREA'
  reportType: 'INVENTORY' | 'MISPLACED_BOOK_DETECTION'
}

export interface InventoryReportResult {
  reportId: string
  reportType: string
  runtimeId: InventoryRuntime
  jobId?: string
  totalShelves?: number
  totalBooksScanned: number
  totalAvailable?: number
  totalMisplaced: number
  totalMissing: number
  totalUnknown?: number
  visualCheckStatus?: 'COMPLETED' | 'PARTIAL' | 'UNAVAILABLE' | 'NOT_RUN'
  totalLeaningBookDetections?: number
  details?: InventoryReportDetails
  createdAtUtc?: string
}

export interface InventoryReportDetails {
  review_status?: 'PENDING_REVIEW' | 'ACCEPTED' | 'REJECTED'
  reviewed_by?: string
  reviewed_at_utc?: string
  review_note?: string | null
  missing_qr_count?: number
  missing_qr_books?: {
    shelf_id: string
    shelf_code: string
    level_number: number
    is_tilted: boolean
    tilt_angle_deg: number
  }[]
  visual_check_status?: 'COMPLETED' | 'PARTIAL' | 'UNAVAILABLE' | 'NOT_RUN'
  shelves?: {
    shelf_id: string
    shelf_code: string
    visual_check_status?: 'COMPLETED' | 'PARTIAL' | 'UNAVAILABLE' | 'NOT_RUN'
    leaning_book_count?: number
    levels: { shelf_level_id: string; level_number: number; scanned_qr_codes: string[] }[]
  }[]
  leaning_book_observations?: {
    observation_id: string
    shelf_id: string
    shelf_code: string
    confidence: number
    tilt_degrees: number
    observed_at_utc: string
    object_key?: string | null
    image_available?: boolean
  }[]
  misplaced_qr_codes?: string[]
  missing_qr_codes?: string[]
  unknown_qr_codes?: string[]
  ambiguous_qr_codes?: string[]
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await authenticatedFetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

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

export const inventoryApi = {
  recordScan: (request: InventoryScanRequest) =>
    post<InventoryScanResult>('/api/workflow-data/inventory/scan', request),
  getScans: async (jobId: string, runtimeId: InventoryRuntime) => {
    const response = await authenticatedFetch(
      `/api/workflow-data/inventory/scans/${encodeURIComponent(jobId)}?runtimeId=${runtimeId}`,
    )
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
    return response.json() as Promise<InventoryScanResult[]>
  },
  generateReport: (request: InventoryReportRequest) =>
    post<InventoryReportResult>('/api/workflow-data/inventory/reports', request),
  getReport: async (jobId: string, runtimeId: InventoryRuntime) => {
    const response = await authenticatedFetch(`/api/workflow-data/inventory/reports/${encodeURIComponent(jobId)}?runtimeId=${runtimeId}`)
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
    return response.json() as Promise<InventoryReportResult>
  },
  acceptReport: (jobId: string, note?: string) =>
    post<{ jobId: string; reviewStatus: string; appliedUpdates: number }>(
      `/api/workflow-data/inventory/reports/${encodeURIComponent(jobId)}/accept`,
      { note },
    ),
  rejectReport: (jobId: string, note?: string) =>
    post<{ jobId: string; reviewStatus: string; appliedUpdates: number }>(
      `/api/workflow-data/inventory/reports/${encodeURIComponent(jobId)}/reject`,
      { note },
    ),
}
