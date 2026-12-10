import { useCallback, useEffect, useState } from 'react'
import {
  CheckCircle2,
  Compass,
  LoaderCircle,
  Map as MapIcon,
  Plus,
  Radio,
  Save,
  ShieldAlert,
  Square,
  Trash2,
} from 'lucide-react'

import OperationsMap2D from '../maps/components/OperationsMap2D'
import {
  apiClient,
  getLatestSavedRobotMap,
  getRobotRuntimes,
  getSavedRobotMapDetails,
  sendManualStop,
  sendManualVelocity,
  setAutonomousMappingMode,
  setMapActiveStatus,
  setMappingMode,
} from '../maps/api/runtimeApi'
import { signalRClient } from '../maps/services/signalRClient'
import type { LiveOccupancyGrid, OccupancyMapMetadata, Pose2D, RobotRuntime } from '../maps/types/runtime'
import { occupancyGridToMapMetadata } from '../maps/utils/occupancyGrid'
import { apiErrorMessage } from '../dispatch/api'

type MapItem = { id: string; name: string; version: number; status: string }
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

export default function MapStudioV2Page() {
  const [tab, setTab] = useState<'MAPS' | 'MAPPING' | 'ZONES'>('MAPS')
  const [runtime, setRuntime] = useState<RobotRuntime | null>(null)
  const [maps, setMaps] = useState<MapItem[]>([])
  const [selectedMapId, setSelectedMapId] = useState('')
  const [mapMeta, setMapMeta] = useState<OccupancyMapMetadata | null>(null)
  const [zones, setZones] = useState<ZoneItem[]>([])
  const [endpoints, setEndpoints] = useState<EndpointItem[]>([])

  const [newMapName, setNewMapName] = useState('')
  const [draftPose, setDraftPose] = useState<Pose2D | null>(null)
  const [epName, setEpName] = useState('')
  const [epType, setEpType] = useState('WAIT')
  const [zoneForm, setZoneForm] = useState({
    name: '',
    zoneType: 'KEEP_OUT',
    maxSpeed: 0.25,
    minX: -0.5,
    minY: -0.5,
    maxX: 0.5,
    maxY: 0.5,
  })

  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const telemetry = runtime?.telemetry ?? null
  const online = Boolean(runtime?.connected && !runtime.stale)

  const loadMaps = useCallback(async () => {
    const res = await apiClient.get<MapItem[]>('/maps')
    const list = res.data ?? []
    setMaps(list)
    if (!selectedMapId && list[0]) {
      const active = list.find((m) => m.status.toUpperCase() === 'ACTIVE') ?? list[0]
      setSelectedMapId(active.id)
    }
  }, [selectedMapId])

  const loadMapArtifacts = useCallback(async (mapId: string) => {
    if (!mapId) return
    const [zRes, eRes, meta] = await Promise.all([
      apiClient.get<ZoneItem[]>('/zones').then((r) => (r.data ?? []).filter((z) => z.mapId === mapId)),
      apiClient.get<EndpointItem[]>('/endpoints').then((r) => (r.data ?? []).filter((e) => e.mapId === mapId)),
      getSavedRobotMapDetails(mapId)
        .then((d) => occupancyGridToMapMetadata(d.grid))
        .catch(() =>
          getLatestSavedRobotMap()
            .then((latest) => (latest ? getSavedRobotMapDetails(latest.id).then((d) => occupancyGridToMapMetadata(d.grid)) : null))
            .catch(() => null),
        ),
    ])
    setZones(zRes)
    setEndpoints(eRes)
    if (meta) setMapMeta(meta)
  }, [])

  useEffect(() => {
    void loadMaps().catch((err) => setError(apiErrorMessage(err, 'Không tải được danh sách bản đồ.')))
  }, [loadMaps])

  useEffect(() => {
    if (selectedMapId) void loadMapArtifacts(selectedMapId)
  }, [selectedMapId, loadMapArtifacts])

  useEffect(() => {
    const refresh = () =>
      void getRobotRuntimes()
        .then((list) => setRuntime(list.find((r) => r.id.toLowerCase() === 'real') ?? null))
        .catch(() => {})
    refresh()
    const timer = window.setInterval(refresh, 3000)
    void signalRClient.start().then(() => signalRClient.subscribeRuntime('real')).catch(() => {})
    const offMap = signalRClient.subscribe<{ runtimeId?: string; map?: LiveOccupancyGrid }>(
      'RobotMapUpdated',
      (evt) => {
        if ((evt.runtimeId ?? '').toLowerCase() === 'real' && evt.map) {
          setMapMeta(occupancyGridToMapMetadata(evt.map))
        }
      },
    )
    return () => {
      window.clearInterval(timer)
      offMap()
    }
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

  const handleActivateMap = (mapId: string) =>
    runAction('activate', async () => {
      await setMapActiveStatus(mapId, 'ACTIVE')
      await loadMaps()
      setNotice('Đã đặt bản đồ ACTIVE và tự động đồng bộ Nav2 xuống robot.')
    })

  const handleSaveMap = () =>
    runAction('save-map', async () => {
      if (!newMapName.trim()) throw new Error('Nhập tên bản đồ trước khi lưu.')
      await apiClient.post('/robot-runtimes/real/maps', { name: newMapName.trim() })
      setNewMapName('')
      await loadMaps()
      setNotice('Đã lưu bản đồ từ robot lên hệ thống.')
    })

  const handleAddEndpoint = () =>
    runAction('add-ep', async () => {
      if (!selectedMapId || !draftPose || !epName.trim()) {
        throw new Error('Chọn bản đồ, nhập tên điểm và click chọn tọa độ trên bản đồ.')
      }
      await apiClient.post('/endpoints', {
        mapId: selectedMapId,
        name: epName.trim(),
        endpointType: epType,
        positionX: draftPose.x,
        positionY: draftPose.y,
        theta: draftPose.yaw,
        isActive: true,
      })
      setEpName('')
      setDraftPose(null)
      await loadMapArtifacts(selectedMapId)
      setNotice('Đã thêm Endpoint.')
    })

  const handleAddZone = () =>
    runAction('add-zone', async () => {
      if (!selectedMapId || !zoneForm.name.trim()) throw new Error('Nhập tên Zone.')
      await apiClient.post('/zones', {
        mapId: selectedMapId,
        name: zoneForm.name.trim(),
        zoneType: zoneForm.zoneType,
        maxSpeed: zoneForm.zoneType === 'SPEED_LIMIT' ? Number(zoneForm.maxSpeed) : 0,
        minX: Number(zoneForm.minX),
        minY: Number(zoneForm.minY),
        maxX: Number(zoneForm.maxX),
        maxY: Number(zoneForm.maxY),
        isActive: true,
      })
      setZoneForm((cur) => ({ ...cur, name: '' }))
      await loadMapArtifacts(selectedMapId)
      setNotice('Đã lưu Zone và tự động đồng bộ xuống robot.')
    })

  return (
    <div className="flex h-full flex-col gap-3 bg-[#0c1419] p-3 text-[#dce8ec]">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#294852] bg-[#102129] px-4 py-2.5">
        <div className="flex items-center gap-3">
          <span className="text-sm font-bold tracking-wide text-[#23c2df]">BẢN ĐỒ & VÙNG v2</span>
          <div className="flex gap-1 rounded-lg bg-[#0c1419] p-0.5 text-xs">
            {([
              ['MAPS', 'Bản đồ & Kích hoạt'],
              ['MAPPING', 'Vẽ bản đồ (SLAM)'],
              ['ZONES', 'Điểm & Vùng (Zones)'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`rounded-md px-3 py-1 font-semibold ${tab === key ? 'bg-[#087f9a] text-white' : 'text-[#91a8b0]'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <span
          className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
            online ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'
          }`}
        >
          <Radio className="h-3.5 w-3.5" /> {online ? 'Robot Trực tuyến' : 'Robot Ngoại tuyến'}
        </span>
      </header>

      {(error || notice) && (
        <div
          className={`rounded-lg px-3 py-2 text-xs font-medium ${
            error ? 'border border-rose-500/40 bg-rose-950/60 text-rose-200' : 'border border-emerald-500/40 bg-emerald-950/60 text-emerald-200'
          }`}
        >
          {error || notice}
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-[380px_1fr] gap-3">
        <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto rounded-xl border border-[#294852] bg-[#102129] p-3 text-xs">
          {tab === 'MAPS' && (
            <div className="space-y-2">
              <div className="font-bold uppercase tracking-wider text-[#23c2df]">Danh sách bản đồ</div>
              {maps.map((m) => (
                <div
                  key={m.id}
                  onClick={() => setSelectedMapId(m.id)}
                  className={`cursor-pointer rounded-lg border p-2.5 ${
                    selectedMapId === m.id ? 'border-[#23c2df] bg-[#142e38]' : 'border-[#1f3b45] bg-[#0c1419]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">{m.name} (v{m.version})</span>
                    {m.status.toUpperCase() === 'ACTIVE' ? (
                      <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">ACTIVE</span>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          void handleActivateMap(m.id)
                        }}
                        disabled={Boolean(busy)}
                        className="rounded bg-[#087f9a] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#0a96b6]"
                      >
                        <CheckCircle2 className="mr-1 inline h-3 w-3" /> Đặt Active
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'MAPPING' && (
            <div className="space-y-3">
              <div className="font-bold uppercase tracking-wider text-[#23c2df]">Vẽ bản đồ SLAM</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => runAction('map-on', () => setMappingMode('real', !runtime?.mappingActive))}
                  disabled={!online || Boolean(busy)}
                  className={`rounded-lg py-2 font-semibold text-white ${runtime?.mappingActive ? 'bg-rose-600' : 'bg-[#087f9a]'}`}
                >
                  <MapIcon className="mr-1 inline h-3.5 w-3.5" />
                  {runtime?.mappingActive ? 'Dừng SLAM' : 'Bật SLAM'}
                </button>
                <button
                  type="button"
                  onClick={() => runAction('auto-map', () => setAutonomousMappingMode('real', !runtime?.mappingActive))}
                  disabled={!online || Boolean(busy)}
                  className="rounded-lg bg-indigo-600 py-2 font-semibold text-white hover:bg-indigo-500"
                >
                  <Compass className="mr-1 inline h-3.5 w-3.5" /> Tự hành vẽ
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-[#1f3b45] bg-[#0c1419] p-2">
                <button type="button" onClick={() => void sendManualVelocity('real', { linearX: 0, linearY: 0, angularZ: 0.45 })} className="rounded bg-[#14272f] py-1.5">Xoay trái</button>
                <button type="button" onClick={() => void sendManualVelocity('real', { linearX: 0.16, linearY: 0, angularZ: 0 })} className="rounded bg-[#14272f] py-1.5">Tiến</button>
                <button type="button" onClick={() => void sendManualVelocity('real', { linearX: 0, linearY: 0, angularZ: -0.45 })} className="rounded bg-[#14272f] py-1.5">Xoay phải</button>
                <button type="button" onClick={() => void sendManualVelocity('real', { linearX: 0, linearY: 0.15, angularZ: 0 })} className="rounded bg-[#14272f] py-1.5">Trái</button>
                <button type="button" onClick={() => void sendManualStop('real')} className="rounded bg-rose-700 py-1.5 font-bold text-white"><Square className="mx-auto h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => void sendManualVelocity('real', { linearX: 0, linearY: -0.15, angularZ: 0 })} className="rounded bg-[#14272f] py-1.5">Phải</button>
              </div>
              <div className="space-y-2 rounded-lg border border-[#1f3b45] bg-[#0c1419] p-2.5">
                <input
                  value={newMapName}
                  onChange={(e) => setNewMapName(e.target.value)}
                  placeholder="Tên bản đồ mới (VD: Tang1_V5)"
                  className="w-full rounded border border-[#294852] bg-[#102129] px-2.5 py-1.5 text-white"
                />
                <button
                  type="button"
                  onClick={() => void handleSaveMap()}
                  disabled={!online || Boolean(busy)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  {busy === 'save-map' ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  Lưu bản đồ lên hệ thống
                </button>
              </div>
            </div>
          )}

          {tab === 'ZONES' && (
            <div className="space-y-3">
              <div className="space-y-2 rounded-lg border border-[#1f3b45] bg-[#0c1419] p-2.5">
                <div className="font-bold text-[#23c2df]">Thêm Điểm (Endpoint) — click bản đồ bên phải</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <input value={epName} onChange={(e) => setEpName(e.target.value)} placeholder="Tên (VD: WAIT_1)" className="rounded border border-[#294852] bg-[#102129] px-2 py-1 text-white" />
                  <select value={epType} onChange={(e) => setEpType(e.target.value)} className="rounded border border-[#294852] bg-[#102129] px-2 py-1 text-white">
                    <option value="WAIT">WAIT</option>
                    <option value="PARK">PARK</option>
                    <option value="WAYPOINT">WAYPOINT</option>
                    <option value="CHARGER">CHARGER</option>
                  </select>
                </div>
                <button type="button" onClick={() => void handleAddEndpoint()} disabled={!draftPose || Boolean(busy)} className="w-full rounded bg-[#087f9a] py-1.5 font-semibold text-white disabled:opacity-50">
                  <Plus className="mr-1 inline h-3.5 w-3.5" /> Lưu Endpoint {draftPose ? `(${draftPose.x.toFixed(2)}, ${draftPose.y.toFixed(2)})` : ''}
                </button>
                <div className="max-h-24 space-y-1 overflow-y-auto">
                  {endpoints.map((ep) => (
                    <div key={ep.id} className="flex items-center justify-between rounded bg-[#102129] px-2 py-1">
                      <span>{ep.name} · {ep.endpointType}</span>
                      <button type="button" onClick={() => void apiClient.delete(`/endpoints/${ep.id}`).then(() => loadMapArtifacts(selectedMapId))} className="text-rose-400"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2 rounded-lg border border-[#1f3b45] bg-[#0c1419] p-2.5">
                <div className="font-bold text-amber-300"><ShieldAlert className="mr-1 inline h-3.5 w-3.5" /> Thêm Vùng (Zone)</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <input value={zoneForm.name} onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })} placeholder="Tên Zone" className="rounded border border-[#294852] bg-[#102129] px-2 py-1 text-white" />
                  <select value={zoneForm.zoneType} onChange={(e) => setZoneForm({ ...zoneForm, zoneType: e.target.value })} className="rounded border border-[#294852] bg-[#102129] px-2 py-1 text-white">
                    <option value="KEEP_OUT">KEEP_OUT</option>
                    <option value="SPEED_LIMIT">SPEED_LIMIT</option>
                    <option value="NO_STOP">NO_STOP</option>
                  </select>
                  <input type="number" step="0.1" value={zoneForm.minX} onChange={(e) => setZoneForm({ ...zoneForm, minX: Number(e.target.value) })} placeholder="minX" className="rounded border border-[#294852] bg-[#102129] px-2 py-1 text-white" />
                  <input type="number" step="0.1" value={zoneForm.minY} onChange={(e) => setZoneForm({ ...zoneForm, minY: Number(e.target.value) })} placeholder="minY" className="rounded border border-[#294852] bg-[#102129] px-2 py-1 text-white" />
                  <input type="number" step="0.1" value={zoneForm.maxX} onChange={(e) => setZoneForm({ ...zoneForm, maxX: Number(e.target.value) })} placeholder="maxX" className="rounded border border-[#294852] bg-[#102129] px-2 py-1 text-white" />
                  <input type="number" step="0.1" value={zoneForm.maxY} onChange={(e) => setZoneForm({ ...zoneForm, maxY: Number(e.target.value) })} placeholder="maxY" className="rounded border border-[#294852] bg-[#102129] px-2 py-1 text-white" />
                </div>
                <button type="button" onClick={() => void handleAddZone()} disabled={Boolean(busy)} className="w-full rounded bg-amber-600 py-1.5 font-semibold text-white">
                  <Plus className="mr-1 inline h-3.5 w-3.5" /> Lưu Zone & Đồng bộ Robot
                </button>
                <div className="max-h-28 space-y-1 overflow-y-auto">
                  {zones.map((z) => (
                    <div key={z.id} className="flex items-center justify-between rounded bg-[#102129] px-2 py-1">
                      <span>{z.name} · {z.zoneType}</span>
                      <button type="button" onClick={() => void apiClient.delete(`/zones/${z.id}`).then(() => loadMapArtifacts(selectedMapId))} className="text-rose-400"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </aside>

        <main className="min-h-0 overflow-hidden rounded-xl border border-[#294852] bg-[#102129] p-2">
          {mapMeta ? (
            <OperationsMap2D
              map={mapMeta}
              robot={telemetry?.pose}
              draft={draftPose}
              path={telemetry?.plannedPath}
              onDraftChange={(pose) => setDraftPose(pose)}
            />
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-[#8da3ab]">
              Chọn một bản đồ có dữ liệu 2D occupancy hoặc bật SLAM để xem bản đồ trực tiếp.
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
