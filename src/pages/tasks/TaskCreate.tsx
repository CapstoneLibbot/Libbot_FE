import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  ArrowLeft,
  BatteryCharging,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react'
import { useNavigate } from 'react-router'
import { apiErrorMessage, createJob, getDispatchWorkflows, startJob } from '@/features/dispatch/api'
import type { DispatchRuntimeId, DispatchWorkflow } from '@/features/dispatch/types'
import { getRobotRuntimes, getSavedMaps } from '@/features/maps/api/runtimeApi'
import type { RobotRuntime, SavedMap } from '@/features/maps/types/runtime'
import { extractStudioNodes } from '@/features/workflows/workflowGraphModel'
import { WorkflowStateGraph } from '@/features/workflows/WorkflowStateGraph'
import type { WorkflowRecord } from '@/lib/workflowApi'
import { WORKFLOW_TYPE_LABELS, type WorkflowType } from '@/types/workflow'
import BookshelfInventoryJobCreate from './BookshelfInventoryJobCreate'
import LibraryPatrolJobCreate from './LibraryPatrolJobCreate'

type LauncherMode = 'general' | 'inventory' | 'patrol'

const inputClassName =
  'h-10 w-full rounded-md border border-[#d7d9e2] bg-white px-3 text-sm text-[#17181c] outline-none transition placeholder:text-[#89909d] focus:border-primary focus:ring-2 focus:ring-primary/15'
const selectClassName =
  'h-10 w-full rounded-md border border-[#d7d9e2] bg-white px-3 text-sm text-[#17181c] outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15'

function toStudioWorkflowRecord(wf: DispatchWorkflow): WorkflowRecord {
  return {
    id: wf.id,
    name: wf.name,
    description: wf.description ?? null,
    type: wf.type,
    isActive: wf.isActive,
    tasks: (wf.tasks ?? []).map((t) => ({
      id: t.id,
      sequence: t.sequence,
      name: t.name,
      description: t.description ?? null,
      steps: (t.steps ?? []).map((s) => ({
        id: s.id,
        sequence: s.sequence,
        type: s.type,
        name: s.name,
        description: null,
        configuration: s.configuration ?? null,
      })),
    })),
  }
}

function TaskCreate() {
  const navigate = useNavigate()
  const [mode, setMode] = useState<LauncherMode>('general')

  const [workflows, setWorkflows] = useState<DispatchWorkflow[]>([])
  const [runtimes, setRuntimes] = useState<RobotRuntime[]>([])
  const [maps, setMaps] = useState<SavedMap[]>([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState<'create' | 'run' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [workflowId, setWorkflowId] = useState('')
  const [runtimeId, setRuntimeId] = useState<DispatchRuntimeId>('real')
  const [selectedMapId, setSelectedMapId] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState<'Low' | 'Normal' | 'High'>('Normal')
  const [selectedNodeKey, setSelectedNodeKey] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [wfList, rtList, mapList] = await Promise.all([
        getDispatchWorkflows(),
        getRobotRuntimes().catch(() => [] as RobotRuntime[]),
        getSavedMaps().catch(() => [] as SavedMap[]),
      ])
      const activeWorkflows = Array.isArray(wfList) ? wfList.filter((w) => w.isActive) : []
      setWorkflows(activeWorkflows)
      setRuntimes(Array.isArray(rtList) ? rtList : [])
      setMaps(Array.isArray(mapList) ? mapList : [])

      setWorkflowId((prev) => {
        if (prev && activeWorkflows.some((w) => w.id === prev)) return prev
        const preferred =
          activeWorkflows.find((w) => w.type.toUpperCase() === 'GENERAL') ?? activeWorkflows[0]
        if (preferred) {
          setName(preferred.name)
          setDescription(preferred.description ?? '')
          return preferred.id
        }
        return ''
      })
    } catch (cause) {
      setError(apiErrorMessage(cause, 'Không thể tải danh sách quy trình và trạng thái robot.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const selectedWorkflow = useMemo(
    () => workflows.find((w) => w.id === workflowId) ?? null,
    [workflows, workflowId],
  )

  const selectedRuntime = useMemo(
    () => runtimes.find((r) => r.id.toLowerCase() === runtimeId) ?? null,
    [runtimes, runtimeId],
  )

  const activeMapId = selectedRuntime?.telemetry?.activeMapId ?? ''
  const effectiveMapId = selectedMapId || activeMapId || maps[0]?.id || ''

  const studio = useMemo(() => {
    if (!selectedWorkflow) return { nodes: [], edges: [] }
    return extractStudioNodes(toStudioWorkflowRecord(selectedWorkflow))
  }, [selectedWorkflow])

  const selectedNode = useMemo(
    () => studio.nodes.find((n) => n.key === selectedNodeKey) ?? studio.nodes[0] ?? null,
    [studio.nodes, selectedNodeKey],
  )

  const handleSelectWorkflow = (nextId: string) => {
    setWorkflowId(nextId)
    setSelectedNodeKey(null)
    setError(null)
    const wf = workflows.find((w) => w.id === nextId)
    if (wf) {
      setName(wf.name)
      setDescription(wf.description ?? '')
    }
  }

  const submitJob = async (runImmediately: boolean) => {
    if (!selectedWorkflow) {
      setError('Vui lòng chọn một quy trình đang hoạt động.')
      return
    }
    if (!name.trim()) {
      setError('Vui lòng nhập tên nhiệm vụ.')
      return
    }

    setSubmitting(runImmediately ? 'run' : 'create')
    setError(null)
    try {
      const initialContext: Record<string, unknown> = {
        runtime_id: runtimeId,
        workflow_type: selectedWorkflow.type,
      }
      if (effectiveMapId) {
        initialContext.map_id = effectiveMapId
      }

      const created = await createJob({
        workflowId: selectedWorkflow.id,
        priority,
        runtimeId,
        name: name.trim(),
        description: description.trim() || selectedWorkflow.description || '',
        initialContext,
      })

      if (runImmediately) {
        await startJob(created.id, runtimeId)
      }

      navigate(`/tasks/${created.id}`)
    } catch (cause) {
      setError(
        apiErrorMessage(
          cause,
          runImmediately
            ? 'Không thể khởi chạy nhiệm vụ trên robot.'
            : 'Không thể tạo nhiệm vụ.',
        ),
      )
    } finally {
      setSubmitting(null)
    }
  }

  if (mode === 'inventory') {
    return <BookshelfInventoryJobCreate onBack={() => setMode('general')} />
  }
  if (mode === 'patrol') {
    return <LibraryPatrolJobCreate onBack={() => setMode('general')} />
  }

  const isRobotReady =
    Boolean(selectedRuntime?.connected && !selectedRuntime?.stale) &&
    selectedRuntime?.telemetry?.localizationState?.toUpperCase() === 'LOCALIZED' &&
    Boolean(selectedRuntime?.telemetry?.navigationReady)

  return (
    <div className="min-h-full bg-[#f9f7fd] p-5 sm:p-8">
      <div className="w-full space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/tasks')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#596174] transition hover:text-primary"
            >
              <ArrowLeft className="h-4 w-4" />
              Quay lại Nhiệm vụ
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMode('inventory')}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#d7d9e2] bg-white px-3 text-xs font-semibold text-[#3f4654] transition hover:border-primary hover:text-primary"
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              Tạo Job Kiểm kê
            </button>
            <button
              type="button"
              onClick={() => setMode('patrol')}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#d7d9e2] bg-white px-3 text-xs font-semibold text-[#3f4654] transition hover:border-primary hover:text-primary"
            >
              <Compass className="h-3.5 w-3.5" />
              Tạo Job Tuần tra
            </button>
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#d7d9e2] bg-white px-3 text-xs font-medium text-[#596174] transition hover:bg-[#f5f4f8]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Làm mới
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10">
            <Activity className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#17181c]">
              Tạo nhiệm vụ mới (Job Launcher)
            </h1>
            <p className="mt-0.5 text-sm text-[#596174]">
              Chọn quy trình (bao gồm luồng tùy chỉnh GENERAL), kiểm tra trạng thái robot và khởi chạy.
            </p>
          </div>
        </div>

        {error && (
          <div className="rounded-md border border-[#f5c2c7] bg-[#f8d7da] px-4 py-3 text-sm text-[#842029]">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left Column: Job Configuration */}
          <div className="space-y-4 lg:col-span-5">
            <section className="rounded-lg border border-[#d9dce5] bg-white p-5 shadow-xs">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#596174]">
                1. Chọn quy trình thực thi
              </h2>
              <div className="mt-3 space-y-3">
                <div>
                  <label htmlFor="job-workflow" className="block text-xs font-medium text-[#475569]">
                    Quy trình đang hoạt động *
                  </label>
                  <select
                    id="job-workflow"
                    value={workflowId}
                    onChange={(e) => handleSelectWorkflow(e.target.value)}
                    disabled={loading || workflows.length === 0}
                    className={`${selectClassName} mt-1.5`}
                  >
                    {workflows.length === 0 ? (
                      <option value="">Không có quy trình Active</option>
                    ) : (
                      workflows.map((wf) => {
                        const typeLabel =
                          WORKFLOW_TYPE_LABELS[wf.type.trim().toUpperCase() as WorkflowType] ??
                          wf.type
                        return (
                          <option key={wf.id} value={wf.id}>
                            [{typeLabel}] {wf.name}
                          </option>
                        )
                      })
                    )}
                  </select>
                </div>

                {selectedWorkflow?.type.toUpperCase() === 'BOOKSHELF_INVENTORY' && (
                  <div className="flex items-center justify-between gap-2 rounded-md border border-[#bfdbfe] bg-[#eff6ff] px-3 py-2 text-xs text-[#1e40af]">
                    <span>Muốn chọn kệ sách kiểm kê chi tiết?</span>
                    <button
                      type="button"
                      onClick={() => setMode('inventory')}
                      className="font-semibold underline"
                    >
                      Mở form Kiểm kê
                    </button>
                  </div>
                )}

                {selectedWorkflow?.type.toUpperCase() === 'LIBRARY_PATROL' && (
                  <div className="flex items-center justify-between gap-2 rounded-md border border-[#bfdbfe] bg-[#eff6ff] px-3 py-2 text-xs text-[#1e40af]">
                    <span>Muốn chọn lộ trình các điểm tuần tra?</span>
                    <button
                      type="button"
                      onClick={() => setMode('patrol')}
                      className="font-semibold underline"
                    >
                      Mở form Tuần tra
                    </button>
                  </div>
                )}
              </div>
            </section>

            <section className="rounded-lg border border-[#d9dce5] bg-white p-5 shadow-xs">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#596174]">
                2. Chọn Robot & Bản đồ
              </h2>

              <div className="mt-3 grid grid-cols-2 gap-2.5">
                {(['real', 'sim'] as const).map((rt) => {
                  const rtInfo = runtimes.find((r) => r.id.toLowerCase() === rt)
                  const online = Boolean(rtInfo?.connected && !rtInfo?.stale)
                  const active = runtimeId === rt
                  return (
                    <button
                      key={rt}
                      type="button"
                      onClick={() => setRuntimeId(rt)}
                      className={`flex flex-col items-start rounded-md border p-3 text-left transition ${
                        active
                          ? 'border-primary bg-primary/5 ring-2 ring-primary/15'
                          : 'border-[#d7d9e2] bg-white hover:border-[#94a3b8]'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#17181c]">
                          <Bot className="h-3.5 w-3.5 text-primary" />
                          {rt === 'real' ? 'Robot Thật' : 'Mô phỏng Sim'}
                        </span>
                        <span
                          className={`h-2 w-2 rounded-full ${
                            online ? 'bg-[#16a34a]' : 'bg-[#cbd5e1]'
                          }`}
                        />
                      </div>
                      <span className="mt-1 text-[11px] text-[#64748b]">
                        {online ? 'Đang kết nối' : 'Offline / Chưa sẵn sàng'}
                      </span>
                    </button>
                  )
                })}
              </div>

              {selectedRuntime && (
                <div className="mt-3 rounded-md border border-[#e2e8f0] bg-[#f8fafc] p-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${
                        isRobotReady
                          ? 'bg-[#dcfce7] text-[#15803d]'
                          : 'bg-[#fef3c7] text-[#b45309]'
                      }`}
                    >
                      {isRobotReady ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <ShieldAlert className="h-3 w-3" />
                      )}
                      {isRobotReady ? 'Sẵn sàng chạy' : 'Chưa sẵn sàng chạy ngay'}
                    </span>

                    {typeof selectedRuntime.telemetry?.battery === 'number' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 font-medium text-[#334155]">
                        <BatteryCharging className="h-3 w-3 text-[#16a34a]" />
                        {Math.round(selectedRuntime.telemetry.battery)}%
                      </span>
                    )}

                    <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[11px] text-[#475569]">
                      {selectedRuntime.telemetry?.localizationState ?? 'UNKNOWN'}
                    </span>
                  </div>
                </div>
              )}

              <div className="mt-3">
                <label htmlFor="job-map" className="block text-xs font-medium text-[#475569]">
                  Bản đồ áp dụng
                </label>
                <select
                  id="job-map"
                  value={effectiveMapId}
                  onChange={(e) => setSelectedMapId(e.target.value)}
                  className={`${selectClassName} mt-1.5`}
                >
                  {maps.length === 0 && !activeMapId && (
                    <option value="">Tự động theo bản đồ hiện tại của robot</option>
                  )}
                  {maps.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} {m.id === activeMapId ? '(Đang active trên robot)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </section>

            <section className="rounded-lg border border-[#d9dce5] bg-white p-5 shadow-xs">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#596174]">
                3. Thông tin nhiệm vụ
              </h2>

              <div className="mt-3 space-y-3">
                <div>
                  <label htmlFor="job-name" className="block text-xs font-medium text-[#475569]">
                    Tên nhiệm vụ *
                  </label>
                  <input
                    id="job-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Nhập tên nhiệm vụ..."
                    className={`${inputClassName} mt-1.5`}
                  />
                </div>

                <div>
                  <label htmlFor="job-priority" className="block text-xs font-medium text-[#475569]">
                    Độ ưu tiên
                  </label>
                  <select
                    id="job-priority"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as 'Low' | 'Normal' | 'High')}
                    className={`${selectClassName} mt-1.5`}
                  >
                    <option value="Low">Thấp (Low)</option>
                    <option value="Normal">Bình thường (Normal)</option>
                    <option value="High">Cao (High)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="job-desc" className="block text-xs font-medium text-[#475569]">
                    Mô tả
                  </label>
                  <textarea
                    id="job-desc"
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Ghi chú thêm cho nhiệm vụ..."
                    className="mt-1.5 w-full resize-y rounded-md border border-[#d7d9e2] bg-white p-3 text-sm text-[#17181c] outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-[#eceef4] pt-4">
                <button
                  type="button"
                  disabled={submitting !== null || !selectedWorkflow}
                  onClick={() => void submitJob(false)}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-md border border-[#d7d9e2] bg-white px-4 text-sm font-semibold text-[#17181c] transition hover:bg-[#f5f4f8] disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  {submitting === 'create' ? 'Đang tạo...' : 'Tạo Job'}
                </button>
                <button
                  type="button"
                  disabled={submitting !== null || !selectedWorkflow}
                  onClick={() => void submitJob(true)}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-primary/90 disabled:opacity-50"
                >
                  <Play className="h-4 w-4" />
                  {submitting === 'run' ? 'Đang khởi chạy...' : 'Tạo & Chạy ngay'}
                </button>
              </div>
            </section>
          </div>

          {/* Right Column: Live Workflow Preview */}
          <div className="flex flex-col gap-4 lg:col-span-7">
            <div className="flex items-center justify-between rounded-lg border border-[#d9dce5] bg-white px-5 py-3.5">
              <div>
                <h2 className="text-sm font-bold text-[#17181c]">
                  Xem trước luồng thực thi (Live Preview)
                </h2>
                <p className="text-xs text-[#64748b]">
                  {selectedWorkflow
                    ? `${selectedWorkflow.name} · ${studio.nodes.length} bước`
                    : 'Chọn một quy trình bên trái để xem sơ đồ các bước.'}
                </p>
              </div>
              {selectedWorkflow && (
                <button
                  type="button"
                  onClick={() => navigate(`/workflows/${selectedWorkflow.id}`)}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  Mở Studio chỉnh sửa →
                </button>
              )}
            </div>

            <div className="min-h-[460px] flex-1">
              {studio.nodes.length > 0 ? (
                <WorkflowStateGraph
                  nodes={studio.nodes}
                  edges={studio.edges}
                  selectedKey={selectedNode?.key ?? null}
                  onSelectNode={setSelectedNodeKey}
                />
              ) : (
                <div className="flex h-full min-h-[460px] items-center justify-center rounded-lg border border-[#d9dce5] bg-white text-sm text-[#64748b]">
                  Chưa có bước nào để hiển thị.
                </div>
              )}
            </div>

            {selectedNode && (
              <div className="rounded-lg border border-[#d9dce5] bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-primary/10 px-2 py-0.5 font-mono text-xs font-bold text-primary">
                      {selectedNode.stepId}
                    </span>
                    <span className="text-xs font-semibold text-[#475569]">
                      {selectedNode.type}
                    </span>
                    <span className="text-sm font-bold text-[#17181c]">{selectedNode.name}</span>
                  </div>
                </div>
                <pre className="mt-2.5 max-h-36 overflow-auto rounded-md border border-[#e2e8f0] bg-[#f8fafc] p-2.5 font-mono text-[11px] text-[#334155]">
                  {JSON.stringify(selectedNode.params, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default TaskCreate
