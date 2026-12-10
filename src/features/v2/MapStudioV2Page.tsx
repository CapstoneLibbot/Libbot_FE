import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  Crosshair,
  Eye,
  MapPin,
  Plus,
  Radio,
  ShieldAlert,
  SquareDashedMousePointer,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'

import OperationsMap2D from '../maps/components/OperationsMap2D'
import {
  apiClient,
  getRobotRuntimes,
  getSavedMapEndpoints,
  getSavedMapZones,
  getSavedMaps,
  getSavedRobotMapDetails,
  setMapActiveStatus,
} from '../maps/api/runtimeApi'
import type { OccupancyMapMetadata, Pose2D, RobotRuntime } from '../maps/types/runtime'
import { occupancyGridToMapMetadata } from '../maps/utils/occupancyGrid'
import { apiErrorMessage } from '../dispatch/api'

type MapItem = { id: string; name: string; version: string | number; status?: string }
type ZoneItem = {
  id: string
  mapId: string
  name: string
  zoneType: 'KEEP_OUT' | 'SPEED_LIMIT' | 'NO_STOP' | string
  maxSpeed: number
  minX: number
  minY: number
  maxX: number
  maxY: number
  isActive: boolean
}
type EndpointItem = {
  id: string
  mapId: string
  name: string
  endpointType: string
  positionX: number
  positionY: number
  theta: number
}

type ToolMode = 'VIEW' | 'ADD_ENDPOINT' | 'DRAW_ZONE'

export default function MapStudioV2Page() {
  const [runtime, setRuntime] = useState<RobotRuntime | null>(null)
  const [maps, setMaps] = useState<MapItem[]>([])
  const [selectedMapId, setSelectedMapId] = useState('')
  const [mapMeta, setMapMeta] = useState<OccupancyMapMetadata | null>(null)
  const [zones, setZones] = useState<ZoneItem[]>([])
  const [endpoints, setEndpoints] = useState<EndpointItem[]>([])

  const [tool, setTool] = useState<ToolMode>('VIEW')
  const [highlightEpId, setHighlightEpId] = useState<string | null>(null)
  const [highlightZoneId, setHighlightZoneId] = useState<string | null>(null)
  const [showAllLabels, setShowAllLabels] = useState(false)
  const [showEndpoints, setShowEndpoints] = useState(true)
  const [showZones, setShowZones] = useState(true)
  const [zoom, setZoom] = useState(1)
  const [editingEpId, setEditingEpId] = useState<string | null>(null)
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null)

  const [draftPose, setDraftPose] = useState<Pose2D | null>(null)
  const [epName, setEpName] = useState('')
  const [epType, setEpType] = useState<'WAYPOINT' | 'PARK' | 'CHARGER'>('WAYPOINT')

  const [zoneForm, setZoneForm] = useState({
    name: '',
    zoneType: 'KEEP_OUT',
    maxSpeed: 0.25,
    minX: -0.5,
    minY: -0.5,
    maxX: 0.5,
    maxY: 0.5,
  })
  const [hasZoneDraft, setHasZoneDraft] = useState(false)

  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [deletedEpIds, setDeletedEpIds] = useState<string[]>([])
  const [deletedZoneIds, setDeletedZoneIds] = useState<string[]>([])
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null)
  const [dirtyEpIds, setDirtyEpIds] = useState<string[]>([])
  const [dirtyZoneIds, setDirtyZoneIds] = useState<string[]>([])

  const telemetry = runtime?.telemetry ?? null
  const online = Boolean(runtime?.connected && !runtime.stale)

  const selectedMap = useMemo(
    () => maps.find((m) => m.id === selectedMapId) ?? null,
    [maps, selectedMapId],
  )
  const isSelectedActive = (selectedMap?.status ?? '').toUpperCase() === 'ACTIVE'

  const loadMaps = useCallback(async () => {
    const list = await getSavedMaps()
    setMaps(list)
    if (list[0]) {
      setSelectedMapId((cur) => {
        if (cur && list.some((m) => m.id === cur)) return cur
        const active = list.find((m) => (m.status ?? '').toUpperCase() === 'ACTIVE') ?? list[0]
        return active.id
      })
    }
  }, [])

  const loadMapArtifacts = useCallback(async (mapId: string) => {
    if (!mapId) return
    setError('')
    const [zRes, eRes, meta] = await Promise.all([
      getSavedMapZones(mapId).catch(() => []),
      getSavedMapEndpoints(mapId).catch(() => []),
      getSavedRobotMapDetails(mapId)
        .then((d) => occupancyGridToMapMetadata(d.grid))
        .catch(() => null),
    ])
    setZones(zRes)
    setEndpoints(eRes)
    setMapMeta(meta)
  }, [])

  useEffect(() => {
    void loadMaps().catch((err) => setError(apiErrorMessage(err, 'Không tải được danh sách bản đồ.')))
  }, [loadMaps])

  useEffect(() => {
    if (!selectedMapId) return
    setDraftPose(null)
    setHasZoneDraft(false)
    setHighlightEpId(null)
    setHighlightZoneId(null)
    setDeletedEpIds([])
    setDeletedZoneIds([])
    setDirtyEpIds([])
    setDirtyZoneIds([])
    setConfirmDeleteKey(null)
    void loadMapArtifacts(selectedMapId)
  }, [selectedMapId, loadMapArtifacts])

  useEffect(() => {
    const refresh = () =>
      void getRobotRuntimes()
        .then((list) => setRuntime(list.find((r) => r.id.toLowerCase() === 'real') ?? null))
        .catch(() => {})
    refresh()
    const timer = window.setInterval(refresh, 3000)
    return () => window.clearInterval(timer)
  }, [])

  const runAction = async (tag: string, fn: () => Promise<void>) => {
    setBusy(tag)
    setError('')
    setNotice('')
    try {
      await fn()
    } catch (err) {
      setError(apiErrorMessage(err, 'Thao tác thất bại.'))
    } finally {
      setBusy('')
    }
  }

  const handleActivateMap = () =>
    runAction('activate', async () => {
      if (!selectedMapId) return
      await setMapActiveStatus(selectedMapId, 'Active')
      await loadMaps()
      setNotice('Đã đặt bản đồ ACTIVE và tự động đồng bộ Nav2 xuống robot.')
    })

  const startEditEndpoint = (ep: EndpointItem) => {
    setEditingEpId(ep.id)
    setEditingZoneId(null)
    setHighlightEpId(ep.id)
    setEpName(ep.name)
    setEpType((['WAYPOINT', 'PARK', 'CHARGER'].includes(ep.endpointType.toUpperCase())
      ? ep.endpointType.toUpperCase()
      : 'WAYPOINT') as 'WAYPOINT' | 'PARK' | 'CHARGER')
    setDraftPose({ x: ep.positionX, y: ep.positionY, yaw: ep.theta })
    setHasZoneDraft(false)
    setTool('ADD_ENDPOINT')
  }

  const startEditZone = (z: ZoneItem) => {
    setEditingZoneId(z.id)
    setEditingEpId(null)
    setHighlightZoneId(z.id)
    setZoneForm({
      name: z.name,
      zoneType: z.zoneType,
      maxSpeed: z.maxSpeed || 0.25,
      minX: z.minX,
      minY: z.minY,
      maxX: z.maxX,
      maxY: z.maxY,
    })
    setHasZoneDraft(true)
    setDraftPose(null)
    setTool('DRAW_ZONE')
  }

  const visibleEndpoints = useMemo(
    () => endpoints.filter((ep) => !deletedEpIds.includes(ep.id)),
    [endpoints, deletedEpIds],
  )
  const visibleZones = useMemo(
    () => zones.filter((z) => !deletedZoneIds.includes(z.id)),
    [zones, deletedZoneIds],
  )
  const hasPendingEpForm = tool === 'ADD_ENDPOINT' && Boolean(draftPose && epName.trim())
  const hasPendingZoneForm = tool === 'DRAW_ZONE' && hasZoneDraft && Boolean(zoneForm.name.trim())
  const pendingCount =
    dirtyEpIds.length +
    dirtyZoneIds.length +
    deletedEpIds.length +
    deletedZoneIds.length +
    (hasPendingEpForm ? 1 : 0) +
    (hasPendingZoneForm ? 1 : 0)

  const handleSaveEndpoint = () => {
    if (!selectedMapId || !draftPose || !epName.trim()) {
      setError('Nhập tên điểm và click chọn tọa độ trên bản đồ.')
      return
    }
    setError('')
    const id = editingEpId ?? `draft-ep-${Date.now()}`
    const nextItem: EndpointItem = {
      id,
      mapId: selectedMapId,
      name: epName.trim(),
      endpointType: epType,
      positionX: draftPose.x,
      positionY: draftPose.y,
      theta: draftPose.yaw,
    }
    setEndpoints((cur) =>
      editingEpId ? cur.map((e) => (e.id === editingEpId ? nextItem : e)) : [...cur, nextItem],
    )
    setDirtyEpIds((cur) => (cur.includes(id) ? cur : [...cur, id]))
    setEpName('')
    setEditingEpId(null)
    setDraftPose(null)
    setNotice('Đã đưa Điểm vào nháp. Bấm "Lưu thay đổi" ở đầu cột để lưu lên hệ thống.')
  }

  const handleZoneRectChange = (rect: { minX: number; minY: number; maxX: number; maxY: number }) => {
    setZoneForm((cur) => ({ ...cur, ...rect }))
    setHasZoneDraft(true)
  }

  const handleAddZone = () => {
    if (!selectedMapId || !zoneForm.name.trim()) {
      setError('Nhập tên Zone.')
      return
    }
    const minX = Math.min(Number(zoneForm.minX), Number(zoneForm.maxX))
    const maxX = Math.max(Number(zoneForm.minX), Number(zoneForm.maxX))
    const minY = Math.min(Number(zoneForm.minY), Number(zoneForm.maxY))
    const maxY = Math.max(Number(zoneForm.minY), Number(zoneForm.maxY))
    if (maxX - minX < 0.05 || maxY - minY < 0.05) {
      setError('Kéo hoặc chọn 2 góc rộng hơn (tối thiểu 0.05m mỗi cạnh).')
      return
    }
    setError('')
    const id = editingZoneId ?? `draft-zone-${Date.now()}`
    const nextItem: ZoneItem = {
      id,
      mapId: selectedMapId,
      name: zoneForm.name.trim(),
      zoneType: zoneForm.zoneType,
      maxSpeed: zoneForm.zoneType === 'SPEED_LIMIT' ? Number(zoneForm.maxSpeed) : 0,
      minX,
      minY,
      maxX,
      maxY,
      isActive: true,
    }
    setZones((cur) =>
      editingZoneId ? cur.map((z) => (z.id === editingZoneId ? nextItem : z)) : [...cur, nextItem],
    )
    setDirtyZoneIds((cur) => (cur.includes(id) ? cur : [...cur, id]))
    setZoneForm((cur) => ({ ...cur, name: '' }))
    setEditingZoneId(null)
    setHasZoneDraft(false)
    setNotice('Đã đưa Vùng vào nháp. Bấm "Lưu thay đổi" ở đầu cột để lưu & đồng bộ robot.')
  }

  const handleStageDeleteEndpoint = (id: string) => {
    setConfirmDeleteKey(null)
    if (id.startsWith('draft-ep-')) {
      setEndpoints((cur) => cur.filter((e) => e.id !== id))
      setDirtyEpIds((cur) => cur.filter((x) => x !== id))
      return
    }
    setDeletedEpIds((cur) => (cur.includes(id) ? cur : [...cur, id]))
    setDirtyEpIds((cur) => cur.filter((x) => x !== id))
    setNotice('Đã đánh dấu xóa Điểm. Bấm "Lưu thay đổi" để xác nhận lưu.')
  }

  const handleStageDeleteZone = (id: string) => {
    setConfirmDeleteKey(null)
    if (id.startsWith('draft-zone-')) {
      setZones((cur) => cur.filter((z) => z.id !== id))
      setDirtyZoneIds((cur) => cur.filter((x) => x !== id))
      return
    }
    setDeletedZoneIds((cur) => (cur.includes(id) ? cur : [...cur, id]))
    setDirtyZoneIds((cur) => cur.filter((x) => x !== id))
    setNotice('Đã đánh dấu xóa Vùng. Bấm "Lưu thay đổi" để xác nhận lưu.')
  }

  const handleDiscardDrafts = () => {
    if (!selectedMapId) return
    setDeletedEpIds([])
    setDeletedZoneIds([])
    setDirtyEpIds([])
    setDirtyZoneIds([])
    setConfirmDeleteKey(null)
    setEditingEpId(null)
    setEditingZoneId(null)
    setDraftPose(null)
    setHasZoneDraft(false)
    void loadMapArtifacts(selectedMapId)
    setNotice('Đã hủy các thay đổi nháp.')
  }

  const handleCommitAllChanges = () =>
    runAction('commit-all', async () => {
      if (!selectedMapId) return
      for (const id of deletedEpIds) {
        await apiClient.delete(`/endpoints/${id}`)
      }
      for (const id of deletedZoneIds) {
        await apiClient.delete(`/zones/${id}`)
      }
      for (const id of dirtyEpIds) {
        const ep = endpoints.find((e) => e.id === id)
        if (!ep) continue
        const payload = {
          mapId: selectedMapId,
          name: ep.name,
          endpointType: ep.endpointType,
          positionX: ep.positionX,
          positionY: ep.positionY,
          theta: ep.theta,
          isActive: true,
        }
        if (id.startsWith('draft-ep-')) {
          await apiClient.post('/endpoints', payload)
        } else {
          await apiClient.put(`/endpoints/${id}`, payload)
        }
      }
      for (const id of dirtyZoneIds) {
        const z = zones.find((item) => item.id === id)
        if (!z) continue
        const payload = {
          mapId: selectedMapId,
          name: z.name,
          zoneType: z.zoneType,
          maxSpeed: z.zoneType === 'SPEED_LIMIT' ? z.maxSpeed : 0,
          minX: z.minX,
          minY: z.minY,
          maxX: z.maxX,
          maxY: z.maxY,
          isActive: true,
        }
        if (id.startsWith('draft-zone-')) {
          await apiClient.post('/zones', payload)
        } else {
          await apiClient.put(`/zones/${id}`, payload)
        }
      }
      if (hasPendingEpForm && draftPose) {
        const payload = {
          mapId: selectedMapId,
          name: epName.trim(),
          endpointType: epType,
          positionX: draftPose.x,
          positionY: draftPose.y,
          theta: draftPose.yaw,
          isActive: true,
        }
        if (editingEpId && !editingEpId.startsWith('draft-ep-')) {
          await apiClient.put(`/endpoints/${editingEpId}`, payload)
        } else {
          await apiClient.post('/endpoints', payload)
        }
        setEpName('')
        setEditingEpId(null)
        setDraftPose(null)
      }
      if (hasPendingZoneForm) {
        const minX = Math.min(Number(zoneForm.minX), Number(zoneForm.maxX))
        const maxX = Math.max(Number(zoneForm.minX), Number(zoneForm.maxX))
        const minY = Math.min(Number(zoneForm.minY), Number(zoneForm.maxY))
        const maxY = Math.max(Number(zoneForm.minY), Number(zoneForm.maxY))
        if (maxX - minX < 0.05 || maxY - minY < 0.05) {
          throw new Error('Vùng đang vẽ quá nhỏ (tối thiểu 0.05m mỗi cạnh).')
        }
        const payload = {
          mapId: selectedMapId,
          name: zoneForm.name.trim(),
          zoneType: zoneForm.zoneType,
          maxSpeed: zoneForm.zoneType === 'SPEED_LIMIT' ? Number(zoneForm.maxSpeed) : 0,
          minX,
          minY,
          maxX,
          maxY,
          isActive: true,
        }
        if (editingZoneId && !editingZoneId.startsWith('draft-zone-')) {
          await apiClient.put(`/zones/${editingZoneId}`, payload)
        } else {
          await apiClient.post('/zones', payload)
        }
        setZoneForm((cur) => ({ ...cur, name: '' }))
        setEditingZoneId(null)
        setHasZoneDraft(false)
      }
      setDeletedEpIds([])
      setDeletedZoneIds([])
      setDirtyEpIds([])
      setDirtyZoneIds([])
      setConfirmDeleteKey(null)
      setTool('VIEW')
      await loadMapArtifacts(selectedMapId)
      setNotice('Đã lưu toàn bộ Điểm & Vùng và đồng bộ xuống robot!')
    })

  return (
    <div className="flex h-full flex-col gap-3 bg-background p-4 text-foreground">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-2.5 shadow-xs">
        <div className="flex items-center gap-3">
          <span className="text-base font-bold tracking-tight text-foreground">Bản đồ & Vùng v2</span>
          <span className="text-xs text-muted-foreground">Chọn bản đồ để xem & chỉnh trực tiếp Điểm (Endpoints) và Vùng (Zones)</span>
        </div>
        <span
          className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
            online ? 'border border-emerald-200 bg-emerald-50 text-emerald-700' : 'border border-rose-200 bg-rose-50 text-rose-700'
          }`}
        >
          <Radio className="h-3.5 w-3.5" /> {online ? 'Robot Trực tuyến' : 'Robot Ngoại tuyến'}
        </span>
      </header>

      {(error || notice) && (
        <div
          className={`rounded-md border px-3 py-2 text-xs font-medium ${
            error ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {error || notice}
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-[380px_1fr] gap-3">
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto rounded-lg border border-border bg-card p-3 text-xs shadow-xs">
          {/* Luôn cố định ngữ cảnh Bản đồ đang chọn */}
          <section className="space-y-2 rounded-md border border-border bg-secondary p-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold uppercase tracking-wider text-primary">Bản đồ đang chỉnh sửa</span>
              {selectedMap && (
                <span
                  className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${
                    isSelectedActive
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : (selectedMap.status ?? '').toUpperCase() === 'ARCHIVED'
                        ? 'border-slate-200 bg-slate-100 text-slate-600'
                        : 'border-amber-200 bg-amber-50 text-amber-700'
                  }`}
                >
                  {(selectedMap.status ?? 'Inactive').toUpperCase()}
                </span>
              )}
            </div>
            <div className="flex gap-2">
              <select
                value={selectedMapId}
                onChange={(e) => setSelectedMapId(e.target.value)}
                className="min-w-0 flex-1 rounded border border-input bg-card px-2.5 py-1.5 font-medium text-foreground outline-none focus:border-primary"
              >
                {maps.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} (v{m.version}) {(m.status ?? '').toUpperCase() === 'ACTIVE' ? '★' : ''}
                  </option>
                ))}
              </select>
              {(!isSelectedActive || (online && telemetry?.activeMapId !== selectedMapId)) && selectedMapId && (
                <button
                  type="button"
                  onClick={() => void handleActivateMap()}
                  disabled={Boolean(busy)}
                  className="shrink-0 rounded bg-primary px-2.5 py-1.5 font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" /> {isSelectedActive ? 'Đồng bộ Robot' : 'Đặt Active'}
                </button>
              )}
            </div>
          </section>

          {pendingCount > 0 && (
            <section className="flex items-center justify-between gap-2 rounded-md border border-emerald-300 bg-emerald-50 p-2.5">
              <span className="font-semibold text-emerald-800">Có {pendingCount} thay đổi chưa lưu</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={handleDiscardDrafts}
                  disabled={Boolean(busy)}
                  className="rounded border border-border bg-card px-2 py-1 font-medium text-foreground hover:bg-muted"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() => void handleCommitAllChanges()}
                  disabled={Boolean(busy)}
                  className="rounded bg-emerald-600 px-3 py-1 font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {busy === 'commit-all' ? 'Đang lưu...' : `Lưu (${pendingCount})`}
                </button>
              </div>
            </section>
          )}

          {/* Endpoints của bản đồ đang chọn */}
          <section className="space-y-2 rounded-md border border-border bg-secondary p-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-primary">
                <MapPin className="mr-1 inline h-3.5 w-3.5" /> Điểm (Endpoints · {visibleEndpoints.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  setEditingEpId(null)
                  setEpName('')
                  setDraftPose(null)
                  setTool('ADD_ENDPOINT')
                  setHasZoneDraft(false)
                }}
                className="rounded border border-primary/40 bg-card px-2 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary/5"
              >
                + Chọn trên map
              </button>
            </div>

            {tool === 'ADD_ENDPOINT' && (
              <div className="space-y-1.5 rounded border border-primary/30 bg-card p-2">
                <div className="grid grid-cols-2 gap-1.5">
                  <input value={epName} onChange={(e) => setEpName(e.target.value)} placeholder="Tên (VD: WAIT_1)" className="rounded border border-input bg-background px-2 py-1 text-foreground" />
                  <select value={epType} onChange={(e) => setEpType(e.target.value as 'WAYPOINT' | 'PARK' | 'CHARGER')} className="rounded border border-input bg-background px-2 py-1 text-foreground">
                    <option value="WAYPOINT">WAYPOINT (Điểm đi)</option>
                    <option value="PARK">PARK (Điểm đỗ / Chờ)</option>
                    <option value="CHARGER">CHARGER (Trạm sạc)</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSaveEndpoint()}
                  disabled={!draftPose || Boolean(busy)}
                  className="w-full rounded bg-primary py-1.5 font-semibold text-primary-foreground disabled:opacity-50"
                >
                  <Plus className="mr-1 inline h-3.5 w-3.5" />
                  {draftPose
                    ? `${editingEpId ? 'Cập nhật Điểm (nháp)' : 'Thêm Điểm vào nháp'} (${draftPose.x.toFixed(2)}, ${draftPose.y.toFixed(2)})`
                    : 'Click lên bản đồ bên phải để chọn'}
                </button>
              </div>
            )}

            <div className="max-h-36 space-y-1 overflow-y-auto">
              {visibleEndpoints.map((ep) => {
                const delKey = `ep:${ep.id}`
                return (
                <div
                  key={ep.id}
                  onClick={() => startEditEndpoint(ep)}
                  className={`flex cursor-pointer items-center justify-between gap-1 rounded border px-2 py-1 ${
                    highlightEpId === ep.id ? 'border-primary bg-primary/10' : 'border-border bg-card hover:bg-muted'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5 truncate font-medium">
                    <span className="truncate">{ep.name}</span>
                    {dirtyEpIds.includes(ep.id) && <span className="rounded bg-emerald-100 px-1 text-[9px] font-bold text-emerald-700">nháp</span>}
                    <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      ep.endpointType === 'CHARGER'
                        ? 'bg-emerald-50 text-emerald-700'
                        : ep.endpointType === 'PARK'
                          ? 'bg-blue-50 text-blue-700'
                          : 'bg-slate-100 text-slate-700'
                    }`}>
                      {ep.endpointType}
                    </span>
                  </span>
                  {confirmDeleteKey === delKey ? (
                    <div className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <button type="button" onClick={() => handleStageDeleteEndpoint(ep.id)} className="rounded bg-destructive px-1.5 py-0.5 text-[10px] font-bold text-white">Xóa</button>
                      <button type="button" onClick={() => setConfirmDeleteKey(null)} className="rounded border border-border bg-card px-1.5 py-0.5 text-[10px]">Hủy</button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setConfirmDeleteKey(delKey)
                      }}
                      className="text-destructive hover:opacity-80"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                )
              })}
              {!visibleEndpoints.length && <p className="text-muted-foreground">Bản đồ này chưa có điểm nào.</p>}
            </div>
          </section>

          {/* Zones của bản đồ đang chọn */}
          <section className="space-y-2 rounded-md border border-border bg-secondary p-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-amber-700">
                <ShieldAlert className="mr-1 inline h-3.5 w-3.5" /> Vùng (Zones · {visibleZones.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  setEditingZoneId(null)
                  setZoneForm((cur) => ({ ...cur, name: '' }))
                  setTool('DRAW_ZONE')
                  setDraftPose(null)
                }}
                className="rounded border border-amber-400 bg-card px-2 py-0.5 text-[11px] font-semibold text-amber-700 hover:bg-amber-50"
              >
                + Vẽ 2 góc trên map
              </button>
            </div>

            {tool === 'DRAW_ZONE' && (
              <div className="space-y-1.5 rounded border border-amber-300 bg-card p-2">
                <div className="grid grid-cols-2 gap-1.5">
                  <input value={zoneForm.name} onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })} placeholder="Tên Zone" className="rounded border border-input bg-background px-2 py-1 text-foreground" />
                  <select value={zoneForm.zoneType} onChange={(e) => setZoneForm({ ...zoneForm, zoneType: e.target.value })} className="rounded border border-input bg-background px-2 py-1 text-foreground">
                    <option value="KEEP_OUT">KEEP_OUT (Cấm)</option>
                    <option value="SPEED_LIMIT">SPEED_LIMIT (Giảm tốc)</option>
                    <option value="NO_STOP">NO_STOP (Không dừng)</option>
                  </select>
                  <input type="number" step="0.1" value={zoneForm.minX} onChange={(e) => setZoneForm({ ...zoneForm, minX: Number(e.target.value) })} placeholder="minX" className="rounded border border-input bg-background px-2 py-1 text-foreground" />
                  <input type="number" step="0.1" value={zoneForm.minY} onChange={(e) => setZoneForm({ ...zoneForm, minY: Number(e.target.value) })} placeholder="minY" className="rounded border border-input bg-background px-2 py-1 text-foreground" />
                  <input type="number" step="0.1" value={zoneForm.maxX} onChange={(e) => setZoneForm({ ...zoneForm, maxX: Number(e.target.value) })} placeholder="maxX" className="rounded border border-input bg-background px-2 py-1 text-foreground" />
                  <input type="number" step="0.1" value={zoneForm.maxY} onChange={(e) => setZoneForm({ ...zoneForm, maxY: Number(e.target.value) })} placeholder="maxY" className="rounded border border-input bg-background px-2 py-1 text-foreground" />
                </div>
                {zoneForm.zoneType === 'SPEED_LIMIT' && (
                  <input
                    type="number"
                    step="0.05"
                    value={zoneForm.maxSpeed}
                    onChange={(e) => setZoneForm({ ...zoneForm, maxSpeed: Number(e.target.value) })}
                    placeholder="Tốc độ tối đa (m/s)"
                    className="w-full rounded border border-input bg-background px-2 py-1 text-foreground"
                  />
                )}
                <button type="button" onClick={() => void handleAddZone()} disabled={Boolean(busy)} className="w-full rounded bg-amber-600 py-1.5 font-semibold text-white hover:bg-amber-700">
                  <Plus className="mr-1 inline h-3.5 w-3.5" /> {editingZoneId ? 'Cập nhật Vùng (nháp)' : 'Thêm Vùng vào nháp'}
                </button>
              </div>
            )}

            <div className="max-h-36 space-y-1 overflow-y-auto">
              {visibleZones.map((z) => {
                const delKey = `zone:${z.id}`
                return (
                <div
                  key={z.id}
                  onClick={() => startEditZone(z)}
                  className={`flex cursor-pointer items-center justify-between gap-1 rounded border px-2 py-1 ${
                    highlightZoneId === z.id ? 'border-amber-500 bg-amber-50' : 'border-border bg-card hover:bg-muted'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5 truncate font-medium">
                    <span className="truncate">{z.name}</span>
                    {dirtyZoneIds.includes(z.id) && <span className="rounded bg-emerald-100 px-1 text-[9px] font-bold text-emerald-700">nháp</span>}
                    <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      z.zoneType === 'KEEP_OUT'
                        ? 'bg-rose-50 text-rose-700'
                        : z.zoneType === 'SPEED_LIMIT'
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-violet-50 text-violet-700'
                    }`}>
                      {z.zoneType}
                    </span>
                  </span>
                  {confirmDeleteKey === delKey ? (
                    <div className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <button type="button" onClick={() => handleStageDeleteZone(z.id)} className="rounded bg-destructive px-1.5 py-0.5 text-[10px] font-bold text-white">Xóa</button>
                      <button type="button" onClick={() => setConfirmDeleteKey(null)} className="rounded border border-border bg-card px-1.5 py-0.5 text-[10px]">Hủy</button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setConfirmDeleteKey(delKey)
                      }}
                      className="text-destructive hover:opacity-80"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                )
              })}
              {!visibleZones.length && <p className="text-muted-foreground">Bản đồ này chưa có vùng nào.</p>}
            </div>
          </section>
        </div>

        {/* Bên phải: Bản đồ 2D hiển thị trực tiếp Endpoints + Zones + Toolbar thao tác */}
        <div className="flex min-h-0 flex-col rounded-lg border border-border bg-card p-3 shadow-xs">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-foreground">
              {selectedMap ? `${selectedMap.name} (v${selectedMap.version})` : 'Chưa chọn bản đồ'}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowEndpoints((v) => !v)}
                className={`rounded-md px-2 py-1 font-medium ${showEndpoints ? 'border border-primary/40 bg-primary/10 text-primary' : 'border border-border bg-secondary text-muted-foreground'}`}
              >
                Điểm
              </button>
              <button
                type="button"
                onClick={() => setShowZones((v) => !v)}
                className={`rounded-md px-2 py-1 font-medium ${showZones ? 'border border-amber-400 bg-amber-50 text-amber-700' : 'border border-border bg-secondary text-muted-foreground'}`}
              >
                Vùng
              </button>
              <button
                type="button"
                onClick={() => setShowAllLabels((v) => !v)}
                className={`rounded-md px-2 py-1 font-medium ${showAllLabels ? 'border border-primary bg-primary/10 text-primary' : 'border border-border bg-secondary text-secondary-foreground'}`}
              >
                {showAllLabels ? 'Ẩn bớt tên' : 'Hiện tất cả tên'}
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                className="rounded-md border border-border bg-secondary px-1.5 py-1 text-secondary-foreground hover:bg-muted"
                title="Thu nhỏ"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="rounded-md border border-border bg-secondary px-2 py-1 font-medium text-secondary-foreground hover:bg-muted"
                title="Reset zoom"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(4, Number((z + 0.5).toFixed(1))))}
                className="rounded-md border border-border bg-secondary px-1.5 py-1 text-secondary-foreground hover:bg-muted"
                title="Phóng to"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <span className="mx-1 h-4 w-px bg-border" />
              <button
                type="button"
                onClick={() => {
                  setTool('VIEW')
                  setHasZoneDraft(false)
                }}
                className={`rounded-md px-2.5 py-1 font-medium ${tool === 'VIEW' ? 'bg-primary text-primary-foreground' : 'border border-border bg-secondary text-secondary-foreground'}`}
              >
                <Eye className="mr-1 inline h-3.5 w-3.5" /> Xem
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingEpId(null)
                  setEpName('')
                  setDraftPose(null)
                  setTool('ADD_ENDPOINT')
                  setHasZoneDraft(false)
                }}
                className={`rounded-md px-2.5 py-1 font-medium ${tool === 'ADD_ENDPOINT' ? 'bg-primary text-primary-foreground' : 'border border-border bg-secondary text-secondary-foreground'}`}
              >
                <Crosshair className="mr-1 inline h-3.5 w-3.5" /> + Thêm Điểm
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingZoneId(null)
                  setZoneForm((cur) => ({ ...cur, name: '' }))
                  setTool('DRAW_ZONE')
                  setDraftPose(null)
                }}
                className={`rounded-md px-2.5 py-1 font-medium ${tool === 'DRAW_ZONE' ? 'bg-amber-600 text-white' : 'border border-border bg-secondary text-secondary-foreground'}`}
              >
                <SquareDashedMousePointer className="mr-1 inline h-3.5 w-3.5" /> + Vẽ Vùng (2 góc)
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-hidden rounded-md border border-border bg-muted">
            {mapMeta ? (
              <OperationsMap2D
                map={mapMeta}
                robot={telemetry?.pose}
                draft={tool === 'ADD_ENDPOINT' ? draftPose : null}
                draftColor={epType === 'CHARGER' ? '#16a34a' : epType === 'PARK' ? '#075ed3' : '#475569'}
                endpoints={visibleEndpoints}
                zones={visibleZones}
                zoneDraft={tool === 'DRAW_ZONE' && hasZoneDraft ? zoneForm : null}
                highlightedEndpointId={highlightEpId}
                highlightedZoneId={highlightZoneId}
                showAllLabels={showAllLabels}
                showEndpoints={showEndpoints}
                showZones={showZones}
                zoom={zoom}
                interactionMode={tool === 'DRAW_ZONE' ? 'RECT' : 'POSE'}
                onDraftChange={(pose) => {
                  if (tool === 'ADD_ENDPOINT') setDraftPose(pose)
                }}
                onRectChange={(rect) => {
                  if (tool === 'DRAW_ZONE') handleZoneRectChange(rect)
                }}
                onEndpointClick={(ep) => {
                  if (tool === 'VIEW') {
                    const found = endpoints.find((x) => x.id === ep.id)
                    if (found) startEditEndpoint(found)
                  }
                }}
                onZoneClick={(z) => {
                  if (tool === 'VIEW') {
                    const found = zones.find((x) => x.id === z.id)
                    if (found) startEditZone(found)
                  }
                }}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                Bản đồ này chưa có dữ liệu ảnh 2D occupancy trên hệ thống. Hãy sang mục "Vẽ bản đồ (SLAM) v2" để quét và lưu bản đồ mới.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
