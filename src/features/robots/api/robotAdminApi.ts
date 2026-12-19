import { authenticatedFetch } from '@/services/http/authTokens'
import type {
  DeviceJsonPayload,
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
  return (await response.json()) as T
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

  listRobots: (filters?: { provisioningState?: string; connectionState?: string }) => {
    const params = new URLSearchParams()
    if (filters?.provisioningState) params.set('provisioningState', filters.provisioningState)
    if (filters?.connectionState) params.set('connectionState', filters.connectionState)
    const qs = params.toString()
    return requestJson<RobotSummaryRecord[]>(`/api/robots${qs ? `?${qs}` : ''}`)
  },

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

  issueStreamToken: (id: string) =>
    requestJson<{ robotId: string; streamToken: string; expiresAtUtc: string; whepUrl: string }>(
      `/api/robots/${id}/stream-token`,
      { method: 'POST' },
    ),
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
