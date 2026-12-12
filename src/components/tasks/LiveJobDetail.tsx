import { useEffect, useMemo, useState } from 'react'
import { Activity, ArrowLeft, Check, Circle, Send, XCircle } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { apiGet, apiPost, type BackendJob, type BackendJobStep, type BackendJobStepEvent, type BackendWorkflow, type JobExecutionState, type RobotRuntime } from '@/lib/jobApi'
import { inventoryApi, type InventoryScanResult } from '@/lib/inventoryApi'
import { formatProjectDateTime } from '@/lib/dateTime'
import OperationsMap2D from '@/features/maps/components/OperationsMap2D'
import RealtimeCamera from '@/features/maps/components/RealtimeCamera'
import {
  getLatestSavedRobotMap,
  getSavedRobotMapDetails,
} from '@/features/maps/api/runtimeApi'
import type { OccupancyMapMetadata } from '@/features/maps/types/runtime'
import { occupancyGridToMapMetadata } from '@/features/maps/utils/occupancyGrid'

type StepEvent = JobExecutionState
type StepProgress = 'pending' | 'running' | 'waiting' | 'completed' | 'failed'
type WaitChoice = { value: string; label: string; detail?: string }

function normalizeStatus(value?: string | null) {
  return String(value ?? 'UNKNOWN').trim().toUpperCase()
}

function isTerminalStatus(value?: string | null) {
  return ['COMPLETED', 'SUCCEEDED', 'FAILED', 'CANCELLED'].includes(normalizeStatus(value))
}

function inventoryScanLabel(scan: InventoryScanResult) {
  const scanStatus = scan.status?.trim().toUpperCase()
  if (scanStatus === 'AMBIGUOUS') return 'Mã trùng trên nhiều tầng'
  if (scanStatus === 'MISPLACED' || scan.misplaced) return 'Sai kệ'
  if (scanStatus === 'SCANNED') return 'Đang xác minh'
  if (scanStatus === 'UNKNOWN' || !scan.known) return 'Không có trong CSDL'
  return 'Đã nhận diện'
}

type DisplayJobStep = BackendJobStep & { sequence: number; type: string }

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

function jobStepEventSummary(data: unknown) {
  if (typeof data === 'string') return data.trim() || null
  const record = asRecord(data)
  if (!record) return null
  const parts = Object.entries(record)
    .filter(([, value]) => ['string', 'number', 'boolean'].includes(typeof value))
    .slice(0, 3)
    .map(([key, value]) => `${displayName(key)}: ${String(value)}`)
  return parts.length ? parts.join(' · ') : null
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

function LiveJobDetail({ jobId }: { jobId: string }) {
  const navigate = useNavigate()
  const [job, setJob] = useState<BackendJob | null>(null)
  const [workflow, setWorkflow] = useState<BackendWorkflow | null>(null)
  const [jobSteps, setJobSteps] = useState<BackendJobStep[]>([])
  const [execution, setExecution] = useState<JobExecutionState | null>(null)
  const [events, setEvents] = useState<StepEvent[]>([])
  const [runtime, setRuntime] = useState<RobotRuntime | null>(null)
  const [map, setMap] = useState<OccupancyMapMetadata | null>(null)
  const [mapName, setMapName] = useState('')
  const [mapLoading, setMapLoading] = useState(false)
  const [mapError, setMapError] = useState<string | null>(null)
  const [inventoryScans, setInventoryScans] = useState<InventoryScanResult[]>([])
  const [waitInput, setWaitInput] = useState('')
  const [waitChoices, setWaitChoices] = useState<WaitChoice[]>([])
  const [waitChoicesLoading, setWaitChoicesLoading] = useState(false)
  const [eventPending, setEventPending] = useState(false)
  const [submittedWaitKey, setSubmittedWaitKey] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const workflowKey = (workflow?.code ?? workflow?.type ?? '').toUpperCase()
  const isLibraryPatrol = workflowKey === 'LIBRARY_PATROL'
  const isBookshelfInventory = workflowKey === 'BOOKSHELF_INVENTORY'
  const runtimeId = (execution?.runtimeId || job?.runtimeId || 'sim').trim().toLowerCase() === 'real'
    ? 'real'
    : 'sim'
  // The task detail always visualizes the active map and pose of the physical
  // robot, matching Dispatch Workflow's real-runtime map behaviour.
  const mapRuntimeId = 'real'

  useEffect(() => {
    let active = true
    let nextPoll: number | undefined

    const refresh = async () => {
      try {
        const jobResponse = await apiGet<BackendJob>(`/api/jobs/${jobId}`)
        if (!active) return
        setJob(jobResponse)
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
        const scans = await inventoryApi.getScans(jobId, runtimeId)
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
  }, [jobId, job?.id, runtimeId, workflow?.type])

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

  useEffect(() => {
    const eventType = execution?.expectedEventType?.trim().toUpperCase()
    if (normalizeStatus(execution?.status) !== 'WAITING' || runtimeId !== 'sim'
      || !eventType || !['BOOK_SELECTED', 'FACILITY_SELECTED'].includes(eventType)) {
      setWaitChoices([])
      setWaitChoicesLoading(false)
      return
    }

    let active = true
    setWaitChoicesLoading(true)
    const path = eventType === 'BOOK_SELECTED'
      ? '/api/workflow-data/simulation/books/search'
      : '/api/workflow-data/simulation/facilities/search'
    apiGet<{ books?: { bookId: string; title: string; author?: string }[]; facilities?: { facilityId: string; name: string; type?: string }[] }>(path)
      .then((result) => {
        if (!active) return
        const choices = eventType === 'BOOK_SELECTED'
          ? (result.books ?? []).map((book) => ({ value: book.bookId, label: book.title, detail: book.author }))
          : (result.facilities ?? []).map((facility) => ({ value: facility.facilityId, label: facility.name, detail: facility.type }))
        setWaitChoices(choices)
      })
      .catch(() => { if (active) setWaitChoices([]) })
      .finally(() => { if (active) setWaitChoicesLoading(false) })
    return () => { active = false }
  }, [execution?.expectedEventType, execution?.status, runtimeId])

  const orderedSteps = useMemo(() => {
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
      }))
  }, [jobSteps])
  const currentStep = orderedSteps.find((step) =>
    jobStepMatchesExecution(step, String(execution?.currentStep ?? ''), execution?.currentStepName),
  )
  const status = normalizeStatus(execution?.status ?? job?.status)
  const jobInProgress = status === 'ACCEPTED' || status === 'RUNNING' || status === 'WAITING' || status === 'CANCEL_REQUESTED'
  const liveRobotPose = runtime?.telemetry?.pose ?? null
  const expectedEventType = execution?.expectedEventType?.trim().toUpperCase() ?? ''
  const waitKey = `${execution?.executionId ?? ''}:${execution?.currentStep ?? ''}:${expectedEventType}`
  const waitAlreadySubmitted = submittedWaitKey === waitKey
  const isAiScanning = isBookshelfInventory && jobInProgress && currentStep?.type.toUpperCase() === 'SCAN'
  const isPatrolCapturing = isLibraryPatrol && jobInProgress && currentStep?.type.toUpperCase() === 'MOVE'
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
  const latestCoverage = patrolResults
    .filter((result) => String(result.action ?? '').toUpperCase() === 'UPDATE_PATH_COVERAGE')
    .map((result) => asRecord(result.data)?.coverage)
    .map(asRecord)
    .find((result) => result !== null) ?? null
  const inventoryReport = patrolResults
    .filter((result) => String(result.action ?? '').toUpperCase() === 'GENERATE_REPORT')
    .map((result) => asRecord(result.data))
    .find((result) => result !== null) ?? null
  const inventoryReportDetails = asRecord(inventoryReport?.details)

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

  useEffect(() => {
    if (runtimeId !== 'sim' || status !== 'WAITING' || !expectedEventType
      || waitAlreadySubmitted || eventPending) return

    let automaticValue: string | undefined
    if (expectedEventType === 'BOOK_SELECTED' || expectedEventType === 'FACILITY_SELECTED') {
      if (expectedEventType === 'BOOK_SELECTED' && execution?.expectedBookId) {
        automaticValue = execution.expectedBookId
      } else {
        if (waitChoicesLoading) return
        automaticValue = waitChoices[0]?.value
      }
    } else if (expectedEventType === 'BOOK_ACTION' || expectedEventType === 'MAP_ACTION') {
      automaticValue = execution?.allowedValues?.includes('START_GUIDANCE') ? 'START_GUIDANCE' : undefined
    } else if (expectedEventType === 'RATING_SUBMIT') {
      automaticValue = '5'
    }

    if (automaticValue) void submitWaitEvent(automaticValue)
  }, [
    runtimeId,
    status,
    expectedEventType,
    waitAlreadySubmitted,
    eventPending,
    waitChoicesLoading,
    waitChoices,
    execution?.allowedValues,
    execution?.expectedBookId,
  ])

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
    <div className="flex min-h-screen flex-col overflow-hidden bg-[#f3f8ff] text-[#172033] xl:h-screen">
      <header className="flex min-h-16 shrink-0 items-center border-b border-[#dbeafe] bg-white px-5 py-3 shadow-sm">
        <div className="flex min-w-0 items-center gap-3">
          <button type="button" onClick={() => navigate(-1)} aria-label="Quay lại" title="Quay lại" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#dbeafe] bg-[#f8fbff] text-[#2563eb] transition hover:bg-[#eff6ff]"><ArrowLeft className="h-4 w-4" /></button>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#64748b]">Chi tiết nhiệm vụ</p>
            <h1 className="truncate text-base font-semibold text-[#172033]">{job?.workflowName ?? 'Đang tải nhiệm vụ…'}</h1>
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col-reverse xl:flex-row-reverse">
        <main className="flex min-h-[420px] min-w-0 flex-1 flex-col xl:min-h-0">
          <div className="m-4 flex min-h-[420px] min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-[#dbeafe] bg-white shadow-[0_10px_30px_rgba(37,99,235,0.08)] xl:min-h-0">
            <div className="shrink-0 border-b border-[#e5effd] bg-[#f8fbff] px-5 py-3.5">
              <div>
                <h2 className="text-sm font-semibold text-[#1e3a5f]">Bản đồ 2D</h2>
                <p className="mt-0.5 text-xs text-[#64748b]">{mapName || (mapLoading ? 'Đang tải bản đồ…' : 'Không gian thư viện')}</p>
              </div>
            </div>
            <div className="min-h-[340px] flex-1 overflow-hidden bg-[#edf4fb] p-3 sm:p-4 xl:min-h-0">
              {map ? (
                <div className="h-full min-h-[316px] overflow-hidden rounded-lg border border-[#244653] bg-[#0b1820] shadow-inner xl:min-h-0">
                  <OperationsMap2D
                    map={map}
                    robot={liveRobotPose ?? undefined}
                    path={runtime?.telemetry?.plannedPath}
                    interactive={false}
                    onDraftChange={() => undefined}
                  />
                </div>
              ) : (
                <div className="grid h-full min-h-[316px] place-items-center rounded-lg border border-[#244653] bg-[#0b1820] px-6 text-center text-sm text-[#cbd5e1] xl:min-h-0">
                  {mapLoading ? 'Đang tải bản đồ…' : mapError ?? 'Không tải được bản đồ.'}
                </div>
              )}
            </div>
          </div>
        </main>

        <aside className="flex max-h-[72vh] min-h-[440px] w-full shrink-0 flex-col border-t border-[#dbeafe] bg-white text-[#252933] xl:max-h-none xl:min-h-0 xl:w-[430px] xl:border-r xl:border-t-0">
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
                  {runtimeId === 'sim' ? 'Bản demo sẽ tự động tiếp tục' : 'Quy trình đang chờ lựa chọn của bạn'}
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

          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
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
                <div className="flex items-center justify-between gap-3">
                    <h2 className="text-sm font-semibold text-[#252933]">Độ bao phủ tuần tra</h2>
                  <span className="text-xs font-semibold text-primary">
                    {latestCoverage
                      ? `${numericValue(latestCoverage.covered_paths) ?? 0} / ${numericValue(latestCoverage.total_paths) ?? 0} đoạn đường`
                      : 'Chưa bắt đầu'}
                  </span>
                </div>
                {latestCoverage && (
                  <div className="mt-2 h-1.5 overflow-hidden bg-[#edf0f4]">
                    <div className="h-full bg-primary transition-all" style={{ width: `${Math.min(100, Math.max(0, numericValue(latestCoverage.coverage_percent) ?? 0))}%` }} />
                  </div>
                )}
                <div className="mt-3">
                  <RealtimeCamera
                    runtimeId={runtimeId}
                    connected={Boolean(runtime?.connected && !runtime.stale)}
                    mappingActive={false}
                    scanActive={isPatrolCapturing}
                    title="Camera tuần tra"
                    activityLabel="Đang chụp ảnh lộ trình"
                  />
                </div>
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
                ) : <p className="mt-2 text-xs text-[#89909d]">Báo cáo và các quan sát sẽ hiển thị khi robot tuần tra xong.</p>}
              </section>
            )}
            {orderedSteps.length ? (
              <ol className="space-y-2">
                {orderedSteps.map((step) => {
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
                    <li key={step.id} aria-current={isCurrent ? 'step' : undefined} className={`relative flex gap-3 border px-3 py-3 transition-colors ${style} ${isCurrent ? 'animate-pulse' : ''}`}>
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
                            <p className="text-[10px] font-semibold uppercase tracking-wide text-sky-800">Chi tiết event · {step.events!.length}</p>
                            <ul className="mt-1.5 space-y-1.5">
                              {step.events!.map((event) => {
                                const summary = jobStepEventSummary(event.data)
                                return (
                                  <li key={event.id} className="rounded bg-sky-50/70 px-2 py-1.5 text-[11px] text-[#465164]">
                                    <span className="font-semibold text-sky-900">{displayName(event.eventType)}</span>
                                    {event.eventTimeUtc && <span className="ml-1.5 text-[#718096]">· {formatProjectDateTime(event.eventTimeUtc)}</span>}
                                    {summary && <span className="mt-0.5 block break-words text-[#5f6d7e]">{summary}</span>}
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
