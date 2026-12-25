import { authenticatedFetch } from '@/services/http/authTokens'
import { httpClient } from '@/services/http/client'
import { unwrapBaseResponse } from '@/services/http/unwrapBaseResponse'
import type {
  DeviceJsonPayload,
  FloorMapSummary,
  FloorOption,
  MapReadinessSummary,
  RobotModelRecord,
  RobotModelUpsertPayload,
  RobotProvisioningResult,
  RobotSummaryRecord,
} from '../types/robotAdmin'

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await authenticatedFetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  })

  if (!response.ok) {
    let message = `HTTP ${response.status}`
    try {
      const err = (await response.json()) as { message?: string; detail?: string }
      message = err.message ?? err.detail ?? message
    } catch {
      // ignore non-json error
    }
    throw new Error(message)
  }

  if (response.status === 204) return undefined as T
  return unwrapBaseResponse<T>(await response.json())
}

export const robotAdminApi = {
  listModels: (includeInactive = true) =>
    requestJson<RobotModelRecord[]>(`/api/robot-models?includeInactive=${includeInactive}`),

  createModel: (payload: RobotModelUpsertPayload) =>
    requestJson<RobotModelRecord>('/api/robot-models', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateModel: (id: string, payload: RobotModelUpsertPayload) =>
    requestJson<RobotModelRecord>(`/api/robot-models/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  listRobots: (filters?: {
    provisioningState?: string
    connectionState?: string
    localizationState?: string
    floorId?: string
    activeMapId?: string
    search?: string
  }) => {
    const params = new URLSearchParams()
    if (filters?.provisioningState) params.set('provisioningState', filters.provisioningState)
    if (filters?.connectionState) params.set('connectionState', filters.connectionState)
    if (filters?.localizationState) params.set('localizationState', filters.localizationState)
    if (filters?.floorId) params.set('floorId', filters.floorId)
    if (filters?.activeMapId) params.set('activeMapId', filters.activeMapId)
    if (filters?.search?.trim()) params.set('search', filters.search.trim())
    const qs = params.toString()
    return requestJson<RobotSummaryRecord[]>(`/api/robots${qs ? `?${qs}` : ''}`)
  },

  listFloors: async (): Promise<FloorOption[]> => {
    const res = await requestJson<{ items?: FloorOption[] } | FloorOption[]>(
      '/api/floors?page=1&pageSize=100&sortBy=floorNumber&sortOrder=asc',
    )
    return Array.isArray(res) ? res : res.items ?? []
  },

  listFloorMaps: (floorId: string, status?: 'DRAFT' | 'READY' | 'ARCHIVED') => {
    const qs = status ? `?status=${status}` : ''
    return requestJson<FloorMapSummary[]>(`/api/floors/${floorId}/maps${qs}`)
  },

  getMap: (mapId: string) =>
    requestJson<FloorMapSummary>(`/api/maps/${mapId}`),

  getMapReadiness: (mapId: string) =>
    requestJson<MapReadinessSummary>(`/api/maps/${mapId}/readiness`),

  setInitialPose: (id: string, pose: { x: number; y: number; yaw: number }) =>
    requestJson<{ robotId: string; x: number; y: number; yaw: number }>(`/api/robots/${id}/initial-pose`, {
      method: 'POST',
      body: JSON.stringify(pose),
    }),

  manualStop: (id: string, resumeNavigation = false) =>
    requestJson<{ robotId: string; resumeNavigation: boolean }>(
      `/api/robots/${id}/manual-stop?resumeNavigation=${resumeNavigation}`,
      { method: 'POST' },
    ),

  navigateToGoal: (
    id: string,
    goal: { x: number; y: number; yaw: number; speedMode?: string; obstaclePolicy?: string; timeoutSec?: number },
  ) =>
    requestJson<{ commandId: string; status: string }>(`/api/robots/${id}/navigation-goals`, {
      method: 'POST',
      body: JSON.stringify(goal),
    }),

  createRobot: (payload: {
    model_id: string
    serial_number: string
    name: string
    param_overrides?: Record<string, unknown> | null
  }) =>
    requestJson<RobotProvisioningResult>('/api/robots', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateRobot: (
    id: string,
    payload: {
      model_id: string
      name?: string
      param_overrides?: Record<string, unknown> | null
    },
  ) =>
    requestJson<RobotSummaryRecord>(`/api/robots/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  reissueCredentials: (id: string) =>
    requestJson<RobotProvisioningResult>(`/api/robots/${id}/reissue-credentials`, {
      method: 'POST',
    }),

  factoryResetRobot: (id: string) =>
    requestJson<RobotProvisioningResult>(`/api/robots/${id}/factory-reset`, {
      method: 'POST',
    }),

  decommissionRobot: (id: string) =>
    requestJson<RobotSummaryRecord>(`/api/robots/${id}/decommission`, {
      method: 'POST',
    }),

  setActiveMap: (id: string, mapId: string) =>
    requestJson<{ robotId: string; desiredActiveMapId: string; warnings: string[] }>(
      `/api/robots/${id}/active-map`,
      {
        method: 'PUT',
        body: JSON.stringify({ mapId }),
      },
    ),

  startMapping: (id: string, mapId: string) =>
    requestJson<{ robotId: string; mapId: string }>(`/api/robots/${id}/mapping/start`, {
      method: 'POST',
      body: JSON.stringify({ mapId }),
    }),

  finishMapping: (id: string, mapId: string) =>
    requestJson<{ robotId: string; mapId: string }>(`/api/robots/${id}/mapping/finish`, {
      method: 'POST',
      body: JSON.stringify({ mapId }),
    }),

  stopMapping: (id: string) =>
    requestJson<{ robotId: string }>(`/api/robots/${id}/mapping/stop`, {
      method: 'POST',
    }),

  issueStreamToken: (id: string) =>
    requestJson<{ robotId: string; streamToken: string; expiresAtUtc: string; whepUrl: string }>(
      `/api/robots/${id}/stream-token`,
      { method: 'POST' },
    ),

  stopCameraStream: (id: string) =>
    requestJson<{ robotId: string; streaming: boolean }>(
      `/api/robots/${id}/stream-stop`,
      { method: 'POST' },
    ),

  getMobileDeviceStatus: (id: string) =>
    requestJson<{
      isPaired: boolean
      deviceId?: string | null
      deviceName?: string | null
      pairedAtUtc?: string | null
    }>(`/api/robots/${id}/mobile-device`),

  createMobilePairingCode: (id: string) =>
    requestJson<{
      pairingCode: string
      expiresAtUtc: string
      robotId: string
    }>(`/api/robots/${id}/mobile-pairing-code`, { method: 'POST' }),

  revokeMobileDevices: (id: string) =>
    requestJson<void>(`/api/robots/${id}/mobile-device`, { method: 'DELETE' }),
}

export interface ShelfInspectionBook {
  book_index: number
  level_number: number
  bbox: [number, number, number, number]
  center_x: number
  center_y: number
  is_tilted: boolean
  tilt_angle_deg: number
  qr_code: string | null
  status: 'OK' | 'MISSING_QR' | 'QR_ONLY'
}

export interface ShelfInspectionResult {
  status: string
  sequence?: number
  tiers?: {
    frame_width: number
    frame_height: number
    divider_y: number
    divider_source: string
  }
  books?: ShelfInspectionBook[]
  summary?: {
    total_books: number
    ok_count: number
    missing_qr_count: number
    tilted_count: number
    tier_1_count: number
    tier_2_count: number
  }
  image_base64?: string
  message?: string
}

export function inspectRobotShelf(
  robotId: string,
  withOverlay = true,
): Promise<ShelfInspectionResult> {
  return httpClient.post<ShelfInspectionResult>(
    `/api/robots/${encodeURIComponent(robotId)}/camera/inspect-shelf`,
    null,
    { params: { withOverlay }, timeout: 25000 },
  )
}

export function downloadDeviceJsonFile(deviceJson: DeviceJsonPayload, serialNumber?: string): void {
  const blob = new Blob([JSON.stringify(deviceJson, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `device-${(serialNumber || deviceJson.serial_number || deviceJson.robot_id).toLowerCase()}.json`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
