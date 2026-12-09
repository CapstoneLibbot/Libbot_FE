import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  ArrowLeft,
  BatteryCharging,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Crosshair,
  GitBranch,
  Map as MapIcon,
  MapPin,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sliders,
  X,
} from 'lucide-react'
import { useNavigate } from 'react-router'
import { apiErrorMessage, createJob, getDispatchWorkflows, startJob } from '@/features/dispatch/api'
import type { DispatchRuntimeId, DispatchWorkflow } from '@/features/dispatch/types'
import {
  apiClient,
  getRobotRuntimes,
  getSavedMapEndpoints,
  getSavedMaps,
  type SavedMapEndpoint,
} from '@/features/maps/api/runtimeApi'
import LiveOccupancyMap, { type OccupancyEndpointPlacement } from '@/features/maps/components/LiveOccupancyMap'
import type { LiveOccupancyGrid, RobotRuntime, SavedMap } from '@/features/maps/types/runtime'
import { extractStudioNodes, type WorkflowStudioNode } from '@/features/workflows/workflowGraphModel'
import { WorkflowStateGraph } from '@/features/workflows/WorkflowStateGraph'
import type { WorkflowRecord } from '@/lib/workflowApi'
import { getWorkflowTypeLabel } from '@/types/workflow'
import BookshelfInventoryJobCreate from './BookshelfInventoryJobCreate'
import LibraryPatrolJobCreate from './LibraryPatrolJobCreate'

type LauncherMode = 'general' | 'inventory' | 'patrol'
type PreviewTab = 'graph' | 'map'

type MapDetails = {
  id: string
  name: string
  floorId: string | null
  status: string
  width: number
  height: number
  data: { format?: string; resolution?: number; origin?: unknown; cells?: unknown; timestamp?: string } | null
}

type MoveSelection = {
  endpointId?: string
  endpointName?: string
  target: { x: number; y: number; yaw: number }
}

type StepOverrideDraft = {
  move?: MoveSelection
  message?: string
  durationSec?: string
  tag?: string
  placeholders: Record<string, string>
}

const inputClassName =
  'h-10 w-full rounded-md border border-[#d7d9e2] bg-white px-3 text-sm text-[#17181c] outline-none transition placeholder:text-[#89909d] focus:border-primary focus:ring-2 focus:ring-primary/15'
const selectClassName =
  'h-10 w-full rounded-md border border-[#d7d9e2] bg-white px-3 text-sm text-[#17181c] outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15'

const PLACEHOLDER_REGEX = /\$\{([^}]+)\}/g

function mapGrid(map: MapDetails): LiveOccupancyGrid | null {
  const origin = map.data?.origin
  const cells = map.data?.cells
  if (
    map.data?.format !== 'occupancy-grid-v1' ||
    !Number.isInteger(map.width) ||
    map.width <= 0 ||
    !Number.isInteger(map.height) ||
    map.height <= 0 ||
    typeof map.data.resolution !== 'number' ||
    !Number.isFinite(map.data.resolution) ||
    map.data.resolution <= 0 ||
    !Array.isArray(origin) ||
    origin.length < 3 ||
    !origin.every((value) => typeof value === 'number' && Number.isFinite(value)) ||
    !Array.isArray(cells) ||
    cells.length !== map.width * map.height ||
    !cells.every((value) => typeof value === 'number' && Number.isFinite(value))
  ) {
    return null
  }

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

function isTemplateString(val: unknown): boolean {
  return typeof val === 'string' && /\$\{[^}]+\}/.test(val)
}

function extractPlaceholders(obj: unknown, found = new Set<string>()): string[] {
  if (typeof obj === 'string') {
    for (const match of obj.matchAll(PLACEHOLDER_REGEX)) {
      if (match[1]) found.add(match[1].trim())
    }
  } else if (Array.isArray(obj)) {
    obj.forEach((item) => extractPlaceholders(item, found))
  } else if (obj && typeof obj === 'object') {
    Object.values(obj).forEach((val) => extractPlaceholders(val, found))
  }
  return Array.from(found)
}

function getRuntimeStepId(node: WorkflowStudioNode): string {
  const cfgId = node.configuration?.id
  if (typeof cfgId === 'string' && cfgId.trim()) return cfgId.trim()
  return node.stepId || node.key
}

function isStepConfigurable(node: WorkflowStudioNode): boolean {
  if (node.isSuccessTerminal || node.isFailureTerminal) return false
  const t = node.type.toUpperCase()
  return ['MOVE', 'NOTIFY', 'WAIT', 'DISPLAY', 'CAPTURE_IMAGE', 'SCAN'].includes(t) || extractPlaceholders(node.params).length > 0
}

function stepMissingRequiredParam(node: WorkflowStudioNode, draft?: StepOverrideDraft): boolean {
  const t = node.type.toUpperCase()
  const p = node.params ?? {}
  if (t === 'MOVE') {
    if (draft?.move) return false
    const hasTarget = p.target && !isTemplateString(p.target)
    const hasEp = p.endpoint_id && !isTemplateString(p.endpoint_id)
    return !hasTarget && !hasEp
  }
  if (t === 'NOTIFY' || t === 'DISPLAY') {
    if (draft?.message?.trim()) return false
    return !p.message || isTemplateString(p.message)
  }
  if (t === 'WAIT') {
    if (draft?.durationSec?.trim()) return false
    const raw = p.duration_sec ?? p.seconds
    return raw === undefined || raw === null || raw === '' || isTemplateString(raw)
  }
  return extractPlaceholders(p).length > 0
}

function formatMoveSummary(move: MoveSelection): string {
  const coords = `(${move.target.x.toFixed(2)}, ${move.target.y.toFixed(2)})`
  return move.endpointName ? `${move.endpointName} · ${coords}` : `Điểm tự chọn ${coords}`
}

function TaskCreate() {
  const navigate = useNavigate()
  const [mode, setMode] = useState<LauncherMode>('general')
  const [previewTab, setPreviewTab] = useState<PreviewTab>('graph')

  const [workflows, setWorkflows] = useState<DispatchWorkflow[]>([])
  const [runtimes, setRuntimes] = useState<RobotRuntime[]>([])
  const [maps, setMaps] = useState<SavedMap[]>([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState<'create' | 'run' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [workflowId, setWorkflowId] = useState('')
  const runtimeId: DispatchRuntimeId = 'real'
  const [selectedMapId, setSelectedMapId] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState<'Low' | 'Normal' | 'High'>('Normal')
  const [selectedNodeKey, setSelectedNodeKey] = useState<string | null>(null)

  // Map picker state
  const [mapGridData, setMapGridData] = useState<LiveOccupancyGrid | null>(null)
  const [mapEndpoints, setMapEndpoints] = useState<SavedMapEndpoint[]>([])
  const [loadingMapDetails, setLoadingMapDetails] = useState(false)
  const [pickingStepKey, setPickingStepKey] = useState<string | null>(null)
  const [customPointMode, setCustomPointMode] = useState(false)

  // Dynamic step overrides state keyed by studio node.key
  const [stepDrafts, setStepDrafts] = useState<Record<string, StepOverrideDraft>>({})
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({})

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

  // Load map grid & endpoints whenever effectiveMapId changes
  useEffect(() => {
    let active = true
    if (!effectiveMapId) {
      setMapGridData(null)
      setMapEndpoints([])
      return () => {
        active = false
      }
    }
    setLoadingMapDetails(true)
    void Promise.all([
      apiClient.get<MapDetails>(`/maps/${encodeURIComponent(effectiveMapId)}`),
      getSavedMapEndpoints(effectiveMapId).catch(() => [] as SavedMapEndpoint[]),
    ])
      .then(([mapRes, endpointsRes]) => {
        if (!active) return
        setMapGridData(mapGrid(mapRes.data))
        setMapEndpoints(Array.isArray(endpointsRes) ? endpointsRes.filter((ep) => ep.isActive) : [])
      })
      .catch(() => {
        if (!active) return
        setMapGridData(null)
        setMapEndpoints([])
      })
      .finally(() => {
        if (active) setLoadingMapDetails(false)
      })
    return () => {
      active = false
    }
  }, [effectiveMapId])

  const studio = useMemo(() => {
    if (!selectedWorkflow) return { nodes: [], edges: [] }
    return extractStudioNodes(toStudioWorkflowRecord(selectedWorkflow))
  }, [selectedWorkflow])

  const configurableSteps = useMemo(
    () => studio.nodes.filter(isStepConfigurable),
    [studio.nodes],
  )

  const moveSteps = useMemo(
    () => configurableSteps.filter((n) => n.type.toUpperCase() === 'MOVE'),
    [configurableSteps],
  )

  const selectedNode = useMemo(
    () => studio.nodes.find((n) => n.key === selectedNodeKey) ?? studio.nodes[0] ?? null,
    [studio.nodes, selectedNodeKey],
  )

  const activePickingStep = useMemo(() => {
    if (pickingStepKey) {
      const found = moveSteps.find((s) => s.key === pickingStepKey)
      if (found) return found
    }
    return moveSteps[0] ?? null
  }, [moveSteps, pickingStepKey])

  const handleSelectWorkflow = (nextId: string) => {
    setWorkflowId(nextId)
    setSelectedNodeKey(null)
    setPickingStepKey(null)
    setStepDrafts({})
    setExpandedSteps({})
    setError(null)
    const wf = workflows.find((w) => w.id === nextId)
    if (wf) {
      setName(wf.name)
      setDescription(wf.description ?? '')
    }
  }

  const updateStepDraft = (stepKey: string, updater: (prev: StepOverrideDraft) => StepOverrideDraft) => {
    setStepDrafts((prev) => {
      const current = prev[stepKey] ?? { placeholders: {} }
      return { ...prev, [stepKey]: updater(current) }
    })
  }

  const handlePickEndpointForStep = (stepKey: string, endpointId: string) => {
    const ep = mapEndpoints.find((item) => item.id === endpointId)
    if (!ep) return
    updateStepDraft(stepKey, (prev) => ({
      ...prev,
      move: {
        endpointId: ep.id,
        endpointName: ep.name,
        target: { x: ep.positionX, y: ep.positionY, yaw: ep.theta },
      },
    }))
  }

  const handleMapEndpointSelect = (endpointId: string) => {
    if (!activePickingStep) return
    handlePickEndpointForStep(activePickingStep.key, endpointId)
  }

  const handleMapCustomPlace = (placement: OccupancyEndpointPlacement) => {
    if (!activePickingStep) return
    updateStepDraft(activePickingStep.key, (prev) => ({
      ...prev,
      move: {
        target: {
          x: Number(placement.positionX.toFixed(3)),
          y: Number(placement.positionY.toFixed(3)),
          yaw: Number(placement.theta.toFixed(3)),
        },
      },
    }))
    setCustomPointMode(false)
  }

  const buildInitialContext = (): Record<string, unknown> => {
    const ctx: Record<string, unknown> = {
      map_id: effectiveMapId,
      runtime_id: runtimeId,
    }
    const stepOverrides: Record<string, Record<string, unknown>> = {}

    for (const node of configurableSteps) {
      const draft = stepDrafts[node.key]
      if (!draft) continue
      const runtimeStepId = getRuntimeStepId(node)
      const overrideObj: Record<string, unknown> = {}

      if (draft.move) {
        overrideObj.target = draft.move.target
        if (draft.move.endpointId) {
          overrideObj.endpoint_id = draft.move.endpointId
        }
        // Also populate ${...} placeholders on target / endpoint_id if workflow uses them
        for (const ph of extractPlaceholders(node.params?.target)) {
          ctx[ph] = draft.move.target
        }
        if (draft.move.endpointId) {
          for (const ph of extractPlaceholders(node.params?.endpoint_id)) {
            ctx[ph] = draft.move.endpointId
          }
        }
      }

      if (draft.message !== undefined && draft.message.trim() !== '') {
        const msg = draft.message.trim()
        overrideObj.message = msg
        for (const ph of extractPlaceholders(node.params?.message)) {
          ctx[ph] = msg
        }
      }

      if (draft.durationSec !== undefined && draft.durationSec.trim() !== '') {
        const num = Number(draft.durationSec)
        if (Number.isFinite(num) && num >= 0) {
          overrideObj.duration_sec = num
          overrideObj.seconds = num
          for (const ph of extractPlaceholders(node.params?.duration_sec ?? node.params?.seconds)) {
            ctx[ph] = num
          }
        }
      }

      if (draft.tag !== undefined && draft.tag.trim() !== '') {
        overrideObj.tag = draft.tag.trim()
        for (const ph of extractPlaceholders(node.params?.tag)) {
          ctx[ph] = draft.tag.trim()
        }
      }

      for (const [phKey, phVal] of Object.entries(draft.placeholders)) {
        if (phVal.trim() !== '') {
          ctx[phKey] = phVal.trim()
        }
      }

      if (Object.keys(overrideObj).length > 0) {
        stepOverrides[runtimeStepId] = overrideObj
      }
    }

    if (Object.keys(stepOverrides).length > 0) {
      ctx.step_overrides = stepOverrides
    }

    return ctx
  }

  const isRobotReady = Boolean(
    selectedRuntime?.connected &&
      !selectedRuntime?.stale &&
      selectedRuntime?.telemetry?.activeMapId &&
      selectedRuntime?.telemetry?.localizationState === 'LOCALIZED',
  )

  const handleSubmit = async (action: 'create' | 'run') => {
    setError(null)
    if (!selectedWorkflow) {
      setError('Vui lòng chọn một quy trình (Workflow) đang hoạt động.')
      return
    }
    if (!effectiveMapId) {
      setError('Chưa có bản đồ nào được chọn hoặc kích hoạt trên robot.')
      return
    }

    const missingStep = configurableSteps.find((node) => stepMissingRequiredParam(node, stepDrafts[node.key]))
    if (missingStep) {
      setExpandedSteps((prev) => ({ ...prev, [missingStep.key]: true }))
      setError(`Bước "${missingStep.name}" vẫn chưa được điền thông tin cụ thể. Vui lòng hoàn tất trước khi tạo Job.`)
      return
    }

    if (action === 'run' && !isRobotReady) {
      setError('Robot thật hiện chưa sẵn sàng (cần kết nối, có bản đồ hoạt động và đã định vị LOCALIZED) để chạy ngay.')
      return
    }

    setSubmitting(action)
    try {
      const created = await createJob({
        workflowId: selectedWorkflow.id,
        priority,
        runtimeId,
        name: name.trim() || selectedWorkflow.name,
        description: description.trim() || undefined,
        initialContext: buildInitialContext(),
      })

      if (action === 'run') {
        await startJob(created.id, runtimeId)
      }

      navigate(`/tasks/${created.id}`)
    } catch (cause) {
      setError(apiErrorMessage(cause, 'Không thể tạo Job mới. Vui lòng kiểm tra lại cấu hình.'))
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

  const wfTypeLabel = selectedWorkflow
    ? getWorkflowTypeLabel(selectedWorkflow.type, selectedWorkflow.code)
    : ''

  const selectedEndpointIdOnMap = activePickingStep
    ? stepDrafts[activePickingStep.key]?.move?.endpointId ?? null
    : null

  return (
    <div className="min-h-full bg-[#f4f5f8] p-5 md:p-6">
      <div className="mx-auto max-w-[1440px] space-y-5">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <button
              type="button"
              onClick={() => navigate('/tasks')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#596174] hover:text-[#17181c]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Quay lại danh sách nhiệm vụ
            </button>
            <h1 className="mt-1 text-xl font-bold text-[#17181c]">Tạo Job điều phối Robot</h1>
            <p className="text-xs text-[#64748b]">
              Chọn quy trình mẫu, chọn điểm trực tiếp trên bản đồ và điền thông số cụ thể cho từng bước.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMode('general')}
              className="inline-flex items-center gap-1.5 rounded-md border border-primary bg-primary px-3 py-2 text-xs font-semibold text-white shadow-xs"
            >
              <Activity className="h-3.5 w-3.5" />
              Quy trình chung & Tùy chỉnh
            </button>
            <button
              type="button"
              onClick={() => setMode('inventory')}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#d7d9e2] bg-white px-3 py-2 text-xs font-semibold text-[#334155] transition hover:border-primary/40 hover:text-primary"
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              Kiểm kê kệ sách
            </button>
            <button
              type="button"
              onClick={() => setMode('patrol')}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#d7d9e2] bg-white px-3 py-2 text-xs font-semibold text-[#334155] transition hover:border-primary/40 hover:text-primary"
            >
              <Compass className="h-3.5 w-3.5" />
              Tuần tra thư viện
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        {/* 2-Column Job Launcher */}
        <div className="grid gap-5 lg:grid-cols-[470px_minmax(0,1fr)]">
          {/* LEFT COLUMN */}
          <div className="space-y-4">
            {/* 1. Workflow */}
            <section className="rounded-lg border border-[#d9dce5] bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[#596174]">
                  1. Chọn Quy trình (Workflow)
                </h2>
                <button
                  type="button"
                  onClick={() => void loadData()}
                  disabled={loading}
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
                  Làm mới
                </button>
              </div>

              <div className="mt-3 space-y-3">
                <select
                  value={workflowId}
                  onChange={(e) => handleSelectWorkflow(e.target.value)}
                  disabled={loading || workflows.length === 0}
                  className={selectClassName}
                >
                  {workflows.length === 0 && (
                    <option value="">
                      {loading ? 'Đang tải quy trình...' : 'Không có quy trình nào đang hoạt động'}
                    </option>
                  )}
                  {workflows.map((wf) => (
                    <option key={wf.id} value={wf.id}>
                      {wf.name} ({getWorkflowTypeLabel(wf.type, wf.code)})
                    </option>
                  ))}
                </select>

                {selectedWorkflow && (
                  <div className="rounded-md border border-[#e2e8f0] bg-[#f8fafc] p-3 text-xs text-[#475569]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#1e293b]">{wfTypeLabel}</span>
                      <span className="rounded-full bg-[#dcfce7] px-2 py-0.5 text-[11px] font-semibold text-[#15803d]">
                        Đang hoạt động
                      </span>
                    </div>
                    {selectedWorkflow.description && (
                      <p className="mt-1 leading-relaxed text-[#64748b]">{selectedWorkflow.description}</p>
                    )}
                  </div>
                )}

                {(selectedWorkflow?.code ?? selectedWorkflow?.type)?.toUpperCase() === 'BOOKSHELF_INVENTORY' && (
                  <button
                    type="button"
                    onClick={() => setMode('inventory')}
                    className="flex w-full items-center justify-between rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs font-medium text-primary hover:bg-primary/10"
                  >
                    <span>Mở trình chọn Kệ sách trực quan cho Kiểm kê</span>
                    <span>→</span>
                  </button>
                )}

                {(selectedWorkflow?.code ?? selectedWorkflow?.type)?.toUpperCase() === 'LIBRARY_PATROL' && (
                  <button
                    type="button"
                    onClick={() => setMode('patrol')}
                    className="flex w-full items-center justify-between rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs font-medium text-primary hover:bg-primary/10"
                  >
                    <span>Mở trình chọn nhiều điểm Tuần tra trên bản đồ</span>
                    <span>→</span>
                  </button>
                )}
              </div>
            </section>

            {/* 2. Robot & Map */}
            <section className="rounded-lg border border-[#d9dce5] bg-white p-5 shadow-xs">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#596174]">
                2. Trạng thái Robot & Bản đồ
              </h2>

              <div className="mt-3 rounded-md border border-primary/30 bg-primary/5 p-3 text-left">
                <div className="flex w-full items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#17181c]">
                    <Bot className="h-3.5 w-3.5 text-primary" />
                    Robot Thật (Real)
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${
                      selectedRuntime?.connected && !selectedRuntime?.stale
                        ? 'text-[#15803d]'
                        : 'text-[#64748b]'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        selectedRuntime?.connected && !selectedRuntime?.stale
                          ? 'bg-[#16a34a]'
                          : 'bg-[#cbd5e1]'
                      }`}
                    />
                    {selectedRuntime?.connected && !selectedRuntime?.stale
                      ? 'Đang kết nối'
                      : 'Offline / Chưa sẵn sàng'}
                  </span>
                </div>

                {selectedRuntime && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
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
                )}
              </div>

              <div className="mt-3">
                <label className="block text-xs font-semibold text-[#334155]">
                  Bản đồ thực thi
                  <select
                    value={effectiveMapId}
                    onChange={(e) => {
                      setSelectedMapId(e.target.value)
                      setStepDrafts({})
                    }}
                    className={`mt-1.5 ${selectClassName}`}
                  >
                    {maps.length === 0 && <option value="">Chưa có bản đồ</option>}
                    {maps.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} {m.id === activeMapId ? '· Đang chạy trên robot' : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </section>

            {/* 3. Dynamic Step Parameters */}
            {configurableSteps.length > 0 && (
              <section className="rounded-lg border border-[#d9dce5] bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#596174]">
                    <Sliders className="h-3.5 w-3.5 text-primary" />
                    3. Tham số từng bước ({configurableSteps.length})
                  </h2>
                  <span className="text-[11px] text-[#64748b]">Điền chỗ còn thiếu hoặc tùy chỉnh</span>
                </div>

                <div className="mt-3 space-y-2.5">
                  {configurableSteps.map((node) => {
                    const draft = stepDrafts[node.key] ?? { placeholders: {} }
                    const needsInput = stepMissingRequiredParam(node, draft)
                    const isExpanded = expandedSteps[node.key] ?? needsInput
                    const stepType = node.type.toUpperCase()
                    const placeholders = extractPlaceholders(node.params)
                    const isPickingThis = previewTab === 'map' && activePickingStep?.key === node.key

                    return (
                      <div
                        key={node.key}
                        className={`rounded-md border transition ${
                          isPickingThis
                            ? 'border-primary bg-primary/5 ring-2 ring-primary/15'
                            : needsInput
                              ? 'border-amber-300 bg-amber-50/40'
                              : 'border-[#e2e8f0] bg-[#f8fafc]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSteps((prev) => ({ ...prev, [node.key]: !isExpanded }))
                          }
                          className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="rounded bg-[#e2e8f0] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#334155]">
                                {getRuntimeStepId(node)}
                              </span>
                              <span className="truncate text-xs font-bold text-[#17181c]">
                                {node.name}
                              </span>
                            </div>
                            {draft.move && (
                              <p className="mt-0.5 truncate text-[11px] font-medium text-primary">
                                → {formatMoveSummary(draft.move)}
                              </p>
                            )}
                          </div>

                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              needsInput
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-[#dcfce7] text-[#15803d]'
                            }`}
                          >
                            {needsInput ? 'Cần điền' : 'Đã sẵn sàng'}
                          </span>
                        </button>

                        {isExpanded && (
                          <div className="space-y-2.5 border-t border-[#e2e8f0] bg-white px-3 py-3 text-xs">
                            {stepType === 'MOVE' && (
                              <div className="space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-[#334155]">Điểm đến (Endpoint / Tọa độ)</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPickingStepKey(node.key)
                                      setPreviewTab('map')
                                      setSelectedNodeKey(node.key)
                                    }}
                                    className="inline-flex items-center gap-1 rounded border border-primary/40 bg-primary/5 px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/10"
                                  >
                                    <MapPin className="h-3 w-3" />
                                    Chọn trên bản đồ
                                  </button>
                                </div>

                                <select
                                  value={draft.move?.endpointId ?? ''}
                                  onChange={(e) => {
                                    if (!e.target.value) {
                                      updateStepDraft(node.key, (prev) => ({ ...prev, move: undefined }))
                                    } else {
                                      handlePickEndpointForStep(node.key, e.target.value)
                                    }
                                  }}
                                  className={selectClassName}
                                >
                                  <option value="">-- Chọn điểm trên bản đồ --</option>
                                  {mapEndpoints.map((ep) => (
                                    <option key={ep.id} value={ep.id}>
                                      {ep.name} ({ep.positionX.toFixed(2)}, {ep.positionY.toFixed(2)})
                                    </option>
                                  ))}
                                </select>

                                {draft.move && (
                                  <div className="flex items-center justify-between rounded bg-[#f1f5f9] px-2.5 py-1.5 text-[11px] text-[#334155]">
                                    <span className="truncate font-medium">
                                      Đã chọn: {formatMoveSummary(draft.move)}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateStepDraft(node.key, (prev) => ({ ...prev, move: undefined }))
                                      }
                                      className="ml-2 text-[#64748b] hover:text-rose-600"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}

                            {(stepType === 'NOTIFY' || stepType === 'DISPLAY') && (
                              <label className="block font-semibold text-[#334155]">
                                Nội dung thông báo
                                <input
                                  type="text"
                                  value={
                                    draft.message ??
                                    (isTemplateString(node.params?.message)
                                      ? ''
                                      : String(node.params?.message ?? ''))
                                  }
                                  onChange={(e) =>
                                    updateStepDraft(node.key, (prev) => ({
                                      ...prev,
                                      message: e.target.value,
                                    }))
                                  }
                                  placeholder="Ví dụ: Đã đến kệ sách A1, mời bạn kiểm tra..."
                                  className={`mt-1 ${inputClassName}`}
                                />
                              </label>
                            )}

                            {stepType === 'WAIT' && (
                              <label className="block font-semibold text-[#334155]">
                                Thời gian chờ (giây)
                                <input
                                  type="number"
                                  min={0}
                                  step={1}
                                  value={
                                    draft.durationSec ??
                                    (isTemplateString(node.params?.duration_sec ?? node.params?.seconds)
                                      ? ''
                                      : String(node.params?.duration_sec ?? node.params?.seconds ?? ''))
                                  }
                                  onChange={(e) =>
                                    updateStepDraft(node.key, (prev) => ({
                                      ...prev,
                                      durationSec: e.target.value,
                                    }))
                                  }
                                  placeholder="Ví dụ: 10"
                                  className={`mt-1 ${inputClassName}`}
                                />
                              </label>
                            )}

                            {stepType === 'CAPTURE_IMAGE' && (
                              <label className="block font-semibold text-[#334155]">
                                Nhãn ảnh chụp (tùy chọn)
                                <input
                                  type="text"
                                  value={draft.tag ?? String(node.params?.tag ?? '')}
                                  onChange={(e) =>
                                    updateStepDraft(node.key, (prev) => ({
                                      ...prev,
                                      tag: e.target.value,
                                    }))
                                  }
                                  placeholder="Ví dụ: ke_sach_A1"
                                  className={`mt-1 ${inputClassName}`}
                                />
                              </label>
                            )}

                            {placeholders
                              .filter(
                                (ph) =>
                                  !(stepType === 'MOVE' && (ph === 'target' || ph === 'endpoint_id')) &&
                                  !(stepType === 'NOTIFY' && ph === 'message') &&
                                  !(stepType === 'WAIT' && (ph === 'duration_sec' || ph === 'seconds')),
                              )
                              .map((ph) => (
                                <label key={ph} className="block font-semibold text-[#334155]">
                                  Biến <code>{`\${${ph}}`}</code>
                                  <input
                                    type="text"
                                    value={draft.placeholders[ph] ?? ''}
                                    onChange={(e) =>
                                      updateStepDraft(node.key, (prev) => ({
                                        ...prev,
                                        placeholders: { ...prev.placeholders, [ph]: e.target.value },
                                      }))
                                    }
                                    placeholder={`Nhập giá trị cho ${ph}`}
                                    className={`mt-1 ${inputClassName}`}
                                  />
                                </label>
                              ))}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </section>
            )}

            {/* 4. Job Info & Submit */}
            <section className="rounded-lg border border-[#d9dce5] bg-white p-5 shadow-xs">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#596174]">
                {configurableSteps.length > 0 ? '4. Thông tin Job & Thực thi' : '3. Thông tin Job & Thực thi'}
              </h2>

              <div className="mt-3 space-y-3">
                <label className="block text-xs font-semibold text-[#334155]">
                  Tên Job
                  <input
                    type="text"
                    maxLength={150}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Nhập tên nhiệm vụ..."
                    className={`mt-1.5 ${inputClassName}`}
                  />
                </label>

                <label className="block text-xs font-semibold text-[#334155]">
                  Độ ưu tiên
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as 'Low' | 'Normal' | 'High')}
                    className={`mt-1.5 ${selectClassName}`}
                  >
                    <option value="Low">Thấp (Low)</option>
                    <option value="Normal">Bình thường (Normal)</option>
                    <option value="High">Cao (High)</option>
                  </select>
                </label>

                <label className="block text-xs font-semibold text-[#334155]">
                  Mô tả (tùy chọn)
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Ghi chú thêm cho lần chạy này..."
                    className="mt-1.5 w-full rounded-md border border-[#d7d9e2] bg-white p-2.5 text-sm text-[#17181c] outline-none transition placeholder:text-[#89909d] focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                </label>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={submitting !== null || !selectedWorkflow || !effectiveMapId}
                  onClick={() => void handleSubmit('create')}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md border border-[#d7d9e2] bg-white px-4 text-xs font-semibold text-[#17181c] transition hover:bg-[#f8fafc] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  {submitting === 'create' ? 'Đang tạo...' : 'Tạo Job'}
                </button>

                <button
                  type="button"
                  disabled={submitting !== null || !selectedWorkflow || !effectiveMapId || !isRobotReady}
                  onClick={() => void handleSubmit('run')}
                  title={!isRobotReady ? 'Robot thật chưa sẵn sàng chạy ngay' : undefined}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Play className="h-4 w-4" />
                  {submitting === 'run' ? 'Đang khởi chạy...' : 'Tạo & Chạy ngay'}
                </button>
              </div>
            </section>
          </div>

          {/* RIGHT COLUMN: Dual-tab Live Graph & Visual Map Picker */}
          <div className="flex flex-col rounded-lg border border-[#d9dce5] bg-white shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e2e8f0] px-5 py-3">
              <div className="flex items-center gap-1.5 rounded-md bg-[#f1f5f9] p-1">
                <button
                  type="button"
                  onClick={() => setPreviewTab('graph')}
                  className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition ${
                    previewTab === 'graph'
                      ? 'bg-white text-primary shadow-xs'
                      : 'text-[#64748b] hover:text-[#17181c]'
                  }`}
                >
                  <GitBranch className="h-3.5 w-3.5" />
                  Sơ đồ quy trình
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab('map')}
                  className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition ${
                    previewTab === 'map'
                      ? 'bg-white text-primary shadow-xs'
                      : 'text-[#64748b] hover:text-[#17181c]'
                  }`}
                >
                  <MapIcon className="h-3.5 w-3.5" />
                  Bản đồ chọn điểm
                  {moveSteps.length > 0 && (
                    <span className="rounded-full bg-primary/15 px-1.5 py-0.2 text-[10px] text-primary">
                      {moveSteps.length}
                    </span>
                  )}
                </button>
              </div>

              {selectedWorkflow && (
                <span className="text-xs text-[#64748b]">
                  {studio.nodes.length} bước · {wfTypeLabel}
                </span>
              )}
            </div>

            {previewTab === 'graph' ? (
              !selectedWorkflow ? (
                <div className="flex flex-1 items-center justify-center p-10 text-sm text-[#64748b]">
                  Chọn một quy trình bên trái để xem sơ đồ các bước.
                </div>
              ) : (
                <div className="grid flex-1 gap-4 p-4 xl:grid-cols-[minmax(0,1fr)_300px]">
                  <div className="min-h-[440px] overflow-auto rounded-md border border-[#e2e8f0] bg-[#f8fafc] p-3">
                    <WorkflowStateGraph
                      nodes={studio.nodes}
                      edges={studio.edges}
                      selectedKey={selectedNode?.key ?? null}
                      onSelectNode={(key) => setSelectedNodeKey(key)}
                    />
                  </div>

                  <div className="rounded-md border border-[#e2e8f0] bg-[#f8fafc] p-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#596174]">
                      Chi tiết bước
                    </h3>
                    {selectedNode ? (
                      <div className="mt-3 space-y-2.5 text-xs">
                        <div>
                          <span className="inline-block rounded bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-primary">
                            {selectedNode.type}
                          </span>
                          <p className="mt-1.5 text-sm font-bold text-[#17181c]">{selectedNode.name}</p>
                          {selectedNode.description && (
                            <p className="mt-0.5 text-[#64748b]">{selectedNode.description}</p>
                          )}
                        </div>

                        {selectedNode.type.toUpperCase() === 'MOVE' && (
                          <button
                            type="button"
                            onClick={() => {
                              setPickingStepKey(selectedNode.key)
                              setPreviewTab('map')
                            }}
                            className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-primary/40 bg-white px-3 py-2 text-xs font-semibold text-primary hover:bg-primary/5"
                          >
                            <MapPin className="h-3.5 w-3.5" />
                            Chọn điểm đến trên bản đồ
                          </button>
                        )}

                        <div className="border-t border-[#e2e8f0] pt-2.5">
                          <p className="font-semibold text-[#334155]">Tham số mặc định:</p>
                          <pre className="mt-1.5 max-h-60 overflow-auto rounded border border-[#e2e8f0] bg-white p-2.5 font-mono text-[11px] text-[#334155]">
                            {JSON.stringify(selectedNode.params ?? {}, null, 2)}
                          </pre>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-3 text-xs text-[#64748b]">Click vào một bước trên sơ đồ để xem chi tiết.</p>
                    )}
                  </div>
                </div>
              )
            ) : (
              <div className="flex flex-1 flex-col gap-3 p-4">
                {moveSteps.length > 0 && activePickingStep ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-primary/30 bg-primary/5 px-3.5 py-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#17181c]">Đang chọn điểm cho bước:</span>
                      <select
                        value={activePickingStep.key}
                        onChange={(e) => setPickingStepKey(e.target.value)}
                        className="rounded border border-primary/40 bg-white px-2 py-1 text-xs font-bold text-primary outline-none"
                      >
                        {moveSteps.map((ms) => (
                          <option key={ms.key} value={ms.key}>
                            [{getRuntimeStepId(ms)}] {ms.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={() => setCustomPointMode((prev) => !prev)}
                      className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold transition ${
                        customPointMode
                          ? 'bg-primary text-white'
                          : 'border border-[#cbd5e1] bg-white text-[#334155] hover:border-primary/40'
                      }`}
                    >
                      <Crosshair className="h-3.5 w-3.5" />
                      {customPointMode ? 'Kéo thả trên bản đồ để đặt điểm...' : 'Chấm điểm tự do trên bản đồ'}
                    </button>
                  </div>
                ) : (
                  <div className="rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-3.5 py-2.5 text-xs text-[#64748b]">
                    Quy trình này không có bước Di chuyển (MOVE) nào cần chọn điểm. Bạn vẫn có thể xem bản đồ và các Endpoint hiện có.
                  </div>
                )}

                <div className="grid flex-1 gap-4 xl:grid-cols-[minmax(0,1fr)_260px]">
                  <div className="min-h-[440px] overflow-hidden rounded-md border border-[#e2e8f0] bg-[#f8fafc]">
                    {loadingMapDetails ? (
                      <div className="flex h-full items-center justify-center p-8 text-sm text-[#64748b]">
                        Đang tải bản đồ...
                      </div>
                    ) : mapGridData ? (
                      <LiveOccupancyMap
                        grid={mapGridData}
                        orientVertically
                        robot={selectedRuntime?.telemetry?.pose}
                        endpoints={mapEndpoints}
                        showEndpoints
                        selectedEndpointId={selectedEndpointIdOnMap}
                        onEndpointSelect={handleMapEndpointSelect}
                        endpointPlacementMode={customPointMode}
                        onEndpointPlace={handleMapCustomPlace}
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center p-8 text-center text-sm text-[#64748b]">
                        Bản đồ này chưa có dữ liệu lưới (occupancy-grid) để hiển thị trực quan.
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col rounded-md border border-[#e2e8f0] bg-[#f8fafc] p-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#596174]">
                      Điểm trên bản đồ ({mapEndpoints.length})
                    </h3>
                    <p className="mt-1 text-[11px] text-[#64748b]">
                      Click vào điểm bên dưới hoặc click trực tiếp marker trên bản đồ.
                    </p>
                    <div className="mt-2.5 max-h-[380px] divide-y divide-[#e2e8f0] overflow-y-auto rounded border border-[#e2e8f0] bg-white">
                      {mapEndpoints.length === 0 ? (
                        <p className="p-3 text-xs text-[#64748b]">Bản đồ chưa có Endpoint nào.</p>
                      ) : (
                        mapEndpoints.map((ep) => {
                          const isSelected = selectedEndpointIdOnMap === ep.id
                          return (
                            <button
                              key={ep.id}
                              type="button"
                              disabled={!activePickingStep}
                              onClick={() => handleMapEndpointSelect(ep.id)}
                              className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition hover:bg-[#f8fafc] disabled:cursor-not-allowed disabled:opacity-60 ${
                                isSelected ? 'bg-primary/10 font-semibold text-primary' : 'text-[#17181c]'
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="truncate font-medium">{ep.name}</p>
                                <p className="text-[10px] text-[#64748b]">
                                  ({ep.positionX.toFixed(2)}, {ep.positionY.toFixed(2)})
                                </p>
                              </div>
                              <span className="shrink-0 rounded bg-[#f1f5f9] px-1.5 py-0.5 text-[10px] uppercase text-[#475569]">
                                {ep.endpointType}
                              </span>
                            </button>
                          )
                        })
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default TaskCreate
