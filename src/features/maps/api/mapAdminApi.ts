import { httpClient } from '@/services/http/client'
import { authenticatedFetch } from '@/services/http/authTokens'
import { ENV } from '@/config/env'
import type {
  FloorMapSummary,
  FloorOption,
  MapReadinessSummary,
} from '@/features/robots/types/robotAdmin'

export interface MapDetailRecord {
  id: string
  floorId: string
  sourceRobotId?: string | null
  name: string
  status: 'DRAFT' | 'READY' | 'ARCHIVED' | string
  resolution?: number | null
  originX?: number | null
  originY?: number | null
  originYaw?: number | null
  width?: number | null
  height?: number | null
  checksumSha256?: string | null
  zonesChecksum?: string | null
  createdAt?: string
}

export interface MapEndpointRecord {
  id: string
  mapId: string
  name: string
  endpointType: 'CHARGER' | 'PARK' | 'WAYPOINT' | string
  positionX: number
  positionY: number
  theta: number
  description?: string | null
  isActive: boolean
}

export interface MapZoneRecord {
  id: string
  mapId: string
  name: string
  description?: string | null
  zoneType: 'KEEP_OUT' | 'NO_STOP' | 'SPEED_LIMIT' | string
  maxSpeed: number
  minX: number
  minY: number
  maxX: number
  maxY: number
  isActive: boolean
}

export interface ShelfAnchorRecord {
  id: string
  shelfId: string
  mapId: string
  startEndpointId: string
  endEndpointId: string
  shelfName?: string
  aisleName?: string
  startEndpointName?: string
  endEndpointName?: string
}

function previewApiUrl(mapId: string): string {
  const base = ENV.IS_DEV ? '/api' : ENV.API_BASE_URL
  return `${base}/maps/${mapId}/preview`
}

export const mapAdminApi = {
  listFloors: async (): Promise<FloorOption[]> => {
    const res = await httpClient.get<{ items?: FloorOption[] } | FloorOption[]>(
      '/api/floors?page=1&pageSize=100&sortBy=floorNumber&sortOrder=asc',
    )
    return Array.isArray(res) ? res : res.items ?? []
  },

  createFloor: (payload: { floorNumber: number; name: string; description?: string }) =>
    httpClient.post<FloorOption>('/api/floors', payload),

  listFloorMaps: (floorId: string, status?: 'DRAFT' | 'READY' | 'ARCHIVED') =>
    httpClient.get<FloorMapSummary[]>(
      `/api/floors/${floorId}/maps${status ? `?status=${status}` : ''}`,
    ),

  createDraftMap: (floorId: string, payload: { name: string; sourceRobotId?: string | null }) =>
    httpClient.post<MapDetailRecord>(`/api/floors/${floorId}/maps`, payload),

  getMap: (id: string) => httpClient.get<MapDetailRecord>(`/api/maps/${id}`),

  getReadiness: (id: string) => httpClient.get<MapReadinessSummary>(`/api/maps/${id}/readiness`),

  getEndpoints: (id: string) => httpClient.get<MapEndpointRecord[]>(`/api/maps/${id}/endpoints`),

  getZones: (id: string) => httpClient.get<MapZoneRecord[]>(`/api/maps/${id}/zones`),

  getShelfAnchors: (id: string) =>
    httpClient.get<ShelfAnchorRecord[]>(`/api/maps/${id}/shelf-anchors`),

  createEndpoint: (payload: Omit<MapEndpointRecord, 'id'>) =>
    httpClient.post<MapEndpointRecord>('/api/endpoints', payload),

  updateEndpoint: (id: string, payload: Omit<MapEndpointRecord, 'id'>) =>
    httpClient.put<MapEndpointRecord>(`/api/endpoints/${id}`, payload),

  deleteEndpoint: (id: string) => httpClient.delete<void>(`/api/endpoints/${id}`),

  createZone: (payload: Omit<MapZoneRecord, 'id'>) =>
    httpClient.post<MapZoneRecord>('/api/zones', payload),

  updateZone: (id: string, payload: Omit<MapZoneRecord, 'id'>) =>
    httpClient.put<MapZoneRecord>(`/api/zones/${id}`, payload),

  deleteZone: (id: string) => httpClient.delete<void>(`/api/zones/${id}`),

  upsertShelfAnchor: (mapId: string, shelfId: string, payload: { startEndpointId: string; endEndpointId: string }) =>
    httpClient.put<ShelfAnchorRecord>(`/api/maps/${mapId}/shelf-anchors/${shelfId}`, payload),

  deleteShelfAnchor: (mapId: string, shelfId: string) =>
    httpClient.delete<void>(`/api/maps/${mapId}/shelf-anchors/${shelfId}`),

  archiveMap: (id: string) => httpClient.post<void>(`/api/maps/${id}/archive`, {}),

  restoreMap: (id: string) => httpClient.post<void>(`/api/maps/${id}/restore`, {}),

  deleteMap: (id: string) => httpClient.delete<void>(`/api/maps/${id}`),

  fetchPreviewUrl: async (mapId: string): Promise<string> => {
    const res = await authenticatedFetch(previewApiUrl(mapId))
    if (!res.ok) throw new Error('Không thể tải ảnh bản đồ.')
    const blob = await res.blob()
    return URL.createObjectURL(blob)
  },
}
