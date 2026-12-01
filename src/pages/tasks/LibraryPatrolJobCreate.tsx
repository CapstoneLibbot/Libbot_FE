import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ArrowDown, ArrowLeft, ArrowUp, Check, MapPinned } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { apiClient, getRobotRuntimes } from '@/features/maps/api/runtimeApi'
import type { RobotRuntime } from '@/features/maps/types/runtime'
import { apiErrorMessage, createJob, getDispatchWorkflows } from '@/features/dispatch/api'
import type { DispatchWorkflow } from '@/features/dispatch/types'
import { listInventoryShelvesOnMap, type InventoryShelfOnMapRecord } from '@/lib/shelfApi'

type MapDetails = { id: string; name: string; floorId: string | null; status: string }
type PatrolShelfOption = InventoryShelfOnMapRecord & { issue: string | null }

const fieldClass = 'h-10 w-full border border-[#d7d9e2] bg-white px-3 text-sm text-[#252933] outline-none focus:border-primary'

function LibraryPatrolJobCreate({ onBack }: { onBack: () => void }) {
  const navigate = useNavigate()
  const [workflow, setWorkflow] = useState<DispatchWorkflow | null>(null)
  const [runtimes, setRuntimes] = useState<RobotRuntime[]>([])
  const [runtimeId, setRuntimeId] = useState('')
  const [map, setMap] = useState<MapDetails | null>(null)
  const [shelfOptions, setShelfOptions] = useState<PatrolShelfOption[]>([])
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [name, setName] = useState('Tuần tra thư viện')
  const [description, setDescription] = useState('Tuần tra các kệ sách đã chọn và ghi nhận tình trạng lối đi.')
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
        const [allWorkflows, allRuntimes] = await Promise.all([getDispatchWorkflows(), getRobotRuntimes()])
        if (!active) return
        setRuntimes(allRuntimes)
        const activePatrols = allWorkflows.filter((item) => item.isActive && item.type.toUpperCase() === 'LIBRARY_PATROL')
        if (activePatrols.length > 1) {
          setWorkflowError('Lỗi cấu hình: có nhiều hơn một quy trình LIBRARY_PATROL đang hoạt động. Hãy chỉ giữ lại một quy trình.')
          return
        }
        let patrol = activePatrols[0]
        if (!patrol) {
          patrol = (await apiClient.post<DispatchWorkflow>('/workflows/templates/library-patrol/create', {})).data
        }
        setWorkflow(patrol)
        const preferred = allRuntimes.find((runtime) => runtime.kind === 'SIM' && runtime.connected && runtime.telemetry?.activeMapId)
          ?? allRuntimes.find((runtime) => runtime.connected && runtime.telemetry?.activeMapId)
          ?? allRuntimes[0]
        if (preferred) setRuntimeId(preferred.id)
      } catch (cause) {
        if (active) setError(apiErrorMessage(cause, 'Không thể tải quy trình tuần tra và môi trường robot.'))
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [])

  const selectedRuntime = runtimes.find((runtime) => runtime.id === runtimeId) ?? null
  const activeMapId = selectedRuntime?.telemetry?.activeMapId ?? null
  const selectableShelves = useMemo(
    () => shelfOptions.filter((option) => option.issue === null),
    [shelfOptions],
  )
  const selectedShelves = selectedIds
    .map((id) => selectableShelves.find((option) => option.shelf.id === id))
    .filter((option): option is PatrolShelfOption => option !== undefined)
  const selectedEndpointIds = [...new Set(selectedShelves.flatMap(({ startEndpoint, endEndpoint }) => [
    startEndpoint?.id,
    endEndpoint?.id,
  ].filter((id): id is string => !!id)))]

  useEffect(() => {
    let active = true
    setMap(null)
    setShelfOptions([])
    setSelectedIds([])
    if (!activeMapId) {
      if (!loading && runtimeId) setError('Robot đã chọn chưa có bản đồ hoạt động. Hãy kích hoạt bản đồ rồi chờ telemetry mới trước khi tạo nhiệm vụ tuần tra.')
      return () => { active = false }
    }
    const loadMap = async () => {
      try {
        const mapResponse = await apiClient.get<MapDetails>(`/maps/${encodeURIComponent(activeMapId)}`)
        const mapDetails = mapResponse.data
        const shelvesOnMap = await listInventoryShelvesOnMap(activeMapId, mapDetails.floorId)
        if (!active) return
        setMap(mapDetails)
        setShelfOptions(shelvesOnMap
          .map(({ shelf, aisle, startEndpoint, endEndpoint, endpointsOnMap }) => {
            const issue = shelf.status.toLowerCase() !== 'active'
              ? 'Kệ đang tạm ngưng.'
              : aisle?.status.toLowerCase() !== 'active'
                ? 'Lối đi của kệ đang tạm ngưng.'
                : !startEndpoint || !endEndpoint || !endpointsOnMap || !startEndpoint.isActive || !endEndpoint.isActive
                  ? 'Kệ cần có điểm điều hướng đang hoạt động trên bản đồ này.'
                  : startEndpoint.endpointType === 'CHARGER' || endEndpoint.endpointType === 'CHARGER'
                    ? 'Điểm điều hướng của kệ không thể là trạm sạc.'
                  : null
            return { shelf, aisle, startEndpoint, endEndpoint, endpointsOnMap, issue }
          }))
        setError('')
      } catch (cause) {
        if (active) setError(apiErrorMessage(cause, 'Không thể tải danh sách kệ trên bản đồ đang hoạt động.'))
      }
    }
    void loadMap()
    return () => { active = false }
  }, [activeMapId, loading, runtimeId])

  const toggleShelf = (shelfId: string) => {
    setSelectedIds((current) => current.includes(shelfId)
      ? current.filter((id) => id !== shelfId)
      : [...current, shelfId])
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
    if (!selectedShelves.length || !selectedEndpointIds.length) {
      setError('Hãy chọn ít nhất một kệ có hai điểm điều hướng hoạt động để tuần tra.')
      return
    }
    setSubmitting(true)
    try {
      const latestRuntimes = await getRobotRuntimes()
      const latestRuntime = latestRuntimes.find((item) => item.id === runtimeId)
      const latestMapId = latestRuntime?.telemetry?.activeMapId
      if (!latestRuntime?.connected || latestRuntime.stale || latestMapId !== activeMapId) {
        throw new Error('Robot ngoại tuyến, telemetry đã cũ hoặc bản đồ hoạt động đã thay đổi. Hãy tải lại trang rồi thử lại.')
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
          target_endpoints: selectedEndpointIds,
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
      <div className="mx-auto max-w-4xl space-y-6">
        <header>
          <button type="button" onClick={onBack} className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-[#596174] hover:text-primary">
            <ArrowLeft className="h-4 w-4" />Quay lại loại nhiệm vụ
          </button>
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary/10"><MapPinned className="h-5 w-5 text-primary" /></div>
            <div>
              <h1 className="text-2xl font-bold text-[#17181c]">Tạo nhiệm vụ tuần tra thư viện</h1>
              <p className="mt-0.5 text-sm text-[#596174]">Chọn các kệ cần tuần tra theo thứ tự. Robot sẽ đi qua điểm đầu và điểm cuối của từng kệ.</p>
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
                <div className="flex h-10 items-center border border-[#e1e4eb] bg-[#f8f9fb] px-3 text-sm text-[#596174]">
                  {map ? `${map.name}${map.floorId ? ` · Tầng ${map.floorId}` : ''}` : 'Chưa có bản đồ hoạt động'}
                </div>
                <span className="block truncate text-xs font-normal text-[#89909d]">{activeMapId ?? 'Robot cần báo bản đồ đang hoạt động.'}</span>
              </div>
              <label className="space-y-1.5 text-sm font-medium text-[#3f4654] sm:col-span-2">
                Tên nhiệm vụ tuần tra
                <input required maxLength={150} value={name} onChange={(event) => setName(event.target.value)} className={fieldClass} />
              </label>
              <label className="space-y-1.5 text-sm font-medium text-[#3f4654] sm:col-span-2">
                Mô tả
                <textarea maxLength={1000} value={description} onChange={(event) => setDescription(event.target.value)} className="min-h-20 w-full border border-[#d7d9e2] bg-white px-3 py-2 text-sm outline-none focus:border-primary" />
              </label>
              <div className="sm:col-span-2">
                <p className="text-sm font-medium text-[#3f4654]">Kệ thuộc tầng của bản đồ đang hoạt động</p>
                <p className="mt-1 text-xs text-[#687386]">Kệ chưa đủ điều kiện vẫn hiển thị kèm lý do. Dùng mũi tên để đổi thứ tự tuần tra.</p>
                {shelfOptions.length ? (
                  <div className="mt-3 divide-y divide-[#e9ebef] border border-[#d9dce5]">
                    {shelfOptions.map(({ shelf, startEndpoint, endEndpoint, issue }) => (
                      <label key={shelf.id} className={`flex items-center gap-3 px-3 py-3 ${issue ? 'cursor-not-allowed bg-[#fafbfc]' : 'cursor-pointer hover:bg-[#f8f9fb]'}`}>
                        <input type="checkbox" checked={selectedIds.includes(shelf.id)} disabled={!!issue} onChange={() => toggleShelf(shelf.id)} className="h-4 w-4 accent-primary disabled:opacity-40" />
                        <span className="min-w-0 flex-1">
                          <span className={`block text-sm font-medium ${issue ? 'text-[#687386]' : 'text-[#252933]'}`}>{shelf.name}</span>
                          <span className="text-[11px] text-[#89909d]">{issue ?? `${startEndpoint?.name} → ${endEndpoint?.name}`}</span>
                        </span>
                        {selectedIds.includes(shelf.id) && <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-white">{selectedIds.indexOf(shelf.id) + 1}</span>}
                      </label>
                    ))}
                  </div>
                ) : <p className="mt-3 border border-dashed border-[#cfd3dd] bg-[#fbfbfc] px-4 py-6 text-center text-sm text-[#687386]">Không tìm thấy kệ nào thuộc tầng của bản đồ đang hoạt động.</p>}
              </div>
              {selectedShelves.length > 0 && (
                <div className="sm:col-span-2">
                  <p className="text-sm font-medium text-[#3f4654]">Thứ tự tuần tra ({selectedShelves.length} kệ · {selectedEndpointIds.length} điểm mốc)</p>
                  <ol className="mt-2 space-y-2">
                    {selectedShelves.map(({ shelf, startEndpoint, endEndpoint }, index) => (
                      <li key={shelf.id} className="flex items-center gap-3 border border-[#e0e3ea] bg-[#fbfcfe] px-3 py-2">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{index + 1}</span>
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-[#252933]">{shelf.name}</span><span className="block truncate text-[11px] text-[#687386]">{startEndpoint?.name} → {endEndpoint?.name}</span></span>
                        <button type="button" onClick={() => moveSelected(index, -1)} disabled={index === 0} aria-label={`Đưa ${shelf.name} lên trước`} className="rounded p-1 text-[#596174] hover:bg-white disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                        <button type="button" onClick={() => moveSelected(index, 1)} disabled={index === selectedShelves.length - 1} aria-label={`Đưa ${shelf.name} xuống sau`} className="rounded p-1 text-[#596174] hover:bg-white disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              {workflow && <p className="sm:col-span-2 text-xs text-[#687386]">Quy trình: <span className="font-medium text-[#3f4654]">{workflow.name}</span> · {workflow.id}</p>}
            </section>

            {(workflowError || error) && <div role="alert" className="border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{workflowError || error}</div>}
            <div className="flex flex-wrap justify-between gap-3">
              <Link to="/tasks" className="inline-flex h-10 items-center gap-2 border border-[#d7d9e2] bg-white px-4 text-sm font-medium text-[#596174] hover:bg-[#f8f9fb]">Hủy</Link>
              <button type="submit" disabled={submitting || loading || !!workflowError || !workflow || !map || selectedRuntime?.connected !== true || selectedRuntime.stale || selectedShelves.length === 0} className="inline-flex h-10 items-center gap-2 bg-primary px-5 text-sm font-semibold text-white hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50">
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
