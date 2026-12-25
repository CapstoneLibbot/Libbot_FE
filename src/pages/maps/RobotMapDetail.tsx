import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Crosshair,
  Gamepad2,
  Maximize2,
  MousePointer2,
  Navigation,
  Pencil,
  Square,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import {
  mapAdminApi,
  type MapDetailRecord,
  type MapEndpointRecord,
  type MapZoneRecord,
  type ShelfAnchorRecord,
} from '@/features/maps/api/mapAdminApi'
import { robotAdminApi } from '@/features/robots/api/robotAdminApi'
import { MapVectorOverlay } from '@/features/maps/components/MapVectorOverlay'
import { ManualDrivePad } from '@/features/operations/components/ManualDrivePad'
import { operationsApi } from '@/features/operations/operationsApi'
import { signalRClient } from '@/features/maps/services/signalRClient'
import type { MapReadinessSummary, RobotSummaryRecord } from '@/features/robots/types/robotAdmin'
import {
  ENDPOINT_TYPE_LABELS,
  MAP_STATUS_META,
  UI_ACTION_LABELS,
  ZONE_TYPE_LABELS,
  getMetaLabel,
} from '@/shared/constants/libbotLabels'

type ToolMode = 'VIEW' | 'PLACE_ENDPOINT' | 'DRAW_ZONE'

interface WorldPoint {
  x: number
  y: number
}

const ROBOT_RADIUS_M = 0.3

export default function RobotMapDetail() {
  const { id: mapId = '' } = useParams()
  const navigate = useNavigate()

  const [map, setMap] = useState<MapDetailRecord | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [previewImg, setPreviewImg] = useState<HTMLImageElement | null>(null)
  const [endpoints, setEndpoints] = useState<MapEndpointRecord[]>([])
  const [zones, setZones] = useState<MapZoneRecord[]>([])
  const [anchors, setAnchors] = useState<ShelfAnchorRecord[]>([])
  const [readiness, setReadiness] = useState<MapReadinessSummary | null>(null)
  const [robots, setRobots] = useState<RobotSummaryRecord[]>([])
  const [selectedRobotId, setSelectedRobotId] = useState('')
  const [robotPoses, setRobotPoses] = useState<Record<string, { x: number; y: number; yaw: number }>>({})

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  // Editor state
  const [panelTab, setPanelTab] = useState<'readiness' | 'points' | 'zones' | 'shelves'>('readiness')
  const [toolMode, setToolMode] = useState<ToolMode>('VIEW')
  const [showLabels, setShowLabels] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem('libbot.mapDetail.showLabels')
      if (raw === 'true') return true
      if (raw === 'false') return false
      return true
    } catch {
      return true
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem('libbot.mapDetail.showLabels', String(showLabels))
    } catch {
      // ignore storage errors
    }
  }, [showLabels])
  const [highlightedEndpointId, setHighlightedEndpointId] = useState<string | null>(null)
  const [highlightedZoneId, setHighlightedZoneId] = useState<string | null>(null)
  const [highlightedShelfId, setHighlightedShelfId] = useState<string | null>(null)

  // Canvas Zoom & Pan
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null)

  // Endpoint draft & edit
  const [editingEndpointId, setEditingEndpointId] = useState<string | null>(null)
  const [epType, setEpType] = useState<'CHARGER' | 'PARK' | 'WAYPOINT'>('CHARGER')
  const [epName, setEpName] = useState('')
  const [epIsActive, setEpIsActive] = useState(true)
  const [epDraft, setEpDraft] = useState<{ x: number; y: number; theta: number } | null>(null)
  const [epWallCollision, setEpWallCollision] = useState(false)
  const [savingEp, setSavingEp] = useState(false)
  const [showManualDrive, setShowManualDrive] = useState(false)

  // Zone draft & edit
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null)
  const [zoneType, setZoneType] = useState<'KEEP_OUT' | 'SPEED_LIMIT'>('KEEP_OUT')
  const [zoneName, setZoneName] = useState('')
  const [zoneMaxSpeed, setZoneMaxSpeed] = useState(0.25)
  const [zoneCorner1, setZoneCorner1] = useState<WorldPoint | null>(null)
  const [zoneCorner2, setZoneCorner2] = useState<WorldPoint | null>(null)
  const [savingZone, setSavingZone] = useState(false)

  // Shelf anchor draft
  const [selectedShelfId, setSelectedShelfId] = useState('')
  const [startEndpointId, setStartEndpointId] = useState('')
  const [endEndpointId, setEndEndpointId] = useState('')
  const [pickingAnchorSlot, setPickingAnchorSlot] = useState<'start' | 'end' | null>(null)
  const [savingAnchor, setSavingAnchor] = useState(false)

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const offscreenWallCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const dragModeRef = useRef<'endpoint' | 'zone' | null>(null)
  const dragAnchorRef = useRef<WorldPoint | null>(null)

  const loadAll = useCallback(async () => {
    if (!mapId) return
    setError('')
    try {
      const [mapData, eps, zns, anchs, ready, robotList] = await Promise.all([
        mapAdminApi.getMap(mapId),
        mapAdminApi.getEndpoints(mapId),
        mapAdminApi.getZones(mapId),
        mapAdminApi.getShelfAnchors(mapId),
        mapAdminApi.getReadiness(mapId),
        robotAdminApi.listRobots({ provisioningState: 'ACTIVE', connectionState: 'ONLINE' }),
      ])
      setMap(mapData)
      setEndpoints(Array.isArray(eps) ? eps : [])
      setZones(Array.isArray(zns) ? zns : [])
      setAnchors(Array.isArray(anchs) ? anchs : [])
      setReadiness(ready ?? null)
      const online = Array.isArray(robotList) ? robotList : []
      setRobots(online)
      if (!selectedRobotId && online.length > 0) setSelectedRobotId(online[0].id)
      const checklist = Array.isArray(ready?.shelves) ? ready.shelves : []
      if (!selectedShelfId && checklist.length > 0) {
        setSelectedShelfId(checklist[0].shelfId)
      }
      if (!startEndpointId && Array.isArray(eps) && eps.length > 0) setStartEndpointId(eps[0].id)
      if (!endEndpointId && Array.isArray(eps) && eps.length > 0) setEndEndpointId(eps[0].id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu bản đồ.')
    } finally {
      setLoading(false)
    }
  }, [mapId, selectedRobotId, selectedShelfId, startEndpointId, endEndpointId])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  // Load preview.png with auth token
  useEffect(() => {
    if (!mapId) return
    let activeUrl: string | null = null
    mapAdminApi
      .fetchPreviewUrl(mapId)
      .then((url) => {
        activeUrl = url
        setPreviewUrl(url)
      })
      .catch(() => setPreviewUrl(null))
    return () => {
      if (activeUrl) URL.revokeObjectURL(activeUrl)
    }
  }, [mapId])

  useEffect(() => {
    if (!previewUrl) {
      setPreviewImg(null)
      return
    }
    const img = new Image()
    img.onload = () => {
      setPreviewImg(img)
      const wallCanvas = document.createElement('canvas')
      wallCanvas.width = img.width
      wallCanvas.height = img.height
      const ctx = wallCanvas.getContext('2d')
      if (ctx) {
        ctx.drawImage(img, 0, 0)
        offscreenWallCanvasRef.current = wallCanvas
      }
    }
    img.src = previewUrl
  }, [previewUrl])

  // Subscribe SignalR for live robot poses
  useEffect(() => {
    if (!mapId) return
    void signalRClient.subscribeMap(mapId)
    const offTel = signalRClient.subscribe<Record<string, unknown>>(
      'RobotTelemetryUpdated',
      (payload) => {
        const rid = String(payload.robotId ?? '')
        const pose = payload.pose as { x?: number; y?: number; yaw?: number } | undefined
        if (rid && pose && typeof pose.x === 'number' && typeof pose.y === 'number') {
          setRobotPoses((prev) => ({
            ...prev,
            [rid]: { x: pose.x!, y: pose.y!, yaw: Number(pose.yaw ?? 0) },
          }))
        }
      },
    )
    return () => {
      offTel()
      void signalRClient.unsubscribeMap(mapId)
    }
  }, [mapId])

  const resolution = map?.resolution || 0.05
  const originX = map?.originX ?? 0
  const originY = map?.originY ?? 0

  const worldToPixel = useCallback(
    (wx: number, wy: number, imgHeight: number) => ({
      px: (wx - originX) / resolution,
      py: imgHeight - (wy - originY) / resolution,
    }),
    [originX, originY, resolution],
  )

  const pixelToWorld = useCallback(
    (px: number, py: number, imgHeight: number): WorldPoint => ({
      x: Number((originX + px * resolution).toFixed(3)),
      y: Number((originY + (imgHeight - py) * resolution).toFixed(3)),
    }),
    [originX, originY, resolution],
  )

  // Check if a 0.3m footprint circle touches dark wall pixels (< 80 brightness)
  useEffect(() => {
    if (!epDraft || !offscreenWallCanvasRef.current || !previewImg) {
      setEpWallCollision(false)
      return
    }
    const ctx = offscreenWallCanvasRef.current.getContext('2d')
    if (!ctx) return
    const { px, py } = worldToPixel(epDraft.x, epDraft.y, previewImg.height)
    const rPx = Math.ceil(ROBOT_RADIUS_M / resolution)
    const x0 = Math.max(0, Math.floor(px - rPx))
    const y0 = Math.max(0, Math.floor(py - rPx))
    const x1 = Math.min(previewImg.width - 1, Math.ceil(px + rPx))
    const y1 = Math.min(previewImg.height - 1, Math.ceil(py + rPx))
    if (x1 <= x0 || y1 <= y0) {
      setEpWallCollision(true)
      return
    }
    const data = ctx.getImageData(x0, y0, x1 - x0 + 1, y1 - y0 + 1).data
    let hitWall = false
    for (let y = y0; y <= y1 && !hitWall; y++) {
      for (let x = x0; x <= x1; x++) {
        if ((x - px) ** 2 + (y - py) ** 2 > rPx ** 2) continue
        const idx = ((y - y0) * (x1 - x0 + 1) + (x - x0)) * 4
        const lum = (data[idx] + data[idx + 1] + data[idx + 2]) / 3
        if (lum < 80) {
          hitWall = true
          break
        }
      }
    }
    setEpWallCollision(hitWall)
  }, [epDraft, previewImg, resolution, worldToPixel])

  // Render 2D map canvas (re-run when loading finishes and <canvas> mounts)
  useEffect(() => {
    if (loading) return
    const canvas = canvasRef.current
    if (!canvas || !previewImg) return
    canvas.width = previewImg.width
    canvas.height = previewImg.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(previewImg, 0, 0)
  }, [previewImg, loading])

  const eventToWorld = (e: React.MouseEvent<HTMLCanvasElement>): WorldPoint | null => {
    const canvas = canvasRef.current
    if (!canvas || !previewImg) return null
    const rect = canvas.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * canvas.width
    const py = ((e.clientY - rect.top) / rect.height) * canvas.height
    return pixelToWorld(px, py, canvas.height)
  }

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (toolMode === 'VIEW' || e.button === 1 || e.button === 2) {
      panDragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origX: pan.x,
        origY: pan.y,
      }
      return
    }
    const pt = eventToWorld(e)
    if (!pt) return
    if (toolMode === 'PLACE_ENDPOINT') {
      dragModeRef.current = 'endpoint'
      dragAnchorRef.current = pt
      setEpDraft((prev) => ({ x: pt.x, y: pt.y, theta: prev?.theta ?? 0 }))
    } else if (toolMode === 'DRAW_ZONE') {
      dragModeRef.current = 'zone'
      dragAnchorRef.current = pt
      setZoneCorner1(pt)
      setZoneCorner2(pt)
    }
  }

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (panDragRef.current) {
      setPan({
        x: panDragRef.current.origX + (e.clientX - panDragRef.current.startX),
        y: panDragRef.current.origY + (e.clientY - panDragRef.current.startY),
      })
      return
    }
    if (!dragModeRef.current) return
    const pt = eventToWorld(e)
    if (!pt) return

    if (dragModeRef.current === 'endpoint' && dragAnchorRef.current) {
      const dx = pt.x - dragAnchorRef.current.x
      const dy = pt.y - dragAnchorRef.current.y
      if (Math.hypot(dx, dy) > 0.08) {
        const theta = Number(Math.atan2(dy, dx).toFixed(3))
        setEpDraft({ x: dragAnchorRef.current.x, y: dragAnchorRef.current.y, theta })
      }
    } else if (dragModeRef.current === 'zone') {
      setZoneCorner2(pt)
    }
  }

  const handleCanvasMouseUp = () => {
    panDragRef.current = null
    dragModeRef.current = null
    dragAnchorRef.current = null
  }

  const clearDrafts = useCallback(() => {
    panDragRef.current = null
    dragModeRef.current = null
    dragAnchorRef.current = null
    setEditingEndpointId(null)
    setEpName('')
    setEpIsActive(true)
    setEpDraft(null)
    setEpWallCollision(false)
    setEditingZoneId(null)
    setZoneName('')
    setZoneCorner1(null)
    setZoneCorner2(null)
    setPickingAnchorSlot(null)
    setHighlightedEndpointId(null)
    setHighlightedZoneId(null)
    setHighlightedShelfId(null)
  }, [])

  const startEditEndpoint = (ep: MapEndpointRecord) => {
    setError('')
    setNotice('')
    setPanelTab('points')
    setToolMode('PLACE_ENDPOINT')
    setEditingEndpointId(ep.id)
    setEpName(ep.name)
    setEpType((ep.endpointType as 'CHARGER' | 'PARK' | 'WAYPOINT') || 'WAYPOINT')
    setEpIsActive(ep.isActive)
    setEpDraft({ x: ep.positionX, y: ep.positionY, theta: ep.theta })
    setHighlightedEndpointId(ep.id)
  }

  const startEditZone = (z: MapZoneRecord) => {
    setError('')
    setNotice('')
    setPanelTab('zones')
    setToolMode('DRAW_ZONE')
    setEditingZoneId(z.id)
    setZoneName(z.name)
    setZoneType(z.zoneType === 'SPEED_LIMIT' ? 'SPEED_LIMIT' : 'KEEP_OUT')
    setZoneMaxSpeed(z.maxSpeed || 0.25)
    setZoneCorner1({ x: z.minX, y: z.minY })
    setZoneCorner2({ x: z.maxX, y: z.maxY })
    setHighlightedZoneId(z.id)
  }

  const startEditAnchor = (a: ShelfAnchorRecord) => {
    setError('')
    setNotice('')
    setPanelTab('shelves')
    setToolMode('VIEW')
    setSelectedShelfId(a.shelfId)
    setStartEndpointId(a.startEndpointId)
    setEndEndpointId(a.endEndpointId)
    setHighlightedShelfId(a.shelfId)
  }

  const handleEndpointClickOnMap = (ep: MapEndpointRecord) => {
    if (panelTab === 'shelves' && pickingAnchorSlot) {
      if (pickingAnchorSlot === 'start') {
        setStartEndpointId(ep.id)
        setNotice(`Đã chọn Điểm đầu: ${ep.name}`)
      } else {
        setEndEndpointId(ep.id)
        setNotice(`Đã chọn Điểm cuối: ${ep.name}`)
      }
      setPickingAnchorSlot(null)
      return
    }
    startEditEndpoint(ep)
  }

  const handleTabChange = (nextTab: 'readiness' | 'points' | 'zones' | 'shelves') => {
    if (nextTab === panelTab) return
    clearDrafts()
    setError('')
    setNotice('')
    setPanelTab(nextTab)
    setToolMode(
      nextTab === 'points' ? 'PLACE_ENDPOINT' : nextTab === 'zones' ? 'DRAW_ZONE' : 'VIEW',
    )
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') clearDrafts()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [clearDrafts])

  const handleUseCurrentRobotPose = () => {
    const pose = robotPoses[selectedRobotId]
    if (!pose) {
      setError('Chưa nhận được tọa độ hiện tại từ robot đã chọn.')
      return
    }
    setError('')
    setToolMode('PLACE_ENDPOINT')
    setPanelTab('points')
    setEpDraft({ x: Number(pose.x.toFixed(3)), y: Number(pose.y.toFixed(3)), theta: Number(pose.yaw.toFixed(3)) })
    setNotice('Đã lấy tọa độ hiện tại của robot.')
  }

  const handleTestMove = async () => {
    if (!selectedRobotId || !epDraft) return
    setError('')
    try {
      await robotAdminApi.navigateToGoal(selectedRobotId, {
        x: epDraft.x,
        y: epDraft.y,
        yaw: epDraft.theta,
      })
      setNotice('Đã gửi lệnh chạy thử tới vị trí vừa đặt.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể chạy thử tới điểm này.')
    }
  }

  const handleSaveEndpoint = async () => {
    if (!epDraft || !epName.trim()) {
      setError('Vui lòng nhập tên điểm và chấm vị trí trên bản đồ.')
      return
    }
    setSavingEp(true)
    setError('')
    try {
      const payload = {
        mapId,
        name: epName.trim(),
        endpointType: epType,
        positionX: epDraft.x,
        positionY: epDraft.y,
        theta: epDraft.theta,
        isActive: epIsActive,
      }
      if (editingEndpointId) {
        await mapAdminApi.updateEndpoint(editingEndpointId, payload)
        setNotice('Đã cập nhật điểm trên bản đồ.')
      } else {
        await mapAdminApi.createEndpoint(payload)
        setNotice('Đã lưu điểm lên bản đồ.')
      }
      clearDrafts()
      setToolMode('VIEW')
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu điểm.')
    } finally {
      setSavingEp(false)
    }
  }

  const handleDeleteEndpoint = async (ep: MapEndpointRecord) => {
    setError('')
    setNotice('')
    try {
      await mapAdminApi.deleteEndpoint(ep.id)
      if (editingEndpointId === ep.id) clearDrafts()
      setNotice(`Đã xóa điểm "${ep.name}".`)
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa điểm (có thể đang gắn với kệ sách hoặc là trạm sạc/điểm đỗ cuối cùng).')
    }
  }

  const handleSaveZone = async () => {
    if (!zoneCorner1 || !zoneCorner2 || !zoneName.trim()) {
      setError('Vui lòng nhập tên vùng và chọn 2 góc trên bản đồ.')
      return
    }
    const minX = Math.min(zoneCorner1.x, zoneCorner2.x)
    const minY = Math.min(zoneCorner1.y, zoneCorner2.y)
    const maxX = Math.max(zoneCorner1.x, zoneCorner2.x)
    const maxY = Math.max(zoneCorner1.y, zoneCorner2.y)
    if (maxX - minX < 0.05 || maxY - minY < 0.05) {
      setError('Vùng chọn quá nhỏ, vui lòng kéo rộng hơn trên bản đồ.')
      return
    }
    setSavingZone(true)
    setError('')
    try {
      const payload = {
        mapId,
        name: zoneName.trim(),
        zoneType,
        maxSpeed: zoneType === 'KEEP_OUT' ? 0 : Number(zoneMaxSpeed),
        minX,
        minY,
        maxX,
        maxY,
        isActive: true,
      }
      if (editingZoneId) {
        await mapAdminApi.updateZone(editingZoneId, payload)
        setNotice('Đã cập nhật vùng trên bản đồ.')
      } else {
        await mapAdminApi.createZone(payload)
        setNotice('Đã lưu vùng lên bản đồ.')
      }
      clearDrafts()
      setToolMode('VIEW')
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu vùng.')
    } finally {
      setSavingZone(false)
    }
  }

  const handleSaveAnchor = async () => {
    if (!selectedShelfId || !startEndpointId || !endEndpointId) return
    setSavingAnchor(true)
    setError('')
    try {
      await mapAdminApi.upsertShelfAnchor(mapId, selectedShelfId, {
        startEndpointId,
        endEndpointId,
      })
      setNotice('Đã gắn vị trí kệ sách lên bản đồ.')
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gắn vị trí kệ.')
    } finally {
      setSavingAnchor(false)
    }
  }

  const statusMeta = getMetaLabel(MAP_STATUS_META, map?.status)
  const anchoredCount = useMemo(
    () => (Array.isArray(readiness?.shelves) ? readiness.shelves.filter((s) => s.anchored).length : 0),
    [readiness],
  )
  const totalShelves = Array.isArray(readiness?.shelves) ? readiness.shelves.length : 0

  if (loading) {
    return <div className="p-8 text-sm text-slate-500">Đang tải trình chỉnh sửa bản đồ...</div>
  }

  return (
    <div className="flex h-full flex-col bg-[#f8f9fc]">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/maps')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại
          </button>
          <h1 className="text-base font-semibold text-slate-900">{map?.name ?? 'Bản đồ'}</h1>
          <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusMeta.toneClass}`}>
            {statusMeta.label}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedRobotId}
            onChange={(e) => setSelectedRobotId(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700"
          >
            {robots.length === 0 ? (
              <option value="">Không có robot trực tuyến</option>
            ) : (
              robots.map((r) => (
                <option key={r.id} value={r.id}>
                  Robot kiểm thử: {r.name}
                </option>
              ))
            )}
          </select>

          <button
            type="button"
            disabled={!selectedRobotId}
            onClick={() => setShowManualDrive((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium disabled:opacity-50 ${
              showManualDrive
                ? 'border-primary bg-primary/10 text-primary'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Gamepad2 className="h-3.5 w-3.5" />
            Lái thủ công
          </button>

          <button
            type="button"
            disabled={!selectedRobotId}
            onClick={handleUseCurrentRobotPose}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Crosshair className="h-3.5 w-3.5" />
            {UI_ACTION_LABELS.USE_ROBOT_POSE}
          </button>

          {epDraft && (
            <button
              type="button"
              disabled={!selectedRobotId}
              onClick={handleTestMove}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Navigation className="h-3.5 w-3.5" />
              {UI_ACTION_LABELS.TEST_MOVE}
            </button>
          )}
        </div>
      </div>

      {/* Main Split: 75% Map / 25% Inspector */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
        {/* Left 75% Canvas */}
        <div
          className="relative flex items-center justify-center overflow-hidden bg-slate-100 p-4 lg:col-span-9"
          onWheel={(e) => {
            if (!previewImg) return
            const delta = e.deltaY < 0 ? 0.15 : -0.15
            setZoom((z) => Math.min(4, Math.max(0.6, Number((z + delta).toFixed(2)))))
          }}
        >
          {/* Floating Canvas Toolbar (Top-Left) */}
          <div className="absolute top-4 left-4 z-20 flex items-center gap-1 rounded-xl border border-slate-200 bg-white/95 p-1 text-xs shadow-sm backdrop-blur">
            <button
              type="button"
              onClick={() => setToolMode('VIEW')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-medium transition ${
                toolMode === 'VIEW' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <MousePointer2 className="h-3.5 w-3.5" />
              Chọn / Kéo
            </button>
            <button
              type="button"
              onClick={() => {
                setPanelTab('points')
                setToolMode('PLACE_ENDPOINT')
              }}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-medium transition ${
                toolMode === 'PLACE_ENDPOINT'
                  ? 'bg-primary text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Navigation className="h-3.5 w-3.5" />
              Đặt điểm
            </button>
            <button
              type="button"
              onClick={() => {
                setPanelTab('zones')
                setToolMode('DRAW_ZONE')
              }}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-medium transition ${
                toolMode === 'DRAW_ZONE'
                  ? 'bg-primary text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Square className="h-3.5 w-3.5" />
              Khoanh vùng
            </button>
            <div className="mx-1 h-4 w-px bg-slate-200" />
            <button
              type="button"
              title="Thu nhỏ"
              onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.2).toFixed(2))))}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[40px] text-center font-mono text-[11px] text-slate-600">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              title="Phóng to"
              onClick={() => setZoom((z) => Math.min(4, Number((z + 0.2).toFixed(2))))}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Vừa khung"
              onClick={() => {
                setZoom(1)
                setPan({ x: 0, y: 0 })
              }}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Mode instruction banner (adapted from Operations UI) */}
          {(toolMode !== 'VIEW' || pickingAnchorSlot) && (
            <div className="absolute top-16 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-slate-200 bg-white/95 px-4 py-1.5 text-xs font-medium text-slate-700 shadow-sm backdrop-blur">
              <span
                className={`h-2 w-2 rounded-full ${
                  pickingAnchorSlot
                    ? 'bg-teal-600'
                    : toolMode === 'PLACE_ENDPOINT'
                      ? epType === 'CHARGER'
                        ? 'bg-emerald-600'
                        : epType === 'PARK'
                          ? 'bg-[#075ed3]'
                          : 'bg-slate-600'
                      : zoneType === 'KEEP_OUT'
                        ? 'bg-rose-600'
                        : 'bg-amber-500'
                }`}
              />
              {pickingAnchorSlot
                ? `Click lên một điểm trên bản đồ để chọn ${pickingAnchorSlot === 'start' ? 'Điểm đầu' : 'Điểm cuối'} cho kệ`
                : toolMode === 'PLACE_ENDPOINT'
                  ? editingEndpointId
                    ? 'Kéo trên bản đồ để dời vị trí hoặc xoay lại hướng điểm đang sửa'
                    : 'Nhấn giữ & kéo trên bản đồ để đặt điểm và xoay hướng robot'
                  : zoneType === 'KEEP_OUT'
                    ? 'Nhấn giữ & kéo trên bản đồ để khoanh Vùng cấm (Đỏ)'
                    : 'Nhấn giữ & kéo trên bản đồ để khoanh Vùng chạy chậm (Vàng)'}
            </div>
          )}

          {/* Floating Legend & Label Toggle */}
          <div className="absolute bottom-4 left-4 z-20 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white/95 px-3.5 py-2 text-[11px] text-slate-700 shadow-sm backdrop-blur">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> Trạm sạc
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#075ed3]" /> Điểm đỗ
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-slate-600" /> Điểm đi
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs border border-rose-600 bg-rose-500/30" /> Vùng cấm
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs border border-amber-600 bg-amber-500/30" /> Chạy chậm
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3 bg-teal-600" /> Kệ sách
            </span>
            <button
              type="button"
              onClick={() => setShowLabels((v) => !v)}
              className={`ml-1 rounded-md border px-2 py-0.5 font-medium transition ${
                showLabels
                  ? 'border-primary/30 bg-primary/10 text-primary'
                  : 'border-slate-200 bg-white text-slate-500'
              }`}
            >
              {showLabels ? 'Hiện tên' : 'Ẩn tên'}
            </button>
          </div>

          {previewImg ? (
            <div
              className="relative inline-block h-[72vh] w-[72vh] max-h-full max-w-full overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm transition-transform duration-75"
              style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
            >
              <canvas
                ref={canvasRef}
                onMouseDown={handleCanvasMouseDown}
                onMouseMove={handleCanvasMouseMove}
                onMouseUp={handleCanvasMouseUp}
                onMouseLeave={handleCanvasMouseUp}
                className={`block h-full w-full select-none ${
                  toolMode === 'VIEW' ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'
                }`}
                style={{ imageRendering: 'pixelated' }}
              />
              <MapVectorOverlay
                width={previewImg.width}
                height={previewImg.height}
                resolution={resolution}
                originX={originX}
                originY={originY}
                zones={zones}
                zoneDraft={
                  panelTab === 'zones' && zoneCorner1 && zoneCorner2
                    ? {
                        x1: zoneCorner1.x,
                        y1: zoneCorner1.y,
                        x2: zoneCorner2.x,
                        y2: zoneCorner2.y,
                        zoneType,
                      }
                    : null
                }
                endpoints={endpoints}
                shelfAnchors={anchors}
                draftPose={
                  panelTab === 'points' && epDraft
                    ? {
                        x: epDraft.x,
                        y: epDraft.y,
                        theta: epDraft.theta,
                        wallCollision: epWallCollision,
                        color:
                          epType === 'CHARGER'
                            ? '#16a34a'
                            : epType === 'PARK'
                              ? '#075ed3'
                              : '#475569',
                      }
                    : null
                }
                showLabels={showLabels}
                highlightedEndpointId={highlightedEndpointId}
                highlightedZoneId={highlightedZoneId}
                highlightedShelfId={highlightedShelfId}
                onSelectEndpoint={toolMode === 'VIEW' ? handleEndpointClickOnMap : undefined}
                onSelectZone={toolMode === 'VIEW' ? startEditZone : undefined}
                onSelectShelfAnchor={toolMode === 'VIEW' ? startEditAnchor : undefined}
                robots={Object.entries(robotPoses).map(([rid, pose]) => ({
                  id: rid,
                  pose,
                }))}
              />
            </div>
          ) : (
            <p className="text-sm text-slate-500">Chưa có ảnh nền bản đồ.</p>
          )}

          {showManualDrive && selectedRobotId && (
            <ManualDrivePad
              robotId={selectedRobotId}
              robotName={robots.find((r) => r.id === selectedRobotId)?.name}
              onClose={() => setShowManualDrive(false)}
              onEmergencyStop={() => {
                void operationsApi.manualStop(selectedRobotId)
              }}
            />
          )}
        </div>

        {/* Right 25% Panel */}
        <div className="flex flex-col border-l border-slate-200 bg-white lg:col-span-3">
          {/* Tabs */}
          <div className="grid grid-cols-4 border-b border-slate-200 text-xs font-medium">
            {[
              { key: 'readiness', label: 'Sẵn sàng' },
              { key: 'points', label: 'Điểm' },
              { key: 'zones', label: 'Vùng' },
              { key: 'shelves', label: 'Kệ sách' },
            ].map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => handleTabChange(t.key as typeof panelTab)}
                className={`border-b-2 py-2.5 text-center transition ${
                  panelTab === t.key
                    ? 'border-primary text-primary'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-4 text-sm">
            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {error}
              </div>
            )}
            {notice && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                {notice}
              </div>
            )}

            {panelTab === 'readiness' && readiness && (
              <div className="space-y-3">
                <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                  Kiểm tra sẵn sàng
                </h2>
                <div className="space-y-2 rounded-xl border border-slate-200 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span>Trạm sạc (tối thiểu 1)</span>
                    <span
                      className={`font-semibold ${
                        readiness.chargerCount >= 1 ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {readiness.chargerCount}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Điểm đỗ (tối thiểu 1)</span>
                    <span
                      className={`font-semibold ${
                        readiness.parkCount >= 1 ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {readiness.parkCount}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Kệ sách đã gắn</span>
                    <span className="font-semibold text-slate-800">
                      {anchoredCount}/{totalShelves}
                    </span>
                  </div>
                </div>

                {readiness.canActivate ? (
                  <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>Bản đồ đã đủ điều kiện tối thiểu để gán cho robot.</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>Cần đặt ít nhất 1 Trạm sạc và 1 Điểm đỗ ở tab Điểm.</span>
                  </div>
                )}
              </div>
            )}

            {panelTab === 'points' && (
              <div className="space-y-4">
                <div className="space-y-2.5 rounded-xl border border-slate-200 p-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-slate-800">
                      {editingEndpointId
                        ? 'Chỉnh sửa điểm'
                        : 'Đặt điểm mới (Nhấn giữ & kéo để xoay hướng)'}
                    </p>
                  </div>
                  <select
                    value={epType}
                    onChange={(e) => setEpType(e.target.value as typeof epType)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  >
                    <option value="CHARGER">{ENDPOINT_TYPE_LABELS.CHARGER}</option>
                    <option value="PARK">{ENDPOINT_TYPE_LABELS.PARK}</option>
                    <option value="WAYPOINT">{ENDPOINT_TYPE_LABELS.WAYPOINT}</option>
                  </select>
                  <input
                    type="text"
                    value={epName}
                    onChange={(e) => setEpName(e.target.value)}
                    placeholder="Tên điểm (vd: Trạm sạc A)"
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                  {editingEndpointId && (
                    <label className="flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={epIsActive}
                        onChange={(e) => setEpIsActive(e.target.checked)}
                      />
                      Đang hoạt động
                    </label>
                  )}
                  {epDraft && (
                    <div className="space-y-2 text-xs text-slate-600">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-700">Tọa độ & góc hướng</span>
                        <button
                          type="button"
                          disabled={!selectedRobotId}
                          onClick={handleUseCurrentRobotPose}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                        >
                          <Crosshair className="h-3 w-3" />
                          Lấy từ robot
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        <label className="space-y-0.5">
                          <span className="block text-[10px] text-slate-500">X (m)</span>
                          <input
                            type="number"
                            step="0.01"
                            value={epDraft.x}
                            onChange={(e) =>
                              setEpDraft({ ...epDraft, x: Number(e.target.value) })
                            }
                            className="w-full rounded border border-slate-200 px-1.5 py-1 text-xs"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="block text-[10px] text-slate-500">Y (m)</span>
                          <input
                            type="number"
                            step="0.01"
                            value={epDraft.y}
                            onChange={(e) =>
                              setEpDraft({ ...epDraft, y: Number(e.target.value) })
                            }
                            className="w-full rounded border border-slate-200 px-1.5 py-1 text-xs"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="block text-[10px] text-slate-500">θ (rad)</span>
                          <input
                            type="number"
                            step="0.01"
                            min={-3.142}
                            max={3.142}
                            value={epDraft.theta}
                            onChange={(e) =>
                              setEpDraft({ ...epDraft, theta: Number(e.target.value) })
                            }
                            className="w-full rounded border border-slate-200 px-1.5 py-1 text-xs"
                          />
                        </label>
                      </div>
                      <input
                        type="range"
                        min={-3.14}
                        max={3.14}
                        step={0.05}
                        value={epDraft.theta}
                        onChange={(e) =>
                          setEpDraft({ ...epDraft, theta: Number(e.target.value) })
                        }
                        className="w-full"
                      />
                      {epWallCollision && (
                        <p className="font-medium text-rose-600">
                          Vị trí quá sát tường, robot có thể bị kẹt!
                        </p>
                      )}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={savingEp || !epDraft}
                      onClick={handleSaveEndpoint}
                      className="flex-1 rounded-lg bg-primary py-2 text-xs font-medium text-white hover:bg-primary/90 disabled:opacity-50"
                    >
                      {savingEp ? 'Đang lưu...' : editingEndpointId ? 'Cập nhật điểm' : 'Lưu điểm'}
                    </button>
                    {(epDraft || editingEndpointId) && (
                      <button
                        type="button"
                        onClick={clearDrafts}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        Hủy
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-slate-500 uppercase">
                    Danh sách điểm ({endpoints.length})
                  </p>
                  {endpoints.map((ep) => {
                    const badgeClass =
                      ep.endpointType === 'CHARGER'
                        ? 'bg-emerald-50 text-emerald-700'
                        : ep.endpointType === 'PARK'
                          ? 'bg-blue-50 text-[#075ed3]'
                          : 'bg-slate-100 text-slate-700'
                    return (
                      <div
                        key={ep.id}
                        onMouseEnter={() => setHighlightedEndpointId(ep.id)}
                        onMouseLeave={() => setHighlightedEndpointId(null)}
                        className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs transition hover:border-slate-300 hover:bg-slate-50"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-slate-900">{ep.name}</div>
                          <div className="mt-0.5 flex items-center gap-1.5">
                            <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${badgeClass}`}>
                              {ENDPOINT_TYPE_LABELS[ep.endpointType] ?? ep.endpointType}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              ({ep.positionX.toFixed(1)}, {ep.positionY.toFixed(1)})
                            </span>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            title="Sửa điểm"
                            onClick={() => startEditEndpoint(ep)}
                            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-primary"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Xóa điểm"
                            onClick={() => void handleDeleteEndpoint(ep)}
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {panelTab === 'zones' && (
              <div className="space-y-4">
                <div className="space-y-2.5 rounded-xl border border-slate-200 p-3">
                  <p className="text-xs font-semibold text-slate-800">
                    {editingZoneId
                      ? 'Chỉnh sửa vùng'
                      : 'Vẽ vùng mới (Nhấn giữ & kéo trên bản đồ)'}
                  </p>
                  <select
                    value={zoneType}
                    onChange={(e) => setZoneType(e.target.value as typeof zoneType)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  >
                    <option value="KEEP_OUT">{ZONE_TYPE_LABELS.KEEP_OUT}</option>
                    <option value="SPEED_LIMIT">{ZONE_TYPE_LABELS.SPEED_LIMIT}</option>
                  </select>
                  <input
                    type="text"
                    value={zoneName}
                    onChange={(e) => setZoneName(e.target.value)}
                    placeholder="Tên vùng"
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                  {zoneType === 'SPEED_LIMIT' && (
                    <div className="space-y-1.5">
                      <input
                        type="number"
                        step="0.05"
                        value={zoneMaxSpeed}
                        onChange={(e) => setZoneMaxSpeed(Number(e.target.value))}
                        placeholder="Tốc độ tối đa (m/s)"
                        className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                      />
                      <div className="flex gap-1.5 text-[11px]">
                        {[0.15, 0.25, 0.4].map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => setZoneMaxSpeed(v)}
                            className={`rounded border px-2 py-0.5 ${
                              zoneMaxSpeed === v
                                ? 'border-amber-500 bg-amber-50 font-semibold text-amber-800'
                                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            {v} m/s
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={savingZone || !zoneCorner1 || !zoneCorner2}
                      onClick={handleSaveZone}
                      className="flex-1 rounded-lg bg-primary py-2 text-xs font-medium text-white hover:bg-primary/90 disabled:opacity-50"
                    >
                      {savingZone ? 'Đang lưu...' : editingZoneId ? 'Cập nhật vùng' : 'Lưu vùng'}
                    </button>
                    {(zoneCorner1 && zoneCorner2) || editingZoneId ? (
                      <button
                        type="button"
                        onClick={clearDrafts}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        Hủy
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="space-y-1.5">
                  {zones.map((z) => {
                    const isKeepout = z.zoneType === 'KEEP_OUT' || z.zoneType === 'KEEPOUT'
                    return (
                      <div
                        key={z.id}
                        onMouseEnter={() => setHighlightedZoneId(z.id)}
                        onMouseLeave={() => setHighlightedZoneId(null)}
                        className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs transition hover:border-slate-300 hover:bg-slate-50"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-slate-900">{z.name}</div>
                          <div className="mt-0.5 flex items-center gap-1.5">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                isKeepout
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-amber-50 text-amber-700'
                              }`}
                            >
                              {ZONE_TYPE_LABELS[z.zoneType] ?? z.zoneType}
                            </span>
                            {!isKeepout && (
                              <span className="text-[10px] text-slate-500">{z.maxSpeed} m/s</span>
                            )}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            title="Sửa vùng"
                            onClick={() => startEditZone(z)}
                            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-primary"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Xóa vùng"
                            onClick={() => void mapAdminApi.deleteZone(z.id).then(loadAll)}
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {panelTab === 'shelves' && (
              <div className="space-y-3">
                <div className="space-y-2.5 rounded-xl border border-slate-200 p-3 text-xs">
                  <p className="font-semibold text-slate-800">Gắn vị trí kệ lên bản đồ</p>
                  <select
                    value={selectedShelfId}
                    onChange={(e) => setSelectedShelfId(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
                  >
                    {(readiness?.shelves?.length ?? 0) === 0 ? (
                      <option value="">Chưa có kệ nào trên tầng này</option>
                    ) : (
                      readiness?.shelves?.map((s) => (
                        <option key={s.shelfId} value={s.shelfId}>
                          {s.shelfName} {s.anchored ? '(Đã gắn)' : '(Chưa gắn)'}
                        </option>
                      ))
                    )}
                  </select>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-slate-600">Điểm đầu</span>
                      <button
                        type="button"
                        onClick={() =>
                          setPickingAnchorSlot((cur) => (cur === 'start' ? null : 'start'))
                        }
                        className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                          pickingAnchorSlot === 'start'
                            ? 'bg-teal-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {pickingAnchorSlot === 'start' ? 'Đang chọn trên map...' : 'Chọn trên bản đồ'}
                      </button>
                    </div>
                    <select
                      value={startEndpointId}
                      onChange={(e) => setStartEndpointId(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
                    >
                      {[...endpoints]
                        .sort((a, b) =>
                          a.endpointType === 'WAYPOINT' && b.endpointType !== 'WAYPOINT' ? -1 : 1,
                        )
                        .map((ep) => (
                          <option key={ep.id} value={ep.id}>
                            {ep.name} ({ENDPOINT_TYPE_LABELS[ep.endpointType] ?? ep.endpointType})
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-slate-600">Điểm cuối</span>
                      <button
                        type="button"
                        onClick={() =>
                          setPickingAnchorSlot((cur) => (cur === 'end' ? null : 'end'))
                        }
                        className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                          pickingAnchorSlot === 'end'
                            ? 'bg-teal-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {pickingAnchorSlot === 'end' ? 'Đang chọn trên map...' : 'Chọn trên bản đồ'}
                      </button>
                    </div>
                    <select
                      value={endEndpointId}
                      onChange={(e) => setEndEndpointId(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
                    >
                      {[...endpoints]
                        .sort((a, b) =>
                          a.endpointType === 'WAYPOINT' && b.endpointType !== 'WAYPOINT' ? -1 : 1,
                        )
                        .map((ep) => (
                          <option key={ep.id} value={ep.id}>
                            {ep.name} ({ENDPOINT_TYPE_LABELS[ep.endpointType] ?? ep.endpointType})
                          </option>
                        ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    disabled={savingAnchor || !selectedShelfId || endpoints.length === 0}
                    onClick={handleSaveAnchor}
                    className="w-full rounded-lg bg-primary py-2 font-medium text-white hover:bg-primary/90 disabled:opacity-50"
                  >
                    {savingAnchor ? 'Đang lưu...' : 'Gắn / Cập nhật vị trí kệ'}
                  </button>
                </div>

                <div className="space-y-1.5 text-xs">
                  {anchors.map((a) => {
                    const shelfName =
                      a.shelfName ??
                      readiness?.shelves?.find((s) => s.shelfId === a.shelfId)?.shelfName ??
                      a.shelfId
                    const startName =
                      a.startEndpointName ??
                      endpoints.find((e) => e.id === a.startEndpointId)?.name ??
                      '—'
                    const endName =
                      a.endEndpointName ??
                      endpoints.find((e) => e.id === a.endEndpointId)?.name ??
                      '—'
                    return (
                      <div
                        key={a.id}
                        onMouseEnter={() => setHighlightedShelfId(a.shelfId)}
                        onMouseLeave={() => setHighlightedShelfId(null)}
                        className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 transition hover:border-slate-300 hover:bg-slate-50"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-slate-800">{shelfName}</div>
                          <div className="truncate text-[11px] text-slate-500">
                            {startName} ↔ {endName}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            title="Sửa gắn kệ"
                            onClick={() => startEditAnchor(a)}
                            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-primary"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Gỡ khỏi bản đồ"
                            onClick={() =>
                              void mapAdminApi.deleteShelfAnchor(mapId, a.shelfId).then(loadAll)
                            }
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
