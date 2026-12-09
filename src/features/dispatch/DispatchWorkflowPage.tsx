import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { authenticatedFetch } from '@/services/http/authTokens'
import { formatProjectTime } from '@/lib/dateTime'
import {
  Activity,
  AlertTriangle,
  Box,
  CheckCircle2,
  CircleStop,
  Crosshair,
  LoaderCircle,
  Play,
  Radio,
  ShieldCheck,
} from 'lucide-react'

import OperationsMap2D from '../maps/components/OperationsMap2D'
import {
  apiClient,
  armRuntime,
  cancelNavigationGoal,
  disarmRuntime,
  getSavedMapEndpoints,
  getLatestSavedRobotMap,
  getRobotRuntimes,
  getSavedRobotMapDetails,
  sendNavigationGoal,
  setInitialPose,
  type SavedMapEndpoint,
} from '../maps/api/runtimeApi'
import { signalRClient } from '../maps/services/signalRClient'
import type {
  OccupancyMapMetadata,
  Pose2D,
  RobotRuntime,
} from '../maps/types/runtime'
import { occupancyGridToMapMetadata, simulationMapToMetadata } from '../maps/utils/occupancyGrid'
import {
  apiErrorMessage,
  cancelJob,
  createJob,
  getDispatchWorkflows,
  getJobExecution,
  startJob,
  submitJobEvent,
} from './api'
import type {
  AutoChargeStartedEvent,
  DispatchRuntimeId,
  DispatchWorkflow,
  DispatchWorkflowStep,
  LibrarianNotificationEvent,
  JobExecution,
} from './types'
import { isTerminalJobStatus, parseInitialContext } from './utils'
import { listInventoryShelvesOnMap, type InventoryShelfOnMapRecord } from '@/lib/shelfApi'
import { bookApi } from '@/features/books/api/bookApi'
import type { BookItemRecord, BookRecord } from '@/features/books/types/book'

type SelectionMode = 'INITIAL_POSE' | 'GOAL'
type ViewMode = 'SPLIT' | '2D' | '3D'

const RobotScene3D = lazy(() => import('../maps/components/RobotScene3D'))

const fieldClass = 'w-full rounded-md border border-[#d9dce5] bg-white px-3 py-2 text-sm text-[#252933] outline-none focus:border-primary'
const buttonClass = 'inline-flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-45'
const runtimeStateLabels: Record<string, string> = {
  UNKNOWN: 'Không xác định',
  IDLE: 'Đang rảnh',
  READY: 'Sẵn sàng',
  ACTIVE: 'Đang hoạt động',
  RUNNING: 'Đang chạy',
  LOCALIZED: 'Đã định vị',
  INITIALIZING: 'Đang khởi tạo',
  NAVIGATING: 'Đang điều hướng',
  SUCCEEDED: 'Thành công',
  FAILED: 'Thất bại',
}
const workflowStepTypeLabels: Record<string, string> = {
  MOVE: 'Di chuyển',
  SCAN: 'Quét',
  PROCESS_DATA: 'Xử lý dữ liệu',
  EVALUATE: 'Đánh giá',
  DISPLAY: 'Hiển thị',
  WAIT: 'Chờ',
  NOTIFY: 'Thông báo',
}
const jobStatusLabels: Record<string, string> = {
  ACCEPTED: 'Đã tiếp nhận',
  QUEUED: 'Đang xếp hàng',
  RUNNING: 'Đang chạy',
  WAITING: 'Đang chờ',
  CANCEL_REQUESTED: 'Đang yêu cầu hủy',
  COMPLETED: 'Hoàn thành',
  FAILED: 'Thất bại',
  CANCELLED: 'Đã hủy',
}

type MapContext = { id: string; name: string; floorId: string | null }
type FacilityOption = { facilityId: string; name: string; type: string; location?: { mapId: string } }

const systemContextKeys = new Set([
  'job_id', 'mission_id', 'missionid', 'task_id', 'runtime_id', 'execution_id',
  'map_id', 'mapid', 'floor_id', 'floorid', 'active_map_id', 'current_pose',
  'battery_pct', 'backend_base_url',
])

function workflowSteps(workflow: DispatchWorkflow): DispatchWorkflowStep[] {
  return workflow.tasks.flatMap((task) => task.steps).slice().sort((a, b) => a.sequence - b.sequence)
}

function collectReferences(value: unknown, references: Set<string>) {
  if (typeof value === 'string') {
    for (const match of value.matchAll(/\$\{([^}]+)\}/g)) {
      const root = match[1].split('.')[0].trim()
      if (root) references.add(root)
    }
    return
  }
  if (Array.isArray(value)) {
    value.forEach((item) => collectReferences(item, references))
    return
  }
  if (value && typeof value === 'object') {
    Object.values(value).forEach((item) => collectReferences(item, references))
  }
}

function collectOutputs(value: unknown, outputs: Set<string>) {
  if (Array.isArray(value)) {
    value.forEach((item) => collectOutputs(item, outputs))
    return
  }
  if (!value || typeof value !== 'object') return
  for (const [key, item] of Object.entries(value)) {
    if (key === 'output_mapping' && item && typeof item === 'object' && !Array.isArray(item)) {
      Object.values(item).forEach((mappedName) => {
        if (typeof mappedName === 'string') outputs.add(mappedName.split('.')[0])
      })
    }
    if ((key === 'result_variable' || key === 'output_key') && typeof item === 'string') outputs.add(item.split('.')[0])
    collectOutputs(item, outputs)
  }
}

function getWorkflowInputs(workflow: DispatchWorkflow | null): string[] {
  if (!workflow) return []
  const outputs = new Set<string>()
  const inputs = new Set<string>()
  workflowSteps(workflow).forEach((step) => {
    const references = new Set<string>()
    collectReferences(step.configuration, references)
    references.forEach((name) => {
      if (!outputs.has(name) && !systemContextKeys.has(name.toLowerCase())) inputs.add(name)
    })
    collectOutputs(step.configuration, outputs)
  })
  return [...inputs]
}

function endpointLabel(endpoint: SavedMapEndpoint) {
  return endpoint.name || (endpoint.endpointType === 'CHARGER' ? 'Trạm sạc' : endpoint.endpointType === 'PARK' ? 'Điểm đỗ' : 'Điểm điều hướng')
}

function shelfCanBeSelected(item: InventoryShelfOnMapRecord) {
  return item.shelf.status.toLowerCase() === 'active'
    && item.aisle.status.toLowerCase() === 'active'
    && Boolean(item.startEndpoint?.isActive && item.endEndpoint?.isActive)
}

function inputLabel(name: string) {
  const labels: Record<string, string> = {
    target_endpoints: 'Điểm tuần tra',
    target_shelves: 'Kệ cần kiểm kê',
    book_id: 'Sách cần tìm',
    book_item_id: 'Bản sách',
    facility_id: 'Địa điểm cần hướng dẫn',
    charging_endpoint: 'Trạm sạc',
    charger_endpoint_id: 'Trạm sạc',
    endpoint_id: 'Điểm điều hướng',
    query: 'Nội dung tìm kiếm',
  }
  return labels[name] ?? name.replaceAll('_', ' ')
}

function isEndpointInput(name: string) {
  return name.toLowerCase().includes('endpoint')
}

function isMultipleEndpointInput(name: string) {
  const lower = name.toLowerCase()
  return lower.endsWith('endpoints') || lower.endsWith('endpoint_ids')
}

function isShelfInput(name: string) {
  return name.toLowerCase().includes('shelf') || name.toLowerCase().includes('shelves')
}

function isMultipleShelfInput(name: string) {
  const lower = name.toLowerCase()
  return lower.endsWith('shelves') || lower.endsWith('shelf_ids')
}

function isBookInput(name: string) {
  return ['book_id', 'book_item_id', 'query'].includes(name.toLowerCase())
}

function isFacilityInput(name: string) {
  return name.toLowerCase() === 'facility_id'
}

export default function DispatchWorkflowPage() {
  const [workflows, setWorkflows] = useState<DispatchWorkflow[]>([])
  const [workflowId, setWorkflowId] = useState('')
  const [runtimes, setRuntimes] = useState<RobotRuntime[]>([])
  const [runtimeId, setRuntimeId] = useState<DispatchRuntimeId>('sim')
  const [runtime, setRuntime] = useState<RobotRuntime | null>(null)
  const [map, setMap] = useState<OccupancyMapMetadata | null>(null)
  const [mapLabel, setMapLabel] = useState('Bản đồ mô phỏng thư viện')
  const [mapLoading, setMapLoading] = useState(true)
  const [mapError, setMapError] = useState('')
  const [view, setView] = useState<ViewMode>('SPLIT')
  const [mode, setMode] = useState<SelectionMode>('GOAL')
  const [draft, setDraft] = useState<Pose2D | null>(null)
  const [leaseId, setLeaseId] = useState<string | null>(null)
  const leaseRef = useRef<string | null>(null)
  const runtimeIdRef = useRef<DispatchRuntimeId>('sim')
  const [priority, setPriority] = useState('HIGH')
  const [mapContext, setMapContext] = useState<MapContext | null>(null)
  const [mapContextLoading, setMapContextLoading] = useState(false)
  const [mapContextError, setMapContextError] = useState('')
  const [availableEndpoints, setAvailableEndpoints] = useState<SavedMapEndpoint[]>([])
  const [availableShelves, setAvailableShelves] = useState<InventoryShelfOnMapRecord[]>([])
  const [availableBooks, setAvailableBooks] = useState<BookRecord[]>([])
  const [availableBookItems, setAvailableBookItems] = useState<BookItemRecord[]>([])
  const [availableFacilities, setAvailableFacilities] = useState<FacilityOption[]>([])
  const [selectedEndpointValues, setSelectedEndpointValues] = useState<Record<string, string | string[]>>({})
  const [selectedShelfValues, setSelectedShelfValues] = useState<Record<string, string | string[]>>({})
  const [selectedBookId, setSelectedBookId] = useState('')
  const [selectedBookItemId, setSelectedBookItemId] = useState('')
  const [selectedFacilityId, setSelectedFacilityId] = useState('')
  const [inputDataLoading, setInputDataLoading] = useState(false)
  const [facilityDataLoading, setFacilityDataLoading] = useState(false)
  const [bookItemsLoading, setBookItemsLoading] = useState(false)
  const [scopeType, setScopeType] = useState('ENDPOINTS')
  const [busyAction, setBusyAction] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [jobId, setJobId] = useState('')
  const [execution, setExecution] = useState<JobExecution | null>(null)
  const [eventText, setEventText] = useState('{\n  "value": ""\n}')

  const selectedWorkflow = workflows.find((workflow) => workflow.id === workflowId) ?? null
  const workflowInputs = useMemo(() => getWorkflowInputs(selectedWorkflow), [selectedWorkflow])
  const endpointInputs = workflowInputs.filter(isEndpointInput)
  const shelfInputs = workflowInputs.filter(isShelfInput)
  const bookInputs = workflowInputs.filter(isBookInput)
  const facilityInputs = workflowInputs.filter(isFacilityInput)
  const needsEndpointChoices = endpointInputs.length > 0
  const needsShelfChoices = shelfInputs.length > 0
  const needsBookChoices = bookInputs.length > 0
  const needsFacilityChoices = facilityInputs.length > 0
  const needsBookItemChoice = bookInputs.some((name) => name.toLowerCase() === 'book_item_id')
  const needsScopeSelection = workflowInputs.includes('scope_type') && !needsEndpointChoices && !needsShelfChoices
  const selectedBook = availableBooks.find((book) => book.id === selectedBookId) ?? null
  const selectableEndpoints = availableEndpoints.filter((endpoint) => endpoint.isActive)
  const selectableChargerEndpoints = selectableEndpoints.filter((endpoint) => endpoint.endpointType === 'CHARGER')
  const selectableRegularEndpoints = selectableEndpoints.filter((endpoint) => endpoint.endpointType !== 'CHARGER')
  const selectableShelves = availableShelves.filter(shelfCanBeSelected)
  const unsupportedInputs = workflowInputs.filter((name) => {
    const lower = name.toLowerCase()
    return !isEndpointInput(name) && !isShelfInput(name) && !isBookInput(name) && lower !== 'scope_type'
      && !isFacilityInput(name)
  })
  const telemetry = runtime?.telemetry
  const activeMapId = telemetry?.activeMapId ?? null
  const inputSelectionsReady = Boolean(
    !unsupportedInputs.length
    && (!needsEndpointChoices || endpointInputs.every((name) => {
      const selected = selectedEndpointValues[name]
      return Array.isArray(selected) ? selected.length > 0 : Boolean(selected)
    }))
    && (!needsShelfChoices || shelfInputs.every((name) => {
      const selected = selectedShelfValues[name]
      return Array.isArray(selected) ? selected.length > 0 : Boolean(selected)
    }))
    && (!needsBookChoices || selectedBookId)
    && (!needsBookItemChoice || selectedBookItemId)
    && (!needsFacilityChoices || selectedFacilityId)
    && (!needsScopeSelection || scopeType)
    && (!needsEndpointChoices && !needsShelfChoices || activeMapId && mapContext)
    && !mapContextLoading
    && !inputDataLoading
    && !facilityDataLoading,
  )
  const isReal = runtimeId === 'real'
  const online = Boolean(runtime?.connected && !runtime.stale)
  const localized = telemetry?.localizationState === 'LOCALIZED'
  const navigationReady = Boolean(telemetry?.navigationReady)
  const isNavigating = ['SENDING', 'NAVIGATING', 'CANCELING'].includes(telemetry?.navigationState ?? '')
  const terminalJob = isTerminalJobStatus(execution?.status)
  const cancellationPending = execution?.status?.toUpperCase() === 'CANCEL_REQUESTED'
  const canDispatch = Boolean(
    selectedWorkflow && inputSelectionsReady && online && localized && navigationReady && (!isReal || (runtime?.armed && leaseId)),
  )
  const canSetInitialPose = Boolean(
    draft && isReal && online && runtime?.navigationActive && runtime?.armed && leaseId,
  )
  const canSendGoal = Boolean(
    draft && online && localized && navigationReady && !isNavigating && (!isReal || (runtime?.armed && leaseId)),
  )

  const refreshRuntimes = useCallback(async () => {
    try {
      const next = await getRobotRuntimes()
      setRuntimes(next)
      setRuntime(next.find((item) => item.id.toLowerCase() === runtimeId) ?? null)
    } catch (cause) {
      setError(apiErrorMessage(cause, 'Could not load robot runtimes.'))
    }
  }, [runtimeId])

  useEffect(() => {
    void getDispatchWorkflows()
      .then((items) => {
        const active = items.filter((workflow) => workflow.isActive)
        setWorkflows(active)
        setWorkflowId((current) => current || active[0]?.id || '')
      })
      .catch((cause) => setError(apiErrorMessage(cause, 'Could not load workflows.')))
  }, [])

  useEffect(() => {
    let active = true
    setMapContext(null)
    setAvailableEndpoints([])
    setAvailableShelves([])
    setSelectedEndpointValues({})
    setSelectedShelfValues({})
    setMapContextError('')
    if (!needsEndpointChoices && !needsShelfChoices) {
      setMapContextLoading(false)
      return () => { active = false }
    }
    if (!activeMapId) {
      setMapContextLoading(false)
      setMapContextError('Robot chưa có bản đồ hoạt động để tải danh sách lựa chọn.')
      return () => { active = false }
    }

    setMapContextLoading(true)
    void (async () => {
      try {
        const [mapResponse, endpoints] = await Promise.all([
          apiClient.get<MapContext>(`/maps/${encodeURIComponent(activeMapId)}`),
          getSavedMapEndpoints(activeMapId),
        ])
        if (!active) return
        const selectedMap = mapResponse.data
        setMapContext(selectedMap)
        setAvailableEndpoints(endpoints)
        if (needsShelfChoices) {
          const shelves = await listInventoryShelvesOnMap(activeMapId, selectedMap.floorId)
          if (!active) return
          setAvailableShelves(shelves)
        }
      } catch (cause) {
        if (active) setMapContextError(apiErrorMessage(cause, 'Không thể tải endpoint và mục tiêu của bản đồ đang hoạt động.'))
      } finally {
        if (active) setMapContextLoading(false)
      }
    })()
    return () => { active = false }
  }, [activeMapId, needsEndpointChoices, needsShelfChoices])

  useEffect(() => {
    let active = true
    setAvailableBooks([])
    setAvailableBookItems([])
    if (!needsBookChoices) {
      setInputDataLoading(false)
      return () => { active = false }
    }
    setInputDataLoading(true)
    void (async () => {
      try {
        const firstPage = await bookApi.getBooks({ page: 1, pageSize: 100 })
        const remainingPages = await Promise.all(Array.from(
          { length: Math.max(0, firstPage.totalPages - 1) },
          (_, index) => bookApi.getBooks({ page: index + 2, pageSize: 100 }),
        ))
        if (active) setAvailableBooks([...firstPage.items, ...remainingPages.flatMap((page) => page.items)])
      } catch (cause) {
        if (active) setError(apiErrorMessage(cause, 'Không thể tải danh sách sách để chọn.'))
      } finally {
        if (active) setInputDataLoading(false)
      }
    })()
    return () => { active = false }
  }, [needsBookChoices])

  useEffect(() => {
    let active = true
    setAvailableFacilities([])
    if (!needsFacilityChoices) {
      setFacilityDataLoading(false)
      return () => { active = false }
    }
    setFacilityDataLoading(true)
    void apiClient.get<FacilityOption[]>('/facility-guidance/facilities')
      .then((response) => {
        if (!active) return
        const facilities = response.data
        setAvailableFacilities(activeMapId
          ? facilities.filter((facility) => facility.location?.mapId === activeMapId)
          : facilities)
      })
      .catch((cause) => { if (active) setError(apiErrorMessage(cause, 'Không thể tải danh sách địa điểm để chọn.')) })
      .finally(() => { if (active) setFacilityDataLoading(false) })
    return () => { active = false }
  }, [activeMapId, needsFacilityChoices])

  useEffect(() => {
    let active = true
    setAvailableBookItems([])
    setSelectedBookItemId('')
    setBookItemsLoading(false)
    if (!needsBookItemChoice || !selectedBookId) return () => { active = false }
    const listedItems = availableBooks.find((book) => book.id === selectedBookId)?.items
    if (listedItems) {
      setAvailableBookItems(listedItems)
      return () => { active = false }
    }
    setBookItemsLoading(true)
    void bookApi.getBookById(selectedBookId, 'items')
      .then((book) => { if (active) setAvailableBookItems(book.items ?? []) })
      .catch((cause) => { if (active) setError(apiErrorMessage(cause, 'Không thể tải các bản sách để chọn.')) })
      .finally(() => { if (active) setBookItemsLoading(false) })
    return () => { active = false }
  }, [availableBooks, needsBookItemChoice, selectedBookId])

  useEffect(() => {
    void refreshRuntimes()
    const timer = window.setInterval(() => void refreshRuntimes(), 2000)
    return () => window.clearInterval(timer)
  }, [refreshRuntimes])

  useEffect(() => {
    let active = true
    setMapLoading(true)
    setMapError('')
    setMap(null)

    if (runtimeId === 'sim') {
      const controller = new AbortController()
      void fetch('/maps/library-map.json', { signal: controller.signal })
        .then((response) => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          return response.json() as Promise<Parameters<typeof simulationMapToMetadata>[0]>
        })
        .then((nextMap) => {
          if (active) {
            setMap(simulationMapToMetadata(nextMap))
            setMapLabel('Simulation library map')
          }
        })
        .catch((cause) => {
          if (active && !controller.signal.aborted) setMapError(apiErrorMessage(cause, 'Could not load simulation map.'))
        })
        .finally(() => { if (active) setMapLoading(false) })
      return () => {
        active = false
        controller.abort()
      }
    }

    void (async () => {
      try {
        const latest = await getLatestSavedRobotMap()
        const targetId = runtime?.telemetry?.activeMapId ?? latest?.id
        if (!targetId) throw new Error('No saved robot map is available.')
        const details = await getSavedRobotMapDetails(targetId)
        if (!active) return
        setMap(occupancyGridToMapMetadata(details.grid))
        setMapLabel(details.map.name)
      } catch (cause) {
        if (active) setMapError(apiErrorMessage(cause, 'Could not load the active robot map.'))
      } finally {
        if (active) setMapLoading(false)
      }
    })()

    return () => { active = false }
  }, [runtimeId, runtime?.telemetry?.activeMapId])

  useEffect(() => {
    void signalRClient.subscribeRuntime(runtimeId)
    const unsubscribeTelemetry = signalRClient.subscribe<RobotRuntime>('RobotTelemetryUpdated', (payload) => {
      if (payload.id.toLowerCase() === runtimeId) setRuntime(payload)
    })
    const unsubscribeStep = signalRClient.subscribe<JobExecution>('JobStepChanged', (payload) => {
      if (payload.jobId === jobId) setExecution(payload)
    })
    const unsubscribeStatus = signalRClient.subscribe<{ jobId: string; status: string }>('JobStatusChanged', (payload) => {
      if (payload.jobId === jobId) {
        setExecution((current) => current ? { ...current, status: payload.status } : current)
      }
    })
    return () => {
      unsubscribeTelemetry()
      unsubscribeStep()
      unsubscribeStatus()
      void signalRClient.unsubscribeRuntime(runtimeId)
    }
  }, [runtimeId, jobId])

  useEffect(() => {
    void signalRClient.subscribeLibrarian()
    const unsubscribeAutoCharge = signalRClient.subscribe<AutoChargeStartedEvent>('AutoChargeStarted', (payload) => {
      if (payload.runtimeId.toLowerCase() !== 'real') return
      setRuntimeId('real')
      setJobId(payload.jobId)
      setExecution({
        jobId: payload.jobId,
        executionId: payload.executionId ?? undefined,
        runtimeId: 'real',
        status: payload.status ?? (payload.queued ? 'QUEUED' : 'ACCEPTED'),
      })
      setError('')
      setNotice(`Pin còn ${payload.batteryPercent.toFixed(0)}%. Robot đang tự quay về trạm sạc${payload.queued ? ' sau khi kết thúc bước hiện tại' : ''}.`)
    })
    const unsubscribeLibrarianNotification = signalRClient.subscribe<LibrarianNotificationEvent>('LibrarianNotification', (payload) => {
      if (payload.runtimeId && payload.runtimeId.toLowerCase() !== 'real') return
      if (payload.type === 'LOW_BATTERY_RETURN_BLOCKED') {
        setError(payload.message)
      } else {
        setNotice(payload.message)
      }
    })
    return () => {
      unsubscribeAutoCharge()
      unsubscribeLibrarianNotification()
      void signalRClient.unsubscribeLibrarian()
    }
  }, [])

  useEffect(() => {
    if (!jobId || terminalJob) return
    let active = true
    const poll = async () => {
      try {
        const next = await getJobExecution(jobId)
        if (active) setExecution(next)
      } catch (cause) {
        if (active) setError(apiErrorMessage(cause, 'Could not read job execution state.'))
      }
    }
    void poll()
    const timer = window.setInterval(() => void poll(), 1500)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [jobId, terminalJob])

  useEffect(() => {
    leaseRef.current = leaseId
    runtimeIdRef.current = runtimeId
  }, [leaseId, runtimeId])

  useEffect(() => {
    const release = () => {
      if (!leaseRef.current) return
      void authenticatedFetch(`/api/robot-runtimes/${runtimeIdRef.current}/arm`, { method: 'DELETE', keepalive: true })
    }
    window.addEventListener('beforeunload', release)
    return () => {
      window.removeEventListener('beforeunload', release)
      if (leaseRef.current) void disarmRuntime(runtimeIdRef.current)
    }
  }, [])

  const selectRuntime = async (next: DispatchRuntimeId) => {
    if (leaseId) {
      try { await disarmRuntime(runtimeId) } catch { /* Lease may already have expired. */ }
    }
    setRuntimeId(next)
    setLeaseId(null)
    setDraft(null)
    setJobId('')
    setExecution(null)
    setSelectedEndpointValues({})
    setSelectedShelfValues({})
    setSelectedBookId('')
    setSelectedBookItemId('')
    setSelectedFacilityId('')
    setError('')
    setNotice('')
    if (next === 'sim') setMode('GOAL')
  }

  const runAction = async (name: string, action: () => Promise<void>) => {
    setBusyAction(name)
    setError('')
    setNotice('')
    try {
      await action()
    } catch (cause) {
      setError(apiErrorMessage(cause, 'Không thể hoàn tất yêu cầu.'))
    } finally {
      setBusyAction('')
    }
  }

  const handleArm = () => runAction('arm', async () => {
    const lease = await armRuntime(runtimeId)
    setLeaseId(lease.leaseId)
    await refreshRuntimes()
    setNotice(`Đã cho phép điều khiển robot đến ${formatProjectTime(lease.expiresAt)}.`)
  })

  const handleDisarm = () => runAction('disarm', async () => {
    await disarmRuntime(runtimeId)
    setLeaseId(null)
    await refreshRuntimes()
    setNotice('Đã khóa điều khiển robot thực.')
  })

  const handleMapCommand = () => runAction('map-command', async () => {
    if (!draft) return
    if (mode === 'INITIAL_POSE') {
      await setInitialPose(runtimeId, draft, leaseId)
      setNotice('Đã gửi vị trí ban đầu. Robot sẽ chờ định vị ổn định rồi tự quay về điểm WAIT/PARK.')
    } else {
      const response = await sendNavigationGoal(runtimeId, draft, leaseId)
      setNotice(`Điểm đích điều hướng ${response.commandId.slice(0, 8)} đã được chấp nhận.`)
    }
    setDraft(null)
  })

  const handleStopNavigation = () => runAction('stop-navigation', async () => {
    if (!telemetry?.activeGoalId) return
    await cancelNavigationGoal(runtimeId, telemetry.activeGoalId, leaseId)
    setNotice('Đã gửi yêu cầu hủy điều hướng.')
  })

  const handleDispatch = () => runAction('dispatch', async () => {
    if (!selectedWorkflow) return
    const initialContext: Record<string, unknown> = {}
    if (activeMapId) initialContext.map_id = activeMapId
    if (mapContext?.floorId) initialContext.floor_id = mapContext.floorId
    if (telemetry?.battery !== null && telemetry?.battery !== undefined) initialContext.battery_pct = telemetry.battery

    workflowInputs.forEach((name) => {
      const lower = name.toLowerCase()
      if (name === 'scope_type') {
        if (needsEndpointChoices) initialContext[name] = 'ENDPOINTS'
        else if (needsShelfChoices) initialContext[name] = 'SHELVES'
        else initialContext[name] = scopeType
        return
      }
      if (isEndpointInput(name)) {
        const selected = selectedEndpointValues[name]
        if (!selected) return
        if (lower === 'charging_endpoint') {
          if (typeof selected !== 'string') return
          const endpoint = selectableChargerEndpoints.find((item) => item.id === selected)
          if (endpoint) initialContext[name] = { x: endpoint.positionX, y: endpoint.positionY, theta: endpoint.theta }
        } else {
          initialContext[name] = selected
        }
        if (lower === 'charging_endpoint' || lower === 'charger_endpoint_id') {
          initialContext.charger_endpoint_id = typeof selected === 'string' ? selected : selected[0]
        }
        return
      }
      if (isShelfInput(name)) {
        const selected = selectedShelfValues[name]
        if (selected) initialContext[name] = selected
        return
      }
      if (lower === 'book_id' && selectedBook) {
        initialContext[name] = selectedBook.id
        return
      }
      if (lower === 'book_item_id' && selectedBookItemId) {
        initialContext[name] = selectedBookItemId
        return
      }
      if (lower === 'query' && selectedBook) initialContext[name] = selectedBook.title
      if (isFacilityInput(name) && selectedFacilityId) initialContext[name] = selectedFacilityId
    })

    const job = await createJob({
      workflowId: selectedWorkflow.id,
      priority,
      runtimeId,
      initialContext,
    })
    setJobId(job.id)
    try {
      await startJob(job.id, runtimeId, leaseId)
      setExecution({ jobId: job.id, runtimeId, status: 'ACCEPTED' })
      setNotice(`Đã điều phối nhiệm vụ ${job.id.slice(0, 8)} đến ${runtimeId.toUpperCase()}.`)
    } catch (cause) {
      setExecution({ jobId: job.id, runtimeId, status: 'QUEUED', error: apiErrorMessage(cause, 'Không thể khởi chạy nhiệm vụ.') })
      throw cause
    }
  })

  const handleCancelJob = () => runAction('cancel-job', async () => {
    if (!jobId) return
    const response = await cancelJob(jobId)
    const status = response?.status?.toUpperCase() ?? 'CANCELLED'
    setExecution((current) => current ? { ...current, ...response, status } : current)
    setNotice(status === 'CANCEL_REQUESTED'
      ? 'Đã lưu yêu cầu hủy. Đang chờ robot xác nhận.'
      : 'Nhiệm vụ đã được hủy.')
  })

  const sendEvent = (data?: unknown) => runAction('event', async () => {
    if (!jobId || !execution?.expectedEventType) return
    const payload = data ?? parseInitialContext(eventText)
    await submitJobEvent(jobId, execution.expectedEventType, payload)
    setNotice(`Đã gửi sự kiện ${execution.expectedEventType}.`)
  })

  const statusText = useMemo(() => {
    if (!runtime) return 'Môi trường chạy không khả dụng'
    if (!online) return 'Ngoại tuyến hoặc dữ liệu đã cũ'
    if (!localized) return `Định vị: ${runtimeStateLabels[telemetry?.localizationState ?? 'UNKNOWN'] ?? telemetry?.localizationState ?? 'UNKNOWN'}`
    if (!navigationReady) return runtimeStateLabels[telemetry?.navigationModeState ?? ''] ?? telemetry?.navigationModeState ?? 'Nav2 chưa sẵn sàng'
    return runtimeStateLabels[telemetry?.navigationState ?? 'IDLE'] ?? telemetry?.navigationState ?? 'IDLE'
  }, [localized, navigationReady, online, runtime, telemetry])

  return (
    <div className="h-full min-h-0 overflow-x-auto overflow-y-hidden bg-[#0c1419] p-3 text-[#dce8ec]">
      <div className="mx-auto grid h-full min-h-0 min-w-[1160px] max-w-[1800px] grid-cols-[250px_minmax(540px,1fr)_340px] grid-rows-[auto_auto_minmax(0,1fr)] gap-3">
        <header className="col-span-3 flex items-center justify-between gap-4 rounded-xl border border-[#294852] bg-gradient-to-br from-[#102129] to-[#142f39] px-5 py-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#23c2df]">Trung tâm điều khiển LibBot</p>
            <div className="flex items-baseline gap-3"><h1 className="text-xl font-bold text-white">Tạo và điều phối nhiệm vụ</h1><p className="hidden text-xs text-[#91a8b0] 2xl:block">Chọn quy trình, chọn mục tiêu cần thiết và theo dõi robot thực thi.</p></div>
          </div>
          <div className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold ${online ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'}`}>
            <Radio className="h-4 w-4" /> {statusText}
          </div>
        </header>

        <section className="col-span-3 flex items-center justify-between gap-3 rounded-xl border border-[#294852] bg-[#102129] p-1.5">
          <div className="flex gap-2">
            {(['sim', 'real'] as const).map((id) => (
              <button key={id} type="button" onClick={() => void selectRuntime(id)} className={`${buttonClass} ${runtimeId === id ? 'bg-[#087f9a] text-white' : 'bg-[#14272f] text-[#9fb1b8]'}`}>
                {id.toUpperCase()} <span className="font-normal">{runtimes.find((item) => item.id.toLowerCase() === id)?.displayName ?? 'runtime'}</span>
              </button>
            ))}
          </div>
          <div className="flex gap-1">
            {(['SPLIT', '2D', '3D'] as const).map((item) => (
              <button key={item} type="button" onClick={() => setView(item)} className={`${buttonClass} ${view === item ? 'bg-[#087f9a] text-white' : 'bg-[#14272f] text-[#9fb1b8]'}`}>
                {item === '3D' ? <Box className="h-4 w-4" /> : <Crosshair className="h-4 w-4" />} {item === 'SPLIT' ? 'Chia đôi' : item}
              </button>
            ))}
          </div>
        </section>

        <div className="contents">
          <aside className="col-start-1 row-start-3 min-h-0 space-y-2 overflow-y-auto pr-1">
            <ControlCard title="Dữ liệu vận hành">
              <Metric label="Kết nối" value={online ? 'Trực tuyến' : 'Ngoại tuyến'} />
              <Metric label="Định vị" value={telemetry?.localizationState ?? 'UNKNOWN'} />
              <Metric label="Điều hướng" value={telemetry?.navigationState ?? 'IDLE'} />
              <Metric label="Pin" value={telemetry?.battery == null ? '—' : `${telemetry.battery.toFixed(0)}%`} />
              <Metric label="Tọa độ" value={telemetry ? `${telemetry.pose.x.toFixed(2)}, ${telemetry.pose.y.toFixed(2)}` : '—'} />
            </ControlCard>

            {isReal && (
              <ControlCard title="Khóa an toàn robot thực">
                <p className="mb-3 text-xs leading-5 text-[#8da3ab]">Cần cấp quyền điều khiển tạm thời để gửi lệnh đến robot thực.</p>
                {runtime?.armed && leaseId ? (
                  <button type="button" onClick={() => void handleDisarm()} disabled={Boolean(busyAction)} className={`${buttonClass} w-full border border-[#526570] bg-[#18343e] text-white`}><ShieldCheck className="h-4 w-4" /> Ngắt điều khiển</button>
                ) : (
                  <button type="button" onClick={() => void handleArm()} disabled={!online || Boolean(busyAction)} className={`${buttonClass} w-full bg-primary text-white`}><ShieldCheck className="h-4 w-4" /> Cho phép điều khiển robot</button>
                )}
              </ControlCard>
            )}

            <ControlCard title="Lệnh bản đồ">
              <div className="grid grid-cols-2 gap-1">
                <button type="button" disabled={!isReal} onClick={() => { setMode('INITIAL_POSE'); setDraft(null) }} className={`${buttonClass} px-2 text-xs ${mode === 'INITIAL_POSE' ? 'bg-[#087f9a] text-white' : 'bg-[#14272f] text-[#9fb1b8]'}`}>Vị trí ban đầu</button>
                <button type="button" onClick={() => { setMode('GOAL'); setDraft(null) }} className={`${buttonClass} px-2 text-xs ${mode === 'GOAL' ? 'bg-[#087f9a] text-white' : 'bg-[#14272f] text-[#9fb1b8]'}`}>Điểm đích điều hướng</button>
              </div>
              <p className="mt-3 text-xs leading-5 text-[#8da3ab]">Đặt đúng vị trí và hướng hiện tại của robot trên bản đồ. Sau khi định vị ổn định, robot sẽ tự quay về điểm WAIT/PARK.</p>
              {draft && (
                <div className="mt-3 grid grid-cols-2 gap-1 rounded-md bg-[#172d36] p-2 font-mono text-xs">
                  <strong className="col-span-2 text-[#faad37]">Vị trí đã chọn</strong>
                  <span>X {draft.x.toFixed(2)}</span><span>Y {draft.y.toFixed(2)}</span>
                  <span className="col-span-2">Yaw {(draft.yaw * 180 / Math.PI).toFixed(0)}°</span>
                </div>
              )}
              <button type="button" onClick={() => void handleMapCommand()} disabled={mode === 'GOAL' ? !canSendGoal || Boolean(busyAction) : !canSetInitialPose || Boolean(busyAction)} className={`${buttonClass} mt-3 w-full bg-primary text-white`}>
                <Crosshair className="h-4 w-4" /> Xác nhận {mode === 'GOAL' ? 'điểm đích' : 'vị trí ban đầu'}
              </button>
            </ControlCard>

            <button type="button" onClick={() => void handleStopNavigation()} disabled={!telemetry?.activeGoalId || Boolean(busyAction)} className={`${buttonClass} w-full border border-rose-400 bg-rose-700 py-3 text-white`}>
              <CircleStop className="h-4 w-4" /> Dừng điều hướng
            </button>
            <p className="text-center text-[11px] text-[#8da3ab]">Thao tác này không thay thế nút dừng khẩn cấp vật lý.</p>
          </aside>

          <main className={`col-start-2 row-start-3 grid h-full min-h-0 min-w-0 gap-3 ${view === 'SPLIT' ? 'grid-rows-2' : 'grid-rows-1'}`}>
            {(view === 'SPLIT' || view === '2D') && (
              <VisualPanel title={mapLabel} subtitle="Bản đồ chiếm dụng 2D">
                {map ? <OperationsMap2D map={map} robot={telemetry?.pose} draft={draft} path={telemetry?.plannedPath} onDraftChange={(pose) => { if (online) setDraft(pose) }} /> : <MapPlaceholder loading={mapLoading} error={mapError} />}
              </VisualPanel>
            )}
            {(view === 'SPLIT' || view === '3D') && (
              <VisualPanel title={`${mapLabel} · Mô hình số`} subtitle="Kéo để xoay · Cuộn để thu phóng">
                {map ? <Suspense fallback={<MapPlaceholder loading error="" />}><RobotScene3D map={map} robot={telemetry?.pose} draft={draft} path={telemetry?.plannedPath} /></Suspense> : <MapPlaceholder loading={mapLoading} error={mapError} />}
              </VisualPanel>
            )}
          </main>
        </div>

        <section className="col-start-3 row-start-3 flex min-h-0 flex-col gap-3 overflow-hidden rounded-xl border border-[#d9dce5] bg-white p-3 text-[#252933]">
          <div className="flex min-h-0 flex-[0.8] flex-col border-b border-[#e4e5ea] pb-3">
            <h2 className="flex items-center gap-2 font-semibold"><Activity className="h-4 w-4 text-primary" /> Quy trình</h2>
            <select value={workflowId} onChange={(event) => {
              setWorkflowId(event.target.value)
              setJobId('')
              setExecution(null)
              setSelectedEndpointValues({})
              setSelectedShelfValues({})
              setSelectedBookId('')
              setSelectedBookItemId('')
              setSelectedFacilityId('')
              const chosenWf = event.target.value ? workflows.find((workflow) => workflow.id === event.target.value) : undefined
              setScopeType((chosenWf?.code ?? chosenWf?.type ?? '').toUpperCase() === 'BOOKSHELF_INVENTORY' ? 'SHELVES' : 'ENDPOINTS')
              setError('')
            }} className={`${fieldClass} mt-3`}>
              {workflows.length === 0 && <option value="">Không có quy trình đang hoạt động</option>}
              {workflows.map((workflow) => <option key={workflow.id} value={workflow.id}>{workflow.name}</option>)}
            </select>
            <div className="mt-2 min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
              {selectedWorkflow && workflowSteps(selectedWorkflow).map((step) => {
                const active = execution?.currentStep === step.id || execution?.currentStep === step.name || execution?.currentStep === String(step.configuration?.sequence ?? step.configuration?.id ?? step.sequence)
                return (
                  <div key={step.id} className={`flex gap-2 rounded-md px-2 py-1.5 text-xs ${active ? 'bg-blue-50 font-semibold text-primary' : 'text-[#596174]'}`}>
                    <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${active ? 'bg-primary' : 'bg-[#c6cad3]'}`} />
                    <span>{step.sequence}. {step.name} <span className="text-[10px] uppercase text-[#89909d]">{step.type}</span></span>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="shrink-0 border-b border-[#e4e5ea] pb-3">
            <h2 className="font-semibold">Tạo job</h2>
            <label className="mt-2 block text-xs font-medium text-[#596174]">Mức ưu tiên
              <select value={priority} onChange={(event) => setPriority(event.target.value)} className={`${fieldClass} mt-1`}><option>LOW</option><option>NORMAL</option><option>HIGH</option><option>URGENT</option></select>
            </label>
            <div className="mt-3 rounded-lg border border-[#e2e6ec] bg-[#f8f9fb] p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-[#252933]">Thông tin cần chọn</p>
                  <p className="mt-1 text-[11px] leading-4 text-[#687386]">Các mã liên quan được gắn tự động từ lựa chọn của bạn.</p>
                </div>
                {mapContext && (needsEndpointChoices || needsShelfChoices) && <span className="max-w-28 truncate rounded-full bg-white px-2 py-1 text-[10px] text-[#596174]" title={mapContext.name}>{mapContext.name}</span>}
              </div>

              {inputDataLoading || mapContextLoading || facilityDataLoading ? (
                <p className="mt-3 flex items-center gap-2 text-xs text-[#687386]"><LoaderCircle className="h-3.5 w-3.5 animate-spin" />Đang tải danh sách lựa chọn…</p>
              ) : (
                <div className="mt-3 max-h-64 space-y-3 overflow-y-auto pr-1">
                  {endpointInputs.map((name) => {
                    const choices = name.toLowerCase().includes('charg') ? selectableChargerEndpoints : selectableRegularEndpoints
                    const isMultiple = isMultipleEndpointInput(name)
                    const selected = selectedEndpointValues[name]
                    return <div key={name}>
                      <p className="mb-1.5 text-xs font-medium text-[#3f4654]">{inputLabel(name)}{isMultiple ? ' · chọn một hoặc nhiều điểm' : ''}</p>
                      {isMultiple ? (
                        <div className="max-h-32 divide-y divide-[#edf0f3] overflow-y-auto rounded-md border border-[#e0e3ea] bg-white">
                          {choices.map((endpoint) => {
                            const selectedIds = Array.isArray(selected) ? selected : []
                            return <label key={endpoint.id} className="flex cursor-pointer items-center gap-2 px-2.5 py-2 text-xs hover:bg-[#f5f8fc]">
                              <input type="checkbox" checked={selectedIds.includes(endpoint.id)} onChange={() => setSelectedEndpointValues((current) => ({
                                ...current,
                                [name]: selectedIds.includes(endpoint.id)
                                  ? selectedIds.filter((id) => id !== endpoint.id)
                                  : [...selectedIds, endpoint.id],
                              }))} className="h-3.5 w-3.5 accent-primary" />
                              <span className="min-w-0 flex-1 truncate text-[#252933]">{endpointLabel(endpoint)}</span>
                              <span className="text-[9px] uppercase text-[#89909d]">{endpoint.endpointType === 'PARK' ? 'Điểm đỗ' : 'Điều hướng'}</span>
                            </label>
                          })}
                          {!choices.length && <p className="px-2.5 py-3 text-xs text-[#687386]">Không có điểm phù hợp trên bản đồ đang hoạt động.</p>}
                        </div>
                      ) : (
                        <select value={typeof selected === 'string' ? selected : ''} onChange={(event) => setSelectedEndpointValues((current) => ({ ...current, [name]: event.target.value }))} className={`${fieldClass} py-2`}>
                          <option value="">Chọn {inputLabel(name).toLocaleLowerCase('vi-VN')}</option>
                          {choices.map((endpoint) => <option key={endpoint.id} value={endpoint.id}>{endpointLabel(endpoint)} · {endpoint.endpointType === 'CHARGER' ? 'Trạm sạc' : endpoint.endpointType === 'PARK' ? 'Điểm đỗ' : 'Điều hướng'}</option>)}
                        </select>
                      )}
                    </div>
                  })}

                  {shelfInputs.map((name) => {
                    const isMultiple = isMultipleShelfInput(name)
                    const selected = selectedShelfValues[name]
                    const selectedIds = Array.isArray(selected) ? selected : []
                    const selectedCount = Array.isArray(selected) ? selected.length : selected ? 1 : 0
                    return <div key={name}>
                      <p className="mb-1.5 text-xs font-medium text-[#3f4654]">{inputLabel(name)}{isMultiple ? ' · chọn một hoặc nhiều kệ' : ''}</p>
                      {isMultiple ? (
                        <div className="max-h-32 divide-y divide-[#edf0f3] overflow-y-auto rounded-md border border-[#e0e3ea] bg-white">
                          {selectableShelves.map(({ shelf, aisle }) => <label key={shelf.id} className="flex cursor-pointer items-center gap-2 px-2.5 py-2 text-xs hover:bg-[#f5f8fc]">
                            <input type="checkbox" checked={selectedIds.includes(shelf.id)} onChange={() => setSelectedShelfValues((current) => ({
                              ...current,
                              [name]: selectedIds.includes(shelf.id) ? selectedIds.filter((id) => id !== shelf.id) : [...selectedIds, shelf.id],
                            }))} className="h-3.5 w-3.5 accent-primary" />
                            <span className="min-w-0 flex-1 truncate text-[#252933]">{shelf.name}</span>
                            <span className="max-w-20 truncate text-[10px] text-[#89909d]">{aisle.name}</span>
                          </label>)}
                          {!selectableShelves.length && <p className="px-2.5 py-3 text-xs text-[#687386]">Không có kệ đủ điều kiện trên bản đồ này.</p>}
                        </div>
                      ) : (
                        <select value={typeof selected === 'string' ? selected : ''} onChange={(event) => setSelectedShelfValues((current) => ({ ...current, [name]: event.target.value }))} className={`${fieldClass} py-2`}>
                          <option value="">Chọn {inputLabel(name).toLocaleLowerCase('vi-VN')}</option>
                          {selectableShelves.map(({ shelf, aisle }) => <option key={shelf.id} value={shelf.id}>{shelf.name} · {aisle.name}</option>)}
                        </select>
                      )}
                      {isMultiple && <p className="mt-1 text-[10px] text-[#687386]">Đã chọn {selectedCount} kệ</p>}
                    </div>
                  })}

                  {needsBookChoices && <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#3f4654]">Sách cần dùng trong quy trình
                      <select value={selectedBookId} onChange={(event) => { setSelectedBookId(event.target.value); setSelectedBookItemId('') }} className={`${fieldClass} mt-1 py-2`}>
                        <option value="">Chọn sách</option>
                        {availableBooks.map((book) => <option key={book.id} value={book.id}>{book.title} · {book.author}</option>)}
                      </select>
                    </label>
                    {needsBookItemChoice && <label className="mt-2 block text-xs font-medium text-[#3f4654]">Bản sách
                      <select value={selectedBookItemId} onChange={(event) => setSelectedBookItemId(event.target.value)} disabled={!selectedBookId || bookItemsLoading} className={`${fieldClass} mt-1 py-2 disabled:bg-[#f1f2f5]`}>
                        <option value="">{bookItemsLoading ? 'Đang tải bản sách…' : 'Chọn bản sách'}</option>
                        {availableBookItems.map((item) => <option key={item.id} value={item.id}>{item.barcode} · {item.status}</option>)}
                      </select>
                      {selectedBookId && !bookItemsLoading && !availableBookItems.length && <span className="mt-1 block font-normal text-amber-700">Sách này chưa có bản sách để chọn.</span>}
                    </label>}
                  </div>}

                  {facilityInputs.map((name) => <label key={name} className="block text-xs font-medium text-[#3f4654]">{inputLabel(name)}
                    <select value={selectedFacilityId} onChange={(event) => setSelectedFacilityId(event.target.value)} className={`${fieldClass} mt-1 py-2`}>
                      <option value="">Chọn địa điểm</option>
                      {availableFacilities.map((facility) => <option key={facility.facilityId} value={facility.facilityId}>{facility.name} · {facility.type}</option>)}
                    </select>
                    {!availableFacilities.length && <span className="mt-1 block font-normal text-[#687386]">Không có địa điểm trên bản đồ đang hoạt động.</span>}
                  </label>)}

                  {needsScopeSelection && <label className="block text-xs font-medium text-[#3f4654]">Phạm vi
                    <select value={scopeType} onChange={(event) => setScopeType(event.target.value)} className={`${fieldClass} mt-1 py-2`}>
                      <option value="ENDPOINTS">Các điểm điều hướng</option>
                      <option value="SHELVES">Các kệ sách</option>
                      <option value="ALL">Toàn bộ bản đồ</option>
                    </select>
                  </label>}

                  {!needsEndpointChoices && !needsShelfChoices && !needsBookChoices && !unsupportedInputs.length && <p className="rounded-md bg-white px-2.5 py-3 text-xs text-[#687386]">Workflow tự lấy dữ liệu cần thiết từ robot và các bước đã cấu hình.</p>}
                  {unsupportedInputs.length > 0 && <p role="alert" className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs leading-4 text-amber-900">Workflow còn yêu cầu dữ liệu chưa có bộ chọn: {unsupportedInputs.map(inputLabel).join(', ')}. Hãy bổ sung nguồn lựa chọn cho các mục này trong cấu hình workflow.</p>}
                  {mapContextError && <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs leading-4 text-rose-800">{mapContextError}</p>}
                </div>
              )}
            </div>
            <button type="button" onClick={() => void handleDispatch()} disabled={!canDispatch || Boolean(busyAction) || (Boolean(jobId) && !terminalJob)} className={`${buttonClass} mt-3 w-full bg-emerald-600 py-2.5 text-white`}>
              {busyAction === 'dispatch' ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Điều phối đến {runtimeId.toUpperCase()}
            </button>
            {!canDispatch && <p className="mt-2 text-xs text-amber-700">Môi trường chạy cần trực tuyến, đã định vị và sẵn sàng Nav2{isReal ? ', đồng thời phải được cấp quyền điều khiển' : ''}.</p>}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-semibold">Thực thi nhiệm vụ</h2>
              {execution && <StatusPill status={execution.status} />}
            </div>
            {execution ? (
              <div className="mt-3 space-y-3 text-sm">
                <div className="grid grid-cols-2 gap-2 rounded-md bg-[#f5f6f8] p-3 text-xs">
                  <span className="text-[#687386]">Mã nhiệm vụ (tự động)</span><span className="truncate font-mono">{execution.jobId}</span>
                  <span className="text-[#687386]">Bước hiện tại</span><span>{execution.currentStepName ?? execution.currentStep ?? 'Đang chờ robot'}</span>
                  <span className="text-[#687386]">Loại bước</span><span>{workflowStepTypeLabels[execution.currentStepType ?? ''] ?? execution.currentStepType ?? '—'}</span>
                  <span className="text-[#687386]">Cập nhật lúc</span><span>{formatProjectTime(execution.updatedAt)}</span>
                </div>
                {execution.error && <p className="rounded-md bg-rose-50 p-2 text-xs text-rose-700">{execution.error}</p>}
                {execution.expectedEventType && (
                  <div className="rounded-md border border-amber-200 bg-amber-50 p-3">
                    <p className="text-xs font-semibold text-amber-900">{execution.expectedEventType === 'CHARGER_CONNECTED' ? 'Robot đã vào trạm. Xác nhận dây sạc đã được kết nối.' : `Đang chờ ${execution.expectedEventType}`}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {(execution.allowedValues ?? []).map((value) => <button key={value} type="button" onClick={() => void sendEvent({ value })} disabled={Boolean(busyAction)} className={`${buttonClass} bg-primary text-white`}>{execution.expectedEventType === 'CHARGER_CONNECTED' && value === 'CONFIRMED' ? 'Đã cắm sạc' : value}</button>)}
                    </div>
                    {execution.expectedEventType !== 'CHARGER_CONNECTED' && (
                      <>
                        <textarea value={eventText} onChange={(event) => setEventText(event.target.value)} rows={3} className={`${fieldClass} mt-2 font-mono text-xs`} />
                        <button type="button" onClick={() => void sendEvent()} disabled={Boolean(busyAction)} className={`${buttonClass} mt-2 border border-primary text-primary`}>Gửi sự kiện</button>
                      </>
                    )}
                  </div>
                )}
                {!terminalJob && <button type="button" onClick={() => void handleCancelJob()} disabled={Boolean(busyAction) || cancellationPending} className={`${buttonClass} border border-rose-300 text-rose-700`}><CircleStop className="h-4 w-4" /> {cancellationPending ? 'Đang chờ robot xác nhận' : 'Hủy nhiệm vụ'}</button>}
              </div>
            ) : <p className="mt-3 text-sm text-[#687386]">Điều phối quy trình để xem trạng thái thực thi trực tiếp.</p>}
          </div>
        </section>

        {(notice || error || telemetry?.error) && (
          <div role={error || telemetry?.error ? 'alert' : 'status'} className={`fixed bottom-5 right-5 z-50 flex max-w-md items-start gap-2 rounded-lg border p-3 text-sm shadow-xl ${error || telemetry?.error ? 'border-rose-400 bg-rose-950 text-rose-100' : 'border-cyan-400 bg-[#173b46] text-cyan-50'}`}>
            {error || telemetry?.error ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
            <span>{error || telemetry?.error || notice}</span>
            <button type="button" onClick={() => { setError(''); setNotice('') }} aria-label="Đóng thông báo" className="ml-2">×</button>
          </div>
        )}
      </div>
    </div>
  )
}

function ControlCard({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="rounded-xl border border-[#294852] bg-[#102129] p-3"><h2 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-white">{title}</h2>{children}</section>
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between gap-3 border-b border-[#263c44] py-1.5 text-xs last:border-0"><span className="text-[#80959d]">{label}</span><span className="font-mono font-semibold text-[#e9f3f6]">{value}</span></div>
}

function VisualPanel({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return <section className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-[#294852] bg-[#0a151a]"><header className="flex shrink-0 items-center justify-between gap-3 border-b border-[#294852] px-3 py-2 text-xs"><strong className="truncate text-white">{title}</strong><span className="shrink-0 text-[11px] text-[#81979f]">{subtitle}</span></header><div className="min-h-0 flex-1">{children}</div></section>
}

function MapPlaceholder({ loading, error }: { loading: boolean; error: string }) {
  return <div className="grid h-full min-h-0 place-items-center px-6 text-center text-sm text-[#82979f]">{loading ? <span className="flex items-center gap-2"><LoaderCircle className="h-4 w-4 animate-spin" /> Đang tải bản đồ…</span> : error || 'Bản đồ không khả dụng.'}</div>
}

function StatusPill({ status }: { status: string }) {
  const terminal = isTerminalJobStatus(status)
  const failed = ['FAILED', 'CANCELLED'].includes(status.toUpperCase())
  return <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${failed ? 'bg-rose-100 text-rose-700' : terminal ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'}`}>{jobStatusLabels[status.toUpperCase()] || status}</span>
}
