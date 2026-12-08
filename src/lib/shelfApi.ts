import { authenticatedFetch } from '@/services/http/authTokens'

export interface ShelfRecord {
  id: string
  aisleId: string
  endpointId: string | null
  code: string
  name: string
  createdAtUtc: string
  updatedAtUtc: string | null
}

export interface InventoryShelfRecord {
  id: string
  aisleId: string
  startEndpointId: string
  endEndpointId: string
  name: string
  status: string
}

export interface InventoryAisleRecord {
  id: string
  floorId: string
  name: string
  status: string
  shelves?: { id: string; name: string }[] | null
}

export interface InventoryShelfLevelRecord {
  id: string
  shelfId: string
  levelNumber: number
  status: string
}

export interface AisleRecord {
  id: string
  floorId: string
  endpointId: string | null
  code: string
  name: string
  description: string | null
}

export interface ShelfWriteRequest {
  aisleId: string
  endpointId: string | null
  code: string
  name: string
}

export interface EndpointRecord {
  id: string
  mapId: string
  name: string
  endpointType: 'WAYPOINT' | 'CHARGER' | 'PARK'
  positionX: number
  positionY: number
  theta: number
  isActive: boolean
}

export interface InventoryShelfOnMapRecord {
  shelf: InventoryShelfRecord
  aisle: InventoryAisleRecord
  startEndpoint: EndpointRecord | null
  endEndpoint: EndpointRecord | null
  endpointsOnMap: boolean
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await authenticatedFetch(path, {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  })

  if (!response.ok) {
    let message = `Request failed (${response.status})`
    try {
      const body = await response.json() as { message?: string; detail?: string; title?: string }
      message = body.message ?? body.detail ?? body.title ?? message
    } catch {
      // Keep the HTTP status message when the server response is not JSON.
    }
    throw new Error(message)
  }

  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export const shelfApi = {
  list: () => request<ShelfRecord[]>('/api/shelves'),
  listAisles: () => request<AisleRecord[]>('/api/aisles'),
  listInventoryShelves: () => request<InventoryShelfRecord[]>('/api/shelves'),
  listInventoryShelfLevels: async () => {
    const allItems: InventoryShelfLevelRecord[] = []
    const pageSize = 100
    let page = 1
    let totalPages = 1
    do {
      const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
      const response = await request<{ data?: { items?: InventoryShelfLevelRecord[]; totalPages?: number } }>(
        `/api/shelf-levels?${query}`,
      )
      const result = response.data
      allItems.push(...(result?.items ?? []))
      totalPages = result?.totalPages ?? page
      page += 1
    } while (page <= totalPages)
    return allItems
  },
  listInventoryAisles: async (floorId?: string | null, expand?: string) => {
    const allItems: InventoryAisleRecord[] = []
    const pageSize = 100
    let page = 1
    let totalPages = 1
    do {
      const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
      if (floorId) query.set('floorId', floorId)
      if (expand) query.set('expand', expand)
      const response = await request<{ data?: { items?: InventoryAisleRecord[]; totalPages?: number } }>(`/api/aisles?${query}`)
      const result = response.data
      allItems.push(...(result?.items ?? []))
      totalPages = result?.totalPages ?? page
      page += 1
    } while (page <= totalPages)
    return allItems
  },
  listEndpoints: () => request<EndpointRecord[]>('/api/endpoints'),
  getInventoryEndpoint: async (id: string) => {
    const endpoint = await request<EndpointRecord>(`/api/endpoints/${encodeURIComponent(id)}`)
    // Some API DTO responses currently omit the entity ID; this lookup is keyed by the requested ID.
    return { ...endpoint, id }
  },
  create: (shelf: ShelfWriteRequest) => request<ShelfRecord>('/api/shelves', {
    method: 'POST',
    body: JSON.stringify(shelf),
  }),
  update: (id: string, shelf: ShelfWriteRequest) => request<ShelfRecord>(`/api/shelves/${id}`, {
    method: 'PUT',
    body: JSON.stringify(shelf),
  }),
  delete: (id: string) => request<void>(`/api/shelves/${id}`, { method: 'DELETE' }),
}

function shelfIdentity(aisleId: string, name: string) {
  return `${aisleId}:${name.trim().toLocaleLowerCase()}`
}

export async function listInventoryShelvesOnMap(mapId: string, floorId: string | null): Promise<InventoryShelfOnMapRecord[]> {
  const [allShelves, allAisles, mapEndpoints] = await Promise.all([
    shelfApi.listInventoryShelves(),
    shelfApi.listInventoryAisles(floorId, 'shelves'),
    request<EndpointRecord[]>(`/api/maps/${encodeURIComponent(mapId)}/endpoints`),
  ])
  const aisles = allAisles.filter((aisle) => !floorId || aisle.floorId === floorId)
  const aisleById = new Map(aisles.map((aisle) => [aisle.id, aisle] as const))
  const realShelfIds = new Map(aisles.flatMap((aisle) =>
    (aisle.shelves ?? []).map((shelf) => [shelfIdentity(aisle.id, shelf.name), shelf.id] as const),
  ))
  const shelves = allShelves
    .filter((shelf) => aisleById.has(shelf.aisleId))
    .map((shelf) => ({
      ...shelf,
      id: realShelfIds.get(shelfIdentity(shelf.aisleId, shelf.name)) ?? shelf.id,
    }))
  const endpointsOnMapById = new Map(mapEndpoints
    .filter((endpoint) => endpoint.id && endpoint.id !== '00000000-0000-0000-0000-000000000000')
    .map((endpoint) => [endpoint.id, endpoint] as const))
  const endpointIds = [...new Set(shelves.flatMap((shelf) => [shelf.startEndpointId, shelf.endEndpointId]))]
    .filter((id) => !endpointsOnMapById.has(id))
  const endpointEntries = await Promise.all(endpointIds.map(async (id) => {
    try {
      return [id, await shelfApi.getInventoryEndpoint(id)] as const
    } catch {
      return [id, null] as const
    }
  }))
  const endpointsById = new Map(endpointEntries)

  return shelves.map((shelf) => {
    const aisle = aisleById.get(shelf.aisleId)!
    const startEndpoint = endpointsOnMapById.get(shelf.startEndpointId)
      ?? endpointsById.get(shelf.startEndpointId)
      ?? null
    const endEndpoint = endpointsOnMapById.get(shelf.endEndpointId)
      ?? endpointsById.get(shelf.endEndpointId)
      ?? null
    return {
      shelf,
      aisle,
      startEndpoint,
      endEndpoint,
      endpointsOnMap: startEndpoint?.mapId === mapId && endEndpoint?.mapId === mapId,
    }
  }).filter((shelf) => shelf.endpointsOnMap)
}
