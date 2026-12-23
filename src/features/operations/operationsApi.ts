import { httpClient } from '@/services/http/client'
import { authenticatedFetch } from '@/services/http/authTokens'
import { ENV } from '@/config/env'
import type { FloorMapSummary, FloorOption } from '@/features/robots/types/robotAdmin'
import type {
  MapEndpointRecord,
  MapZoneRecord,
  ShelfAnchorRecord,
} from '@/features/maps/api/mapAdminApi'

export interface DispatchBookOption {
  id: string
  title: string
  availableCount: number
  mappedAvailableCount: number
  shelfName: string | null
  isReadyOnMap: boolean
  unavailableReason: string | null
}

export interface DispatchBooksPageResponse {
  items: DispatchBookOption[]
  page: number
  pageSize: number
  totalCount: number
  hasMore: boolean
}

export interface SnapshotRobot {
  id: string
  name: string
  serialNumber: string
  provisioningState: string
  connectionState: string
  localizationState: string
  desiredActiveMapId: string | null
  reportedActiveMapId: string | null
  session: {
    pose: { x: number; y: number; yaw: number } | null
    twist: { linearX: number; linearY: number; angularZ: number } | null
    battery: number | null
    navigationState: string | null
    navigationReady: boolean
    mappingActive: boolean
    navigationActive: boolean
    isCharging?: boolean
    activeGoalId: string | null
    plannedPath: { x: number; y: number }[] | null
    error: string | null
  } | null
}

export interface SnapshotJob {
  id: string
  name: string
  status: string
  priority: string | number
  robotId?: string
  mapId?: string | null
  workflowId?: string
  createdAt: string
}

export interface OperationsSnapshot {
  map: {
    id: string
    floorId: string
    name: string
    status: string
    resolution?: number | null
    originX?: number | null
    originY?: number | null
    width?: number | null
    height?: number | null
  }
  endpoints: MapEndpointRecord[]
  zones: MapZoneRecord[]
  shelfAnchors: ShelfAnchorRecord[]
  robots: SnapshotRobot[]
  activeJobs: SnapshotJob[]
}

export interface OperationalWorkflow {
  id: string
  code?: string | null
  name: string
  description?: string | null
  type?: string
  status?: string | number
  steps?: Array<{
    id: string
    sequence: number
    name: string
    type: string
    configuration?: Record<string, unknown> | null
  }>
}

export interface JobStepEvent {
  id: string
  eventType: string
  eventTimeUtc: string
  data?: unknown
}

export interface JobStepWithEvents {
  id: string
  workflowStepId: string
  sequence: number
  stepType: string
  status: string
  configuration?: Record<string, unknown> | null
  events: JobStepEvent[]
}

export interface JobProgressStep {
  id: string
  sequence: number
  name: string
  stepType: string
  status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'SKIPPED' | string
  input?: Record<string, unknown> | null
  latestOutput?: Record<string, unknown> | null
  error?: string | null
  events: JobStepEvent[]
}

export interface JobProgressResponse {
  id: string
  name: string
  workflowCode?: string | null
  status: string
  robotId: string
  robotName: string
  mapId?: string | null
  currentStepSequence?: number | null
  error?: string | null
  createdAtUtc: string
  startedAtUtc?: string | null
  completedAtUtc?: string | null
  steps: JobProgressStep[]
}

export const operationsApi = {
  listFloors: async (): Promise<FloorOption[]> => {
    const res = await httpClient.get<{ items?: FloorOption[] } | FloorOption[]>(
      '/api/floors?page=1&pageSize=100&sortBy=floorNumber&sortOrder=asc',
    )
    return Array.isArray(res) ? res : res?.items ?? []
  },

  listReadyMaps: (floorId: string) =>
    httpClient.get<FloorMapSummary[]>(`/api/floors/${floorId}/maps?status=READY`),

  getOperationsSnapshot: (mapId: string) =>
    httpClient.get<OperationsSnapshot>(`/api/maps/${mapId}/operations-snapshot`),

  fetchPreviewUrl: async (mapId: string): Promise<string> => {
    const base = ENV.IS_DEV ? '/api' : ENV.API_BASE_URL
    const res = await authenticatedFetch(`${base}/maps/${mapId}/preview`)
    if (!res.ok) throw new Error('Không thể tải ảnh bản đồ.')
    const blob = await res.blob()
    return URL.createObjectURL(blob)
  },

  listOperationalWorkflows: () =>
    httpClient.get<OperationalWorkflow[]>('/api/workflows/dispatch'),

  listJobs: async (params?: {
    page?: number
    pageSize?: number
    status?: string
    robotId?: string
    mapId?: string
    search?: string
  }): Promise<{
    items: Array<{
      id: string
      workflowId: string
      name: string
      description?: string | null
      status: string
      priority: string
      robotId?: string | null
      robotName?: string | null
      mapId?: string | null
      createdAtUtc: string
      startedAtUtc?: string | null
      completedAtUtc?: string | null
    }>
    page: number
    pageSize: number
    totalCount: number
    totalPages: number
  }> => {
    const qs = new URLSearchParams()
    qs.set('page', String(params?.page ?? 1))
    qs.set('pageSize', String(params?.pageSize ?? 20))
    if (params?.status) qs.set('status', params.status)
    if (params?.robotId) qs.set('robotId', params.robotId)
    if (params?.mapId) qs.set('mapId', params.mapId)
    if (params?.search) qs.set('search', params.search)
    return httpClient.get(`/api/jobs?${qs.toString()}`)
  },

  listMapJobs: async (mapId: string): Promise<SnapshotJob[]> => {
    const res = await httpClient.get<{
      items?: Array<{
        id: string
        name: string
        status: string
        priority: string | number
        robotId?: string
        mapId?: string | null
        createdAtUtc: string
      }>
    }>(`/api/jobs?page=1&pageSize=30&mapId=${encodeURIComponent(mapId)}`)
    return (res?.items ?? []).map((item) => ({
      id: item.id,
      name: item.name,
      status: item.status,
      priority: item.priority,
      robotId: item.robotId,
      mapId: item.mapId,
      createdAt: item.createdAtUtc,
    }))
  },

  getJobProgress: (jobId: string) =>
    httpClient.get<JobProgressResponse>(`/api/jobs/${jobId}/progress`),

  startInventoryJob: (payload: {
    robotId: string
    mapId: string
    shelfIds: string[]
    name?: string
    description?: string
  }) => httpClient.post<{ jobId: string; status: string }>('/api/inventory/jobs', payload),

  startPatrolJob: (payload: {
    robotId: string
    mapId: string
    endpointIds: string[]
    name?: string
    description?: string
  }) => httpClient.post<{ jobId: string; status: string }>('/api/patrol/jobs', payload),

  startChargingJob: (payload: {
    robotId: string
    mapId: string
  }) => httpClient.post<{ jobId: string; status: string }>('/api/charging/jobs', payload),

  startGeneralJob: (payload: {
    workflowId: string
    robotId: string
    mapId: string
    name?: string
    description?: string
    stepOverrides?: Array<{
      sequence: number
      targetEndpointId?: string
      maxSpeed?: number
      durationSec?: number
      channel?: string
      content?: string
    }>
  }) => httpClient.post<{ jobId: string; status: string }>('/api/jobs/general', payload),

  startBookGuidance: async (payload: {
    bookId: string
    robotId: string
    mapId: string
  }) => {
    const detail = await httpClient.get<{
      bookItems?: Array<{
        id: string
        status?: string
        location?: { endpoint?: { endpointId?: string; mapId?: string } | null } | null
      }>
    }>(`/api/book-guidance/books/${encodeURIComponent(payload.bookId)}`)
    const items = detail?.bookItems ?? []
    const onMap = items.find(
      (i) =>
        (i.status ?? '').toUpperCase() === 'AVAILABLE' &&
        i.location?.endpoint?.mapId?.toLowerCase() === payload.mapId.toLowerCase(),
    )
    const fallback = items.find((i) => (i.status ?? '').toUpperCase() === 'AVAILABLE')
    const chosen = onMap ?? fallback
    if (!chosen) {
      throw new Error('Không có bản sao sách sẵn sàng trên bản đồ này.')
    }
    return httpClient.post<{ jobId: string; status: string }>('/api/book-guidance/start', {
      bookId: payload.bookId,
      bookItemId: chosen.id,
      robotId: payload.robotId,
    })
  },

  startFacilityGuidance: (payload: {
    facilityId: string
    robotId: string
  }) =>
    httpClient.post<{ jobId: string; status: string }>('/api/facility-guidance/start', payload),

  cancelJob: (jobId: string, force = false) =>
    httpClient.post<{ status?: string }>(`/api/jobs/${jobId}/cancel${force ? '?force=true' : ''}`, {}),

  createJob: (payload: {
    workflowId: string
    priority: string
    name: string
    robotId: string
    mapId: string
    scopeContext?: Record<string, unknown>
  }) => httpClient.post<{ id: string }>('/api/jobs', payload),

  startJob: (jobId: string) =>
    httpClient.post<{ jobId: string; status: string }>(`/api/jobs/${jobId}/start`, {}),

  setInitialPose: (robotId: string, pose: { x: number; y: number; yaw: number }) =>
    httpClient.post(`/api/robots/${robotId}/initial-pose`, pose),

  manualStop: (robotId: string) =>
    httpClient.post(`/api/robots/${robotId}/manual-stop`, {}),

  listShelvesOnFloor: async (floorId: string) => {
    const [aislesRes, shelvesRes] = await Promise.all([
      httpClient.get<{ items?: Array<{ id: string }> } | Array<{ id: string }>>(
        `/api/aisles?page=1&pageSize=100&floorId=${encodeURIComponent(floorId)}`,
      ),
      httpClient.get<
        | { items?: Array<{ id: string; name: string; aisleId: string }> }
        | Array<{ id: string; name: string; aisleId: string }>
      >('/api/shelves'),
    ])
    const aisleList = Array.isArray(aislesRes) ? aislesRes : aislesRes?.items ?? []
    const aisleIds = new Set(aisleList.map((a) => a.id))
    const allShelves = Array.isArray(shelvesRes) ? shelvesRes : shelvesRes?.items ?? []
    return aisleIds.size > 0 ? allShelves.filter((s) => aisleIds.has(s.aisleId)) : allShelves
  },

  listDispatchBooks: async (
    mapId: string,
    search = '',
    page = 1,
    pageSize = 15,
  ): Promise<DispatchBooksPageResponse> => {
    const params = new URLSearchParams({
      mapId,
      page: String(page),
      pageSize: String(pageSize),
    })
    if (search.trim()) params.set('search', search.trim())
    return httpClient.get<DispatchBooksPageResponse>(
      `/api/book-guidance/dispatch-books?${params.toString()}`,
    )
  },
}
