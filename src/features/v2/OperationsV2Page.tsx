import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  AlertOctagon,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Crosshair,
  ListChecks,
  LoaderCircle,
  Navigation,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Square,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'

import OperationsMap2D from '../maps/components/OperationsMap2D'
import {
  cancelNavigationGoal,
  getRobotRuntimes,
  getSavedMapEndpoints,
  getSavedMapZones,
  getSavedMaps,
  getSavedRobotMapDetails,
  sendManualStop,
  sendManualVelocity,
  sendNavigationGoal,
  setInitialPose,
  startNavigationMode,
  type SavedMapEndpoint,
  type SavedMapZone,
} from '../maps/api/runtimeApi'
import { signalRClient } from '../maps/services/signalRClient'
import type { OccupancyMapMetadata, Pose2D, RobotRuntime } from '../maps/types/runtime'
import { occupancyGridToMapMetadata } from '../maps/utils/occupancyGrid'
import {
  apiErrorMessage,
  cancelJob,
  createJob,
  getDispatchWorkflows,
  getJobExecution,
  getJobs,
  startJob,
  type JobListItem,
} from '../dispatch/api'
import type { DispatchWorkflow, JobExecution } from '../dispatch/types'

type RuntimeId = 'real' | 'sim'
type MapListItem = { id: string; name: string; version: string | number; status?: string }

export default function OperationsV2Page() {
  const [runtimeId, setRuntimeId] = useState<RuntimeId>('real')
  const [availableRuntimeIds, setAvailableRuntimeIds] = useState<RuntimeId[]>(['real'])
  const [runtime, setRuntime] = useState<RobotRuntime | null>(null)
  const [maps, setMaps] = useState<MapListItem[]>([])
  const [selectedMapId, setSelectedMapId] = useState('')
  const [mapMeta, setMapMeta] = useState<OccupancyMapMetadata | null>(null)
  const [endpoints, setEndpoints] = useState<SavedMapEndpoint[]>([])
  const [zones, setZones] = useState<SavedMapZone[]>([])

  const [workflows, setWorkflows] = useState<DispatchWorkflow[]>([])
  const [workflowId, setWorkflowId] = useState('')
  const [jobs, setJobs] = useState<JobListItem[]>([])
  const [selectedJobId, setSelectedJobId] = useState('')
  const [dispatchTab, setDispatchTab] = useState<'JOBS' | 'QUICK'>('JOBS')
  const [showManualControls, setShowManualControls] = useState(false)
  const [selectedEndpointIds, setSelectedEndpointIds] = useState<string[]>([])
  const [jobId, setJobId] = useState('')
  const [execution, setExecution] = useState<JobExecution | null>(null)

  const [mapMode, setMapMode] = useState<'GOAL' | 'INITIAL_POSE'>('GOAL')
  const [draft, setDraft] = useState<Pose2D | null>(null)
  const [showEndpoints, setShowEndpoints] = useState(true)
  const [showZones, setShowZones] = useState(true)
  const [showAllLabels, setShowAllLabels] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const telemetry = runtime?.telemetry ?? null
  const online = Boolean(runtime?.connected && !runtime.stale)
  const localized = telemetry?.localizationState === 'LOCALIZED'
  const navReady = Boolean(telemetry?.navigationReady)
  const activeMapId =
    selectedMapId ||
    (telemetry?.activeMapId && maps.some((m) => m.id === telemetry.activeMapId) ? telemetry.activeMapId : '') ||
    ''

  const refreshRuntime = useCallback(async () => {
    try {
      const list = await getRobotRuntimes()
      const ids = list.map((r) => r.id.toLowerCase()).filter((id): id is RuntimeId => id === 'real' || id === 'sim')
      if (ids.length > 0) setAvailableRuntimeIds(ids)
      setRuntime(list.find((r) => r.id.toLowerCase() === runtimeId) ?? null)
    } catch {
      /* ignore transient poll failure */
    }
  }, [runtimeId])

  useEffect(() => {
    void refreshRuntime()
    const timer = window.setInterval(() => void refreshRuntime(), 3000)
    return () => window.clearInterval(timer)
  }, [refreshRuntime])

  useEffect(() => {
    void signalRClient.start().then(() => signalRClient.subscribeRuntime(runtimeId)).catch(() => {})
    const offTel = signalRClient.subscribe<{ runtimeId?: string; telemetry?: RobotRuntime['telemetry'] }>(
      'RobotTelemetryUpdated',
      (evt) => {
        if ((evt.runtimeId ?? '').toLowerCase() === runtimeId && evt.telemetry) {
          setRuntime((cur) => (cur ? { ...cur, connected: true, stale: false, telemetry: evt.telemetry! } : cur))
        }
      },
    )
    return () => {
      offTel()
    }
  }, [runtimeId])

  const refreshJobs = useCallback(async () => {
    try {
      const res = await getJobs(1, 30)
      setJobs(res.items)
      setSelectedJobId((cur) => {
        if (cur && res.items.some((j) => j.id === cur)) return cur
        const runnable = res.items.find((j) => ['QUEUED', 'PENDING', 'FAILED', 'CANCELLED'].includes(j.status.toUpperCase()))
        return runnable?.id ?? res.items[0]?.id ?? ''
      })
    } catch {
      /* ignore transient job list error */
    }
  }, [])

  useEffect(() => {
    void Promise.all([
      getSavedMaps(),
      getDispatchWorkflows().then((items) => items.filter((w) => w.isActive)),
      refreshJobs(),
    ])
      .then(([mapList, wfList]) => {
        setMaps(mapList)
        const active = mapList.find((m) => (m.status ?? '').toUpperCase() === 'ACTIVE') ?? mapList[0]
        if (active) setSelectedMapId((cur) => cur || active.id)
        setWorkflows(wfList)
        if (wfList[0]) setWorkflowId((cur) => cur || wfList[0].id)
      })
      .catch((err) => setError(apiErrorMessage(err, 'Không tải được dữ liệu bản đồ/quy trình.')))
  }, [refreshJobs])

  useEffect(() => {
    if (!activeMapId) return
    let alive = true
    void Promise.all([
      getSavedRobotMapDetails(activeMapId)
        .then((d) => occupancyGridToMapMetadata(d.grid))
        .catch(() => null),
      getSavedMapEndpoints(activeMapId).catch(() => []),
      getSavedMapZones(activeMapId).catch(() => []),
    ]).then(([meta, eps, zs]) => {
      if (!alive) return
      setMapMeta(meta)
      setEndpoints(eps)
      setZones(zs)
    })
    return () => {
      alive = false
    }
  }, [activeMapId])

  useEffect(() => {
    if (!jobId) return
    const poll = window.setInterval(() => {
      void getJobExecution(jobId).then(setExecution).catch(() => {})
    }, 1500)
    return () => window.clearInterval(poll)
  }, [jobId])

  const selectedWorkflow = useMemo(
    () => workflows.find((w) => w.id === workflowId) ?? null,
    [workflows, workflowId],
  )
  const needsEndpoints = Boolean(
    selectedWorkflow && /patrol|tuần tra/i.test(`${selectedWorkflow.type} ${selectedWorkflow.code ?? ''} ${selectedWorkflow.name}`),
  )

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

  const handleEStop = () =>
    runAction('estop', async () => {
      await sendManualStop(runtimeId)
      if (telemetry?.activeGoalId) {
        await cancelNavigationGoal(runtimeId, telemetry.activeGoalId).catch(() => {})
      }
      setNotice('Đã gửi lệnh DỪNG KHẨN CẤP.')
    })

  const handleStartNav2 = () =>
    runAction('nav2', async () => {
      if (!activeMapId) throw new Error('Chưa chọn bản đồ.')
      await startNavigationMode(activeMapId)
      await refreshRuntime()
      setNotice('Đã bật Nav2. Robot đang tự động định vị.')
    })

  const handleMapAction = () =>
    runAction('map-cmd', async () => {
      if (!draft) return
      if (mapMode === 'INITIAL_POSE') {
        await setInitialPose(runtimeId, draft)
        setNotice('Đã hiệu chỉnh vị trí ban đầu.')
      } else {
        await sendNavigationGoal(runtimeId, draft)
        setNotice('Robot đang di chuyển tới điểm đã chọn.')
      }
      setDraft(null)
    })

  const handleDrive = (vx: number, vy: number, wz: number) => {
    void sendManualVelocity(runtimeId, { linearX: vx, linearY: vy, angularZ: wz }).catch((err) =>
      setError(apiErrorMessage(err, 'Không gửi được lệnh lái tay.')),
    )
  }

  const ensureRobotReadyForJob = async () => {
    const list = await getRobotRuntimes()
    const current = list.find((r) => r.id.toLowerCase() === runtimeId)
    if (!current?.connected || current.stale) {
      throw new Error('Robot đang ngoại tuyến hoặc mất tín hiệu.')
    }
    const needMapSync = Boolean(
      activeMapId && (current.telemetry?.activeMapId ?? '').toLowerCase() !== activeMapId.toLowerCase(),
    )
    if (!current.telemetry?.navigationReady || needMapSync) {
      if (!activeMapId) throw new Error('Chưa có bản đồ ACTIVE để khởi chạy Nav2.')
      setNotice('Đang tự động bật Nav2 và đồng bộ vị trí robot...')
      await startNavigationMode(activeMapId)
      for (let i = 0; i < 12; i += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 1000))
        const nextList = await getRobotRuntimes()
        const next = nextList.find((r) => r.id.toLowerCase() === runtimeId)
        if (next) setRuntime(next)
        if (
          next?.telemetry?.navigationReady &&
          next.telemetry.localizationState === 'LOCALIZED' &&
          (!activeMapId || (next.telemetry.activeMapId ?? '').toLowerCase() === activeMapId.toLowerCase())
        ) {
          return
        }
      }
      throw new Error('Robot đang hoàn tất định vị Nav2. Vui lòng đợi vài giây rồi bấm Chạy lại.')
    }
  }

  const handleRunSelectedJob = () =>
    runAction('run-job', async () => {
      const target = jobs.find((j) => j.id === selectedJobId)
      if (!target) return
      await ensureRobotReadyForJob()
      await startJob(target.id, runtimeId)
      setJobId(target.id)
      await refreshJobs()
      setNotice(`Đang chạy nhiệm vụ "${target.workflowName ?? target.name ?? target.id}".`)
    })

  const handleDispatch = () =>
    runAction('dispatch', async () => {
      if (!selectedWorkflow) return
      await ensureRobotReadyForJob()
      const initialContext: Record<string, unknown> = {}
      if (activeMapId) initialContext.map_id = activeMapId
      if (needsEndpoints && selectedEndpointIds.length > 0) {
        initialContext.target_endpoints = selectedEndpointIds
        initialContext.scope_type = 'ENDPOINTS'
      }
      const created = await createJob({
        workflowId: selectedWorkflow.id,
        runtimeId,
        name: `${selectedWorkflow.name} (v2)`,
        priority: 'HIGH',
        initialContext,
      })
      await startJob(created.id, runtimeId)
      setJobId(created.id)
      await refreshJobs()
      setNotice(`Đã chạy quy trình "${selectedWorkflow.name}".`)
    })

  return (
    <div className="flex h-full flex-col gap-3 bg-background p-4 text-foreground">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-2.5 shadow-xs">
        <div className="flex items-center gap-3">
          <span className="text-base font-bold tracking-tight text-foreground">Vận hành v2</span>
          {availableRuntimeIds.length > 1 ? (
            <div className="flex rounded-md border border-border bg-muted p-0.5 text-xs">
              {availableRuntimeIds.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRuntimeId(id)}
                  className={`rounded px-2.5 py-1 font-semibold transition ${
                    runtimeId === id ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {id.toUpperCase()}
                </button>
              ))}
            </div>
          ) : (
            <span className="rounded border border-primary/20 bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary">
              REAL
            </span>
          )}
          <span
            className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
              online ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            {online ? 'Trực tuyến' : 'Ngoại tuyến'}
          </span>
          <span className="text-xs text-muted-foreground">
            Pin: <strong className="text-foreground">{telemetry?.battery != null ? `${telemetry.battery.toFixed(0)}%` : '—'}</strong>
          </span>
          <span className="text-xs text-muted-foreground">
            Định vị: <strong className={localized ? 'text-emerald-700' : 'text-amber-700'}>{telemetry?.localizationState ?? 'UNKNOWN'}</strong>
          </span>
        </div>

        <button
          type="button"
          onClick={() => void handleEStop()}
          disabled={!online || Boolean(busy)}
          className="flex items-center gap-2 rounded-md bg-destructive px-4 py-2 text-xs font-bold text-destructive-foreground shadow-xs hover:opacity-90 disabled:opacity-50"
        >
          <AlertOctagon className="h-4 w-4" /> DỪNG KHẨN CẤP
        </button>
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

      <div className="grid min-h-0 flex-1 grid-cols-[1fr_340px] gap-3">
        <div className="relative flex min-h-0 flex-col rounded-lg border border-border bg-card p-3 shadow-xs">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <select
                value={selectedMapId}
                onChange={(e) => setSelectedMapId(e.target.value)}
                className="rounded-md border border-input bg-card px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-primary"
              >
                {maps.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} (v{m.version}) {(m.status ?? '').toUpperCase() === 'ACTIVE' ? '★' : ''}
                  </option>
                ))}
              </select>
              {runtimeId === 'real' && (!runtime?.navigationActive || telemetry?.activeMapId !== selectedMapId) && (
                <button
                  type="button"
                  onClick={() => void handleStartNav2()}
                  disabled={!online || !activeMapId || Boolean(busy)}
                  className="flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {busy === 'nav2' ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Navigation className="h-3.5 w-3.5" />}
                  {runtime?.navigationActive ? 'Đồng bộ robot sang map này' : 'Khởi chạy Nav2'}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setShowEndpoints((v) => !v)}
                className={`rounded-md px-2 py-1 font-medium ${showEndpoints ? 'border border-primary/40 bg-primary/10 text-primary' : 'border border-border bg-secondary text-muted-foreground'}`}
              >
                Điểm ({endpoints.length})
              </button>
              <button
                type="button"
                onClick={() => setShowZones((v) => !v)}
                className={`rounded-md px-2 py-1 font-medium ${showZones ? 'border border-amber-400 bg-amber-50 text-amber-700' : 'border border-border bg-secondary text-muted-foreground'}`}
              >
                Vùng ({zones.length})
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
              <span className="mx-0.5 h-4 w-px bg-border" />
              <button
                type="button"
                onClick={() => {
                  setMapMode('GOAL')
                  setDraft(null)
                }}
                className={`rounded-md px-2.5 py-1.5 font-medium transition ${mapMode === 'GOAL' ? 'bg-primary text-primary-foreground' : 'border border-border bg-secondary text-secondary-foreground hover:bg-muted'}`}
              >
                Đi tới điểm
              </button>
              <button
                type="button"
                onClick={() => {
                  setMapMode('INITIAL_POSE')
                  setDraft(null)
                }}
                className={`rounded-md px-2.5 py-1.5 font-medium transition ${mapMode === 'INITIAL_POSE' ? 'bg-amber-600 text-white' : 'border border-border bg-secondary text-secondary-foreground hover:bg-muted'}`}
              >
                <Crosshair className="mr-1 inline h-3.5 w-3.5" />
                Hiệu chỉnh vị trí
              </button>
              {draft && (
                <button
                  type="button"
                  onClick={() => void handleMapAction()}
                  disabled={!online || Boolean(busy)}
                  className="rounded-md bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
                >
                  Xác nhận
                </button>
              )}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-hidden rounded-md border border-border bg-muted">
            {mapMeta ? (
              <OperationsMap2D
                map={mapMeta}
                robot={telemetry?.pose}
                draft={draft}
                path={telemetry?.plannedPath}
                endpoints={endpoints}
                zones={zones}
                showEndpoints={showEndpoints}
                showZones={showZones}
                showAllLabels={showAllLabels}
                zoom={zoom}
                onDraftChange={(pose) => {
                  if (online) setDraft(pose)
                }}
                onEndpointClick={(ep) => {
                  if (online && mapMode === 'GOAL') {
                    setDraft({ x: ep.positionX, y: ep.positionY, yaw: ep.theta })
                    setNotice(`Đã chọn điểm đích "${ep.name}" — bấm Xác nhận để robot di chuyển.`)
                  }
                }}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                Chưa có dữ liệu bản đồ 2D occupancy cho bản đồ đang chọn.
              </div>
            )}
          </div>
        </div>

        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto rounded-lg border border-border bg-card p-3 shadow-xs">
          <section className="flex flex-1 flex-col gap-2.5 rounded-md border border-border bg-secondary p-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
                <Activity className="h-3.5 w-3.5" /> Chạy nhiệm vụ
              </h2>
              <button
                type="button"
                onClick={() => void refreshJobs()}
                className="rounded border border-border bg-card p-1 text-muted-foreground hover:text-foreground"
                title="Tải lại danh sách nhiệm vụ"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 rounded-md border border-border bg-card p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setDispatchTab('JOBS')}
                className={`flex items-center justify-center gap-1 rounded py-1.5 font-semibold transition ${
                  dispatchTab === 'JOBS' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <ListChecks className="h-3.5 w-3.5" /> Đã tạo ({jobs.length})
              </button>
              <button
                type="button"
                onClick={() => setDispatchTab('QUICK')}
                className={`flex items-center justify-center gap-1 rounded py-1.5 font-semibold transition ${
                  dispatchTab === 'QUICK' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Play className="h-3.5 w-3.5" /> Chạy nhanh
              </button>
            </div>

            {dispatchTab === 'JOBS' ? (
              <div className="flex flex-1 flex-col gap-2">
                <div className="max-h-60 space-y-1.5 overflow-y-auto rounded-md border border-border bg-card p-2 text-xs">
                  {jobs.map((job) => {
                    const selected = job.id === selectedJobId
                    const st = job.status.toUpperCase()
                    const badgeClass =
                      st === 'COMPLETED'
                        ? 'bg-emerald-50 text-emerald-700'
                        : st === 'RUNNING'
                          ? 'bg-blue-50 text-blue-700'
                          : st === 'FAILED' || st === 'CANCELLED'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-amber-50 text-amber-700'
                    return (
                      <button
                        key={job.id}
                        type="button"
                        onClick={() => {
                          setSelectedJobId(job.id)
                          if (st === 'RUNNING') setJobId(job.id)
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded border px-2.5 py-2 text-left transition ${
                          selected ? 'border-primary bg-primary/10' : 'border-border bg-card hover:bg-muted'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold text-foreground">{job.workflowName ?? job.name ?? 'Nhiệm vụ'}</div>
                          <div className="text-[10px] text-muted-foreground">
                            {(() => {
                              const raw = job.createdAt ?? job.createdAtUtc
                              if (!raw) return '—'
                              const d = new Date(raw)
                              return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('vi-VN')
                            })()}
                          </div>
                        </div>
                        <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${badgeClass}`}>
                          {job.status}
                        </span>
                      </button>
                    )
                  })}
                  {!jobs.length && (
                    <p className="py-4 text-center text-muted-foreground">
                      Chưa có nhiệm vụ nào. Tạo ở mục Nhiệm vụ hoặc dùng tab Chạy nhanh.
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void handleRunSelectedJob()}
                  disabled={!online || !selectedJobId || Boolean(busy)}
                  className="flex items-center justify-center gap-2 rounded-md bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {busy === 'run-job' ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                  {busy === 'run-job' ? 'Đang chuẩn bị & chạy...' : 'Chạy nhiệm vụ đã chọn'}
                </button>
              </div>
            ) : (
              <div className="flex flex-1 flex-col gap-2">
                <select
                  value={workflowId}
                  onChange={(e) => {
                    setWorkflowId(e.target.value)
                    setSelectedEndpointIds([])
                  }}
                  className="rounded-md border border-input bg-card px-2.5 py-2 text-xs text-foreground outline-none focus:border-primary"
                >
                  {workflows.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>

                {needsEndpoints && (
                  <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border border-border bg-card p-2 text-xs">
                    <div className="font-medium text-muted-foreground">Chọn điểm tuần tra:</div>
                    {endpoints.map((ep) => {
                      const checked = selectedEndpointIds.includes(ep.id)
                      return (
                        <label key={ep.id} className="flex cursor-pointer items-center gap-2 py-0.5 text-foreground">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedEndpointIds((cur) =>
                                e.target.checked ? [...cur, ep.id] : cur.filter((x) => x !== ep.id),
                              )
                            }
                          />
                          <span>{ep.name} ({ep.endpointType})</span>
                        </label>
                      )
                    })}
                    {!endpoints.length && <span className="text-muted-foreground">Bản đồ chưa có điểm nào.</span>}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => void handleDispatch()}
                  disabled={!online || !selectedWorkflow || Boolean(busy)}
                  className="flex items-center justify-center gap-2 rounded-md bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {busy === 'dispatch' ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                  {busy === 'dispatch' ? 'Đang chuẩn bị & chạy...' : 'Tạo & Chạy ngay'}
                </button>
              </div>
            )}

            {!online && (
              <p className="text-[11px] text-rose-700">
                Robot đang ngoại tuyến. Kiểm tra kết nối robot để bắt đầu chạy.
              </p>
            )}
            {online && (!navReady || !localized) && (
              <p className="text-[11px] text-muted-foreground">
                Khi bấm Chạy, hệ thống sẽ tự động bật Nav2 & đồng bộ định vị nếu robot chưa sẵn sàng.
              </p>
            )}

            {execution && (
              <div className="mt-1 space-y-1 rounded-md border border-border bg-card p-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Trạng thái:</span>
                  <strong className="text-foreground">{execution.status}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Bước:</span>
                  <span className="truncate text-foreground">{execution.currentStepName ?? execution.currentStep ?? '—'}</span>
                </div>
                {!['COMPLETED', 'FAILED', 'CANCELLED'].includes(execution.status.toUpperCase()) && (
                  <button
                    type="button"
                    onClick={() => void cancelJob(jobId).then(() => refreshJobs())}
                    className="mt-1.5 w-full rounded bg-destructive py-1 text-[11px] font-semibold text-destructive-foreground hover:opacity-90"
                  >
                    Hủy nhiệm vụ
                  </button>
                )}
              </div>
            )}
          </section>

          <section className="rounded-md border border-border bg-secondary">
            <button
              type="button"
              onClick={() => setShowManualControls((v) => !v)}
              className="flex w-full items-center justify-between px-3 py-2 text-xs font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              <span>Điều khiển thủ công (Mecanum)</span>
              {showManualControls ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {showManualControls && (
              <div className="grid grid-cols-3 gap-1.5 border-t border-border p-3 text-xs text-foreground">
                <button type="button" onClick={() => handleDrive(0, 0, 0.45)} className="flex items-center justify-center rounded border border-border bg-card p-2 hover:bg-muted" title="Xoay trái"><RotateCcw className="h-4 w-4" /></button>
                <button type="button" onClick={() => handleDrive(0.18, 0, 0)} className="flex items-center justify-center rounded border border-border bg-card p-2 hover:bg-muted" title="Tiến"><ArrowUp className="h-4 w-4" /></button>
                <button type="button" onClick={() => handleDrive(0, 0, -0.45)} className="flex items-center justify-center rounded border border-border bg-card p-2 hover:bg-muted" title="Xoay phải"><RotateCw className="h-4 w-4" /></button>
                <button type="button" onClick={() => handleDrive(0, 0.16, 0)} className="flex items-center justify-center rounded border border-border bg-card p-2 hover:bg-muted" title="Ngang trái"><ArrowLeft className="h-4 w-4" /></button>
                <button type="button" onClick={() => void sendManualStop(runtimeId)} className="flex items-center justify-center rounded bg-destructive p-2 text-destructive-foreground hover:opacity-90" title="Dừng"><Square className="h-4 w-4" /></button>
                <button type="button" onClick={() => handleDrive(0, -0.16, 0)} className="flex items-center justify-center rounded border border-border bg-card p-2 hover:bg-muted" title="Ngang phải"><ArrowRight className="h-4 w-4" /></button>
                <div />
                <button type="button" onClick={() => handleDrive(-0.18, 0, 0)} className="flex items-center justify-center rounded border border-border bg-card p-2 hover:bg-muted" title="Lùi"><ArrowDown className="h-4 w-4" /></button>
                <div />
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
