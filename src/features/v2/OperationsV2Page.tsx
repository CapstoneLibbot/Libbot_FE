import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  AlertOctagon,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Crosshair,
  LoaderCircle,
  Navigation,
  Play,
  Radio,
  RotateCcw,
  RotateCw,
  Square,
} from 'lucide-react'

import OperationsMap2D from '../maps/components/OperationsMap2D'
import {
  apiClient,
  cancelNavigationGoal,
  getLatestSavedRobotMap,
  getRobotRuntimes,
  getSavedMapEndpoints,
  getSavedRobotMapDetails,
  sendManualStop,
  sendManualVelocity,
  sendNavigationGoal,
  setInitialPose,
  startNavigationMode,
  type SavedMapEndpoint,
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
  startJob,
} from '../dispatch/api'
import type { DispatchWorkflow, JobExecution } from '../dispatch/types'

type RuntimeId = 'real' | 'sim'
type MapListItem = { id: string; name: string; version: number; status: string }

export default function OperationsV2Page() {
  const [runtimeId, setRuntimeId] = useState<RuntimeId>('real')
  const [runtime, setRuntime] = useState<RobotRuntime | null>(null)
  const [maps, setMaps] = useState<MapListItem[]>([])
  const [selectedMapId, setSelectedMapId] = useState('')
  const [mapMeta, setMapMeta] = useState<OccupancyMapMetadata | null>(null)
  const [endpoints, setEndpoints] = useState<SavedMapEndpoint[]>([])

  const [workflows, setWorkflows] = useState<DispatchWorkflow[]>([])
  const [workflowId, setWorkflowId] = useState('')
  const [selectedEndpointIds, setSelectedEndpointIds] = useState<string[]>([])
  const [jobId, setJobId] = useState('')
  const [execution, setExecution] = useState<JobExecution | null>(null)

  const [mapMode, setMapMode] = useState<'GOAL' | 'INITIAL_POSE'>('GOAL')
  const [draft, setDraft] = useState<Pose2D | null>(null)
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const telemetry = runtime?.telemetry ?? null
  const online = Boolean(runtime?.connected && !runtime.stale)
  const localized = telemetry?.localizationState === 'LOCALIZED'
  const navReady = Boolean(telemetry?.navigationReady)
  const activeMapId = telemetry?.activeMapId || selectedMapId

  const refreshRuntime = useCallback(async () => {
    try {
      const list = await getRobotRuntimes()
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

  useEffect(() => {
    void Promise.all([
      apiClient.get<MapListItem[]>('/maps').then((r) => r.data ?? []),
      getDispatchWorkflows().then((items) => items.filter((w) => w.isActive)),
    ])
      .then(([mapList, wfList]) => {
        setMaps(mapList)
        const active = mapList.find((m) => m.status.toUpperCase() === 'ACTIVE') ?? mapList[0]
        if (active) setSelectedMapId((cur) => cur || active.id)
        setWorkflows(wfList)
        if (wfList[0]) setWorkflowId((cur) => cur || wfList[0].id)
      })
      .catch((err) => setError(apiErrorMessage(err, 'Không tải được dữ liệu bản đồ/quy trình.')))
  }, [])

  useEffect(() => {
    if (!activeMapId) return
    let alive = true
    void Promise.all([
      getSavedRobotMapDetails(activeMapId)
        .then((d) => occupancyGridToMapMetadata(d.grid))
        .catch(() =>
          getLatestSavedRobotMap()
            .then((latest) => (latest ? getSavedRobotMapDetails(latest.id).then((d) => occupancyGridToMapMetadata(d.grid)) : null))
            .catch(() => null),
        ),
      getSavedMapEndpoints(activeMapId).catch(() => []),
    ]).then(([meta, eps]) => {
      if (!alive) return
      if (meta) setMapMeta(meta)
      setEndpoints(eps)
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

  const handleDispatch = () =>
    runAction('dispatch', async () => {
      if (!selectedWorkflow) return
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
      setNotice(`Đã chạy quy trình "${selectedWorkflow.name}".`)
    })

  return (
    <div className="flex h-full flex-col gap-3 bg-[#0c1419] p-3 text-[#dce8ec]">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#294852] bg-[#102129] px-4 py-2.5">
        <div className="flex items-center gap-3">
          <span className="text-sm font-bold tracking-wide text-[#23c2df]">VẬN HÀNH v2</span>
          <div className="flex rounded-lg bg-[#0c1419] p-0.5 text-xs">
            {(['real', 'sim'] as const).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setRuntimeId(id)}
                className={`rounded-md px-2.5 py-1 font-semibold ${
                  runtimeId === id ? 'bg-[#087f9a] text-white' : 'text-[#91a8b0]'
                }`}
              >
                {id.toUpperCase()}
              </button>
            ))}
          </div>
          <span
            className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
              online ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            {online ? 'Trực tuyến' : 'Ngoại tuyến'}
          </span>
          <span className="text-xs text-[#9fb1b8]">
            Pin: <strong className="text-white">{telemetry?.battery != null ? `${telemetry.battery.toFixed(0)}%` : '—'}</strong>
          </span>
          <span className="text-xs text-[#9fb1b8]">
            Định vị: <strong className={localized ? 'text-emerald-300' : 'text-amber-300'}>{telemetry?.localizationState ?? 'UNKNOWN'}</strong>
          </span>
        </div>

        <button
          type="button"
          onClick={() => void handleEStop()}
          disabled={!online || Boolean(busy)}
          className="flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50"
        >
          <AlertOctagon className="h-4 w-4" /> DỪNG KHẨN CẤP
        </button>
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

      <div className="grid min-h-0 flex-1 grid-cols-[1fr_340px] gap-3">
        <div className="relative flex min-h-0 flex-col rounded-xl border border-[#294852] bg-[#102129] p-2">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <select
                value={selectedMapId}
                onChange={(e) => setSelectedMapId(e.target.value)}
                className="rounded-md border border-[#294852] bg-[#0c1419] px-2 py-1 text-xs text-white"
              >
                {maps.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} (v{m.version}) {m.status.toUpperCase() === 'ACTIVE' ? '★' : ''}
                  </option>
                ))}
              </select>
              {!runtime?.navigationActive && runtimeId === 'real' && (
                <button
                  type="button"
                  onClick={() => void handleStartNav2()}
                  disabled={!online || !activeMapId || Boolean(busy)}
                  className="flex items-center gap-1 rounded-md bg-[#087f9a] px-2.5 py-1 font-semibold text-white hover:bg-[#0a96b6] disabled:opacity-50"
                >
                  {busy === 'nav2' ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Navigation className="h-3.5 w-3.5" />}
                  Khởi chạy Nav2
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMapMode('GOAL')
                  setDraft(null)
                }}
                className={`rounded-md px-2.5 py-1 font-medium ${mapMode === 'GOAL' ? 'bg-[#087f9a] text-white' : 'bg-[#14272f] text-[#9fb1b8]'}`}
              >
                Đi tới điểm
              </button>
              <button
                type="button"
                onClick={() => {
                  setMapMode('INITIAL_POSE')
                  setDraft(null)
                }}
                className={`rounded-md px-2.5 py-1 font-medium ${mapMode === 'INITIAL_POSE' ? 'bg-amber-600 text-white' : 'bg-[#14272f] text-[#9fb1b8]'}`}
              >
                <Crosshair className="mr-1 inline h-3.5 w-3.5" />
                Hiệu chỉnh vị trí
              </button>
              {draft && (
                <button
                  type="button"
                  onClick={() => void handleMapAction()}
                  disabled={!online || Boolean(busy)}
                  className="rounded-md bg-emerald-600 px-3 py-1 font-semibold text-white hover:bg-emerald-500"
                >
                  Xác nhận
                </button>
              )}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-hidden rounded-lg bg-[#0c1419]">
            {mapMeta ? (
              <OperationsMap2D
                map={mapMeta}
                robot={telemetry?.pose}
                draft={draft}
                path={telemetry?.plannedPath}
                onDraftChange={(pose) => {
                  if (online) setDraft(pose)
                }}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-[#8da3ab]">
                Chưa có dữ liệu bản đồ 2D occupancy cho bản đồ đang chọn.
              </div>
            )}
          </div>
        </div>

        <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto rounded-xl border border-[#294852] bg-[#102129] p-3">
          <section className="rounded-lg border border-[#1f3b45] bg-[#0c1419] p-3">
            <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#23c2df]">Lái tay Mecanum</h2>
            <div className="grid grid-cols-3 gap-1.5 text-xs">
              <button type="button" onClick={() => handleDrive(0, 0, 0.45)} className="flex items-center justify-center rounded bg-[#14272f] p-2 hover:bg-[#1c3742]" title="Xoay trái"><RotateCcw className="h-4 w-4" /></button>
              <button type="button" onClick={() => handleDrive(0.18, 0, 0)} className="flex items-center justify-center rounded bg-[#14272f] p-2 hover:bg-[#1c3742]" title="Tiến"><ArrowUp className="h-4 w-4" /></button>
              <button type="button" onClick={() => handleDrive(0, 0, -0.45)} className="flex items-center justify-center rounded bg-[#14272f] p-2 hover:bg-[#1c3742]" title="Xoay phải"><RotateCw className="h-4 w-4" /></button>
              <button type="button" onClick={() => handleDrive(0, 0.16, 0)} className="flex items-center justify-center rounded bg-[#14272f] p-2 hover:bg-[#1c3742]" title="Ngang trái"><ArrowLeft className="h-4 w-4" /></button>
              <button type="button" onClick={() => void sendManualStop(runtimeId)} className="flex items-center justify-center rounded bg-rose-700 p-2 text-white hover:bg-rose-600" title="Dừng"><Square className="h-4 w-4" /></button>
              <button type="button" onClick={() => handleDrive(0, -0.16, 0)} className="flex items-center justify-center rounded bg-[#14272f] p-2 hover:bg-[#1c3742]" title="Ngang phải"><ArrowRight className="h-4 w-4" /></button>
              <div />
              <button type="button" onClick={() => handleDrive(-0.18, 0, 0)} className="flex items-center justify-center rounded bg-[#14272f] p-2 hover:bg-[#1c3742]" title="Lùi"><ArrowDown className="h-4 w-4" /></button>
              <div />
            </div>
          </section>

          <section className="flex flex-1 flex-col gap-2.5 rounded-lg border border-[#1f3b45] bg-[#0c1419] p-3">
            <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#23c2df]">
              <Activity className="h-3.5 w-3.5" /> Giao việc 1 nút bấm
            </h2>
            <select
              value={workflowId}
              onChange={(e) => {
                setWorkflowId(e.target.value)
                setSelectedEndpointIds([])
              }}
              className="rounded-md border border-[#294852] bg-[#102129] px-2.5 py-2 text-xs text-white"
            >
              {workflows.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>

            {needsEndpoints && (
              <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border border-[#1f3b45] p-2 text-xs">
                <div className="font-medium text-[#9fb1b8]">Chọn điểm tuần tra:</div>
                {endpoints.map((ep) => {
                  const checked = selectedEndpointIds.includes(ep.id)
                  return (
                    <label key={ep.id} className="flex cursor-pointer items-center gap-2 py-0.5">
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
                {!endpoints.length && <span className="text-[#6d858f]">Bản đồ chưa có điểm nào.</span>}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleDispatch()}
              disabled={!online || !localized || !navReady || !selectedWorkflow || Boolean(busy)}
              className="flex items-center justify-center gap-2 rounded-lg bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {busy === 'dispatch' ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              Chạy ngay trên {runtimeId.toUpperCase()}
            </button>

            {(!online || !localized || !navReady) && (
              <p className="text-[11px] text-amber-300">
                Cần robot Trực tuyến, Nav2 sẵn sàng và Định vị LOCALIZED.
              </p>
            )}

            {execution && (
              <div className="mt-2 space-y-1 rounded-md border border-[#1f3b45] bg-[#102129] p-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#8da3ab]">Trạng thái:</span>
                  <strong className="text-white">{execution.status}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8da3ab]">Bước:</span>
                  <span className="truncate">{execution.currentStepName ?? execution.currentStep ?? '—'}</span>
                </div>
                {!['COMPLETED', 'FAILED', 'CANCELLED'].includes(execution.status.toUpperCase()) && (
                  <button
                    type="button"
                    onClick={() => void cancelJob(jobId)}
                    className="mt-1.5 w-full rounded bg-rose-700 py-1 text-[11px] font-semibold text-white hover:bg-rose-600"
                  >
                    Hủy nhiệm vụ
                  </button>
                )}
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  )
}
