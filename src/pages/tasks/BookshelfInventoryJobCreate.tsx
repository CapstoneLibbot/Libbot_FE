import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ArrowLeft, Check, LoaderCircle, QrCode } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { apiErrorMessage, createJob, getDispatchWorkflows } from '@/features/dispatch/api'
import type { DispatchWorkflow } from '@/features/dispatch/types'
import { apiClient, getRobotRuntimes, getSavedMaps, startNavigationMode } from '@/features/maps/api/runtimeApi'
import type { RobotRuntime, SavedMap } from '@/features/maps/types/runtime'
import { listInventoryShelvesOnMap, shelfApi, type InventoryShelfOnMapRecord } from '@/lib/shelfApi'

type MapDetails = { id: string; name: string; floorId: string | null; status: string }
type InventoryShelfOption = InventoryShelfOnMapRecord & { issue: string | null }

const fieldClass = 'h-10 w-full border border-[#d7d9e2] bg-white px-3 text-sm text-[#252933] outline-none focus:border-primary'

function shelfEndpointIssue(
  startEndpoint: InventoryShelfOnMapRecord['startEndpoint'],
  endEndpoint: InventoryShelfOnMapRecord['endEndpoint'],
  mapId: string,
) {
  if (!startEndpoint || !endEndpoint) return 'Kệ cần có điểm đầu và điểm cuối đang hoạt động trên bản đồ này.'
  if (!startEndpoint.isActive || !endEndpoint.isActive || startEndpoint.mapId !== mapId || endEndpoint.mapId !== mapId) {
    return 'Điểm điều hướng của kệ không thuộc bản đồ đang hoạt động hoặc đã bị tạm ngưng.'
  }

  const values = [startEndpoint.positionX, startEndpoint.positionY, startEndpoint.theta,
    endEndpoint.positionX, endEndpoint.positionY, endEndpoint.theta]
  if (!values.every(Number.isFinite)) return 'Tọa độ điểm điều hướng của kệ không hợp lệ.'
  if (startEndpoint.id === endEndpoint.id) return null

  const dx = endEndpoint.positionX - startEndpoint.positionX
  const dy = endEndpoint.positionY - startEndpoint.positionY
  const length = Math.sqrt(dx * dx + dy * dy)
  const yawDifference = Math.atan2(
    Math.sin(startEndpoint.theta - endEndpoint.theta),
    Math.cos(startEndpoint.theta - endEndpoint.theta),
  )
  const forward = dx * Math.cos(startEndpoint.theta) + dy * Math.sin(startEndpoint.theta)
  return length < 0.02 || Math.abs(yawDifference) > 0.1 || Math.abs(forward) > 0.05
    ? 'Hai điểm của kệ cần nằm ngang và cùng hướng để robot quét dọc kệ.'
    : null
}

function BookshelfInventoryJobCreate({ onBack }: { onBack: () => void }) {
  const navigate = useNavigate()
  const [workflow, setWorkflow] = useState<DispatchWorkflow | null>(null)
  const [runtimes, setRuntimes] = useState<RobotRuntime[]>([])
  const [runtimeId, setRuntimeId] = useState('')
  const [map, setMap] = useState<MapDetails | null>(null)
  const [systemActiveMap, setSystemActiveMap] = useState<SavedMap | null>(null)
  const [syncingMap, setSyncingMap] = useState(false)
  const [shelfOptions, setShelfOptions] = useState<InventoryShelfOption[]>([])
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [name, setName] = useState('Kiểm kê kệ sách')
  const [description, setDescription] = useState('Quét mã QR ở cả hai tầng của từng kệ được chọn.')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [workflowError, setWorkflowError] = useState('')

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
        const inventoryWorkflows = allWorkflows.filter(
          (item) => item.isActive && (item.code ?? item.type).toUpperCase() === 'BOOKSHELF_INVENTORY',
        )
        if (inventoryWorkflows.length > 1) {
          setWorkflowError('Lỗi cấu hình: có nhiều hơn một quy trình BOOKSHELF_INVENTORY đang hoạt động. Hãy chỉ giữ lại một quy trình.')
          return
        }
        const inventoryWorkflow = inventoryWorkflows[0]
          ?? (await apiClient.post<DispatchWorkflow>('/workflows/templates/bookshelf-inventory/create', {})).data
        setWorkflow(inventoryWorkflow)
        const preferred = allRuntimes.find((runtime) => runtime.kind === 'REAL' && runtime.connected && runtime.telemetry?.activeMapId)
          ?? allRuntimes.find((runtime) => runtime.connected && runtime.telemetry?.activeMapId)
          ?? allRuntimes[0]
        if (preferred) setRuntimeId(preferred.id)
      } catch (cause) {
        if (active) setError(apiErrorMessage(cause, 'Không thể tải quy trình kiểm kê và môi trường robot.'))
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

  useEffect(() => {
    let active = true
    setMap(null)
    setShelfOptions([])
    setSelectedIds([])
    if (!activeMapId) {
      if (!loading && runtimeId) setError('Môi trường robot đã chọn chưa có bản đồ hoạt động. Hãy kích hoạt bản đồ và đợi telemetry mới trước khi tạo nhiệm vụ kiểm kê.')
      return () => { active = false }
    }

    const loadMapAndShelves = async () => {
      try {
        const [mapResponse, allShelfLevels] = await Promise.all([
          apiClient.get<MapDetails>(`/maps/${encodeURIComponent(activeMapId)}`),
          shelfApi.listInventoryShelfLevels(),
        ])
        if (!active) return
        const mapDetails = mapResponse.data
        const shelvesOnMap = await listInventoryShelvesOnMap(activeMapId, mapDetails.floorId)
        if (!active) return
        const activeLevelsByShelf = allShelfLevels
          .filter((level) => level.status.toLowerCase() === 'active')
          .reduce((byShelf, level) => {
            const levels = byShelf.get(level.shelfId) ?? []
            levels.push(level.levelNumber)
            byShelf.set(level.shelfId, levels)
            return byShelf
          }, new Map<string, number[]>())
        setMap(mapDetails)
        setShelfOptions(shelvesOnMap
          .map((shelfOnMap) => {
            const { shelf, aisle, startEndpoint, endEndpoint } = shelfOnMap
            const activeLevels = activeLevelsByShelf.get(shelf.id) ?? []
            const endpointIssue = shelfEndpointIssue(startEndpoint, endEndpoint, activeMapId)
            const issue = shelf.status.toLowerCase() !== 'active'
              ? 'Kệ đang tạm ngưng.'
              : aisle?.status.toLowerCase() !== 'active'
                ? 'Lối đi của kệ đang tạm ngưng.'
                : endpointIssue
                  ? endpointIssue
                  : activeLevels.length !== 2 || !activeLevels.includes(1) || !activeLevels.includes(2)
                    ? 'Kệ cần có đúng hai tầng đang hoạt động: tầng 1 và tầng 2.'
                    : null
            return { ...shelfOnMap, issue }
          }))
        setError('')
      } catch (cause) {
        if (active) setError(apiErrorMessage(cause, 'Không thể tải danh sách kệ trên bản đồ đang hoạt động.'))
      }
    }
    void loadMapAndShelves()
    return () => { active = false }
  }, [activeMapId, loading, runtimeId])

  const orderedShelves = useMemo(
    () => [...shelfOptions].sort((left, right) => left.shelf.name.localeCompare(right.shelf.name)),
    [shelfOptions],
  )
  const selectedShelves = selectedIds
    .map((id) => orderedShelves.find((option) => option.shelf.id === id))
    .filter((option): option is InventoryShelfOption => option !== undefined && option.issue === null)

  const toggleShelf = (shelfId: string) => {
    setSelectedIds((current) => current.includes(shelfId)
      ? current.filter((id) => id !== shelfId)
      : [...current, shelfId])
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    if (!workflow || !selectedRuntime || !activeMapId || !map?.floorId) {
      setError('Hãy chọn robot đang kết nối với bản đồ hoạt động đã gắn tầng.')
      return
    }
    if (!selectedShelves.length) {
      setError('Hãy chọn ít nhất một kệ để kiểm kê.')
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
          scope_type: 'SHELVES',
          target_shelves: selectedShelves.map(({ shelf }) => shelf.id),
        },
      })
      navigate(`/tasks/${job.id}`)
    } catch (cause) {
      setError(apiErrorMessage(cause, 'Không thể tạo nhiệm vụ kiểm kê.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-full bg-[#f9f7fd] p-5 sm:p-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <header>
          <button type="button" onClick={onBack} className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-[#596174] hover:text-primary">
            <ArrowLeft className="h-4 w-4" />Quay lại loại nhiệm vụ
          </button>
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary/10"><QrCode className="h-5 w-5 text-primary" /></div>
            <div>
              <h1 className="text-2xl font-bold text-[#17181c]">Tạo nhiệm vụ kiểm kê kệ sách</h1>
              <p className="mt-0.5 text-sm text-[#596174]">Kệ có một điểm điều hướng được quét tại chỗ; kệ có hai điểm sẽ được robot quét dọc theo chiều ngang.</p>
            </div>
          </div>
        </header>

        {loading ? <div className="border border-[#d9dce5] bg-white p-6 text-sm text-[#687386]">Đang tải quy trình, robot và bản đồ…</div> : (
          <form onSubmit={submit} className="space-y-5">
            <section className="grid gap-4 border border-[#d9dce5] bg-white p-5 sm:grid-cols-2">
              <label className="space-y-1.5 text-sm font-medium text-[#3f4654]">
                Robot runtime
                <select required value={runtimeId} onChange={(event) => setRuntimeId(event.target.value)} className={fieldClass}>
                  <option value="">Chọn môi trường chạy</option>
                  {runtimes.map((runtime) => <option key={runtime.id} value={runtime.id}>{runtime.displayName} · {runtime.id.toUpperCase()}</option>)}
                </select>
              </label>
              <div className="space-y-1.5 text-sm font-medium text-[#3f4654]">
                Active map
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
                Tên nhiệm vụ
                <input required maxLength={150} value={name} onChange={(event) => setName(event.target.value)} className={fieldClass} />
              </label>
              <label className="space-y-1.5 text-sm font-medium text-[#3f4654] sm:col-span-2">
                Mô tả
                <textarea maxLength={1000} value={description} onChange={(event) => setDescription(event.target.value)} className="min-h-20 w-full border border-[#d7d9e2] bg-white px-3 py-2 text-sm outline-none focus:border-primary" />
              </label>
              <div className="sm:col-span-2">
                <p className="text-sm font-medium text-[#3f4654]">Kệ thuộc tầng của bản đồ đang hoạt động</p>
                <p className="mt-1 text-xs text-[#687386]">Kệ chưa đủ điều kiện vẫn được hiển thị kèm lý do; chỉ chọn được kệ có điểm điều hướng hoạt động và đủ tầng 1, tầng 2.</p>
                {orderedShelves.length ? (
                  <div className="mt-3 divide-y divide-[#e9ebef] border border-[#d9dce5]">
                    {orderedShelves.map(({ shelf, issue }) => (
                      <label key={shelf.id} className={`flex items-center gap-3 px-3 py-3 ${issue ? 'cursor-not-allowed bg-[#fafbfc]' : 'cursor-pointer hover:bg-[#f8f9fb]'}`}>
                        <input type="checkbox" checked={selectedIds.includes(shelf.id)} disabled={!!issue} onChange={() => toggleShelf(shelf.id)} className="h-4 w-4 accent-primary disabled:opacity-40" />
                        <span className="min-w-0 flex-1"><span className={`block text-sm font-medium ${issue ? 'text-[#687386]' : 'text-[#252933]'}`}>{shelf.name}</span><span className="text-[11px] text-[#89909d]">{issue ?? shelf.id}</span></span>
                        {selectedIds.includes(shelf.id) && <Check className="h-4 w-4 text-primary" />}
                      </label>
                    ))}
                  </div>
                ) : <p className="mt-3 border border-dashed border-[#cfd3dd] bg-[#fbfbfc] px-4 py-6 text-center text-sm text-[#687386]">Không tìm thấy kệ nào thuộc tầng của bản đồ đang hoạt động.</p>}
              </div>
              {selectedShelves.length > 0 && (
                <div className="sm:col-span-2">
                  <p className="text-sm font-medium text-[#3f4654]">Thứ tự kiểm kê ({selectedShelves.length})</p>
                  <ol className="mt-2 divide-y divide-[#e9ebef] border border-[#d9dce5]">
                    {selectedShelves.map(({ shelf }, index) => <li key={shelf.id} className="flex gap-3 px-3 py-2.5 text-sm"><span className="font-semibold text-primary">{index + 1}.</span><span>{shelf.name}</span></li>)}
                  </ol>
                </div>
              )}
              {workflow && <p className="sm:col-span-2 text-xs text-[#687386]">Quy trình: <span className="font-medium text-[#3f4654]">{workflow.name}</span> · {workflow.id}</p>}
            </section>

            {(workflowError || error) && <div role="alert" className="border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{workflowError || error}</div>}
            <div className="flex flex-wrap justify-between gap-3">
              <Link to="/tasks" className="inline-flex h-10 items-center gap-2 border border-[#d7d9e2] bg-white px-4 text-sm font-medium text-[#596174] hover:bg-[#f8f9fb]">Hủy</Link>
              <button type="submit" disabled={submitting || loading || !!workflowError || !workflow || !map?.floorId || selectedRuntime?.connected !== true || selectedRuntime.stale || selectedShelves.length === 0} className="inline-flex h-10 items-center gap-2 bg-primary px-5 text-sm font-semibold text-white hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50">
                {submitting ? 'Đang tạo…' : <><Check className="h-4 w-4" />Tạo nhiệm vụ</>}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

export default BookshelfInventoryJobCreate
