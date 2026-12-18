import { useEffect, useMemo, useState } from 'react'
import { Activity, ArrowLeft, Check, Circle, FileBarChart, RefreshCw, Send, XCircle } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { apiGet, apiPost, type BackendJob, type BackendJobStep, type BackendJobStepEvent, type BackendWorkflow, type JobExecutionState, type RobotRuntime } from '@/lib/jobApi'
import { inventoryApi, type InventoryScanResult } from '@/lib/inventoryApi'
import { reportApi } from '@/lib/reportApi'
import { formatProjectDateTime } from '@/lib/dateTime'
import OperationsMap2D from '@/features/maps/components/OperationsMap2D'
import {
  getLatestSavedRobotMap,
  getSavedRobotMapDetails,
} from '@/features/maps/api/runtimeApi'
import type { OccupancyMapMetadata } from '@/features/maps/types/runtime'
import { occupancyGridToMapMetadata } from '@/features/maps/utils/occupancyGrid'
import { SystemWorkflowCode } from '@/types/workflow'

type StepEvent = JobExecutionState
type StepProgress = 'pending' | 'running' | 'waiting' | 'completed' | 'failed'
type WaitChoice = { value: string; label: string; detail?: string }

function normalizeStatus(value?: string | null) {
  return String(value ?? 'UNKNOWN').trim().toUpperCase()
}

function isTerminalStatus(value?: string | null) {
  return ['COMPLETED', 'SUCCEEDED', 'FAILED', 'ERROR', 'CANCELLED', 'CANCELED'].includes(normalizeStatus(value))
}

function inventoryScanLabel(scan: InventoryScanResult) {
  const scanStatus = scan.status?.trim().toUpperCase()
  if (scanStatus === 'AMBIGUOUS') return 'Mã trùng trên nhiều tầng'
  if (scanStatus === 'MISPLACED' || scan.misplaced) return 'Sai kệ'
  if (scanStatus === 'SCANNED') return 'Đang xác minh'
  if (scanStatus === 'UNKNOWN' || !scan.known) return 'Không có trong CSDL'
  return 'Đã nhận diện'
}

type DisplayJobStep = BackendJobStep & { sequence: number; type: string; occurrenceKey?: string }
type ResourceNames = { endpoints: Map<string, string>; shelves: Map<string, string>; floors: Map<string, string>; maps: Map<string, string> }

const emptyResourceNames = (): ResourceNames => ({ endpoints: new Map(), shelves: new Map(), floors: new Map(), maps: new Map() })

function stepIdentifier(step: DisplayJobStep) {
  const configuredId = step.parameters?.id ?? step.configuration?.id
  const configuredSequence = step.parameters?.sequence ?? step.configuration?.sequence
  return String(configuredSequence ?? configuredId ?? step.sequenceNo ?? step.sequence ?? step.taskStepId ?? step.id)
}

function parseBackendJobSteps(value: unknown): BackendJobStep[] {
  const response = asRecord(value)
  const data = asRecord(response?.data)
  const candidates = [
    value,
    response?.items,
    response?.steps,
    response?.data,
    data?.items,
    data?.steps,
  ]
  const items = candidates.find(Array.isArray)
  if (!Array.isArray(items)) {
    throw new Error('API các bước nhiệm vụ trả về dữ liệu không đúng định dạng.')
  }

  return items.map((item, index) => {
    const record = asRecord(item)
    if (!record) throw new Error(`Dữ liệu bước nhiệm vụ thứ ${index + 1} không hợp lệ.`)
    const id = record.id ?? record.jobStepId ?? record.job_step_id
    const sequence = record.sequenceNo ?? record.sequence ?? record.stepSequenceNo ?? record.step_sequence_no
    const configuration = asRecord(record.configuration)
    const name = record.name ?? record.stepName ?? record.step_name ?? configuration?.name ?? configuration?.label
    const type = record.stepType ?? record.type ?? record.step_type
    const parameters = asRecord(record.parameters) ?? configuration
    if ((typeof id !== 'string' && typeof id !== 'number')
      || (typeof type !== 'string' && typeof type !== 'number')) {
      throw new Error(`Bước nhiệm vụ thứ ${index + 1} thiếu mã, tên hoặc loại bước.`)
    }

    const eventItems = Array.isArray(record.events) ? record.events : []
    const stepEvents: BackendJobStepEvent[] = eventItems.flatMap((event) => {
      const eventRecord = asRecord(event)
      if (!eventRecord) return []
      const eventId = eventRecord?.id
      const eventType = eventRecord?.eventType ?? eventRecord?.type ?? eventRecord?.event_type
      if ((typeof eventId !== 'string' && typeof eventId !== 'number') || typeof eventType !== 'string') return []
      return [{
        id: eventId,
        eventType,
        eventTimeUtc: typeof eventRecord.eventTimeUtc === 'string'
          ? eventRecord.eventTimeUtc
          : typeof eventRecord.eventTime === 'string' ? eventRecord.eventTime : null,
        data: eventRecord.data,
      }]
    })

    return {
      id,
      workflowStepId: typeof record.workflowStepId === 'string' || typeof record.workflowStepId === 'number'
        ? record.workflowStepId
        : null,
      jobTaskId: typeof record.jobTaskId === 'string' || typeof record.jobTaskId === 'number'
        ? record.jobTaskId
        : null,
      taskStepId: typeof record.taskStepId === 'string' || typeof record.taskStepId === 'number'
        ? record.taskStepId
        : null,
      sequenceNo: Number.isFinite(Number(sequence)) ? Number(sequence) : undefined,
      name: typeof name === 'string' && name.trim() ? name : `Bước ${Number.isFinite(Number(sequence)) ? Number(sequence) : index + 1}`,
      stepType: String(type),
      status: record.status == null ? null : String(record.status),
      description: typeof record.description === 'string' ? record.description : null,
      parameters,
      configuration,
      events: stepEvents,
    }
  })
}

function stepEventMessage(event: BackendJobStepEvent, step: DisplayJobStep, resourceNames: ResourceNames) {
  const data = asRecord(event.data)
  const explicitMessage = data?.message ?? data?.description
  if (step.type.toUpperCase() !== 'MOVE' && typeof explicitMessage === 'string' && explicitMessage.trim()) return explicitMessage.trim()

  const eventType = normalizeStatus(event.eventType)
  if (eventType === 'STEP_FAILED' || eventType === 'FAILED' || eventType === 'ERROR') {
    return 'Bước này không hoàn thành.'
  }
  if (eventType === 'STEP_STARTED' || eventType === 'STARTED') {
    return 'Đang thực hiện bước này.'
  }

  switch (step.type.toUpperCase()) {
    case 'MOVE': {
      const endpointId = findResourceId(data, 'endpoint') ?? findResourceId(step.parameters, 'endpoint') ?? findResourceId(step.configuration, 'endpoint')
      const shelfId = findResourceId(data, 'shelf') ?? findResourceId(step.parameters, 'shelf') ?? findResourceId(step.configuration, 'shelf')
      const endpointName = endpointId ? resourceNames.endpoints.get(endpointId) : null
      const shelfName = shelfId ? resourceNames.shelves.get(shelfId) : null
      return shelfName
        ? `Robot đã đến kệ ${shelfName}${endpointName ? ` (điểm ${endpointName})` : ''}.`
        : endpointName ? `Robot đã đến điểm ${endpointName}.` : 'Robot đã di chuyển đến điểm được giao.'
    }
    case 'SCAN': return 'Robot đã quét và ghi nhận dữ liệu.'
    case 'PROCESS_DATA': return 'Đã xử lý dữ liệu của nhiệm vụ.'
    case 'EVALUATE': return 'Đã kiểm tra điều kiện của quy trình.'
    case 'NOTIFY': return 'Đã gửi thông báo.'
    case 'DISPLAY': return 'Đã hiển thị thông tin.'
    case 'CAPTURE_IMAGE': return 'Đã chụp ảnh tại điểm được giao.'
    case 'END': return stepEndOutcome(step) === 'success'
      ? 'Nhiệm vụ đã hoàn thành thành công.'
      : 'Nhiệm vụ kết thúc không thành công.'
    default: return 'Đã thực hiện bước này.'
  }
}

function stepEndOutcome(step: DisplayJobStep): 'success' | 'failure' | null {
  const configuration = asRecord(step.configuration) ?? asRecord(step.parameters)
  const parameters = asRecord(configuration?.params) ?? configuration
  const configuredStatus = String(parameters?.result_status ?? parameters?.status ?? '').toUpperCase()
  if (['SUCCEEDED', 'SUCCESS', 'COMPLETED'].includes(configuredStatus)) return 'success'
  if (['FAILED', 'ERROR', 'CANCELLED', 'CANCELED'].includes(configuredStatus)) return 'failure'

  const name = step.name.toUpperCase()
  if (name.includes('SUCC') || name.includes('SUCCESS') || name.includes('THÀNH CÔNG')) return 'success'
  if (name.includes('FAIL') || name.includes('ERROR') || name.includes('LỖI') || name.includes('THẤT BẠI')) return 'failure'
  return null
}

function scopeFieldLabel(key: string) {
  const labels: Record<string, string> = {
    scope_type: 'Loại phạm vi',
    floor_id: 'Tầng',
    map_id: 'Bản đồ',
    target_shelves: 'Kệ được giao',
    shelves: 'Kệ được giao',
    target_endpoints: 'Điểm được giao',
    targets: 'Các điểm đích',
  }
  return labels[key] ?? displayName(key)
}

function scopeValueLabel(value: unknown): string {
  if (Array.isArray(value)) {
    const items = value.map((item) => {
      const record = asRecord(item)
      if (!record) return String(item)
      const label = record.name ?? record.label ?? record.code
      const id = record.shelf_id ?? record.endpoint_id ?? record.id
      if (typeof label === 'string' && id != null) return `${label} (${String(id)})`
      if (typeof label === 'string') return label
      if (id != null) return String(id)
      return Object.entries(record)
        .map(([key, field]) => `${scopeFieldLabel(key)}: ${scopeValueLabel(field)}`)
        .join(', ') || 'Thông tin phạm vi'
    })
    return `${items.length} mục${items.length ? ` · ${items.join(', ')}` : ''}`
  }
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value)
      .map(([key, field]) => `${scopeFieldLabel(key)}: ${scopeValueLabel(field)}`)
      .join(' · ') || 'Có dữ liệu'
  }
  return value == null || value === '' ? '—' : String(value)
}

function resourceNameForScope(key: string, value: unknown, names: ResourceNames): string | null {
  if (typeof value !== 'string') return null
  const normalizedKey = key.toLowerCase()
  if (normalizedKey.includes('endpoint')) return names.endpoints.get(value) ?? null
  if (normalizedKey.includes('shelf')) return names.shelves.get(value) ?? null
  if (normalizedKey === 'floor_id' || normalizedKey === 'floorid') return names.floors.get(value) ?? null
  if (normalizedKey === 'map_id' || normalizedKey === 'mapid') return names.maps.get(value) ?? null
  return null
}

function scopeValueLabelWithResources(key: string, value: unknown, names: ResourceNames): string {
  const resolved = resourceNameForScope(key, value, names)
  if (resolved) return resolved
  if (Array.isArray(value)) return value.map((item) => scopeValueLabelWithResources(key, item, names)).join(', ') || '—'
  const record = asRecord(value)
  if (!record) return scopeValueLabel(value)
  const name = record.name ?? record.label
  if (typeof name === 'string' && name.trim()) return name
  const id = record.shelf_id ?? record.shelfId ?? record.endpoint_id ?? record.endpointId ?? record.id
  if (typeof id === 'string') {
    const inferredKey = record.shelf_id || record.shelfId ? 'shelf_id' : record.endpoint_id || record.endpointId ? 'endpoint_id' : key
    return resourceNameForScope(inferredKey, id, names) ?? id
  }
  return scopeValueLabel(value)
}

function collectScopeIds(scope: Record<string, unknown> | null | undefined) {
  const ids = { endpoints: new Set<string>(), shelves: new Set<string>(), floors: new Set<string>(), maps: new Set<string>() }
  const visit = (key: string, value: unknown) => {
    if (Array.isArray(value)) return value.forEach((item) => visit(key, item))
    const record = asRecord(value)
    if (record) return Object.entries(record).forEach(([nestedKey, nestedValue]) => visit(nestedKey, nestedValue))
    if (typeof value !== 'string') return
    const lower = key.toLowerCase()
    if (lower.includes('endpoint')) ids.endpoints.add(value)
    else if (lower.includes('shelf')) ids.shelves.add(value)
    else if (lower === 'floor_id' || lower === 'floorid') ids.floors.add(value)
    else if (lower === 'map_id' || lower === 'mapid') ids.maps.add(value)
  }
  Object.entries(scope ?? {}).forEach(([key, value]) => visit(key, value))
  return ids
}

function unwrapData(value: unknown): Record<string, unknown> | null {
  const record = asRecord(value)
  return asRecord(record?.data) ?? record
}

function findResourceId(value: unknown, resource: 'endpoint' | 'shelf'): string | null {
  const record = asRecord(value)
  if (!record) return null
  const aliases = resource === 'endpoint'
    ? ['endpoint_id', 'endpointId', 'target_endpoint_id', 'targetEndpointId']
    : ['shelf_id', 'shelfId', 'target_shelf_id', 'targetShelfId']
  for (const key of aliases) {
    const candidate = record[key]
    if (typeof candidate === 'string' && candidate) return candidate
  }
  for (const nested of Object.values(record)) {
    const found = findResourceId(nested, resource)
    if (found) return found
  }
  return null
}

function priorityLabel(value?: string | null) {
  switch (normalizeStatus(value)) {
    case 'LOW': return 'Thấp'
    case 'MEDIUM': case 'NORMAL': return 'Trung bình'
    case 'HIGH': return 'Cao'
    case 'URGENT': case 'CRITICAL': return 'Khẩn cấp'
    default: return 'Chưa xác định'
  }
}

function statusLabel(value?: string | null) {
  switch (normalizeStatus(value)) {
    case 'PENDING': case 'QUEUED': return 'Chờ thực hiện'
    case 'ACCEPTED': return 'Đã tiếp nhận'
    case 'RUNNING': return 'Đang thực hiện'
    case 'WAITING': return 'Đang chờ dữ liệu'
    case 'COMPLETED': case 'SUCCEEDED': return 'Hoàn thành'
    case 'FAILED': case 'ERROR': return 'Thất bại'
    case 'CANCELLED': case 'CANCELED': return 'Đã hủy'
    case 'CANCEL_REQUESTED': return 'Đang yêu cầu hủy'
    default: return displayName(value || 'UNKNOWN')
  }
}

function statusStyle(value?: string | null) {
  switch (normalizeStatus(value)) {
    case 'COMPLETED': case 'SUCCEEDED': return 'border-emerald-300 bg-emerald-100 text-emerald-800'
    case 'RUNNING': case 'ACCEPTED': return 'border-blue-300 bg-blue-100 text-blue-800 animate-pulse'
    case 'WAITING': return 'border-amber-300 bg-amber-100 text-amber-800'
    case 'FAILED': case 'ERROR': return 'border-rose-300 bg-rose-100 text-rose-800'
    case 'CANCELLED': case 'CANCELED': return 'border-slate-300 bg-slate-100 text-slate-700'
    default: return 'border-violet-300 bg-violet-100 text-violet-800'
  }
}

function jobStepMatchesExecution(step: DisplayJobStep, currentStep: string, currentStepName?: string | null) {
  const normalizedCurrentStep = currentStep.toLowerCase()
  const identifiers = [
    stepIdentifier(step),
    String(step.id),
    step.taskStepId == null ? '' : String(step.taskStepId),
    step.sequenceNo == null ? '' : String(step.sequenceNo),
    step.sequence == null ? '' : String(step.sequence),
  ]
  return identifiers.some((identifier) => identifier.toLowerCase() === normalizedCurrentStep)
    || step.name.toLowerCase() === (currentStepName ?? '').toLowerCase()
}

function displayName(value: string) {
  return value.toLowerCase().replaceAll('_', ' ').replace(/\b\w/g, (character) => character.toUpperCase())
}

function patrolEvidenceLabel(value: string) {
  switch (value.trim().toUpperCase()) {
    case 'FALLEN_BOOK':
    case 'BOOK_FALLEN':
      return 'Sách đổ'
    case 'OBSTACLE':
    case 'UNKNOWN_OBSTACLE':
      return 'Vật cản'
    case 'WARNING':
      return 'Cảnh báo'
    default:
      return 'Quan sát khác'
  }
}

function patrolReportStatusLabel(value: unknown) {
  switch (String(value ?? '').trim().toUpperCase()) {
    case 'COMPLETED': return 'Hoàn tất'
    case 'PARTIAL': return 'Hoàn tất một phần'
    case 'FAILED': return 'Thất bại'
    default: return 'Chưa rõ'
  }
}

type PatrolEvidenceRecord = Record<string, unknown> & {
  evidence_id?: string
  object_key?: string | null
  category?: string | null
  observed_at?: string | null
  object_label?: string | null
  confidence?: number | null
  sensor_sources?: string[] | null
  classification_error?: string | null
  upload_status?: string | null
  robot_pose?: { x?: number; y?: number } | null
}

function PatrolEvidenceThumbnail({ jobId, evidence }: { jobId: string; evidence: PatrolEvidenceRecord }) {
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  useEffect(() => {
    const evidenceId = evidence.evidence_id
    if (!evidenceId || !evidence.object_key) return
    let active = true
    void apiGet<{ downloadUrl: string }>(
      `/api/workflow-data/patrol/evidence/${encodeURIComponent(evidenceId)}/download-url?jobId=${encodeURIComponent(jobId)}`,
    ).then((response) => { if (active) setImageUrl(response.downloadUrl) })
      .catch(() => { if (active) setImageUrl(null) })
    return () => { active = false }
  }, [evidence.evidence_id, evidence.object_key, jobId])

  return <figure className="min-w-0 border border-[#e2e5eb] bg-white">
    {imageUrl ? <img src={imageUrl} alt="Ảnh bằng chứng tuần tra" className="h-24 w-full object-cover" />
      : <div className="flex h-24 items-center justify-center bg-[#f5f6f8] text-[10px] text-[#89909d]">{evidence.object_key ? 'Đang tải ảnh…' : 'Không có ảnh'}</div>}
    <figcaption className="space-y-0.5 p-2 text-[10px] text-[#596174]">
      <span className="block truncate font-semibold text-[#252933]">{evidence.category ? patrolEvidenceLabel(evidence.category) : 'Ảnh chụp từ robot'}</span>
      {evidence.category === 'OBSTACLE' && <span className="block">AI dự đoán: {evidence.object_label || 'Không xác định'}{typeof evidence.confidence === 'number' ? ` (${Math.round(evidence.confidence * 100)}%)` : ''}</span>}
      {Array.isArray(evidence.sensor_sources) && evidence.sensor_sources.length > 0 && <span className="block">Cảm biến: {evidence.sensor_sources.join(', ')}</span>}
      {evidence.robot_pose && typeof evidence.robot_pose.x === 'number' && typeof evidence.robot_pose.y === 'number' && <span className="block">Vị trí: {evidence.robot_pose.x.toFixed(2)}, {evidence.robot_pose.y.toFixed(2)}</span>}
      {evidence.classification_error && <span className="block text-rose-700">Không thể nhận diện</span>}
      {evidence.upload_status === 'FAILED' && <span className="block text-rose-700">Không lưu được ảnh</span>}
      {evidence.observed_at && <span className="block">{formatProjectDateTime(evidence.observed_at)}</span>}
    </figcaption>
  </figure>
}

function progressForStep(stepIds: string[], events: StepEvent[]): StepProgress {
  let progress: StepProgress = 'pending'
  for (const event of events) {
    if (!stepIds.some((stepId) => stepId.toLowerCase() === String(event.currentStep ?? '').toLowerCase())) continue
    const status = normalizeStatus(event.status)
    if (status === 'RUNNING' || status === 'ACCEPTED') progress = 'running'
    else if (status === 'WAITING') progress = 'waiting'
    else if (status === 'STEP_COMPLETED') progress = 'completed'
    else if (status === 'STEP_FAILED') progress = 'failed'
  }
  return progress
}

function progressFromJobStepStatus(status?: string | null): StepProgress | null {
  switch (normalizeStatus(status)) {
    case 'RUNNING':
    case 'ACCEPTED':
      return 'running'
    case 'WAITING':
      return 'waiting'
    case 'COMPLETED':
    case 'SUCCEEDED':
    case 'STEP_COMPLETED':
      return 'completed'
    case 'FAILED':
    case 'ERROR':
    case 'STEP_FAILED':
      return 'failed'
    case 'PENDING':
    case 'QUEUED':
      return 'pending'
    default:
      return null
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function numericValue(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function readReportId(report: Record<string, unknown> | null) {
  const reportId = report?.reportId ?? report?.report_id ?? report?.ReportId
  return typeof reportId === 'string' && reportId.trim() ? reportId : null
}

function LiveJobDetail({ jobId }: { jobId: string }) {
  const navigate = useNavigate()
  const [job, setJob] = useState<BackendJob | null>(null)
  const [workflow, setWorkflow] = useState<BackendWorkflow | null>(null)
  const [jobSteps, setJobSteps] = useState<BackendJobStep[]>([])
  const [execution, setExecution] = useState<JobExecutionState | null>(null)
  const [events, setEvents] = useState<StepEvent[]>([])
  const [resourceNames, setResourceNames] = useState<ResourceNames>(emptyResourceNames)
  const [runtime, setRuntime] = useState<RobotRuntime | null>(null)
  const [map, setMap] = useState<OccupancyMapMetadata | null>(null)
  const [mapName, setMapName] = useState('')
  const [mapLoading, setMapLoading] = useState(false)
  const [mapError, setMapError] = useState<string | null>(null)
  const [inventoryScans, setInventoryScans] = useState<InventoryScanResult[]>([])
  const [waitInput, setWaitInput] = useState('')
  const waitChoices: WaitChoice[] = []
  const waitChoicesLoading = false
  const [eventPending, setEventPending] = useState(false)
  const [submittedWaitKey, setSubmittedWaitKey] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [openingReport, setOpeningReport] = useState(false)
  const [completingJob, setCompletingJob] = useState(false)
  const workflowKey = (workflow?.code ?? workflow?.type ?? '').trim().toUpperCase()
  const isLibraryPatrol = workflowKey === SystemWorkflowCode.LibraryPatrol
  const isBookshelfInventory = workflowKey === SystemWorkflowCode.BookshelfInventory
  const isReturnAndCharging = workflowKey === SystemWorkflowCode.RobotReturnAndCharging
  const runtimeId = 'real'
  const mapRuntimeId = 'real'

  useEffect(() => {
    let active = true
    let nextPoll: number | undefined

    const refresh = async () => {
      try {
        const jobResponse = await apiGet<BackendJob>(`/api/jobs/${jobId}`)
        if (!active) return
        const normalizedJob: BackendJob = {
          ...jobResponse,
          runtimeId: jobResponse.runtimeId ?? jobResponse.execution_mode ?? null,
          scopeContext: jobResponse.scopeContext ?? jobResponse.scope_context ?? null,
        }
        setJob(normalizedJob)
        const requests = await Promise.allSettled([
          jobResponse.workflowId
            ? apiGet<BackendWorkflow>(`/api/workflows/${jobResponse.workflowId}`)
            : Promise.resolve(null),
          apiGet<unknown>(`/api/jobs/${encodeURIComponent(jobId)}/steps`).then(parseBackendJobSteps),
          apiGet<JobExecutionState>(`/api/jobs/${jobId}/execution`),
          apiGet<StepEvent[]>(`/api/jobs/${jobId}/execution/events`),
        ])
        if (!active) return

        if (requests[0].status === 'fulfilled') setWorkflow(requests[0].value)
        else setError(requests[0].reason instanceof Error ? requests[0].reason.message : 'Không thể tải thông tin quy trình.')
        if (requests[1].status === 'fulfilled') setJobSteps(requests[1].value)
        else setError(requests[1].reason instanceof Error ? requests[1].reason.message : 'Không thể tải các bước nhiệm vụ.')
        if (requests[2].status === 'fulfilled') setExecution(requests[2].value)
        if (requests[3].status === 'fulfilled') setEvents(requests[3].value)
        if (requests[0].status === 'fulfilled' && requests[1].status === 'fulfilled'
          && (requests[2].status === 'fulfilled' || requests[3].status === 'fulfilled')) setError(null)

        const executionStatus = requests[2].status === 'fulfilled' ? requests[2].value.status : null
        if (isTerminalStatus(jobResponse.status) || isTerminalStatus(executionStatus)) return
      } catch (requestError) {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Không thể kết nối backend.')
      }

      if (active) nextPoll = window.setTimeout(refresh, 1200)
    }

    void refresh()
    return () => {
      active = false
      if (nextPoll !== undefined) window.clearTimeout(nextPoll)
    }
  }, [jobId])

  useEffect(() => {
    if (!job) return
    let active = true
    const ids = collectScopeIds(job.scopeContext)
    for (const step of jobSteps) {
      const endpointId = findResourceId(step.parameters, 'endpoint') ?? findResourceId(step.configuration, 'endpoint')
      const shelfId = findResourceId(step.parameters, 'shelf') ?? findResourceId(step.configuration, 'shelf')
      if (endpointId) ids.endpoints.add(endpointId)
      if (shelfId) ids.shelves.add(shelfId)
      step.events?.forEach((event) => {
        const eventEndpointId = findResourceId(event.data, 'endpoint')
        const eventShelfId = findResourceId(event.data, 'shelf')
        if (eventEndpointId) ids.endpoints.add(eventEndpointId)
        if (eventShelfId) ids.shelves.add(eventShelfId)
      })
    }
    const load = async () => {
      const resolve = async (kind: keyof ResourceNames, id: string) => {
        const path = kind === 'endpoints' ? `/api/endpoints/${encodeURIComponent(id)}`
          : kind === 'shelves' ? `/api/shelves/${encodeURIComponent(id)}`
            : kind === 'floors' ? `/api/floors/${encodeURIComponent(id)}`
              : `/api/maps/${encodeURIComponent(id)}`
        try {
          const item = unwrapData(await apiGet<unknown>(path))
          const name = item?.name
          return typeof name === 'string' && name.trim() ? [id, name.trim()] as const : null
        } catch { return null }
      }
      const groups = await Promise.all((Object.keys(ids) as (keyof ResourceNames)[]).map(async (kind) => [kind, await Promise.all([...ids[kind]].map((id) => resolve(kind, id)))] as const))
      if (!active) return
      const next = emptyResourceNames()
      groups.forEach(([kind, entries]) => entries.forEach((entry) => { if (entry) next[kind].set(entry[0], entry[1]) }))
      setResourceNames(next)
    }
    void load()
    return () => { active = false }
  }, [job, jobSteps])

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    setMap(null)
    setMapName('')
    setMapLoading(true)
    setMapError(null)
    const loadMap = async () => {
      try {
        const latest = await getLatestSavedRobotMap()
        const targetId = runtime?.telemetry?.activeMapId ?? latest?.id
        if (!targetId) throw new Error('Không tìm thấy bản đồ robot đang hoạt động hoặc bản đồ đã lưu.')
        const details = await getSavedRobotMapDetails(targetId)
        if (!active) return
        setMap(occupancyGridToMapMetadata(details.grid))
        setMapName(details.map.name)
      } catch (requestError) {
        if (!active) return
        if (requestError instanceof DOMException && requestError.name === 'AbortError') return
        setMap(null)
        setMapError(requestError instanceof Error ? requestError.message : 'Không tải được bản đồ.')
      } finally {
        if (active) setMapLoading(false)
      }
    }

    void loadMap()
    return () => {
      active = false
      controller.abort()
    }
  }, [runtime?.telemetry?.activeMapId])

  useEffect(() => {
    if ((workflow?.code ?? workflow?.type ?? '').toUpperCase() !== 'BOOKSHELF_INVENTORY' || !job) {
      setInventoryScans([])
      return
    }

    let active = true
    let nextPoll: number | undefined
    const refreshScans = async () => {
      try {
        const scans = await inventoryApi.getScans(jobId)
        if (active) setInventoryScans(scans)
      } catch {
        // Keep the last scan result visible while the robot or backend reconnects.
      }
      if (active) nextPoll = window.setTimeout(refreshScans, 1200)
    }

    void refreshScans()
    return () => {
      active = false
      if (nextPoll !== undefined) window.clearTimeout(nextPoll)
    }
  }, [jobId, job?.id, workflow?.type])

  useEffect(() => {
    let active = true
    let nextPoll: number | undefined
    const refreshRuntime = async () => {
      try {
        const nextRuntime = await apiGet<RobotRuntime>(
          `/api/robot-runtimes/${mapRuntimeId}`,
        )
        if (active) setRuntime(nextRuntime)
      } catch {
        if (active) setRuntime((current) => current ? { ...current, stale: true } : null)
      }
      if (active) nextPoll = window.setTimeout(refreshRuntime, 250)
    }
    void refreshRuntime()
    return () => {
      active = false
      if (nextPoll !== undefined) window.clearTimeout(nextPoll)
    }
  }, [])

  const orderedSteps: DisplayJobStep[] = useMemo(() => {
    const workflowSteps = [
      ...(workflow?.steps ?? []),
      ...(workflow?.tasks?.flatMap((task) => task.steps) ?? []),
    ]
    return jobSteps
      .slice()
      .sort((first, second) =>
        (first.sequenceNo ?? first.sequence ?? 0) - (second.sequenceNo ?? second.sequence ?? 0)
        || String(first.id).localeCompare(String(second.id), undefined, { numeric: true }),
      )
      .map((step, index) => ({
        ...step,
        sequence: step.sequenceNo ?? step.sequence ?? index + 1,
        type: step.stepType ?? step.type ?? 'UNKNOWN',
        name: workflowSteps.find((workflowStep) =>
          String(workflowStep.id) === String(step.workflowStepId ?? step.taskStepId),
        )?.name ?? step.name,
      }))
  }, [jobSteps, workflow])
  const currentStep = orderedSteps.find((step) =>
    jobStepMatchesExecution(step, String(execution?.currentStep ?? ''), execution?.currentStepName),
  )
  const terminalStatus = [job?.status, execution?.status].find(isTerminalStatus)
  const status = normalizeStatus(terminalStatus ?? job?.status ?? execution?.status)
  const successfulJob = ['COMPLETED', 'SUCCEEDED'].includes(normalizeStatus(terminalStatus))
  const returnChargingSteps = orderedSteps.filter((step) =>
    step.type.toUpperCase() !== 'END' || stepEndOutcome(step) !== 'failure',
  )
  const canCompleteReturnAndChargingJob = isReturnAndCharging
    && Boolean(job)
    && normalizeStatus(job?.status) === 'RUNNING'
    && returnChargingSteps.length > 0
    && returnChargingSteps.every((step) => {
      let progress = progressForStep([stepIdentifier(step), String(step.id), step.name], events)
      if (progress === 'pending') progress = progressFromJobStepStatus(step.status) ?? progress
      return progress === 'completed'
    })
  const visibleSteps = useMemo(() => orderedSteps.filter((step) => {
    if (step.type.toUpperCase() !== 'END') return true
    if (!terminalStatus) return false
    return stepEndOutcome(step) === (successfulJob ? 'success' : 'failure')
  }), [orderedSteps, terminalStatus, successfulJob])
  const executionSteps = useMemo(() => {
    const history: DisplayJobStep[] = []
    let previousIdentifier = ''
    for (const event of events) {
      const current = String(event.currentStep ?? '')
      if (!current || current.toLowerCase() === previousIdentifier.toLowerCase()) continue
      const matched = visibleSteps.find((step) => jobStepMatchesExecution(step, current))
      if (!matched) continue
      history.push({ ...matched, occurrenceKey: `${history.length}-${String(event.updatedAt ?? '')}` })
      previousIdentifier = current
    }
    // The execution stream records every transition. Keeping its order preserves loops,
    // e.g. Step 1 → 2 → 3 → 1 → 2, instead of collapsing them by workflow-step ID.
    return history.length > 0 ? history : visibleSteps
  }, [events, visibleSteps])
  const jobInProgress = status === 'ACCEPTED' || status === 'RUNNING' || status === 'WAITING' || status === 'CANCEL_REQUESTED'
  const liveRobotPose = runtime?.telemetry?.pose ?? null
  const expectedEventType = execution?.expectedEventType?.trim().toUpperCase() ?? ''
  const waitKey = `${execution?.executionId ?? ''}:${execution?.currentStep ?? ''}:${expectedEventType}`
  const waitAlreadySubmitted = submittedWaitKey === waitKey
  const isAiScanning = isBookshelfInventory && jobInProgress && currentStep?.type.toUpperCase() === 'SCAN'
  const patrolResults = events.map((event) => asRecord(event.result)).filter((result): result is Record<string, unknown> => result !== null)
  const patrolCaptureAttempts = patrolResults
    .filter((result) => String(result.action ?? '').toUpperCase() === 'CAPTURE_PATROL_ENDPOINT')
    .map((result) => asRecord(result.data))
    .filter((result): result is Record<string, unknown> => result !== null)
  const latestPatrolCapture = patrolCaptureAttempts[patrolCaptureAttempts.length - 1] ?? null
  const patrolReport = patrolResults
    .filter((result) => String(result.action ?? '').toUpperCase() === 'GENERATE_PATROL_REPORT')
    .map((result) => asRecord(result.data))
    .find((result) => result !== null) ?? null
  const patrolEvidenceItems = useMemo(() => {
    const records = [
      ...(Array.isArray(patrolReport?.images) ? patrolReport.images : []),
      ...(Array.isArray(patrolReport?.endpoint_captures) ? patrolReport.endpoint_captures : []),
      ...(Array.isArray(patrolReport?.observations) ? patrolReport.observations : []),
    ].map(asRecord).filter((item): item is PatrolEvidenceRecord => item !== null)
    const unique = new Map<string, PatrolEvidenceRecord>()
    records.forEach((item) => {
      if (item.evidence_id) unique.set(String(item.evidence_id), { ...unique.get(String(item.evidence_id)), ...item })
    })
    return [...unique.values()]
  }, [patrolReport])
  const inventoryReport = patrolResults
    .filter((result) => String(result.action ?? '').toUpperCase() === 'GENERATE_REPORT')
    .map((result) => asRecord(result.data))
    .find((result) => result !== null) ?? null
  const inventoryReportDetails = asRecord(inventoryReport?.details)
  const taskReportType = isBookshelfInventory ? 'inventory' : isLibraryPatrol ? 'patrol' : null
  const taskReportId = taskReportType === 'inventory'
    ? readReportId(inventoryReport)
    : taskReportType === 'patrol'
      ? readReportId(patrolReport)
      : null

  const openTaskReport = async () => {
    if (!job || !taskReportType || !successfulJob || openingReport) return
    setOpeningReport(true)
    setActionError(null)
    try {
      const reportId = taskReportId ?? (taskReportType === 'inventory'
        ? await reportApi.findInventoryReportIdByJobId(jobId)
        : await reportApi.findPatrolReportIdByJobId(jobId))
      if (!reportId) throw new Error('Không tìm thấy báo cáo của nhiệm vụ đã hoàn thành.')
      navigate(`/reports/${taskReportType}/${encodeURIComponent(reportId)}`)
    } catch (requestError) {
      setActionError(requestError instanceof Error ? requestError.message : 'Không thể mở báo cáo của nhiệm vụ.')
    } finally {
      setOpeningReport(false)
    }
  }

  const completeReturnAndChargingJob = async () => {
    if (!canCompleteReturnAndChargingJob || completingJob) return
    setCompletingJob(true)
    setActionError(null)
    try {
      await apiPost<void>(`/api/jobs/${encodeURIComponent(jobId)}/complete`)
      setJob((current) => current
        ? { ...current, status: 'COMPLETED', completedAt: new Date().toISOString() }
        : current)
    } catch (requestError) {
      setActionError(requestError instanceof Error ? requestError.message : 'Không thể cập nhật trạng thái nhiệm vụ.')
    } finally {
      setCompletingJob(false)
    }
  }

  const submitWaitEvent = async (value: string) => {
    const selected = value.trim()
    if (!selected || !expectedEventType || eventPending || waitAlreadySubmitted) return
    setEventPending(true)
    setActionError(null)
    try {
      await apiPost(`/api/jobs/${jobId}/execution/events`, {
        eventType: expectedEventType,
        data: { value: selected },
      })
      setSubmittedWaitKey(waitKey)
      setWaitInput('')
    } catch (requestError) {
      setActionError(requestError instanceof Error ? requestError.message : 'Không thể gửi lựa chọn cho quy trình.')
    } finally {
      setEventPending(false)
    }
  }

  if (!job && error) {
    return (
      <div className="min-h-screen bg-[#0c0d10] p-6 text-white">
        <button type="button" onClick={() => navigate(-1)} className="inline-flex items-center gap-2 text-sm text-white/65 hover:text-white"><ArrowLeft className="h-4 w-4" />Quay lại</button>
        <section role="alert" className="mx-auto mt-10 max-w-2xl border border-rose-400/30 bg-rose-500/10 p-6">
          <h1 className="text-lg font-semibold">Không thể mở trình theo dõi nhiệm vụ</h1>
          <p className="mt-2 text-sm text-white/65">{error}. Hãy kiểm tra backend đang chạy và VITE_API_BASE_URL trỏ đúng địa chỉ.</p>
        </section>
      </div>
    )
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#f3f8ff] text-[#172033]">
      <header className="flex min-h-16 shrink-0 items-center border-b border-[#dbeafe] bg-white px-5 py-3 shadow-sm">
        <div className="flex min-w-0 items-center gap-3">
          <button type="button" onClick={() => navigate(-1)} aria-label="Quay lại" title="Quay lại" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#dbeafe] bg-[#f8fbff] text-[#2563eb] transition hover:bg-[#eff6ff]"><ArrowLeft className="h-4 w-4" /></button>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#64748b]">Chi tiết nhiệm vụ</p>
            <h1 className="truncate text-base font-semibold text-[#172033]">{job?.workflowName ?? 'Đang tải nhiệm vụ…'}</h1>
          </div>
        </div>
        {successfulJob && taskReportType && (
          <button
            type="button"
            disabled={openingReport}
            onClick={() => void openTaskReport()}
            className="ml-auto inline-flex h-9 shrink-0 items-center gap-2 rounded-lg bg-primary px-3 text-xs font-semibold text-white transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60 sm:px-4 sm:text-sm"
          >
            {openingReport ? <RefreshCw className="h-4 w-4 animate-spin" /> : <FileBarChart className="h-4 w-4" />}
            {openingReport ? 'Đang mở báo cáo…' : 'Xem báo cáo của nhiệm vụ'}
          </button>
        )}
        {canCompleteReturnAndChargingJob && (
          <button
            type="button"
            disabled={completingJob}
            onClick={() => void completeReturnAndChargingJob()}
            className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60 sm:px-4 sm:text-sm"
          >
            {completingJob ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {completingJob ? 'Đang cập nhật…' : 'Đã sạc đầy pin cho Robot'}
          </button>
        )}
      </header>

      <div className="grid min-h-0 flex-1 overflow-hidden grid-rows-[minmax(360px,1fr)_minmax(420px,auto)_minmax(440px,auto)] lg:grid-cols-[320px_minmax(0,1fr)_430px] lg:grid-rows-1">
        <aside className="min-h-0 overflow-y-auto overscroll-contain border-b border-[#dbeafe] bg-white p-4 text-[#252933] lg:col-start-1 lg:border-b-0 lg:border-r">
          {job && (
            <section className="rounded-xl border border-[#d9dce5] bg-white p-3.5 shadow-sm">
              <h2 className="text-sm font-semibold text-[#252933]">Thông tin nhiệm vụ</h2>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5 text-xs">
                <div className="min-w-0">
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-[#79808d]">Quy trình</dt>
                  <dd className="mt-0.5 break-words text-[#343a45]">{workflow?.name ?? job.workflowName ?? '—'}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-[#79808d]">Ưu tiên</dt>
                  <dd className="mt-0.5 text-[#343a45]">{priorityLabel(job.priority)}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-[#79808d]">Trạng thái</dt>
                  <dd className={`mt-1 inline-flex rounded-full border px-2 py-0.5 text-[11px] font-bold ${statusStyle(job.status || status)}`}>{statusLabel(job.status || status)}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-[#79808d]">Robot</dt>
                  <dd className="mt-0.5 break-words text-[#343a45]">{job.robotName || 'Chưa phân công'}</dd>
                </div>
                <div><dt className="text-[10px] font-medium uppercase tracking-wide text-[#79808d]">Ngày tạo</dt><dd className="mt-0.5 text-[#343a45]">{formatProjectDateTime(job.createdAt)}</dd></div>
                <div><dt className="text-[10px] font-medium uppercase tracking-wide text-[#79808d]">Bắt đầu</dt><dd className="mt-0.5 text-[#343a45]">{formatProjectDateTime(job.startedAt)}</dd></div>
                <div className="col-span-2"><dt className="text-[10px] font-medium uppercase tracking-wide text-[#79808d]">Kết thúc</dt><dd className="mt-0.5 text-[#343a45]">{formatProjectDateTime(job.completedAt)}</dd></div>
                <div className="col-span-2 border-t border-[#edf0f3] pt-2"><dt className="text-[10px] font-medium uppercase tracking-wide text-[#79808d]">Mô tả</dt><dd className="mt-0.5 whitespace-pre-wrap text-[#343a45]">{job.description || 'Không có mô tả.'}</dd></div>
              </dl>
              {!isReturnAndCharging && <div className="mt-3 border-t border-[#edf0f3] pt-3">
                <h3 className="text-xs font-semibold text-[#252933]">Phạm vi phân công</h3>
                {job.scopeContext && Object.keys(job.scopeContext).length > 0 ? <dl className="mt-2 space-y-2">{Object.entries(job.scopeContext).map(([key, value]) => <div key={key} className="grid grid-cols-[minmax(90px,0.65fr)_minmax(0,1fr)] gap-2 text-[11px]"><dt className="text-[#79808d]">{scopeFieldLabel(key)}</dt><dd className="break-words font-medium text-[#343a45]">{scopeValueLabelWithResources(key, value, resourceNames)}</dd></div>)}</dl> : <p className="mt-1 text-[11px] text-[#79808d]">Chưa có phạm vi phân công.</p>}
              </div>}
            </section>
          )}
        </aside>

        <main className="flex min-h-[360px] min-w-0 flex-col lg:col-start-2 lg:min-h-0">
          <div className="m-4 flex min-h-[420px] min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-[#dbeafe] bg-white shadow-[0_10px_30px_rgba(37,99,235,0.08)] lg:min-h-0">
            <div className="shrink-0 border-b border-[#e5effd] bg-[#f8fbff] px-5 py-3.5">
              <div>
                <h2 className="text-sm font-semibold text-[#1e3a5f]">Bản đồ 2D</h2>
                <p className="mt-0.5 text-xs text-[#64748b]">{mapName || (mapLoading ? 'Đang tải bản đồ…' : 'Không gian thư viện')}</p>
              </div>
            </div>
            <div className="min-h-[340px] flex-1 overflow-hidden bg-[#edf4fb] p-3 sm:p-4 lg:min-h-0">
              {map ? (
                <div className="h-full min-h-[316px] overflow-hidden rounded-lg border border-[#244653] bg-[#0b1820] shadow-inner lg:min-h-0">
                  <OperationsMap2D
                    map={map}
                    robot={liveRobotPose ?? undefined}
                    path={runtime?.telemetry?.plannedPath}
                    interactive={false}
                    onDraftChange={() => undefined}
                  />
                </div>
              ) : (
                <div className="grid h-full min-h-[316px] place-items-center rounded-lg border border-[#244653] bg-[#0b1820] px-6 text-center text-sm text-[#cbd5e1] lg:min-h-0">
                  {mapLoading ? 'Đang tải bản đồ…' : mapError ?? 'Không tải được bản đồ.'}
                </div>
              )}
            </div>
          </div>
        </main>

        <aside className="flex min-h-[440px] min-w-0 flex-col border-t border-[#dbeafe] bg-white text-[#252933] lg:col-start-3 lg:min-h-0 lg:border-l lg:border-t-0">
          <div className="shrink-0 border-b border-[#e5effd] bg-[#f8fbff] px-5 py-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#64748b]">Quy trình thực thi</p>
            <h2 className="mt-1 break-words text-base font-semibold text-[#1e3a5f]">{workflow?.name ?? job?.workflowName ?? 'Quy trình'}</h2>
            {currentStep && jobInProgress && (
              <div className="mt-4 border-l-2 border-amber-500 bg-amber-50 px-3 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-800">Robot đang thực hiện</p>
                <p className="mt-1 text-sm font-semibold text-[#252933]">{currentStep.sequence}. {currentStep.name}</p>
              </div>
            )}
            {status === 'WAITING' && expectedEventType && (
              <div className="mt-4 border border-cyan-200 bg-cyan-50 px-3 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-cyan-800">
                  Quy trình đang chờ lựa chọn của bạn
                </p>
                <p className="mt-1 text-xs text-[#465164]">{displayName(expectedEventType)} · chọn hoặc nhập để workflow tiếp tục.</p>
                {waitAlreadySubmitted ? (
                  <p className="mt-3 text-xs font-medium text-emerald-700">Đã nhận lựa chọn. Workflow đang chạy tiếp…</p>
                ) : (
                  <>
                    {(execution?.allowedValues?.length ?? 0) > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {execution?.allowedValues?.map((value) => (
                          <button key={value} type="button" onClick={() => void submitWaitEvent(value)} disabled={eventPending}
                            className="border border-cyan-700 bg-white px-3 py-2 text-xs font-semibold text-cyan-900 hover:bg-cyan-100 disabled:cursor-wait disabled:opacity-50">
                            {eventPending ? 'Đang gửi…' : displayName(value)}
                          </button>
                        ))}
                      </div>
                    )}
                    {waitChoicesLoading && <p className="mt-3 text-xs text-[#687386]">Đang tải lựa chọn demo…</p>}
                    {waitChoices.length > 0 && (
                      <div className="mt-3 space-y-2">
                        {waitChoices.map((choice) => (
                          <button key={choice.value} type="button" onClick={() => void submitWaitEvent(choice.value)} disabled={eventPending}
                            className="flex w-full items-center justify-between gap-3 border border-[#c8dce7] bg-white px-3 py-2 text-left hover:bg-cyan-100 disabled:cursor-wait disabled:opacity-50">
                            <span className="min-w-0">
                              <span className="block truncate text-xs font-semibold text-[#252933]">{choice.label}</span>
                              {choice.detail && <span className="mt-0.5 block truncate text-[10px] text-[#687386]">{choice.detail}</span>}
                            </span>
                            <Send className="h-3.5 w-3.5 shrink-0 text-cyan-800" />
                          </button>
                        ))}
                      </div>
                    )}
                    {!execution?.allowedValues?.length && !waitChoicesLoading && waitChoices.length === 0 && (
                      <form className="mt-3 flex gap-2" onSubmit={(event) => { event.preventDefault(); void submitWaitEvent(waitInput) }}>
                        <input value={waitInput} onChange={(event) => setWaitInput(event.target.value)}
                          aria-label="Workflow choice" placeholder={expectedEventType === 'BOOK_SELECTED' ? 'Book ID' : expectedEventType === 'FACILITY_SELECTED' ? 'Facility ID' : 'Giá trị lựa chọn'}
                          className="h-9 min-w-0 flex-1 border border-[#cbd2dc] bg-white px-2.5 text-xs text-[#252933] outline-none focus:border-cyan-700" />
                        <button type="submit" disabled={!waitInput.trim() || eventPending}
                          className="inline-flex h-9 items-center gap-1.5 bg-cyan-800 px-3 text-xs font-semibold text-white hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50">
                          <Send className="h-3.5 w-3.5" />{eventPending ? 'Đang gửi…' : 'Gửi'}
                        </button>
                      </form>
                    )}
                  </>
                )}
              </div>
            )}
            {error && <p className="mt-3 text-xs text-rose-600">{error}</p>}
            {actionError && <p role="alert" className="mt-3 border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{actionError}</p>}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
            {isBookshelfInventory && (
              <section className="mb-4 border border-[#d9dce5] bg-white p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-sm font-semibold text-[#252933]">Kiểm kê kệ sách</h2>
                  {inventoryReport && job && (
                    <Link
                      to={`/inventory-results?jobId=${encodeURIComponent(jobId)}&runtimeId=${encodeURIComponent(runtimeId)}`}
                      className="text-xs font-semibold text-primary hover:underline"
                    >Xem báo cáo đầy đủ</Link>
                  )}
                </div>
                {inventoryReport ? (
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <InventoryMetric label="Kệ" value={inventoryReport.totalShelves} />
                    <InventoryMetric label="Mã QR" value={inventoryReport.totalBooksScanned} />
                    <InventoryMetric label="Đúng vị trí" value={inventoryReport.totalAvailable} />
                    <InventoryMetric label="Sai vị trí" value={inventoryReport.totalMisplaced} />
                    <InventoryMetric label="Thiếu" value={inventoryReport.totalMissing} />
                    <InventoryMetric label="Chưa xác định" value={inventoryReport.totalUnknown} />
                    <InventoryMetric label="Trùng mã" value={Array.isArray(inventoryReportDetails?.ambiguous_qr_codes) ? inventoryReportDetails.ambiguous_qr_codes.length : 0} />
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-[#89909d]">Tóm tắt kệ và mã QR sẽ hiển thị khi báo cáo kiểm kê sẵn sàng.</p>
                )}
                <div className="mt-3 border border-[#e2e5eb] bg-[#fafbfc] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold">Kết quả AI đọc barcode</h3>
                    <span className="text-[10px] text-[#687386]">{inventoryScans.length} mã</span>
                  </div>
                  {inventoryScans.length > 0 ? (
                    <ul className="mt-2 space-y-1.5">
                      {[...inventoryScans].slice(-5).reverse().map((scan) => (
                        <li key={`${scan.barcode}-${scan.scannedAt}`} className="flex items-center justify-between gap-2 border-t border-[#e7e9ee] pt-1.5 text-[10px]">
                          <span className="min-w-0 truncate font-mono font-semibold">{scan.barcode}</span>
                          <span className="shrink-0 text-[#687386]">
                            {inventoryScanLabel(scan)}
                            {scan.levelNumber ? ` · Tầng ${scan.levelNumber}` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-[10px] text-[#687386]">
                      {isAiScanning ? 'Camera IMX500 đang quét QR/barcode trên kệ…' : 'Chưa có barcode nào được camera ghi nhận.'}
                    </p>
                  )}
                </div>
              </section>
            )}
            {isLibraryPatrol && (
              <section className="mb-4 border border-[#d9dce5] bg-white p-3.5">
                {patrolReport ? (
                  <div className="mt-3 border-t border-[#edf0f3] pt-3">
                    <div className="mb-3 flex items-center justify-between gap-3 text-xs">
                      <p className="font-semibold text-[#252933]">Ảnh tuần tra</p>
                      <span className="text-[#687386]">{patrolReportStatusLabel(patrolReport.status)} · {patrolEvidenceItems.length} mục</span>
                    </div>
                    {patrolEvidenceItems.length > 0 ? (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
                        {patrolEvidenceItems.map((evidence) => <PatrolEvidenceThumbnail key={String(evidence.evidence_id)} jobId={jobId} evidence={evidence} />)}
                      </div>
                    ) : (
                      <div className="border border-dashed border-[#cfd3dd] px-3 py-4 text-center text-xs text-[#89909d]">
                        <p>Chưa có ảnh được lưu. Kiểm tra camera và cấu hình lưu trữ R2.</p>
                        {latestPatrolCapture && (
                          <p className="mt-2 text-rose-700">
                            Capture: {String(latestPatrolCapture.capture_status ?? 'UNKNOWN')}
                            {typeof latestPatrolCapture.message === 'string' && latestPatrolCapture.message.trim()
                              ? ` · ${latestPatrolCapture.message}` : ''}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ) : null}
              </section>
            )}
            {executionSteps.length ? (
              <ol className="space-y-2">
                {executionSteps.map((step, index) => {
                  const identifier = stepIdentifier(step)
                let progress = progressForStep([identifier, String(step.id), step.name], events)
                if (progress === 'pending') {
                  progress = progressFromJobStepStatus(step.status) ?? progress
                }
                  if (progress === 'pending' && execution?.currentStep
                    && identifier.toLowerCase() === execution.currentStep.toLowerCase()) {
                    const currentStatus = normalizeStatus(execution.status)
                    progress = currentStatus === 'WAITING' ? 'waiting'
                      : currentStatus === 'STEP_COMPLETED' ? 'completed'
                        : currentStatus === 'STEP_FAILED' || currentStatus === 'FAILED' ? 'failed'
                          : 'running'
                  }
                  const isCurrent = currentStep?.id === step.id && jobInProgress
                  const style = progress === 'running' || progress === 'waiting'
                    ? 'border-amber-300 bg-amber-50 shadow-[0_0_0_2px_rgba(245,158,11,0.11)]'
                    : progress === 'completed'
                      ? 'border-emerald-200 bg-emerald-50/70'
                      : progress === 'failed'
                        ? 'border-rose-200 bg-rose-50'
                        : 'border-[#e1e4e9] bg-white'
                  return (
                    <li key={`${step.id}-${step.occurrenceKey ?? index}`} aria-current={isCurrent ? 'step' : undefined} className={`relative flex gap-3 border px-3 py-3 transition-colors ${style} ${isCurrent ? 'animate-pulse' : ''}`}>
                      <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${progress === 'completed' ? 'bg-emerald-600 text-white' : progress === 'failed' ? 'bg-rose-600 text-white' : progress === 'running' || progress === 'waiting' ? 'bg-amber-500 text-white' : 'bg-[#eef0f4] text-[#687386]'}`}>
                        {progress === 'completed' ? <Check className="h-4 w-4" />
                          : progress === 'failed' ? <XCircle className="h-4 w-4" />
                            : progress === 'running' || progress === 'waiting' ? <Activity className="h-4 w-4" />
                              : <Circle className="h-3.5 w-3.5" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#79808d]">Step {step.sequence} · {displayName(step.type)}</p>
                          {isCurrent && <span className="shrink-0 text-[9px] font-bold uppercase tracking-wide text-amber-800">Hiện tại</span>}
                        </div>
                        <h3 className="mt-1 break-words text-sm font-semibold text-[#252933]">{step.name}</h3>
                        {progress === 'waiting' && <p className="mt-1 text-[11px] text-amber-800">Đang chờ dữ liệu</p>}
                        {(step.events?.length ?? 0) > 0 && (
                          <div className="mt-2 border-l-2 border-sky-200 pl-2.5">
                            <p className="text-[10px] font-semibold uppercase tracking-wide text-sky-800">Hoạt động</p>
                            <ul className="mt-1 space-y-1">
                              {step.events!.map((event) => {
                                return (
                                  <li key={event.id} className="text-[11px] text-[#465164]">
                                    {stepEventMessage(event, step, resourceNames)}
                                  </li>
                                )
                              })}
                            </ul>
                          </div>
                        )}
                        {step.type.toUpperCase() === 'CAPTURE_IMAGE' && (() => {
                          const stepIds = [identifier, String(step.id), step.name].map((value) => value.toLowerCase())
                          const matchedEvent = [...events].reverse().find(
                            (ev) => stepIds.includes(String(ev.currentStep ?? '').toLowerCase()) && asRecord(ev.result)?.object_key,
                          )
                          const res = matchedEvent ? asRecord(matchedEvent.result) : null
                          if (!res || typeof res.evidence_id !== 'string' || typeof res.object_key !== 'string') return null
                          return (
                            <div className="mt-2 max-w-[220px]">
                              <PatrolEvidenceThumbnail
                                jobId={jobId}
                                evidence={{
                                  evidence_id: res.evidence_id,
                                  object_key: res.object_key,
                                  observed_at: typeof res.captured_at === 'string' ? res.captured_at : null,
                                  upload_status: typeof res.upload_status === 'string' ? res.upload_status : null,
                                }}
                              />
                            </div>
                          )
                        })()}
                      </div>
                    </li>
                  )
                })}
              </ol>
            ) : (
              <div className="border border-dashed border-[#cfd3dd] bg-white px-4 py-8 text-center text-sm text-[#687386]">
                {job ? 'Đang tải các bước quy trình…' : 'Đang kết nối với nhiệm vụ…'}
              </div>
            )}
            {execution?.error && <div className="mt-4 border border-rose-200 bg-rose-50 px-3 py-3 text-xs text-rose-800">{execution.error}</div>}
            <p className="mt-4 text-center text-[10px] text-[#89909d]">Tiến độ được tự động cập nhật khi nhiệm vụ đang chạy.</p>
          </div>
        </aside>
      </div>
    </div>
  )
}

function InventoryMetric({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="border border-[#edf0f3] bg-[#fafbfc] px-2.5 py-2">
      <span className="block text-[10px] font-medium uppercase tracking-wide text-[#79808d]">{label}</span>
      <span className="mt-1 block text-sm font-semibold text-[#252933]">{numericValue(value) ?? 0}</span>
    </div>
  )
}

export default LiveJobDetail
