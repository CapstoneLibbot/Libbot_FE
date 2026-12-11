import { useEffect, useMemo, useState } from 'react'
import { Activity, ArrowLeft, Check, Circle, Clock3, Play, Radio, Send, XCircle } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import MapViewer from '@/components/map/MapViewer'
import SdfScene3D from '@/components/map/SdfScene3D'
import { apiGet, apiPost, type BackendJob, type BackendWorkflow, type BackendWorkflowStep, type JobExecutionState, type RobotRuntime } from '@/lib/jobApi'
import { inventoryApi, type InventoryScanResult } from '@/lib/inventoryApi'
import { formatProjectDateTime, formatProjectTime } from '@/lib/dateTime'
import LiveOccupancyMap from '@/features/maps/components/LiveOccupancyMap'
import RealtimeCamera from '@/features/maps/components/RealtimeCamera'
import {
  armRuntime,
  disarmRuntime,
  getSavedMapEndpoints,
  getSavedMaps,
  getSavedMapZones,
  getSavedRobotMapDetails,
  type SavedMapEndpoint,
  type SavedMapZone,
  type SavedRobotMapDetails,
} from '@/features/maps/api/runtimeApi'

type StepEvent = JobExecutionState
type StepProgress = 'pending' | 'running' | 'waiting' | 'completed' | 'failed'
type RobotPose = { x: number; y: number; yaw: number }
type WaitChoice = { value: string; label: string; detail?: string }
type SimulationBookTarget = { shelfId: string; label: string; x: number; y: number; yaw: number }
type SimulationSceneMetadata = {
  robotSpawn?: RobotPose
  areas?: { label: string; x: number; y: number }[]
  simulationBookTarget?: SimulationBookTarget
}

function normalizeStatus(value?: string | null) {
  return (value ?? 'UNKNOWN').trim().toUpperCase()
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

function stepIdentifier(step: BackendWorkflowStep) {
  const configuredId = step.configuration?.id
  const configuredSequence = step.configuration?.sequence
  return String(configuredSequence ?? configuredId ?? step.sequence ?? step.id)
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

function formatTime(value?: string | null) {
  return value ? formatProjectTime(value) : 'Waiting for robot'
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
  const [execution, setExecution] = useState<JobExecutionState | null>(null)
  const [events, setEvents] = useState<StepEvent[]>([])
  const [executionPollVersion, setExecutionPollVersion] = useState(0)
  const [runtime, setRuntime] = useState<RobotRuntime | null>(null)
  const [libraryMap, setLibraryMap] = useState<SavedRobotMapDetails | null>(null)
  const [libraryMapEndpoints, setLibraryMapEndpoints] = useState<SavedMapEndpoint[]>([])
  const [libraryMapZones, setLibraryMapZones] = useState<SavedMapZone[]>([])
  const [libraryMapLoading, setLibraryMapLoading] = useState(false)
  const [libraryMapError, setLibraryMapError] = useState<string | null>(null)
  const [inventoryScans, setInventoryScans] = useState<InventoryScanResult[]>([])
  const [spawnPose, setSpawnPose] = useState<RobotPose | null>(null)
  const [simulationBookTarget, setSimulationBookTarget] = useState<SimulationBookTarget | null>(null)
  const [roomLabels, setRoomLabels] = useState<{ label: string; x: number; y: number }[]>([])
  const [mapViewMode, setMapViewMode] = useState<'2d' | 'gazebo3d'>('gazebo3d')
  const [simulationSpeed, setSimulationSpeed] = useState(1)
  const [speedPending, setSpeedPending] = useState(false)
  const [runPending, setRunPending] = useState(false)
  const [armPending, setArmPending] = useState(false)
  const [armLeaseId, setArmLeaseId] = useState<string | null>(null)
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
  const isLibraryMapWorkflow = isBookshelfInventory || isLibraryPatrol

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
        }
        setJob(normalizedJob)
        const requests = await Promise.allSettled([
          jobResponse.workflowId
            ? apiGet<BackendWorkflow>(`/api/workflows/${jobResponse.workflowId}`)
            : Promise.reject(new Error('Nhiệm vụ chưa được gán quy trình.')),
          apiGet<JobExecutionState>(`/api/jobs/${jobId}/execution`),
          apiGet<StepEvent[]>(`/api/jobs/${jobId}/execution/events`),
        ])
        if (!active) return

        if (requests[0].status === 'fulfilled') setWorkflow(requests[0].value)
        else setError(requests[0].reason instanceof Error ? requests[0].reason.message : 'Không thể tải các bước quy trình.')
        if (requests[1].status === 'fulfilled') setExecution(requests[1].value)
        if (requests[2].status === 'fulfilled') setEvents(requests[2].value)
        if (requests[0].status === 'fulfilled'
          && (requests[1].status === 'fulfilled' || requests[2].status === 'fulfilled')) setError(null)

        const executionStatus = requests[1].status === 'fulfilled' ? requests[1].value.status : null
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
  }, [jobId, executionPollVersion])

  useEffect(() => {
    const controller = new AbortController()
    fetch('/maps/library-map.json', { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json() as Promise<SimulationSceneMetadata>
      })
      .then((scene) => {
        setSpawnPose(scene.robotSpawn ?? null)
        setRoomLabels(scene.areas ?? [])
        setSimulationBookTarget(scene.simulationBookTarget ?? null)
      })
      .catch((requestError: unknown) => {
        if (requestError instanceof DOMException && requestError.name === 'AbortError') return
        setSpawnPose(null)
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!isLibraryMapWorkflow) {
      setLibraryMap(null)
      setLibraryMapEndpoints([])
      setLibraryMapZones([])
      setLibraryMapLoading(false)
      setLibraryMapError(null)
      return
    }

    let active = true
    setLibraryMap(null)
    setLibraryMapEndpoints([])
    setLibraryMapZones([])
    setLibraryMapLoading(true)
    setLibraryMapError(null)
    const loadLibraryMap = async () => {
      try {
        const maps = await getSavedMaps()
        const activeMapId = runtime?.telemetry?.activeMapId
        const selectedMap = maps.find((map) => map.id === activeMapId)
          ?? maps.find((map) => map.name.trim().toLowerCase() === 'libotmapv4')
        if (!selectedMap) throw new Error('Không tìm thấy bản đồ thư viện đang hoạt động.')

        const [details, endpoints, zones] = await Promise.all([
          getSavedRobotMapDetails(selectedMap.id),
          getSavedMapEndpoints(selectedMap.id),
          getSavedMapZones(selectedMap.id),
        ])
        if (!active) return
        setLibraryMap(details)
        setLibraryMapEndpoints(endpoints.filter((endpoint) => endpoint.isActive))
        setLibraryMapZones(zones.filter((zone) => zone.isActive))
      } catch (requestError) {
        if (!active) return
        setLibraryMap(null)
        setLibraryMapError(requestError instanceof Error ? requestError.message : 'Không tải được bản đồ thư viện.')
      } finally {
        if (active) setLibraryMapLoading(false)
      }
    }

    void loadLibraryMap()
    return () => { active = false }
  }, [isLibraryMapWorkflow, runtime?.telemetry?.activeMapId])

  useEffect(() => {
    if ((workflow?.code ?? workflow?.type ?? '').toUpperCase() !== 'BOOKSHELF_INVENTORY' || !job) {
      setInventoryScans([])
      return
    }

    let active = true
    let nextPoll: number | undefined
    const runtimeId = job.runtimeId?.toLowerCase() === 'real' ? 'real' : 'sim'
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
  }, [jobId, job?.runtimeId, workflow?.type])

  useEffect(() => {
    let active = true
    let nextPoll: number | undefined
    const refreshRuntime = async () => {
      try {
        const nextRuntime = await apiGet<RobotRuntime>(
          `/api/robot-runtimes/${encodeURIComponent(job?.runtimeId || 'sim')}`,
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
  }, [job?.runtimeId])

  useEffect(() => {
    const eventType = execution?.expectedEventType?.trim().toUpperCase()
    if (normalizeStatus(execution?.status) !== 'WAITING' || job?.runtimeId !== 'sim'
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
  }, [execution?.expectedEventType, execution?.status, job?.runtimeId])

  useEffect(() => {
    if (job?.runtimeId !== 'sim') {
      setSimulationSpeed(1)
      return
    }
    let active = true
    apiGet<{ multiplier: number }>('/api/robot-runtimes/sim/simulation-speed')
      .then((result) => { if (active) setSimulationSpeed(result.multiplier) })
      .catch((requestError: unknown) => {
        if (active) setActionError(requestError instanceof Error ? requestError.message : 'Không thể đọc tốc độ mô phỏng Gazebo.')
      })
    return () => { active = false }
  }, [job?.runtimeId])

  const orderedSteps = useMemo(() => {
    const taskSteps = (workflow?.tasks ?? [])
      .slice()
      .sort((first, second) => first.sequence - second.sequence)
      .flatMap((task) => task.steps.slice().sort((first, second) => first.sequence - second.sequence))
    return taskSteps.map((step, index) => ({ ...step, sequence: index + 1 }))
  }, [workflow])
  const currentStep = orderedSteps.find((step) =>
    stepIdentifier(step).toLowerCase() === String(execution?.currentStep ?? '').toLowerCase()
    || step.id.toLowerCase() === String(execution?.currentStep ?? '').toLowerCase()
    || step.name.toLowerCase() === String(execution?.currentStepName ?? '').toLowerCase(),
  )
  const status = normalizeStatus(execution?.status ?? job?.status)
  const jobIsComplete = status === 'SUCCEEDED' || status === 'COMPLETED'
  const jobHasFailed = status === 'FAILED' || status === 'CANCELLED'
  const jobInProgress = status === 'ACCEPTED' || status === 'RUNNING' || status === 'WAITING' || status === 'CANCEL_REQUESTED'
  const isSimulation = (job?.runtimeId ?? 'sim').toLowerCase() === 'sim'
  const liveRobotPose = runtime?.telemetry?.pose ?? null
  const robotPose = liveRobotPose ?? spawnPose
  const canRun = isSimulation
    ? !jobInProgress
    : ['QUEUED', 'PENDING', 'FAILED', 'CANCELLED'].includes(status)
  const expectedEventType = execution?.expectedEventType?.trim().toUpperCase() ?? ''
  const waitKey = `${execution?.executionId ?? ''}:${execution?.currentStep ?? ''}:${expectedEventType}`
  const waitAlreadySubmitted = submittedWaitKey === waitKey
  const poseForMap = isLibraryMapWorkflow ? liveRobotPose : robotPose
  const isAiScanning = isBookshelfInventory && jobInProgress && currentStep?.type.toUpperCase() === 'SCAN'
  const isPatrolCapturing = isLibraryPatrol && jobInProgress && currentStep?.type.toUpperCase() === 'MOVE'
  const latestInventoryScan = inventoryScans[inventoryScans.length - 1] ?? null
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

  const runJob = async () => {
    if (!isSimulation && !armLeaseId) {
      setActionError('Hãy cấp quyền điều khiển cho robot thật trước khi bắt đầu nhiệm vụ.')
      return
    }
    setRunPending(true)
    setActionError(null)
    try {
      await apiPost(`/api/jobs/${jobId}/start`, {
        execution_mode: job?.runtimeId ?? job?.execution_mode ?? 'sim',
        armLeaseId,
      })
      setExecutionPollVersion((version) => version + 1)
    } catch (requestError) {
      setActionError(requestError instanceof Error ? requestError.message : 'Không thể khởi chạy nhiệm vụ.')
    } finally {
      setRunPending(false)
    }
  }

  const armPhysicalRobot = async () => {
    const runtimeId = job?.runtimeId || 'real'
    setArmPending(true)
    setActionError(null)
    try {
      const lease = await armRuntime(runtimeId)
      setArmLeaseId(lease.leaseId)
    } catch (requestError) {
      setActionError(requestError instanceof Error ? requestError.message : 'Không thể cấp quyền điều khiển robot.')
    } finally {
      setArmPending(false)
    }
  }

  const disarmPhysicalRobot = async () => {
    const runtimeId = job?.runtimeId || 'real'
    setArmPending(true)
    setActionError(null)
    try {
      await disarmRuntime(runtimeId)
      setArmLeaseId(null)
    } catch (requestError) {
      setActionError(requestError instanceof Error ? requestError.message : 'Không thể thu hồi quyền điều khiển robot.')
    } finally {
      setArmPending(false)
    }
  }

  const changeSimulationSpeed = async (multiplier: number) => {
    setSpeedPending(true)
    setActionError(null)
    try {
      await apiPost('/api/robot-runtimes/sim/simulation-speed', { multiplier })
      setSimulationSpeed(multiplier)
    } catch (requestError) {
      setActionError(requestError instanceof Error ? requestError.message : 'Không thể đổi tốc độ mô phỏng Gazebo.')
    } finally {
      setSpeedPending(false)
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

  useEffect(() => {
    if (job?.runtimeId !== 'sim' || status !== 'WAITING' || !expectedEventType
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
    job?.runtimeId,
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
    <div className="flex min-h-screen flex-col overflow-hidden bg-[#0c0d10] text-white xl:h-screen">
      <header className="flex min-h-14 shrink-0 items-center justify-between gap-4 border-b border-white/10 bg-[#121318] px-4 py-2">
        <div className="flex min-w-0 items-center gap-3">
          <button type="button" onClick={() => navigate(-1)} aria-label="Quay lại" title="Quay lại" className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-white/55 hover:bg-white/10 hover:text-white"><ArrowLeft className="h-4 w-4" /></button>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-white/40">Trình theo dõi quy trình robot</p>
            <h1 className="truncate text-sm font-semibold">{job?.workflowName ?? 'Đang tải nhiệm vụ…'}</h1>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {canRun && !isSimulation && !armLeaseId && (
            <button type="button" onClick={() => void armPhysicalRobot()} disabled={armPending || !runtime?.connected || runtime.stale} className="rounded-md border border-amber-300/30 bg-amber-400/10 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-400/15 disabled:cursor-not-allowed disabled:opacity-50">
              {armPending ? 'Đang cấp quyền…' : 'Cấp quyền điều khiển'}
            </button>
          )}
          {armLeaseId && !isSimulation && (
            <button type="button" onClick={() => void disarmPhysicalRobot()} disabled={armPending} className="rounded-md border border-white/15 px-3 py-1.5 text-xs font-semibold text-white/65 hover:bg-white/10 disabled:opacity-50">
              {armPending ? 'Đang thu hồi quyền…' : 'Thu hồi quyền'}
            </button>
          )}
          {canRun && (
            <button
              type="button"
              onClick={() => void runJob()}
              disabled={runPending || (!isSimulation && !armLeaseId)}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-[#07140d] hover:bg-emerald-400 disabled:cursor-wait disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" />{runPending ? 'Đang khởi chạy…' : jobIsComplete || jobHasFailed ? 'Chạy lại' : 'Chạy'}
            </button>
          )}
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${jobHasFailed ? 'bg-rose-400/15 text-rose-300' : jobIsComplete ? 'bg-emerald-400/15 text-emerald-300' : 'bg-amber-400/15 text-amber-200'}`}>{displayName(status)}</span>
          <span className={`hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-xs sm:inline-flex ${runtime?.connected ? 'bg-emerald-400/10 text-emerald-300' : 'bg-white/8 text-white/50'}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${runtime?.connected ? 'bg-emerald-400' : 'bg-white/30'}`} />{runtime?.displayName ?? job?.runtimeId ?? 'Robot'}{runtime?.stale ? ' · stale' : ''}
          </span>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col-reverse xl:flex-row-reverse">
        <main className="min-h-[420px] min-w-0 flex-1 xl:min-h-0">
          {isBookshelfInventory ? (
            <div className="flex h-full min-h-[420px] flex-col bg-[#f4f5f8] p-4">
              <div className="flex-1">
                <RealtimeCamera
                  runtimeId={job?.runtimeId || 'real'}
                  connected={Boolean(runtime?.connected && !runtime.stale)}
                  mappingActive={false}
                  scanActive={isAiScanning}
                  enableShelfOverlay={isAiScanning}
                  allowManualOverlayToggle
                  title={isAiScanning ? 'Camera đang kiểm kê & nhận diện kệ' : 'Camera Robot trực tiếp (Đang di chuyển tới kệ)'}
                  activityLabel={isAiScanning ? 'Đang quét kệ, tầng 1/2 & QR...' : 'Đang di chuyển tới kệ'}
                  latestScan={latestInventoryScan ? {
                    barcode: latestInventoryScan.barcode,
                    known: latestInventoryScan.known,
                    misplaced: latestInventoryScan.misplaced,
                    status: latestInventoryScan.status,
                  } : null}
                />
              </div>
            </div>
          ) : (
            <div className="flex h-full min-h-[420px] flex-col">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-[#121318] px-4 py-2.5">
              <div>
                <h2 className="text-sm font-semibold">{isLibraryMapWorkflow ? libraryMap?.map.name ?? 'Bản đồ thư viện' : 'Mô phỏng thư viện'}</h2>
                <p className="mt-0.5 text-xs text-white/45">
                  {isLibraryMapWorkflow && libraryMap
                    ? `${(libraryMap.grid.width * libraryMap.grid.resolution).toFixed(1)} × ${(libraryMap.grid.height * libraryMap.grid.resolution).toFixed(1)} m · ${libraryMapEndpoints.length} điểm điều hướng · vị trí robot cập nhật trực tiếp`
                    : isLibraryMapWorkflow ? 'Đang tải occupancy map…' : '50 × 60 m · vị trí robot được cập nhật trực tiếp'}
                </p>
              </div>
              <div className="flex min-w-0 items-center gap-3">
                <span className="hidden items-center gap-1.5 text-xs text-white/45 lg:inline-flex">
                  <Radio className="h-3.5 w-3.5" />
                  {runtime?.telemetry?.navigationState ?? 'Đang chờ dữ liệu'}
                  {poseForMap && ` · X ${poseForMap.x.toFixed(1)} · Y ${poseForMap.y.toFixed(1)} m`}
                </span>
                <div className="flex shrink-0 items-center gap-1 rounded-md border border-white/10 bg-black/20 p-1">
                  <button
                    type="button"
                    onClick={() => setMapViewMode('2d')}
                    aria-pressed={mapViewMode === '2d'}
                    className={`rounded px-2.5 py-1.5 text-[11px] font-medium transition ${mapViewMode === '2d' ? 'bg-white/12 text-white' : 'text-white/50 hover:text-white'}`}
                  >
                    2D map
                  </button>
                  {!isLibraryMapWorkflow && (
                    <button
                      type="button"
                      onClick={() => setMapViewMode('gazebo3d')}
                      aria-pressed={mapViewMode === 'gazebo3d'}
                      className={`rounded px-2.5 py-1.5 text-[11px] font-medium transition ${mapViewMode === 'gazebo3d' ? 'bg-cyan-400/15 text-cyan-200' : 'text-white/50 hover:text-white'}`}
                    >
                      Gazebo 3D
                    </button>
                  )}
                </div>
                {job?.runtimeId === 'sim' && (
                  <div aria-label="Gazebo simulation speed" className="flex shrink-0 items-center gap-1 rounded-md border border-white/10 bg-black/20 p-1">
                    <span className="px-1 text-[10px] font-medium text-white/40">Tốc độ</span>
                    {[1, 2, 3, 4].map((multiplier) => (
                      <button
                        key={multiplier}
                        type="button"
                        onClick={() => void changeSimulationSpeed(multiplier)}
                        disabled={speedPending}
                        aria-pressed={simulationSpeed === multiplier}
                        className={`rounded px-2 py-1.5 text-[11px] font-semibold transition disabled:cursor-wait disabled:opacity-50 ${simulationSpeed === multiplier ? 'bg-cyan-400/15 text-cyan-200' : 'text-white/50 hover:text-white'}`}
                      >
                        x{multiplier}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="min-h-[340px] flex-1">
              {isLibraryMapWorkflow ? libraryMap ? (
                <LiveOccupancyMap
                  grid={libraryMap.grid}
                  robot={liveRobotPose ?? undefined}
                  endpoints={libraryMapEndpoints}
                  zones={libraryMapZones}
                  showEndpoints
                  showZones
                />
              ) : (
                <div className="grid h-full min-h-[340px] place-items-center bg-[#101820] px-6 text-center text-sm text-white/65">
                  {libraryMapLoading ? 'Đang tải bản đồ thư viện từ database…' : libraryMapError ?? 'Không tải được bản đồ thư viện.'}
                </div>
              ) : mapViewMode === '2d' ? (
                <MapViewer
                  yamlUrl="/maps/library_sim.yaml"
                  endpoints={[]}
                  aisles={[]}
                  zones={[]}
                  selectedEndpointId={null}
                  selectedZoneId={null}
                  showEndpoints={false}
                  showZones={false}
                  zoneDrawMode={false}
                  showEndpointLabels={false}
                  liveRobotPose={robotPose}
                  roomLabels={simulationBookTarget
                    ? [...roomLabels, { label: simulationBookTarget.label, x: simulationBookTarget.x, y: simulationBookTarget.y }]
                    : roomLabels}
                  onEndpointSelect={() => undefined}
                  onZoneSelect={() => undefined}
                  onMapClick={() => undefined}
                  onZoneDrawComplete={() => undefined}
                />
              ) : (
                <SdfScene3D liveRobotPose={liveRobotPose} />
              )}
            </div>
          </div>
          )}
        </main>

        <aside className="flex max-h-[72vh] min-h-[440px] w-full shrink-0 flex-col border-t border-white/10 bg-[#f7f8fa] text-[#252933] xl:max-h-none xl:min-h-0 xl:w-[430px] xl:border-r xl:border-t-0">
          <div className="shrink-0 border-b border-[#e0e3e9] bg-white px-5 py-4">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-[#79808d]">Tiến độ thực thi</p>
            <h2 className="mt-1 break-words text-base font-semibold">{workflow?.name ?? job?.workflowName ?? 'Quy trình'}</h2>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#687386]">
              <span className="inline-flex items-center gap-1.5"><Clock3 className="h-3.5 w-3.5" />Cập nhật {formatTime(execution?.updatedAt)}</span>
              {runtime?.telemetry?.battery !== null && runtime?.telemetry?.battery !== undefined && <span>Pin {Math.round(runtime.telemetry.battery)}%</span>}
            </div>
            {currentStep && jobInProgress && (
              <div className="mt-4 border-l-2 border-amber-500 bg-amber-50 px-3 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-800">Robot đang thực hiện</p>
                <p className="mt-1 text-sm font-semibold text-[#252933]">{currentStep.sequence}. {currentStep.name}</p>
              </div>
            )}
            {status === 'WAITING' && expectedEventType && (
              <div className="mt-4 border border-cyan-200 bg-cyan-50 px-3 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-cyan-800">
                  {job?.runtimeId === 'sim' ? 'Bản demo sẽ tự động tiếp tục' : 'Quy trình đang chờ lựa chọn của bạn'}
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
                      to={`/inventory-results?jobId=${encodeURIComponent(jobId)}&runtimeId=${encodeURIComponent(job.runtimeId ?? 'sim')}`}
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
                    runtimeId={job?.runtimeId || 'sim'}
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
                  let progress = progressForStep([identifier, step.id, step.name], events)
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
                        {step.type.toUpperCase() === 'CAPTURE_IMAGE' && (() => {
                          const stepIds = [identifier, step.id, step.name].map((v) => v.toLowerCase())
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
