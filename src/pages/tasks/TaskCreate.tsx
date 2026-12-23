import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import {
  ArrowLeft,
  Loader2,
  Play,
} from 'lucide-react'
import { operationsApi, type OperationalWorkflow } from '@/features/operations/operationsApi'
import { DispatchBookPicker } from '@/features/operations/components/DispatchBookPicker'
import { mapAdminApi, type MapEndpointRecord, type ShelfAnchorRecord } from '@/features/maps/api/mapAdminApi'
import { robotAdminApi } from '@/features/robots/api/robotAdminApi'
import type { FloorMapSummary, FloorOption, RobotSummaryRecord } from '@/features/robots/types/robotAdmin'

export default function TaskCreate() {
  const navigate = useNavigate()

  const [floors, setFloors] = useState<FloorOption[]>([])
  const [selectedFloorId, setSelectedFloorId] = useState('')
  const [readyMaps, setReadyMaps] = useState<FloorMapSummary[]>([])
  const [selectedMapId, setSelectedMapId] = useState('')

  const [robots, setRobots] = useState<RobotSummaryRecord[]>([])
  const [selectedRobotId, setSelectedRobotId] = useState('')

  const [workflows, setWorkflows] = useState<OperationalWorkflow[]>([])
  const [selectedWorkflowId, setSelectedWorkflowId] = useState('')

  const [endpoints, setEndpoints] = useState<MapEndpointRecord[]>([])
  const [shelfAnchors, setShelfAnchors] = useState<ShelfAnchorRecord[]>([])
  const [shelves, setShelves] = useState<Array<{ id: string; name: string }>>([])

  const [taskName, setTaskName] = useState('')
  const [selectedShelfIds, setSelectedShelfIds] = useState<string[]>([])
  const [selectedEndpointIds, setSelectedEndpointIds] = useState<string[]>([])
  const [selectedBookId, setSelectedBookId] = useState('')
  const [customStepOverrides, setCustomStepOverrides] = useState<
    Record<
      number,
      {
        targetEndpointId?: string
        maxSpeed?: string
        durationSec?: string
        channel?: string
        content?: string
      }
    >
  >({})

  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    void (async () => {
      try {
        const [floorList, robotList, wfList] = await Promise.all([
          operationsApi.listFloors(),
          robotAdminApi.listRobots({ provisioningState: 'ACTIVE' }),
          operationsApi.listOperationalWorkflows().catch(() => []),
        ])
        setFloors(floorList)
        if (floorList.length > 0) setSelectedFloorId(floorList[0].id)

        const activeRobots = Array.isArray(robotList) ? robotList : []
        setRobots(activeRobots)
        const preferredRobot = activeRobots.find((r) => r.connection_state === 'ONLINE') ?? activeRobots[0]
        if (preferredRobot) setSelectedRobotId(preferredRobot.id)

        const activeWfs = Array.isArray(wfList)
          ? wfList.filter((w) => String(w.status ?? '').toUpperCase() === 'ACTIVE')
          : []
        setWorkflows(activeWfs)
        if (activeWfs.length > 0) setSelectedWorkflowId(activeWfs[0].id)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu khởi tạo.')
      } finally {
        setLoading(false)
      }
    })()
  }, [])

  useEffect(() => {
    if (!selectedFloorId) {
      setReadyMaps([])
      setSelectedMapId('')
      setShelves([])
      return
    }
    let cancelled = false
    Promise.all([
      operationsApi.listReadyMaps(selectedFloorId),
      operationsApi.listShelvesOnFloor(selectedFloorId).catch(() => []),
    ])
      .then(([maps, floorShelves]) => {
        if (cancelled) return
        setReadyMaps(maps)
        setSelectedMapId(maps[0]?.id ?? '')
        setShelves(floorShelves)
      })
      .catch(() => {
        if (!cancelled) {
          setReadyMaps([])
          setSelectedMapId('')
        }
      })
    return () => {
      cancelled = true
    }
  }, [selectedFloorId])

  useEffect(() => {
    if (!selectedMapId) {
      setEndpoints([])
      setShelfAnchors([])
      return
    }
    let cancelled = false
    Promise.all([
      mapAdminApi.getEndpoints(selectedMapId),
      mapAdminApi.getShelfAnchors(selectedMapId),
    ])
      .then(([eps, anchors]) => {
        if (cancelled) return
        setEndpoints(eps.filter((e) => e.isActive))
        setShelfAnchors(anchors)
      })
      .catch(() => {
        if (!cancelled) {
          setEndpoints([])
          setShelfAnchors([])
        }
      })
    return () => {
      cancelled = true
    }
  }, [selectedMapId])

  const selectedWorkflow = useMemo(
    () => workflows.find((w) => w.id === selectedWorkflowId) ?? null,
    [workflows, selectedWorkflowId],
  )
  const selectedRobot = useMemo(
    () => robots.find((r) => r.id === selectedRobotId) ?? null,
    [robots, selectedRobotId],
  )

  const workflowCode = (selectedWorkflow?.code ?? selectedWorkflow?.type ?? '').toUpperCase()
  const isInventoryWf = workflowCode === 'BOOKSHELF_INVENTORY'
  const isPatrolWf = workflowCode === 'LIBRARY_PATROL'
  const isBookGuidanceWf = workflowCode === 'SEARCH_AND_GUIDE_TO_BOOK'
  const isFacilityGuidanceWf = workflowCode === 'SEARCH_AND_GUIDE_TO_FACILITY'
  const isReturnChargingWf = workflowCode === 'ROBOT_RETURN_AND_CHARGING'
  const isCustomWf =
    !isInventoryWf &&
    !isPatrolWf &&
    !isBookGuidanceWf &&
    !isFacilityGuidanceWf &&
    !isReturnChargingWf &&
    (selectedWorkflow?.type?.toUpperCase() === 'GENERAL' || workflowCode === 'GENERAL')

  const customRuntimeMoveSteps = useMemo(() => {
    if (!isCustomWf || !selectedWorkflow?.steps) return []
    return selectedWorkflow.steps
      .filter((step) => {
        const stype = (step.type ?? '').toUpperCase()
        if (stype !== 'MOVE' || typeof step.sequence !== 'number') return false
        const cfg = step.configuration ?? null
        const params = (cfg?.params as Record<string, unknown> | undefined) ?? cfg
        const targetMode = typeof params?.target_mode === 'string' ? params.target_mode.toUpperCase() : ''
        if (targetMode === 'RUNTIME') return true
        if (targetMode === 'FIXED') return false
        const rawTarget = params?.target
        if (rawTarget === null || rawTarget === undefined) return true
        if (typeof rawTarget === 'string' && rawTarget.includes('${')) return true
        const t = rawTarget as Record<string, unknown>
        return Number(t.x) === 0 && Number(t.y) === 0 && Number(t.theta) === 0
      })
      .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0))
  }, [isCustomWf, selectedWorkflow])

  const customFixedMapMismatch = useMemo(() => {
    if (!isCustomWf || !selectedWorkflow?.steps || !selectedMapId) return false
    return selectedWorkflow.steps.some((step) => {
      if ((step.type ?? '').toUpperCase() !== 'MOVE') return false
      const cfg = step.configuration ?? null
      const params = (cfg?.params as Record<string, unknown> | undefined) ?? cfg
      const stepMapId = typeof params?.map_id === 'string' ? params.map_id.trim() : ''
      return stepMapId.length > 0 && stepMapId !== selectedMapId
    })
  }, [isCustomWf, selectedWorkflow, selectedMapId])

  const customOverridableSteps = useMemo(() => {
    if (!isCustomWf || !selectedWorkflow?.steps) return []
    return selectedWorkflow.steps
      .filter((step) => {
        const stype = (step.type ?? '').toUpperCase()
        return typeof step.sequence === 'number' && (stype === 'MOVE' || stype === 'WAIT' || stype === 'NOTIFY')
      })
      .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0))
  }, [isCustomWf, selectedWorkflow])

  useEffect(() => {
    setSelectedShelfIds([])
    setSelectedEndpointIds([])
    setSelectedBookId('')
    setCustomStepOverrides({})
  }, [selectedWorkflowId, selectedMapId])

  const anchoredShelfIds = useMemo(
    () => new Set(shelfAnchors.map((a) => a.shelfId)),
    [shelfAnchors],
  )

  const validationReason = useMemo(() => {
    if (!selectedFloorId || !selectedMapId) return 'Vui lòng chọn Tầng và Bản đồ Sẵn sàng.'
    if (!selectedRobotId) return 'Vui lòng chọn Robot thực hiện.'
    if (selectedRobot?.connection_state !== 'ONLINE') return 'Robot hiện đang ngoại tuyến (OFFLINE).'
    if (selectedRobot?.localization_state !== 'LOCALIZED') return 'Robot chưa xác định vị trí trên bản đồ (LOCALIZED).'
    if (!selectedWorkflowId) return 'Vui lòng chọn Quy trình.'
    if (isInventoryWf && selectedShelfIds.length === 0) {
      return 'Vui lòng chọn ít nhất 1 kệ sách đã gắn trên bản đồ.'
    }
    if ((isPatrolWf || isFacilityGuidanceWf) && selectedEndpointIds.length === 0) {
      return 'Vui lòng chọn điểm đến trên bản đồ.'
    }
    if (isBookGuidanceWf && !selectedBookId) {
      return 'Vui lòng chọn sách cần hướng dẫn.'
    }
    if (isCustomWf && customFixedMapMismatch) {
      return 'Quy trình tùy chỉnh này có bước di chuyển gắn cố định với bản đồ khác.'
    }
    if (isCustomWf && customRuntimeMoveSteps.some((s) => !customStepOverrides[s.sequence ?? -1]?.targetEndpointId)) {
      return 'Vui lòng chọn điểm đến cho tất cả bước di chuyển trong quy trình.'
    }
    if (isCustomWf) {
      for (const step of customOverridableSteps) {
        const ov = customStepOverrides[step.sequence ?? -1]
        if (!ov) continue
        if (ov.maxSpeed && (!(Number(ov.maxSpeed) > 0) || !Number.isFinite(Number(ov.maxSpeed)))) {
          return `Bước ${step.sequence}: Tốc độ tối đa phải là số dương (m/s).`
        }
        if (ov.durationSec && (Number(ov.durationSec) < 0 || !Number.isFinite(Number(ov.durationSec)))) {
          return `Bước ${step.sequence}: Thời gian chờ phải >= 0 giây.`
        }
      }
    }
    return null
  }, [
    selectedFloorId,
    selectedMapId,
    selectedRobotId,
    selectedRobot,
    selectedWorkflowId,
    isInventoryWf,
    isPatrolWf,
    isFacilityGuidanceWf,
    isBookGuidanceWf,
    isCustomWf,
    customFixedMapMismatch,
    customRuntimeMoveSteps,
    customOverridableSteps,
    customStepOverrides,
    selectedShelfIds,
    selectedEndpointIds,
    selectedBookId,
  ])

  const handleSubmit = async () => {
    if (validationReason || !selectedWorkflow || !selectedRobot || !selectedMapId) return
    setSubmitting(true)
    setError('')
    try {
      const finalName = taskName.trim() || `${selectedWorkflow.name} — ${selectedRobot.name}`
      if (isInventoryWf) {
        await operationsApi.startInventoryJob({
          robotId: selectedRobot.id,
          mapId: selectedMapId,
          shelfIds: selectedShelfIds,
          name: finalName,
        })
      } else if (isPatrolWf) {
        await operationsApi.startPatrolJob({
          robotId: selectedRobot.id,
          mapId: selectedMapId,
          endpointIds: selectedEndpointIds,
          name: finalName,
        })
      } else if (isBookGuidanceWf) {
        await operationsApi.startBookGuidance({
          bookId: selectedBookId,
          robotId: selectedRobot.id,
          mapId: selectedMapId,
        })
      } else if (isFacilityGuidanceWf) {
        await operationsApi.startFacilityGuidance({
          facilityId: selectedEndpointIds[0],
          robotId: selectedRobot.id,
        })
      } else if (isReturnChargingWf) {
        await operationsApi.startChargingJob({
          robotId: selectedRobot.id,
          mapId: selectedMapId,
        })
      } else {
        const stepOverrides = customOverridableSteps
          .map((step) => {
            const seq = step.sequence!
            const ov = customStepOverrides[seq]
            if (!ov) return null
            const entry: {
              sequence: number
              targetEndpointId?: string
              maxSpeed?: number
              durationSec?: number
              channel?: string
              content?: string
            } = { sequence: seq }
            if (ov.targetEndpointId) entry.targetEndpointId = ov.targetEndpointId
            if (ov.maxSpeed && ov.maxSpeed.trim() !== '') entry.maxSpeed = Number(ov.maxSpeed)
            if (ov.durationSec && ov.durationSec.trim() !== '') entry.durationSec = Number(ov.durationSec)
            if (ov.channel) entry.channel = ov.channel
            if (ov.content && ov.content.trim() !== '') entry.content = ov.content.trim()
            return Object.keys(entry).length > 1 ? entry : null
          })
          .filter((item): item is NonNullable<typeof item> => item !== null)

        await operationsApi.startGeneralJob({
          workflowId: selectedWorkflow.id,
          robotId: selectedRobot.id,
          mapId: selectedMapId,
          name: finalName,
          stepOverrides,
        })
      }
      navigate('/tasks')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo và chạy nhiệm vụ.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-full bg-[#f8f9fc] p-6">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/tasks')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại
          </button>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Tạo nhiệm vụ mới</h1>
            <p className="text-xs text-slate-500">
              Lưu ở trạng thái Chờ để khởi chạy sau hoặc Tạo &amp; Chạy ngay lập tức.
            </p>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Đang tải dữ liệu...
          </div>
        ) : (
          <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6">
            {/* Step 1: Không gian & Robot */}
            <div className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                1. Không gian &amp; Robot thực hiện
              </h2>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-slate-700">Tầng</span>
                  <select
                    value={selectedFloorId}
                    onChange={(e) => setSelectedFloorId(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                  >
                    {floors.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 text-xs">
                  <span className="font-medium text-slate-700">Bản đồ (Sẵn sàng)</span>
                  <select
                    value={selectedMapId}
                    onChange={(e) => setSelectedMapId(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                  >
                    {readyMaps.length === 0 ? (
                      <option value="">Chưa có bản đồ Sẵn sàng</option>
                    ) : (
                      readyMaps.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))
                    )}
                  </select>
                </label>

                <label className="space-y-1 text-xs">
                  <span className="font-medium text-slate-700">Robot</span>
                  <select
                    value={selectedRobotId}
                    onChange={(e) => setSelectedRobotId(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                  >
                    {robots.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.connection_state === 'ONLINE' ? 'Trực tuyến' : 'Ngoại tuyến'})
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            {/* Step 2: Quy trình & Thông tin */}
            <div className="space-y-3 border-t border-slate-100 pt-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                2. Quy trình &amp; Thông tin nhiệm vụ
              </h2>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="space-y-1 text-xs sm:col-span-2">
                  <span className="font-medium text-slate-700">Quy trình</span>
                  <select
                    value={selectedWorkflowId}
                    onChange={(e) => setSelectedWorkflowId(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                  >
                    {workflows.map((wf) => (
                      <option key={wf.id} value={wf.id}>
                        {wf.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700">Tên nhiệm vụ (tùy chọn)</span>
                <input
                  type="text"
                  value={taskName}
                  onChange={(e) => setTaskName(e.target.value)}
                  placeholder={
                    selectedWorkflow && selectedRobot
                      ? `${selectedWorkflow.name} — ${selectedRobot.name}`
                      : 'Nhập tên nhiệm vụ...'
                  }
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs outline-none focus:border-primary"
                />
              </label>
            </div>

            {/* Step 3: Tham số theo quy trình */}
            <div className="space-y-3 border-t border-slate-100 pt-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                3. Tham số thực thi
              </h2>

              {isInventoryWf && (
                <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 p-3 text-xs">
                  <p className="font-medium text-slate-700">Chọn kệ sách cần kiểm kê:</p>
                  {shelves.length === 0 ? (
                    <p className="text-slate-400">Tầng này chưa có kệ sách nào.</p>
                  ) : (
                    shelves.map((s) => {
                      const anchored = anchoredShelfIds.has(s.id)
                      return (
                        <label
                          key={s.id}
                          className={`flex items-center justify-between gap-2 ${
                            anchored ? 'text-slate-700' : 'text-slate-400'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2">
                            <input
                              type="checkbox"
                              disabled={!anchored}
                              checked={selectedShelfIds.includes(s.id)}
                              onChange={(e) =>
                                setSelectedShelfIds((prev) =>
                                  e.target.checked
                                    ? [...prev, s.id]
                                    : prev.filter((id) => id !== s.id),
                                )
                              }
                            />
                            {s.name}
                          </span>
                          {!anchored && <span className="text-[11px]">Chưa gắn bản đồ</span>}
                        </label>
                      )
                    })
                  )}
                </div>
              )}

              {(isPatrolWf || isFacilityGuidanceWf) && (
                <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 p-3 text-xs">
                  <p className="font-medium text-slate-700">
                    {isPatrolWf ? 'Chọn các điểm tuần tra:' : 'Chọn điểm đến trên bản đồ:'}
                  </p>
                  {endpoints.length === 0 ? (
                    <p className="text-slate-400">Bản đồ này chưa có điểm nào.</p>
                  ) : (
                    endpoints.map((ep) => (
                      <label key={ep.id} className="flex items-center gap-2 text-slate-700">
                        <input
                          type={isPatrolWf ? 'checkbox' : 'radio'}
                          name="task-endpoint-pick"
                          checked={selectedEndpointIds.includes(ep.id)}
                          onChange={(e) => {
                            if (isPatrolWf) {
                              setSelectedEndpointIds((prev) =>
                                e.target.checked
                                  ? [...prev, ep.id]
                                  : prev.filter((id) => id !== ep.id),
                              )
                            } else {
                              setSelectedEndpointIds([ep.id])
                            }
                          }}
                        />
                        {ep.name}
                      </label>
                    ))
                  )}
                </div>
              )}

              {isBookGuidanceWf && (
                <DispatchBookPicker
                  mapId={selectedMapId}
                  selectedBookId={selectedBookId}
                  onSelectBook={setSelectedBookId}
                />
              )}

              {isReturnChargingWf && (
                <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
                  Robot sẽ tự động điều hướng về điểm Trạm sạc trên bản đồ đang hoạt động.
                </p>
              )}

              {isCustomWf && (
                <div className="space-y-3">
                  {selectedWorkflow?.steps && selectedWorkflow.steps.length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
                      <span className="font-semibold text-slate-700">Chuỗi bước: </span>
                      {[...selectedWorkflow.steps]
                        .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0))
                        .map((s) => `${s.sequence}. ${s.name}`)
                        .join(' → ')}
                    </div>
                  )}

                  {customOverridableSteps.length > 0 && (
                    <div className="space-y-2.5 rounded-xl border border-slate-200 p-3 text-xs">
                      <p className="font-medium text-slate-700">
                        Cấu hình tham số từng bước (tùy chọn ghi đè):
                      </p>
                      {customOverridableSteps.map((step) => {
                        const seq = step.sequence!
                        const stype = (step.type ?? '').toUpperCase()
                        const ov = customStepOverrides[seq] ?? {}
                        const isRuntimeMove = customRuntimeMoveSteps.some((m) => m.sequence === seq)
                        return (
                          <div key={step.id} className="space-y-2 rounded-lg border border-slate-100 bg-slate-50/70 p-2.5">
                            <span className="block text-[11px] font-medium text-slate-700">
                              Bước {seq}: {step.name} ({stype})
                            </span>
                            {stype === 'MOVE' && (
                              <div className="grid gap-2 sm:grid-cols-2">
                                {isRuntimeMove && (
                                  <select
                                    value={ov.targetEndpointId ?? ''}
                                    onChange={(e) =>
                                      setCustomStepOverrides((prev) => ({
                                        ...prev,
                                        [seq]: { ...prev[seq], targetEndpointId: e.target.value },
                                      }))
                                    }
                                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                                  >
                                    <option value="">-- Chọn điểm trên bản đồ --</option>
                                    {endpoints.map((ep) => (
                                      <option key={ep.id} value={ep.id}>
                                        {ep.name}
                                      </option>
                                    ))}
                                  </select>
                                )}
                                <input
                                  type="number"
                                  step="0.05"
                                  min="0.05"
                                  placeholder="Tốc độ tối đa (m/s, mặc định)"
                                  value={ov.maxSpeed ?? ''}
                                  onChange={(e) =>
                                    setCustomStepOverrides((prev) => ({
                                      ...prev,
                                      [seq]: { ...prev[seq], maxSpeed: e.target.value },
                                    }))
                                  }
                                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                                />
                              </div>
                            )}
                            {stype === 'WAIT' && (
                              <input
                                type="number"
                                min="0"
                                step="0.5"
                                placeholder="Thời gian chờ (giây, mặc định theo quy trình)"
                                value={ov.durationSec ?? ''}
                                onChange={(e) =>
                                  setCustomStepOverrides((prev) => ({
                                    ...prev,
                                    [seq]: { ...prev[seq], durationSec: e.target.value },
                                  }))
                                }
                                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                              />
                            )}
                            {stype === 'NOTIFY' && (
                              <div className="grid gap-2 sm:grid-cols-2">
                                <select
                                  value={ov.channel ?? ''}
                                  onChange={(e) =>
                                    setCustomStepOverrides((prev) => ({
                                      ...prev,
                                      [seq]: { ...prev[seq], channel: e.target.value },
                                    }))
                                  }
                                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                                >
                                  <option value="">Kênh mặc định</option>
                                  <option value="SPEAKER_TTS">Loa TTS (SPEAKER_TTS)</option>
                                  <option value="LOG">Ghi log (LOG)</option>
                                </select>
                                <input
                                  type="text"
                                  placeholder="Nội dung thông báo (mặc định)"
                                  value={ov.content ?? ''}
                                  onChange={(e) =>
                                    setCustomStepOverrides((prev) => ({
                                      ...prev,
                                      [seq]: { ...prev[seq], content: e.target.value },
                                    }))
                                  }
                                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                                />
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {validationReason && (
              <p className="text-xs text-amber-700">{validationReason}</p>
            )}

            {/* Actions */}
            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                disabled={Boolean(validationReason) || submitting}
                onClick={() => void handleSubmit()}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-white hover:bg-primary/90 disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
                Tạo &amp; Chạy nhiệm vụ
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
