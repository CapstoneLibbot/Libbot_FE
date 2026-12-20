import { authenticatedFetch } from '@/services/http/authTokens'
import { unwrapBaseResponse } from '@/services/http/unwrapBaseResponse'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '')
  .replace(/\/$/, '')
  .replace(/\/api$/i, '')

export type BackendJob = {
  id: string
  workflowId: string | null
  workflowName: string
  description: string | null
  status: string
  priority: string
  createdAt: string
  startedAt: string | null
  completedAt: string | null
  robotId: string | null
  robotName: string | null
  runtimeId: string | null
  execution_mode?: string | null
  scopeContext?: Record<string, unknown> | null
  scope_context?: Record<string, unknown> | null
}

export type BackendJobListItem = Pick<BackendJob, 'id' | 'workflowName' | 'status' | 'priority' | 'createdAt'>

export type BackendJobListResponse = {
  items: BackendJobListItem[]
  page: number
  pageSize: number
  totalCount: number
  totalPages: number
}

export type BackendWorkflowStep = {
  id: string
  sequence: number
  type: string
  name: string
  configuration: Record<string, unknown> | null
}

export type BackendWorkflowTask = {
  id: string
  sequence: number
  name: string
  description: string | null
  steps: BackendWorkflowStep[]
}

export type BackendWorkflow = {
  id: string
  name: string
  description: string
  type: string
  code?: string | null
  isActive: boolean
  tasks?: BackendWorkflowTask[]
  steps?: BackendWorkflowStep[]
}

export type BackendJobStep = {
  id: string | number
  jobTaskId?: string | number | null
  taskStepId?: string | number | null
  workflowStepId?: string | number | null
  sequenceNo?: number
  sequence?: number
  name: string
  stepType?: string
  type?: string
  status?: string | null
  description?: string | null
  parameters?: Record<string, unknown> | null
  configuration?: Record<string, unknown> | null
  events?: BackendJobStepEvent[]
}

export type BackendJobStepEvent = {
  id: string | number
  eventType: string
  eventTimeUtc?: string | null
  data?: unknown
}

export type JobExecutionState = {
  jobId?: string
  executionId?: string | null
  runtimeId?: string | null
  execution_mode?: string | null
  status: string
  currentStep?: string | null
  currentStepName?: string | null
  currentStepType?: string | null
  expectedEventType?: string | null
  expectedBookId?: string | null
  allowedValues?: string[]
  result?: Record<string, unknown> | null
  error?: string | null
  updatedAt?: string
}

export type RobotRuntime = {
  id: string
  displayName: string
  connected: boolean
  stale: boolean
  telemetry: {
    activeMapId?: string | null
    pose: { x: number; y: number; yaw: number }
    plannedPath: { x: number; y: number }[] | null
    battery: number | null
    navigationState: string
  } | null
}

export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await authenticatedFetch(`${API_BASE_URL}${path}`, { signal })
  if (!response.ok) throw new Error(`Backend returned HTTP ${response.status}`)
  return unwrapBaseResponse<T>(await response.json())
}

export async function apiPost<T>(path: string, body: unknown = {}): Promise<T> {
  const response = await authenticatedFetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const text = await response.text()
  let payload: unknown = null
  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = text
    }
  }
  if (!response.ok) {
    const message = typeof payload === 'object' && payload !== null && 'message' in payload
      ? String(payload.message)
      : typeof payload === 'string' && payload.trim()
        ? payload
        : `Backend returned HTTP ${response.status}`
    throw new Error(message)
  }
  return unwrapBaseResponse<T>(payload)
}
