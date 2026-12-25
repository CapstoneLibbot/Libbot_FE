import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Battery,
  Bot,
  Camera,
  ClipboardList,
  Crosshair,
  Gamepad2,
  Loader2,
  Play,
} from 'lucide-react'
import type { FloorMapSummary, FloorOption } from '@/features/robots/types/robotAdmin'
import { signalRClient } from '@/features/maps/services/signalRClient'
import {
  operationsApi,
  type OperationalWorkflow,
  type OperationsSnapshot,
  type SnapshotJob,
  type SnapshotRobot,
} from './operationsApi'
import { OperationsMapCanvas } from './components/OperationsMapCanvas'
import { JobProgressModal } from './components/JobProgressModal'
import { DispatchBookPicker } from './components/DispatchBookPicker'
import {
  JOB_STATUS_META,
  LOCALIZATION_STATE_META,
  ROBOT_OPERATIONAL_LABELS,
  UI_ACTION_LABELS,
  formatViDateTime,
  getMetaLabel,
  isJobActiveStatus,
} from '@/shared/constants/libbotLabels'

function getOperationalBadge(robot: SnapshotRobot): string {
  const nav = (robot.session?.navigationState ?? '').toUpperCase()
  if (nav.includes('CHARGE_QUEUE') || nav.includes('WAIT_CHARGER')) {
    return ROBOT_OPERATIONAL_LABELS.CHARGER_QUEUED
  }
  if (nav.includes('CHARGING')) return ROBOT_OPERATIONAL_LABELS.CHARGING
  if (nav.includes('RETURN_PARK') || nav.includes('IDLE_RETURN')) {
    return ROBOT_OPERATIONAL_LABELS.RETURNING_PARK
  }
  if (robot.session?.battery != null && robot.session.battery < 20) {
    return `${ROBOT_OPERATIONAL_LABELS.LOW_BATTERY} (${Math.round(robot.session.battery)}%)`
  }
  if (robot.session?.activeGoalId) return 'Đang thực hiện nhiệm vụ'
  return 'Sẵn sàng'
}

const OPERATIONS_FLOOR_STORAGE_KEY = 'libbot.operations.selectedFloorId'
const OPERATIONS_MAP_STORAGE_KEY = 'libbot.operations.selectedMapId'

function readStorage(key: string): string {
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

function writeStorage(key: string, value: string) {
  try {
    if (value) localStorage.setItem(key, value)
  } catch {
    // ignore storage errors
  }
}

export default function OperationsPage() {
  const [floors, setFloors] = useState<FloorOption[]>([])
  const [selectedFloorId, setSelectedFloorId] = useState(() => readStorage(OPERATIONS_FLOOR_STORAGE_KEY))
  const [readyMaps, setReadyMaps] = useState<FloorMapSummary[]>([])
  const [selectedMapId, setSelectedMapId] = useState(() => readStorage(OPERATIONS_MAP_STORAGE_KEY))

  const [snapshot, setSnapshot] = useState<OperationsSnapshot | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [jobs, setJobs] = useState<SnapshotJob[]>([])
  const [workflows, setWorkflows] = useState<OperationalWorkflow[]>([])
  const [shelves, setShelves] = useState<Array<{ id: string; name: string }>>([])

  const [rightTab, setRightTab] = useState<'robots' | 'jobs'>('robots')
  const [selectedRobotId, setSelectedRobotId] = useState('')
  const [selectedWorkflowId, setSelectedWorkflowId] = useState('')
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

  const [showCamera, setShowCamera] = useState(false)
  const [showManualDrive, setShowManualDrive] = useState(false)
  const [placingInitialPose, setPlacingInitialPose] = useState(false)
  const [selectedJobForModal, setSelectedJobForModal] = useState<SnapshotJob | null>(null)

  const [dispatchBusy, setDispatchBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  // Load floors + workflows once
  useEffect(() => {
    Promise.all([
      operationsApi.listFloors(),
      operationsApi.listOperationalWorkflows().catch(() => []),
    ])
      .then(([floorList, wfList]) => {
        setFloors(floorList)
        if (floorList.length > 0) {
          const savedFloorId = readStorage(OPERATIONS_FLOOR_STORAGE_KEY)
          const initialFloorId = floorList.some((f) => f.id === savedFloorId)
            ? savedFloorId
            : floorList[0].id
          setSelectedFloorId(initialFloorId)
        }
        const activeWfs = Array.isArray(wfList)
          ? wfList.filter((w) => String(w.status ?? '').toUpperCase() === 'ACTIVE')
          : []
        setWorkflows(activeWfs)
        if (activeWfs.length > 0) setSelectedWorkflowId(activeWfs[0].id)
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu vận hành.')
      })
  }, [])

  useEffect(() => {
    if (selectedFloorId) writeStorage(OPERATIONS_FLOOR_STORAGE_KEY, selectedFloorId)
  }, [selectedFloorId])

  useEffect(() => {
    if (selectedMapId) writeStorage(OPERATIONS_MAP_STORAGE_KEY, selectedMapId)
  }, [selectedMapId])

  // Load READY maps + shelves when floor changes
  useEffect(() => {
    if (!selectedFloorId) {
      setReadyMaps([])
      setSelectedMapId('')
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
        setShelves(floorShelves)
        const savedMapId = readStorage(OPERATIONS_MAP_STORAGE_KEY)
        const nextMapId =
          savedMapId && maps.some((m) => m.id === savedMapId)
            ? savedMapId
            : (maps[0]?.id ?? '')
        setSelectedMapId(nextMapId)
      })
      .catch(() => {
        if (!cancelled) setReadyMaps([])
      })
    return () => {
      cancelled = true
    }
  }, [selectedFloorId])

  const loadMapSnapshot = useCallback(async () => {
    if (!selectedMapId) {
      setSnapshot(null)
      setJobs([])
      return
    }
    try {
      const [snap, jobList] = await Promise.all([
        operationsApi.getOperationsSnapshot(selectedMapId),
        operationsApi.listMapJobs(selectedMapId),
      ])
      setSnapshot(snap)
      setJobs(jobList)
      setError('')
      const online = snap.robots.filter((r) => r.connectionState === 'ONLINE')
      if (online.length > 0) {
        setSelectedRobotId((prev) => (prev && online.some((r) => r.id === prev) ? prev : online[0].id))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải trạng thái bản đồ.')
    }
  }, [selectedMapId])

  useEffect(() => {
    void loadMapSnapshot()
  }, [loadMapSnapshot])

  // Load preview image
  useEffect(() => {
    if (!selectedMapId) {
      setPreviewUrl(null)
      return
    }
    let urlToRevoke: string | null = null
    operationsApi
      .fetchPreviewUrl(selectedMapId)
      .then((url) => {
        urlToRevoke = url
        setPreviewUrl(url)
      })
      .catch(() => setPreviewUrl(null))
    return () => {
      if (urlToRevoke) URL.revokeObjectURL(urlToRevoke)
    }
  }, [selectedMapId])

  // SignalR live map, robot, and job updates
  useEffect(() => {
    if (!selectedMapId) return
    void signalRClient.subscribeMap(selectedMapId)
    if (selectedRobotId) void signalRClient.subscribeRobot(selectedRobotId)

    const offTel = signalRClient.subscribe<Record<string, unknown>>(
      'RobotTelemetryUpdated',
      (payload) => {
        const rid = String(payload.robotId ?? '')
        if (!rid) return
        setSnapshot((prev) => {
          if (!prev) return prev
          return {
            ...prev,
            robots: prev.robots.map((r) =>
              r.id !== rid
                ? r
                : (() => {
                    const nextNavigationState =
                      typeof payload.navigationState === 'string'
                        ? payload.navigationState
                        : r.session?.navigationState ?? null
                    const nextPlannedPath =
                      nextNavigationState === 'IDLE'
                        ? null
                        : 'plannedPath' in payload
                          ? Array.isArray(payload.plannedPath) && payload.plannedPath.length > 0
                            ? (payload.plannedPath as Array<{ x: number; y: number }>)
                            : null
                          : r.session?.plannedPath ?? null

                    return {
                      ...r,
                      connectionState: 'ONLINE',
                      localizationState:
                        (payload.localizationState as string | undefined) ?? r.localizationState,
                      session: {
                        ...(r.session ?? {
                          pose: null,
                          twist: null,
                          battery: null,
                          navigationState: null,
                          navigationReady: false,
                          mappingActive: false,
                          navigationActive: false,
                          activeGoalId: null,
                          plannedPath: null,
                          error: null,
                        }),
                        pose: (payload.pose as SnapshotRobot['session'] extends infer S
                          ? S extends { pose: infer P }
                            ? P
                            : never
                          : never) ?? r.session?.pose ?? null,
                        battery:
                          typeof payload.battery === 'number'
                            ? payload.battery
                            : r.session?.battery ?? null,
                        navigationState: nextNavigationState,
                        plannedPath: nextPlannedPath,
                        navigationReady:
                          typeof payload.navigationReady === 'boolean'
                            ? payload.navigationReady
                            : r.session?.navigationReady ?? false,
                        isCharging:
                          typeof payload.isCharging === 'boolean'
                            ? payload.isCharging
                            : r.session?.isCharging ?? false,
                      },
                    }
                  })(),
            ),
          }
        })
      },
    )

    let refreshTimer: number | null = null
    const scheduleRefresh = (delayMs = 500) => {
      if (refreshTimer) window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => {
        void loadMapSnapshot()
      }, delayMs)
    }

    const offJob = signalRClient.subscribe('JobStatusChanged', () => {
      scheduleRefresh(400)
    })
    const offAutoCharge = signalRClient.subscribe('AutoChargeStarted', () => {
      scheduleRefresh(300)
    })
    const offSession = signalRClient.subscribe('RobotSessionUpdated', () => {
      scheduleRefresh(800)
    })

    return () => {
      if (refreshTimer) window.clearTimeout(refreshTimer)
      offTel()
      offJob()
      offAutoCharge()
      offSession()
      void signalRClient.unsubscribeMap(selectedMapId)
      if (selectedRobotId) void signalRClient.unsubscribeRobot(selectedRobotId)
    }
  }, [selectedMapId, selectedRobotId, loadMapSnapshot])

  const onlineRobots = useMemo(
    () => (snapshot?.robots ?? []).filter((r) => r.connectionState === 'ONLINE'),
    [snapshot],
  )
  const selectedRobot = useMemo(
    () => onlineRobots.find((r) => r.id === selectedRobotId) ?? null,
    [onlineRobots, selectedRobotId],
  )
  const activeJobs = useMemo(
    () => jobs.filter((j) => isJobActiveStatus(j.status)),
    [jobs],
  )
  const historyJobs = useMemo(
    () => jobs.filter((j) => !isJobActiveStatus(j.status)),
    [jobs],
  )
  const selectedWorkflow = useMemo(
    () => workflows.find((w) => w.id === selectedWorkflowId) ?? null,
    [workflows, selectedWorkflowId],
  )

  const workflowType = (selectedWorkflow?.code ?? selectedWorkflow?.type ?? '').toUpperCase()
  const isInventoryWf = workflowType === 'BOOKSHELF_INVENTORY'
  const isPatrolWf = workflowType === 'LIBRARY_PATROL'
  const isBookGuidanceWf = workflowType === 'SEARCH_AND_GUIDE_TO_BOOK'
  const isFacilityGuidanceWf = workflowType === 'SEARCH_AND_GUIDE_TO_FACILITY'
  const isReturnChargingWf = workflowType === 'ROBOT_RETURN_AND_CHARGING'
  const isCustomWf =
    !isInventoryWf &&
    !isPatrolWf &&
    !isBookGuidanceWf &&
    !isFacilityGuidanceWf &&
    !isReturnChargingWf &&
    (selectedWorkflow?.type?.toUpperCase() === 'GENERAL' || workflowType === 'GENERAL')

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

  const customOverridableSteps = useMemo(() => {
    if (!isCustomWf || !selectedWorkflow?.steps) return []
    return selectedWorkflow.steps
      .filter((step) => {
        const stype = (step.type ?? '').toUpperCase()
        return typeof step.sequence === 'number' && (stype === 'MOVE' || stype === 'WAIT' || stype === 'NOTIFY')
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

  useEffect(() => {
    setSelectedShelfIds([])
    setSelectedEndpointIds([])
    setSelectedBookId('')
    setCustomStepOverrides({})
  }, [selectedWorkflowId, selectedMapId])

  const anchoredShelfIds = useMemo(
    () => new Set((snapshot?.shelfAnchors ?? []).map((a) => a.shelfId)),
    [snapshot],
  )

  const canDispatchReason = useMemo(() => {
    if (!selectedRobot) return 'Chưa chọn robot trực tuyến.'
    if (selectedRobot.localizationState === 'LOCALIZING') {
      return 'Robot đang tự động định vị...'
    }
    if (selectedRobot.localizationState !== 'LOCALIZED') {
      return 'Robot chưa xác định vị trí trên bản đồ.'
    }
    if (isInventoryWf && selectedShelfIds.length === 0) {
      return 'Vui lòng chọn ít nhất 1 kệ sách đã gắn trên bản đồ.'
    }
    if ((isPatrolWf || isFacilityGuidanceWf) && selectedEndpointIds.length === 0) {
      return 'Vui lòng chọn điểm dừng trên bản đồ.'
    }
    if (isBookGuidanceWf && !selectedBookId) {
      return 'Vui lòng chọn sách cần hướng dẫn.'
    }
    if (isCustomWf && customFixedMapMismatch) {
      return 'Quy trình tùy chỉnh này có bước di chuyển gắn cố định với bản đồ khác.'
    }
    if (
      isCustomWf &&
      customRuntimeMoveSteps.some((s) => !customStepOverrides[s.sequence ?? -1]?.targetEndpointId)
    ) {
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
    selectedRobot,
    isInventoryWf,
    isPatrolWf,
    isFacilityGuidanceWf,
    isBookGuidanceWf,
    isCustomWf,
    customRuntimeMoveSteps,
    customOverridableSteps,
    customFixedMapMismatch,
    customStepOverrides,
    selectedShelfIds,
    selectedEndpointIds,
    selectedBookId,
  ])

  const handleDispatchJob = async () => {
    if (!selectedRobot || !selectedWorkflow || !selectedMapId) return
    setDispatchBusy(true)
    setError('')
    setNotice('')
    try {
      if (isInventoryWf) {
        await operationsApi.startInventoryJob({
          robotId: selectedRobot.id,
          mapId: selectedMapId,
          shelfIds: selectedShelfIds,
        })
      } else if (isPatrolWf) {
        await operationsApi.startPatrolJob({
          robotId: selectedRobot.id,
          mapId: selectedMapId,
          endpointIds: selectedEndpointIds,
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
              endpointId?: string
              maxSpeed?: number
              durationSec?: number
              channel?: string
              content?: string
            } = { sequence: seq }
            if (ov.targetEndpointId) entry.endpointId = ov.targetEndpointId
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
          name: `${selectedWorkflow.name} — ${selectedRobot.name}`,
          stepOverrides,
        })
      }
      setNotice('Đã giao nhiệm vụ cho robot.')
      setRightTab('jobs')
      await loadMapSnapshot()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể bắt đầu nhiệm vụ.')
    } finally {
      setDispatchBusy(false)
    }
  }

  return (
    <div className="flex h-full flex-col bg-[#f8f9fc]">
      {/* Top Bar: Floor -> Ready Map */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-base font-bold text-slate-900">Trung tâm vận hành</h1>

          <select
            value={selectedFloorId}
            onChange={(e) => setSelectedFloorId(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-800"
          >
            {floors.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>

          <select
            value={selectedMapId}
            onChange={(e) => setSelectedMapId(e.target.value)}
            disabled={readyMaps.length === 0}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-800 disabled:bg-slate-50"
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
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="rounded-full bg-emerald-50 px-3 py-1 font-medium text-emerald-700">
            {onlineRobots.length} Trực tuyến
          </span>
          <span className="rounded-full bg-sky-50 px-3 py-1 font-medium text-sky-700">
            {activeJobs.length} Việc đang chạy
          </span>
        </div>
      </div>

      {/* Main Split: Map & Context Panel */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
        <div className="flex min-h-0 lg:col-span-8">
          <OperationsMapCanvas
            previewUrl={previewUrl}
            resolution={snapshot?.map.resolution || 0.05}
            originX={snapshot?.map.originX ?? 0}
            originY={snapshot?.map.originY ?? 0}
            endpoints={snapshot?.endpoints ?? []}
            zones={snapshot?.zones ?? []}
            robots={onlineRobots}
            selectedRobotId={selectedRobotId}
            onSelectRobot={(rid) => {
              setSelectedRobotId(rid)
              setRightTab('robots')
            }}
            placingInitialPose={placingInitialPose}
            onCancelInitialPose={() => setPlacingInitialPose(false)}
            onSubmitInitialPose={async (pose) => {
              if (!selectedRobot) return
              await operationsApi.setInitialPose(selectedRobot.id, pose)
              setPlacingInitialPose(false)
              setNotice('Đã gửi vị trí chỉ định xuống robot.')
            }}
            showCamera={showCamera}
            onCloseCamera={() => setShowCamera(false)}
            showManualDrive={showManualDrive}
            onCloseManualDrive={() => setShowManualDrive(false)}
            onEmergencyStop={() => {
              if (selectedRobot) void operationsApi.manualStop(selectedRobot.id)
            }}
          />
        </div>

        {/* Right Panel */}
        <div className="flex min-h-0 flex-col border-l border-slate-200 bg-white lg:col-span-4">
          {/* Tabs: Robot / Jobs */}
          <div className="grid grid-cols-2 border-b border-slate-200 text-sm font-medium">
            <button
              type="button"
              onClick={() => setRightTab('robots')}
              className={`inline-flex items-center justify-center gap-1.5 border-b-2 py-3 ${
                rightTab === 'robots'
                  ? 'border-primary text-primary'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Bot className="h-4 w-4" />
              Robot ({onlineRobots.length})
            </button>
            <button
              type="button"
              onClick={() => setRightTab('jobs')}
              className={`inline-flex items-center justify-center gap-1.5 border-b-2 py-3 ${
                rightTab === 'jobs'
                  ? 'border-primary text-primary'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <ClipboardList className="h-4 w-4" />
              Việc ({activeJobs.length})
            </button>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-4">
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

            {rightTab === 'robots' ? (
              <>
                {/* Online robot selector */}
                <div className="space-y-1.5">
                  {onlineRobots.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                      Chưa có robot trực tuyến trên bản đồ này.
                    </p>
                  ) : (
                    onlineRobots.map((robot) => {
                      const active = robot.id === selectedRobotId
                      return (
                        <button
                          key={robot.id}
                          type="button"
                          onClick={() => setSelectedRobotId(robot.id)}
                          className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                            active
                              ? 'border-primary bg-primary/5'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div>
                            <div className="font-semibold text-slate-900">{robot.name}</div>
                            <div className="text-[11px] text-slate-500">
                              {getOperationalBadge(robot)}
                            </div>
                          </div>
                          {robot.session?.battery != null && (
                            <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                              <Battery className="h-3.5 w-3.5 text-slate-400" />
                              {Math.round(robot.session.battery)}%
                            </span>
                          )}
                        </button>
                      )
                    })
                  )}
                </div>

                {/* Selected Robot Controls + Task Dispatch */}
                {selectedRobot && (
                  <div className="space-y-4 border-t border-slate-100 pt-4">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowCamera((v) => !v)}
                        className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-medium ${
                          showCamera
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Camera className="h-3.5 w-3.5" />
                        Xem Camera
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowManualDrive((v) => !v)}
                        className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-medium ${
                          showManualDrive
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Gamepad2 className="h-3.5 w-3.5" />
                        Lái thủ công
                      </button>
                    </div>

                    {/* Localization status & manual pose placement */}
                    {selectedRobot.localizationState === 'LOCALIZING' ? (
                      <div className="flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2.5 text-xs text-sky-800">
                        <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                        <span>{LOCALIZATION_STATE_META.LOCALIZING.label}</span>
                      </div>
                    ) : selectedRobot.localizationState !== 'LOCALIZED' ? (
                      <div className="space-y-2 rounded-xl border border-orange-200 bg-orange-50 p-3 text-xs text-orange-800">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          <span>{LOCALIZATION_STATE_META.UNLOCALIZED.label}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPlacingInitialPose(true)}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-orange-600 py-2 font-medium text-white hover:bg-orange-700"
                        >
                          <Crosshair className="h-3.5 w-3.5" />
                          {UI_ACTION_LABELS.SET_INITIAL_POSE}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPlacingInitialPose((v) => !v)}
                        className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-medium ${
                          placingInitialPose
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Crosshair className="h-3.5 w-3.5" />
                        {placingInitialPose ? 'Đang chọn vị trí trên bản đồ...' : UI_ACTION_LABELS.SET_INITIAL_POSE}
                      </button>
                    )}

                    {/* Task Dispatcher */}
                    <div className="space-y-3.5 rounded-xl border border-slate-200 p-4">
                      <h3 className="text-xs font-semibold tracking-wide text-slate-900 uppercase">
                        Giao nhiệm vụ
                      </h3>
                      <select
                        value={selectedWorkflowId}
                        onChange={(e) => {
                          setSelectedWorkflowId(e.target.value)
                          setSelectedShelfIds([])
                          setSelectedEndpointIds([])
                        }}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-800"
                      >
                        {workflows.map((wf) => (
                          <option key={wf.id} value={wf.id}>
                            {wf.name}
                          </option>
                        ))}
                      </select>

                      {isInventoryWf && (
                        <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2 text-xs">
                          <p className="font-medium text-slate-700">Chọn kệ kiểm kê:</p>
                          {shelves.map((s) => {
                            const anchored = anchoredShelfIds.has(s.id)
                            return (
                              <label
                                key={s.id}
                                className={`flex items-center justify-between gap-2 ${
                                  anchored ? 'text-slate-700' : 'text-slate-400'
                                }`}
                              >
                                <span className="inline-flex items-center gap-1.5">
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
                                {!anchored && <span className="text-[10px]">Chưa gắn bản đồ</span>}
                              </label>
                            )
                          })}
                        </div>
                      )}

                      {(isPatrolWf || isFacilityGuidanceWf) && (
                        <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2 text-xs">
                          <p className="font-medium text-slate-700">Chọn điểm đến:</p>
                          {(snapshot?.endpoints ?? []).filter((ep) => ep.isActive).map((ep) => (
                            <label key={ep.id} className="flex items-center gap-1.5 text-slate-700">
                              <input
                                type={isPatrolWf ? 'checkbox' : 'radio'}
                                name="endpoint-pick"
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
                          ))}
                        </div>
                      )}

                      {isBookGuidanceWf && (
                        <DispatchBookPicker
                          mapId={selectedMapId}
                          selectedBookId={selectedBookId}
                          onSelectBook={setSelectedBookId}
                        />
                      )}

                      {isCustomWf && selectedWorkflow?.steps && selectedWorkflow.steps.length > 0 && (
                        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs leading-relaxed text-slate-600">
                          <span className="font-semibold text-slate-800">Các bước: </span>
                          {[...selectedWorkflow.steps]
                            .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0))
                            .map((s) => `${s.sequence}. ${s.name}`)
                            .join(' → ')}
                        </div>
                      )}

                      {isCustomWf && customOverridableSteps.length > 0 && (
                        <div className="space-y-2.5 rounded-lg border border-slate-200 p-3 text-[13px]">
                          <p className="font-semibold text-slate-800">
                            Cấu hình tham số từng bước
                          </p>
                          {customOverridableSteps.map((step) => {
                            const seq = step.sequence!
                            const stype = (step.type ?? '').toUpperCase()
                            const ov = customStepOverrides[seq] ?? {}
                            const isRuntimeMove = customRuntimeMoveSteps.some((m) => m.sequence === seq)
                            return (
                              <div key={step.id} className="space-y-2 rounded-lg border border-slate-200/80 bg-slate-50/70 p-3">
                                <span className="block text-[13px] font-medium text-slate-800">
                                  Bước {seq}: {step.name}
                                </span>
                                {stype === 'MOVE' && (
                                  <div className="grid grid-cols-1 gap-2">
                                    {isRuntimeMove && (
                                      <select
                                        value={ov.targetEndpointId ?? ''}
                                        onChange={(e) =>
                                          setCustomStepOverrides((prev) => ({
                                            ...prev,
                                            [seq]: { ...prev[seq], targetEndpointId: e.target.value },
                                          }))
                                        }
                                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] text-slate-800"
                                      >
                                        <option value="">-- Chọn điểm trên bản đồ --</option>
                                        {(snapshot?.endpoints ?? [])
                                          .filter((ep) => ep.isActive)
                                          .map((ep) => (
                                            <option key={ep.id} value={ep.id}>
                                              {ep.name}
                                            </option>
                                          ))}
                                      </select>
                                    )}
                                  </div>
                                )}
                                {stype === 'WAIT' && (
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.5"
                                    placeholder="Thời gian chờ (giây)"
                                    value={ov.durationSec ?? ''}
                                    onChange={(e) =>
                                      setCustomStepOverrides((prev) => ({
                                        ...prev,
                                        [seq]: { ...prev[seq], durationSec: e.target.value },
                                      }))
                                    }
                                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] text-slate-800"
                                  />
                                )}
                                {stype === 'NOTIFY' && (
                                  <div className="space-y-2">
                                    <select
                                      value={ov.channel ?? ''}
                                      onChange={(e) =>
                                        setCustomStepOverrides((prev) => ({
                                          ...prev,
                                          [seq]: { ...prev[seq], channel: e.target.value },
                                        }))
                                      }
                                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] text-slate-800"
                                    >
                                      <option value="">Kênh mặc định</option>
                                      <option value="SPEAKER_TTS">Loa TTS</option>
                                      <option value="LOG">Ghi log</option>
                                    </select>
                                    <input
                                      type="text"
                                      placeholder="Nội dung thông báo"
                                      value={ov.content ?? ''}
                                      onChange={(e) =>
                                        setCustomStepOverrides((prev) => ({
                                          ...prev,
                                          [seq]: { ...prev[seq], content: e.target.value },
                                        }))
                                      }
                                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] text-slate-800"
                                    />
                                  </div>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      )}

                      {canDispatchReason && (
                        <p className="text-xs text-amber-700">{canDispatchReason}</p>
                      )}

                      <button
                        type="button"
                        disabled={dispatchBusy || Boolean(canDispatchReason)}
                        onClick={handleDispatchJob}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-primary py-2.5 text-sm font-semibold text-white hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Play className="h-3.5 w-3.5" />
                        {dispatchBusy ? 'Đang khởi chạy...' : 'Bắt đầu nhiệm vụ'}
                      </button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-4">
                {jobs.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">
                    Chưa có nhiệm vụ nào trên bản đồ này.
                  </p>
                ) : (
                  <>
                    {/* Active / Pending / Cancelling Jobs */}
                    <div className="space-y-2">
                      <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                        Đang thực hiện ({activeJobs.length})
                      </p>
                      {activeJobs.length === 0 ? (
                        <p className="rounded-lg border border-dashed border-slate-200 px-3 py-2.5 text-xs text-slate-400">
                          Không có nhiệm vụ nào đang chạy.
                        </p>
                      ) : (
                        activeJobs.map((job) => {
                          const meta = getMetaLabel(JOB_STATUS_META, job.status)
                          return (
                            <button
                              key={job.id}
                              type="button"
                              onClick={() => setSelectedJobForModal(job)}
                              className="w-full rounded-xl border border-sky-200 bg-sky-50/40 p-3 text-left transition hover:border-primary/50 hover:bg-sky-50/70"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="text-xs font-semibold text-slate-900">{job.name}</span>
                                <span
                                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${meta.toneClass}`}
                                >
                                  {meta.label}
                                </span>
                              </div>
                              <p className="mt-1 text-[11px] text-slate-500">
                                {formatViDateTime(job.createdAt)}
                              </p>
                            </button>
                          )
                        })
                      )}
                    </div>

                    {/* Recent History */}
                    {historyJobs.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                          Lịch sử gần đây ({historyJobs.length})
                        </p>
                        {historyJobs.map((job) => {
                          const meta = getMetaLabel(JOB_STATUS_META, job.status)
                          return (
                            <button
                              key={job.id}
                              type="button"
                              onClick={() => setSelectedJobForModal(job)}
                              className="w-full rounded-xl border border-slate-200 p-3 text-left transition hover:border-primary/40 hover:bg-slate-50"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="text-xs font-semibold text-slate-900">{job.name}</span>
                                <span
                                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${meta.toneClass}`}
                                >
                                  {meta.label}
                                </span>
                              </div>
                              <p className="mt-1 text-[11px] text-slate-500">
                                {formatViDateTime(job.createdAt)}
                              </p>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Job Progress Pop-up */}
      <JobProgressModal
        job={selectedJobForModal}
        mapId={selectedMapId}
        onClose={() => setSelectedJobForModal(null)}
        onCancelled={loadMapSnapshot}
      />
    </div>
  )
}
