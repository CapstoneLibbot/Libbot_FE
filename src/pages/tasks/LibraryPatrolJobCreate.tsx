import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ArrowDown, ArrowLeft, ArrowUp, Check, LoaderCircle, MapPinned, X } from 'lucide-react'
import { useNavigate } from 'react-router'
import { apiClient, getRobotRuntimes, getSavedMapEndpoints, getSavedMaps, startNavigationMode, type SavedMapEndpoint } from '@/features/maps/api/runtimeApi'
import type { SavedMap } from '@/features/maps/types/runtime'
import LiveOccupancyMap from '@/features/maps/components/LiveOccupancyMap'
import type { LiveOccupancyGrid, RobotRuntime } from '@/features/maps/types/runtime'
import { apiErrorMessage, createJob, getDispatchWorkflows } from '@/features/dispatch/api'
import type { DispatchWorkflow } from '@/features/dispatch/types'

type MapDetails = {
  id: string
  name: string
  floorId: string | null
  status: string
  width: number
  height: number
  data: { format?: string; resolution?: number; origin?: unknown; cells?: unknown; timestamp?: string } | null
}

const fieldClass = 'h-10 w-full border border-[#d7d9e2] bg-white px-3 text-sm text-[#252933] outline-none focus:border-primary'

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function hasEndpointCaptureStep(workflow: DispatchWorkflow): boolean {
  return workflow.tasks.flatMap((task) => task.steps).some((step) => {
    const configuration = asRecord(step.configuration)
    const params = asRecord(configuration?.params)
    const action = params?.action ?? params?.operation ?? configuration?.action ?? configuration?.operation
    return String(action ?? '').toUpperCase() === 'CAPTURE_PATROL_ENDPOINT'
  })
}

function mapGrid(map: MapDetails): LiveOccupancyGrid | null {
  const origin = map.data?.origin
  const cells = map.data?.cells
  if (map.data?.format !== 'occupancy-grid-v1'
    || !Number.isInteger(map.width) || map.width <= 0
    || !Number.isInteger(map.height) || map.height <= 0
    || typeof map.data.resolution !== 'number' || !Number.isFinite(map.data.resolution) || map.data.resolution <= 0
    || !Array.isArray(origin) || origin.length < 3 || !origin.every((value) => typeof value === 'number' && Number.isFinite(value))
    || !Array.isArray(cells) || cells.length !== map.width * map.height
    || !cells.every((value) => typeof value === 'number' && Number.isFinite(value))) return null

  return {
    timestamp: map.data.timestamp ?? '',
    width: map.width,
    height: map.height,
    resolution: map.data.resolution,
    originX: origin[0] as number,
    originY: origin[1] as number,
    originYaw: origin[2] as number,
    data: cells as number[],
  }
}

function LibraryPatrolJobCreate({ onBack }: { onBack: () => void }) {
  const navigate = useNavigate()
  const [workflow, setWorkflow] = useState<DispatchWorkflow | null>(null)
  const [runtimes, setRuntimes] = useState<RobotRuntime[]>([])
  const [runtimeId, setRuntimeId] = useState('')
  const [map, setMap] = useState<MapDetails | null>(null)
  const [systemActiveMap, setSystemActiveMap] = useState<SavedMap | null>(null)
  const [syncingMap, setSyncingMap] = useState(false)
  const [grid, setGrid] = useState<LiveOccupancyGrid | null>(null)
  const [endpoints, setEndpoints] = useState<SavedMapEndpoint[]>([])
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [name, setName] = useState('Tuần tra thư viện')
  const [description, setDescription] = useState('Tuần tra các endpoint đã chọn và ghi nhận tình trạng lối đi.')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const [allWorkflows, allRuntimes, savedMaps] = await Promise.all([getDispatchWorkflows(), getRobotRuntimes(), getSavedMaps()])
        if (!active) return
        setRuntimes(allRuntimes)
        setSystemActiveMap(savedMaps.find((m) => (m.status ?? '').toUpperCase() === 'ACTIVE') ?? null)
        const patrolVersions = allWorkflows.filter(
          (item) => (item.code ?? item.type).toUpperCase() === 'LIBRARY_PATROL',
        )
        const activePatrols = patrolVersions.filter((item) => item.isActive)
        let patrol = activePatrols.find(hasEndpointCaptureStep) ?? patrolVersions.find(hasEndpointCaptureStep)
        if (patrol) {
          if (!patrol.isActive || activePatrols.length > 1) {
            patrol = (await apiClient.post<DispatchWorkflow>(`/workflows/${encodeURIComponent(patrol.id)}/activate`)).data
          }
        } else {
          const created = (await apiClient.post<DispatchWorkflow>('/workflows/templates/library-patrol/create', {})).data
          patrol = (await apiClient.post<DispatchWorkflow>(`/workflows/${encodeURIComponent(created.id)}/activate`)).data
        }
        setWorkflow(patrol)
        const preferred = allRuntimes.find((runtime) => runtime.kind === 'REAL' && runtime.connected && runtime.telemetry?.activeMapId)
          ?? allRuntimes.find((runtime) => runtime.connected && runtime.telemetry?.activeMapId)
          ?? allRuntimes[0]
        if (preferred) setRuntimeId(preferred.id)
      } catch (cause) {
        if (active) setError(apiErrorMessage(cause, 'Không thể tải quy trình tuần tra và môi trường chạy.'))
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [])

  const selectedRuntime = runtimes.find((runtime) => runtime.id === runtimeId) ?? null
  const robotActiveMapId = selectedRuntime?.telemetry?.activeMapId ?? null
  const activeMapId = robotActiveMapId ?? systemActiveMap?.id ?? null

  useEffect(() => {
    if (!runtimeId || !systemActiveMap) return
    if (robotActiveMapId === systemActiveMap.id) return
    const timer = window.setInterval(() => {
      void getRobotRuntimes().then(setRuntimes).catch(() => {})
    }, 3000)
    return () => window.clearInterval(timer)
  }, [runtimeId, robotActiveMapId, systemActiveMap])
  const activeEndpoints = useMemo(() => endpoints.filter((endpoint) => endpoint.isActive), [endpoints])
  const selectedEndpoints = selectedIds
    .map((id) => activeEndpoints.find((endpoint) => endpoint.id === id))
    .filter((endpoint): endpoint is SavedMapEndpoint => endpoint !== undefined)

  useEffect(() => {
    let active = true
    setMap(null)
    setGrid(null)
    setEndpoints([])
    setSelectedIds([])
    if (!activeMapId) {
      if (!loading && runtimeId) setError('Robot đã chọn chưa có bản đồ hoạt động. Hãy kích hoạt bản đồ rồi chờ telemetry mới trước khi tạo nhiệm vụ tuần tra.')
      return () => { active = false }
    }
    const loadMap = async () => {
      try {
        const [mapResponse, mapEndpoints] = await Promise.all([
          apiClient.get<MapDetails>(`/maps/${encodeURIComponent(activeMapId)}`),
          getSavedMapEndpoints(activeMapId),
        ])
        if (!active) return
        const mapDetails = mapResponse.data
        setMap(mapDetails)
        setGrid(mapGrid(mapDetails))
        setEndpoints(mapEndpoints)
        setError('')
      } catch (cause) {
        if (active) setError(apiErrorMessage(cause, 'Không thể tải map và endpoint của robot.'))
      }
    }
    void loadMap()
    return () => { active = false }
  }, [activeMapId, loading, runtimeId])

  const toggleEndpoint = (endpointId: string) => {
    setSelectedIds((current) => current.includes(endpointId)
      ? current.filter((id) => id !== endpointId)
      : [...current, endpointId])
  }

  const moveSelected = (index: number, direction: -1 | 1) => {
    setSelectedIds((current) => {
      const target = index + direction
      if (target < 0 || target >= current.length) return current
      const next = [...current]
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    if (!workflow || !selectedRuntime || !activeMapId || !map) {
      setError('Hãy chọn robot đang kết nối với bản đồ hoạt động.')
      return
    }
    if (!selectedEndpoints.length) {
      setError('Hãy chọn ít nhất một endpoint đang hoạt động trên map.')
      return
    }
    setSubmitting(true)
    try {
      const latestRuntimes = await getRobotRuntimes()
      const latestRuntime = latestRuntimes.find((item) => item.id.toLowerCase() === runtimeId.toLowerCase())
      if (!latestRuntime?.connected) {
        throw new Error('Robot đang ngoại tuyến. Hãy kiểm tra kết nối robot rồi thử lại.')
      }
      if (latestRuntime.stale) {
        throw new Error('Telemetry của robot vừa bị gián đoạn tạm thời. Hãy đợi vài giây rồi thử lại.')
      }
      if ((latestRuntime.telemetry?.activeMapId ?? '').toLowerCase() !== activeMapId.toLowerCase()) {
        throw new Error('Robot đang chạy bản đồ khác với bản đồ của nhiệm vụ. Hãy bấm nút chuyển/đồng bộ bản đồ ở trên rồi thử lại.')
      }
      const job = await createJob({
        workflowId: workflow.id,
        priority: 'NORMAL',
        runtimeId: runtimeId as 'sim' | 'real',
        name,
        description,
        initialContext: {
          map_id: activeMapId,
          floor_id: map.floorId,
          scope_type: 'ENDPOINTS',
          target_endpoints: selectedEndpoints.map((endpoint) => endpoint.id),
        },
      })
      navigate(`/tasks/${job.id}`)
    } catch (cause) {
      setError(apiErrorMessage(cause, 'Không thể tạo nhiệm vụ tuần tra.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-full bg-[#f9f7fd] p-5 sm:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header>
          <button type="button" onClick={onBack} className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-[#596174] hover:text-primary">
            <ArrowLeft className="h-4 w-4" />Quay lại loại nhiệm vụ
          </button>
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary/10"><MapPinned className="h-5 w-5 text-primary" /></div>
            <div>
              <h1 className="text-2xl font-bold text-[#17181c]">Tạo nhiệm vụ tuần tra thư viện</h1>
              <p className="mt-0.5 text-sm text-[#596174]">Chọn endpoint trực tiếp trên map. Robot sẽ chụp ảnh theo hướng của từng endpoint.</p>
            </div>
          </div>
        </header>

        {loading ? <div className="border border-[#d9dce5] bg-white p-6 text-sm text-[#687386]">Đang tải quy trình và môi trường chạy…</div> : (
          <form onSubmit={submit} className="space-y-5">
            <section className="grid gap-4 border border-[#d9dce5] bg-white p-5 sm:grid-cols-2">
              <label className="space-y-1.5 text-sm font-medium text-[#3f4654]">
                Robot runtime
                <select required value={runtimeId} onChange={(event) => setRuntimeId(event.target.value)} className={fieldClass}>
                  <option value="">Chọn môi trường chạy</option>
                  {runtimes.map((runtime) => <option key={runtime.id} value={runtime.id}>{runtime.displayName} · {runtime.id.toUpperCase()}</option>)}
                </select>
                <span className="block text-xs font-normal text-[#687386]">Robot thật cần được cấp quyền điều khiển trước khi bắt đầu nhiệm vụ.</span>
              </label>
              <div className="space-y-1.5 text-sm font-medium text-[#3f4654]">
                Bản đồ hoạt động
                <div className="flex h-10 items-center justify-between gap-2 border border-[#e1e4eb] bg-[#f8f9fb] px-3 text-sm text-[#596174]">
                  <span className="flex min-w-0 items-center gap-2 truncate">
                    {(loading || syncingMap || (selectedRuntime?.connected && systemActiveMap && !robotActiveMapId)) && (
                      <LoaderCircle className="h-4 w-4 shrink-0 animate-spin text-primary" />
                    )}
                    <span className="truncate">
                      {loading
                        ? 'Đang tải bản đồ & trạng thái robot...'
                        : map
                          ? `${map.name}${map.floorId ? ` · Tầng ${map.floorId}` : ''}`
                          : 'Chưa có bản đồ hoạt động'}
                    </span>
                  </span>
                  {systemActiveMap && robotActiveMapId !== systemActiveMap.id && selectedRuntime?.connected && (
                    <button
                      type="button"
                      disabled={syncingMap}
                      onClick={() => {
                        setSyncingMap(true)
                        void startNavigationMode(runtimeId, systemActiveMap.id)
                          .then(() => getRobotRuntimes())
                          .then((next) => setRuntimes(next))
                          .catch((cause) => setError(apiErrorMessage(cause, 'Không thể đồng bộ bản đồ xuống robot.')))
                          .finally(() => setSyncingMap(false))
                      }}
                      className="flex shrink-0 items-center gap-1 rounded bg-amber-600 px-2 py-1 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                    >
                      {syncingMap && <LoaderCircle className="h-3 w-3 animate-spin" />}
                      {syncingMap ? 'Đang đồng bộ...' : `Chuyển sang ${systemActiveMap.name}`}
                    </button>
                  )}
                </div>
                <span className="block truncate text-xs font-normal text-[#89909d]">{activeMapId ?? 'Đang chờ robot báo bản đồ đang hoạt động...'}</span>
                {systemActiveMap && robotActiveMapId !== systemActiveMap.id && (
                  <p className="flex items-center gap-1.5 text-xs text-amber-700">
                    {!robotActiveMapId && <LoaderCircle className="h-3.5 w-3.5 shrink-0 animate-spin" />}
                    <span>
                      {robotActiveMapId
                        ? `Robot đang chạy map khác; bản đồ ACTIVE của hệ thống là `
                        : `Đang chờ robot nạp Nav2 cho bản đồ `}
                      <strong>{systemActiveMap.name}</strong>...
                    </span>
                  </p>
                )}
              </div>
              <label className="space-y-1.5 text-sm font-medium text-[#3f4654] sm:col-span-2">
                Tên nhiệm vụ tuần tra
                <input required maxLength={150} value={name} onChange={(event) => setName(event.target.value)} className={fieldClass} />
              </label>
              <label className="space-y-1.5 text-sm font-medium text-[#3f4654] sm:col-span-2">
                Mô tả
                <textarea maxLength={1000} value={description} onChange={(event) => setDescription(event.target.value)} className="min-h-20 w-full border border-[#d7d9e2] bg-white px-3 py-2 text-sm outline-none focus:border-primary" />
              </label>
            </section>

            {error && <div role="alert" className="border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</div>}

            {map && (
              <section className="grid gap-4 border border-[#d9dce5] bg-white p-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(300px,.75fr)]">
                <div className="min-h-[380px] border border-[#e2e5eb] bg-[#f7f8fa]">
                  {grid ? (
                    <LiveOccupancyMap
                      grid={grid}
                      orientVertically
                      endpoints={activeEndpoints}
                      showEndpoints
                      selectedEndpointIds={selectedIds}
                      onEndpointSelect={toggleEndpoint}
                    />
                  ) : <p role="alert" className="p-5 text-sm text-rose-700">Map này không có dữ liệu occupancy-grid để chọn endpoint trực tiếp.</p>}
                </div>
                <div className="space-y-4">
                  <div>
                    <p className="text-sm font-semibold text-[#252933]">Endpoint trên map ({activeEndpoints.length})</p>
                    <p className="mt-1 text-xs text-[#687386]">Chọn marker hoặc tên endpoint. Các điểm đã chọn được đánh số theo thứ tự tuần tra.</p>
                    <div className="mt-3 max-h-56 divide-y divide-[#edf0f3] overflow-y-auto border border-[#e2e5eb]">
                      {activeEndpoints.map((endpoint) => {
                        const order = selectedIds.indexOf(endpoint.id)
                        return <button key={endpoint.id} type="button" onClick={() => toggleEndpoint(endpoint.id)} className={`flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-[#f8f9fb] ${order >= 0 ? 'bg-primary/5' : ''}`}>
                          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${order >= 0 ? 'bg-primary text-white' : 'bg-[#edf0f3] text-[#687386]'}`}>{order >= 0 ? order + 1 : '·'}</span>
                          <span className="min-w-0 flex-1 truncate text-sm text-[#252933]">{endpoint.name}</span>
                          <span className="text-[10px] uppercase text-[#89909d]">{endpoint.endpointType}</span>
                        </button>
                      })}
                      {!activeEndpoints.length && <p className="px-3 py-4 text-sm text-[#687386]">Map chưa có endpoint đang hoạt động.</p>}
                    </div>
                  </div>

                  <div>
                    <p className="text-sm font-semibold text-[#252933]">Thứ tự tuần tra ({selectedEndpoints.length})</p>
                    {selectedEndpoints.length ? <ol className="mt-2 space-y-2">
                      {selectedEndpoints.map((endpoint, index) => (
                        <li key={endpoint.id} className="flex items-center gap-2 border border-[#e0e3ea] bg-[#fbfcfe] px-2 py-2">
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{index + 1}</span>
                          <span className="min-w-0 flex-1 truncate text-sm font-medium text-[#252933]">{endpoint.name}</span>
                          <button type="button" onClick={() => moveSelected(index, -1)} disabled={index === 0} aria-label={`Đưa ${endpoint.name} lên trước`} className="rounded p-1 text-[#596174] hover:bg-white disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                          <button type="button" onClick={() => moveSelected(index, 1)} disabled={index === selectedEndpoints.length - 1} aria-label={`Đưa ${endpoint.name} xuống sau`} className="rounded p-1 text-[#596174] hover:bg-white disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                          <button type="button" onClick={() => toggleEndpoint(endpoint.id)} aria-label={`Bỏ ${endpoint.name}`} className="rounded p-1 text-[#89909d] hover:text-rose-600"><X className="h-4 w-4" /></button>
                        </li>
                      ))}
                    </ol> : <p className="mt-2 border border-dashed border-[#cfd3dd] px-3 py-4 text-center text-sm text-[#687386]">Chọn endpoint trên map để bắt đầu.</p>}
                  </div>
                </div>
              </section>
            )}

            <div className="flex flex-wrap justify-between gap-3">
              <button type="button" onClick={onBack} className="inline-flex h-10 items-center gap-2 border border-[#d7d9e2] bg-white px-4 text-sm font-medium text-[#596174] hover:bg-[#f8f9fb]">Hủy</button>
              <button type="submit" disabled={submitting || loading || !workflow || !map || !grid || !selectedRuntime?.connected || selectedRuntime.stale || selectedEndpoints.length === 0} className="inline-flex h-10 items-center gap-2 bg-primary px-5 text-sm font-semibold text-white hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50">
                {submitting ? 'Đang tạo…' : <><Check className="h-4 w-4" />Tạo nhiệm vụ</>}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

export default LibraryPatrolJobCreate
