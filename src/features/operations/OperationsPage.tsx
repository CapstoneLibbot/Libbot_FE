import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleStop,
  Crosshair,
  LoaderCircle,
  Navigation,
  Play,
  Radio,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Square,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'

import { authenticatedFetch } from '@/services/http/authTokens'
import { formatProjectTime } from '@/lib/dateTime'
import { listInventoryShelvesOnMap, type InventoryShelfOnMapRecord } from '@/lib/shelfApi'
import { bookApi } from '@/features/books/api/bookApi'
import type { BookItemRecord, BookRecord } from '@/features/books/types/book'

import OperationsMap2D from '../maps/components/OperationsMap2D'
import {
  apiClient,
  armRuntime,
  cancelNavigationGoal,
  disarmRuntime,
  getRobotRuntimes,
  getSavedMapEndpoints,
  getSavedMapZones,
  getSavedMaps,
  getSavedRobotMapDetails,
  sendManualVelocity,
  sendNavigationGoal,
  setInitialPose,
  startNavigationMode,
  stopManual,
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
  startJob,
  submitJobEvent,
} from '../dispatch/api'
import type {
  AutoChargeStartedEvent,
  DispatchRuntimeId,
  DispatchWorkflow,
  DispatchWorkflowStep,
  JobExecution,
  LibrarianNotificationEvent,
} from '../dispatch/types'
import { isTerminalJobStatus, parseInitialContext } from '../dispatch/utils'

type SelectionMode = 'INITIAL_POSE' | 'GOAL'
type MapListItem = { id: string; name: string; version: string | number; status?: string }
type MapContext = { id: string; name: string; floorId: string | null }
type FacilityOption = { facilityId: string; name: string; type: string; location?: { mapId: string } }

const fieldClass =
  'w-full rounded-md border border-border bg-card px-2.5 py-2 text-xs text-foreground outline-none focus:border-primary'

const runtimeStateLabels: Record<string, string> = {
  UNKNOWN: 'Chưa xác định',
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

const systemContextKeys = new Set([
  'job_id',
  'mission_id',
  'missionid',
  'task_id',
  'runtime_id',
  'execution_id',
  'map_id',
  'mapid',
  'floor_id',
  'floorid',
  'active_map_id',
  'current_pose',
  'battery_pct',
  'backend_base_url',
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
    if ((key === 'result_variable' || key === 'output_key') && typeof item === 'string') {
      outputs.add(item.split('.')[0])
    }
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
  return (
    endpoint.name ||
    (endpoint.endpointType === 'CHARGER'
      ? 'Trạm sạc'
      : endpoint.endpointType === 'PARK'
        ? 'Điểm đỗ'
        : 'Điểm điều hướng')
  )
}

function shelfCanBeSelected(item: InventoryShelfOnMapRecord) {
  return (
    item.shelf.status.toLowerCase() === 'active' &&
    item.aisle.status.toLowerCase() === 'active' &&
    Boolean(item.startEndpoint?.isActive && item.endEndpoint?.isActive)
  )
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

export default function OperationsPage() {
  const runtimeId: DispatchRuntimeId = 'real'
  const [runtime, setRuntime] = useState<RobotRuntime | null>(null)
  const [leaseId, setLeaseId] = useState<string | null>(null)
  const leaseRef = useRef<string | null>(null)

  const [maps, setMaps] = useState<MapListItem[]>([])
  const [selectedMapId, setSelectedMapId] = useState('')
  const [mapMeta, setMapMeta] = useState<OccupancyMapMetadata | null>(null)
  const [mapLabel, setMapLabel] = useState('Bản đồ thư viện')
  const [mapLoading, setMapLoading] = useState(true)
  const [mapError, setMapError] = useState('')
  const [endpoints, setEndpoints] = useState<SavedMapEndpoint[]>([])
  const [zones, setZones] = useState<SavedMapZone[]>([])

  const [mapMode, setMapMode] = useState<SelectionMode>('GOAL')
  const [draft, setDraft] = useState<Pose2D | null>(null)
  const [showEndpoints, setShowEndpoints] = useState(true)
  const [showZones, setShowZones] = useState(true)
  const [showAllLabels, setShowAllLabels] = useState(false)
  const [zoom, setZoom] = useState(1)

  const [workflows, setWorkflows] = useState<DispatchWorkflow[]>([])
  const [workflowId, setWorkflowId] = useState('')
  const [priority, setPriority] = useState('HIGH')
  const [showSteps, setShowSteps] = useState(false)
  const [showManualControls, setShowManualControls] = useState(false)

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

  const [jobId, setJobId] = useState('')
  const [execution, setExecution] = useState<JobExecution | null>(null)
  const [eventText, setEventText] = useState('{\n  "value": ""\n}')
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const telemetry = runtime?.telemetry ?? null
  const isReal = runtimeId === 'real'
  const online = Boolean(runtime?.connected && !runtime.stale)
  const localized = telemetry?.localizationState === 'LOCALIZED'
  const navReady = Boolean(telemetry?.navigationReady)
  const isNavigating = ['SENDING', 'NAVIGATING', 'CANCELING'].includes(telemetry?.navigationState ?? '')

  const activeMapId =
    selectedMapId ||
    (telemetry?.activeMapId && maps.some((m) => m.id === telemetry.activeMapId) ? telemetry.activeMapId : '') ||
    maps[0]?.id ||
    ''

  const selectedWorkflow = useMemo(
    () => workflows.find((w) => w.id === workflowId) ?? null,
    [workflows, workflowId],
  )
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

  const selectedBook = availableBooks.find((b) => b.id === selectedBookId) ?? null
  const selectableEndpoints = availableEndpoints.filter((e) => e.isActive)
  const selectableChargerEndpoints = selectableEndpoints.filter((e) => e.endpointType === 'CHARGER')
  const selectableRegularEndpoints = selectableEndpoints.filter((e) => e.endpointType !== 'CHARGER')
  const selectableShelves = availableShelves.filter(shelfCanBeSelected)
  const unsupportedInputs = workflowInputs.filter((name) => {
    const lower = name.toLowerCase()
    return (
      !isEndpointInput(name) &&
      !isShelfInput(name) &&
      !isBookInput(name) &&
      lower !== 'scope_type' &&
      !isFacilityInput(name)
    )
  })

  const inputSelectionsReady = Boolean(
    !unsupportedInputs.length &&
      (!needsEndpointChoices ||
        endpointInputs.every((name) => {
          const selected = selectedEndpointValues[name]
          return Array.isArray(selected) ? selected.length > 0 : Boolean(selected)
        })) &&
      (!needsShelfChoices ||
        shelfInputs.every((name) => {
          const selected = selectedShelfValues[name]
          return Array.isArray(selected) ? selected.length > 0 : Boolean(selected)
        })) &&
      (!needsBookChoices || selectedBookId) &&
      (!needsBookItemChoice || selectedBookItemId) &&
      (!needsFacilityChoices || selectedFacilityId) &&
      (!needsScopeSelection || scopeType) &&
      ((!needsEndpointChoices && !needsShelfChoices) || (activeMapId && mapContext)) &&
      !mapContextLoading &&
      !inputDataLoading &&
      !facilityDataLoading,
  )

  const terminalJob = isTerminalJobStatus(execution?.status)
  const cancellationPending = execution?.status?.toUpperCase() === 'CANCEL_REQUESTED'
  const armedOk = !isReal || Boolean(runtime?.armed && leaseId)
  const canDispatch = Boolean(selectedWorkflow && inputSelectionsReady && online && localized && navReady && armedOk)
  const canSetInitialPose = Boolean(draft && isReal && online && runtime?.navigationActive && armedOk)
  const canSendGoal = Boolean(draft && online && localized && navReady && !isNavigating && armedOk)

  const refreshRuntimes = useCallback(async () => {
    try {
      const next = await getRobotRuntimes()
      setRuntime(next.find((item) => item.id.toLowerCase() === runtimeId) ?? null)
    } catch {
      /* ignore transient poll error */
    }
  }, [runtimeId])

  useEffect(() => {
    void refreshRuntimes()
    const timer = window.setInterval(() => void refreshRuntimes(), 2500)
    return () => window.clearInterval(timer)
  }, [refreshRuntimes])

  useEffect(() => {
    void Promise.all([
      getSavedMaps().catch(() => []),
      getDispatchWorkflows().then((items) => items.filter((w) => w.isActive)),
    ])
      .then(([mapList, wfList]) => {
        const list = mapList as MapListItem[]
        setMaps(list)
        const active = list.find((m) => (m.status ?? '').toUpperCase() === 'ACTIVE') ?? list[0]
        if (active) setSelectedMapId((cur) => cur || active.id)
        setWorkflows(wfList)
        setWorkflowId((cur) => cur || wfList[0]?.id || '')
      })
      .catch((cause) => setError(apiErrorMessage(cause, 'Không tải được dữ liệu bản đồ hoặc quy trình.')))
  }, [])

  // Load 2D occupancy map + endpoints + zones from backend (same as otmFE)
  useEffect(() => {
    if (!activeMapId) {
      setMapLoading(false)
      return
    }
    let active = true
    setMapLoading(true)
    setMapError('')

    void Promise.all([
      getSavedRobotMapDetails(activeMapId)
        .then((details) => ({
          meta: occupancyGridToMapMetadata(details.grid),
          name: details.map.name,
        }))
        .catch(() => null),
      getSavedMapEndpoints(activeMapId).catch(() => []),
      getSavedMapZones(activeMapId).catch(() => []),
    ])
      .then(([loaded, eps, zs]) => {
        if (!active) return
        if (loaded) {
          setMapMeta(loaded.meta)
          setMapLabel(loaded.name)
        } else {
          setMapMeta(null)
          setMapError('Chưa có dữ liệu bản đồ 2D occupancy cho bản đồ đang chọn.')
        }
        setEndpoints(eps)
        setZones(zs)
      })
      .finally(() => {
        if (active) setMapLoading(false)
      })

    return () => {
      active = false
    }
  }, [activeMapId])

  // Workflow context data (endpoints, shelves, books, facilities)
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
      return () => {
        active = false
      }
    }
    if (!activeMapId) {
      setMapContextLoading(false)
      setMapContextError('Robot chưa có bản đồ hoạt động để tải danh sách lựa chọn.')
      return () => {
        active = false
      }
    }

    setMapContextLoading(true)
    void (async () => {
      try {
        const [mapResponse, eps] = await Promise.all([
          apiClient.get<MapContext>(`/maps/${encodeURIComponent(activeMapId)}`),
          getSavedMapEndpoints(activeMapId),
        ])
        if (!active) return
        const selectedMap = mapResponse.data
        setMapContext(selectedMap)
        setAvailableEndpoints(eps)
        if (needsShelfChoices) {
          const shelves = await listInventoryShelvesOnMap(activeMapId, selectedMap.floorId)
          if (!active) return
          setAvailableShelves(shelves)
        }
      } catch (cause) {
        if (active) setMapContextError(apiErrorMessage(cause, 'Không thể tải dữ liệu bản đồ cho quy trình.'))
      } finally {
        if (active) setMapContextLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [activeMapId, needsEndpointChoices, needsShelfChoices])

  useEffect(() => {
    let active = true
    setAvailableBooks([])
    setAvailableBookItems([])
    if (!needsBookChoices) {
      setInputDataLoading(false)
      return () => {
        active = false
      }
    }
    setInputDataLoading(true)
    void (async () => {
      try {
        const firstPage = await bookApi.getBooks({ page: 1, pageSize: 100 })
        const remainingPages = await Promise.all(
          Array.from({ length: Math.max(0, firstPage.totalPages - 1) }, (_, index) =>
            bookApi.getBooks({ page: index + 2, pageSize: 100 }),
          ),
        )
        if (active) setAvailableBooks([...firstPage.items, ...remainingPages.flatMap((page) => page.items)])
      } catch (cause) {
        if (active) setError(apiErrorMessage(cause, 'Không thể tải danh sách sách.'))
      } finally {
        if (active) setInputDataLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [needsBookChoices])

  useEffect(() => {
    let active = true
    setAvailableFacilities([])
    if (!needsFacilityChoices) {
      setFacilityDataLoading(false)
      return () => {
        active = false
      }
    }
    setFacilityDataLoading(true)
    void apiClient
      .get<FacilityOption[]>('/facility-guidance/facilities')
      .then((response) => {
        if (!active) return
        const facilities = response.data
        setAvailableFacilities(
          activeMapId ? facilities.filter((f) => f.location?.mapId === activeMapId) : facilities,
        )
      })
      .catch((cause) => {
        if (active) setError(apiErrorMessage(cause, 'Không thể tải danh sách địa điểm.'))
      })
      .finally(() => {
        if (active) setFacilityDataLoading(false)
      })
    return () => {
      active = false
    }
  }, [activeMapId, needsFacilityChoices])

  useEffect(() => {
    let active = true
    setAvailableBookItems([])
    setSelectedBookItemId('')
    setBookItemsLoading(false)
    if (!needsBookItemChoice || !selectedBookId) {
      return () => {
        active = false
      }
    }
    const listedItems = availableBooks.find((b) => b.id === selectedBookId)?.items
    if (listedItems) {
      setAvailableBookItems(listedItems)
      return () => {
        active = false
      }
    }
    setBookItemsLoading(true)
    void bookApi
      .getBookById(selectedBookId, 'items')
      .then((book) => {
        if (active) setAvailableBookItems(book.items ?? [])
      })
      .catch((cause) => {
        if (active) setError(apiErrorMessage(cause, 'Không thể tải các bản sách.'))
      })
      .finally(() => {
        if (active) setBookItemsLoading(false)
      })
    return () => {
      active = false
    }
  }, [availableBooks, needsBookItemChoice, selectedBookId])

  // SignalR subscriptions
  useEffect(() => {
    void signalRClient.start().then(() => signalRClient.subscribeRuntime(runtimeId)).catch(() => {})
    const offTel = signalRClient.subscribe<RobotRuntime>('RobotTelemetryUpdated', (payload) => {
      if (payload.id.toLowerCase() === runtimeId) setRuntime(payload)
    })
    const offStep = signalRClient.subscribe<JobExecution>('JobStepChanged', (payload) => {
      if (payload.jobId === jobId) setExecution(payload)
    })
    const offStatus = signalRClient.subscribe<{ jobId: string; status: string }>('JobStatusChanged', (payload) => {
      if (payload.jobId === jobId) {
        setExecution((cur) => (cur ? { ...cur, status: payload.status } : cur))
      }
    })
    return () => {
      offTel()
      offStep()
      offStatus()
      void signalRClient.unsubscribeRuntime(runtimeId)
    }
  }, [runtimeId, jobId])

  useEffect(() => {
    void signalRClient.subscribeLibrarian()
    const offAutoCharge = signalRClient.subscribe<AutoChargeStartedEvent>('AutoChargeStarted', (payload) => {
      if (payload.runtimeId.toLowerCase() !== 'real') return
      setJobId(payload.jobId)
      setExecution({
        jobId: payload.jobId,
        executionId: payload.executionId ?? undefined,
        runtimeId: 'real',
        status: payload.status ?? (payload.queued ? 'QUEUED' : 'ACCEPTED'),
      })
      setError('')
      setNotice(
        `Pin còn ${payload.batteryPercent.toFixed(0)}%. Robot đang tự quay về trạm sạc${payload.queued ? ' sau khi kết thúc bước hiện tại' : ''}.`,
      )
    })
    const offNoti = signalRClient.subscribe<LibrarianNotificationEvent>('LibrarianNotification', (payload) => {
      if (payload.runtimeId && payload.runtimeId.toLowerCase() !== 'real') return
      if (payload.type === 'LOW_BATTERY_RETURN_BLOCKED') setError(payload.message)
      else setNotice(payload.message)
    })
    return () => {
      offAutoCharge()
      offNoti()
      void signalRClient.unsubscribeLibrarian()
    }
  }, [])

  // Job execution polling
  useEffect(() => {
    if (!jobId || terminalJob) return
    let active = true
    const poll = async () => {
      try {
        const next = await getJobExecution(jobId)
        if (active) setExecution(next)
      } catch {
        /* ignore transient poll error */
      }
    }
    void poll()
    const timer = window.setInterval(() => void poll(), 1500)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [jobId, terminalJob])

  // Lease cleanup on unload/unmount
  useEffect(() => {
    leaseRef.current = leaseId
  }, [leaseId])

  useEffect(() => {
    const release = () => {
      if (!leaseRef.current) return
      void authenticatedFetch('/api/robot-runtimes/real/arm', {
        method: 'DELETE',
        keepalive: true,
      })
    }
    window.addEventListener('beforeunload', release)
    return () => {
      window.removeEventListener('beforeunload', release)
      if (leaseRef.current) void disarmRuntime('real')
    }
  }, [])

  const runAction = async (tag: string, fn: () => Promise<void>) => {
    setBusy(tag)
    setError('')
    setNotice('')
    try {
      await fn()
    } catch (cause) {
      setError(apiErrorMessage(cause, 'Thao tác thất bại.'))
    } finally {
      setBusy('')
    }
  }

  const handleArm = () =>
    runAction('arm', async () => {
      const lease = await armRuntime(runtimeId)
      setLeaseId(lease.leaseId)
      await refreshRuntimes()
      setNotice(`Đã cho phép điều khiển robot đến ${formatProjectTime(lease.expiresAt)}.`)
    })

  const handleDisarm = () =>
    runAction('disarm', async () => {
      await disarmRuntime(runtimeId)
      setLeaseId(null)
      await refreshRuntimes()
      setNotice('Đã khóa điều khiển robot thực.')
    })

  const handleEStop = () =>
    runAction('estop', async () => {
      await stopManual(runtimeId)
      if (telemetry?.activeGoalId) {
        await cancelNavigationGoal(runtimeId, telemetry.activeGoalId, leaseId).catch(() => {})
      }
      setNotice('Đã gửi lệnh DỪNG KHẨN CẤP.')
    })

  const handleStopNavigation = () =>
    runAction('stop-nav', async () => {
      if (!telemetry?.activeGoalId) return
      await cancelNavigationGoal(runtimeId, telemetry.activeGoalId, leaseId)
      setNotice('Đã gửi yêu cầu hủy điều hướng.')
    })

  const handleStartNav2 = () =>
    runAction('nav2', async () => {
      if (!activeMapId) throw new Error('Chưa chọn bản đồ.')
      if (!leaseId) throw new Error('Vui lòng bấm "Cho phép điều khiển" trước khi bật Nav2.')
      await startNavigationMode(activeMapId, leaseId)
      await refreshRuntimes()
      setNotice('Đã bật Nav2. Robot đang tự động định vị.')
    })

  const handleMapAction = () =>
    runAction('map-cmd', async () => {
      if (!draft) return
      if (mapMode === 'INITIAL_POSE') {
        await setInitialPose(runtimeId, draft, leaseId)
        setNotice('Đã gửi vị trí ban đầu. Robot sẽ chờ định vị ổn định.')
      } else {
        const res = await sendNavigationGoal(runtimeId, draft, leaseId)
        setNotice(`Đã gửi điểm đích điều hướng (${res.commandId.slice(0, 8)}).`)
      }
      setDraft(null)
    })

  const handleDrive = (vx: number, vy: number, wz: number) => {
    void sendManualVelocity(
      runtimeId,
      { linearX: vx, linearY: vy, angularZ: wz },
      leaseId ?? '',
    ).catch((cause) => setError(apiErrorMessage(cause, 'Không gửi được lệnh lái tay.')))
  }

  const handleDispatch = () =>
    runAction('dispatch', async () => {
      if (!selectedWorkflow) return
      const initialContext: Record<string, unknown> = {}
      if (activeMapId) initialContext.map_id = activeMapId
      if (mapContext?.floorId) initialContext.floor_id = mapContext.floorId
      if (telemetry?.battery !== null && telemetry?.battery !== undefined) {
        initialContext.battery_pct = telemetry.battery
      }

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
            const ep = selectableChargerEndpoints.find((item) => item.id === selected)
            if (ep) initialContext[name] = { x: ep.positionX, y: ep.positionY, theta: ep.theta }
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
        setExecution({
          jobId: job.id,
          runtimeId,
          status: 'QUEUED',
          error: apiErrorMessage(cause, 'Không thể khởi chạy nhiệm vụ.'),
        })
        throw cause
      }
    })

  const handleCancelJob = () =>
    runAction('cancel-job', async () => {
      if (!jobId) return
      const response = await cancelJob(jobId)
      const status = response?.status?.toUpperCase() ?? 'CANCELLED'
      setExecution((cur) => (cur ? { ...cur, ...response, status } : cur))
      setNotice(
        status === 'CANCEL_REQUESTED'
          ? 'Đã lưu yêu cầu hủy. Đang chờ robot xác nhận.'
          : 'Nhiệm vụ đã được hủy.',
      )
    })

  const sendEvent = (data?: unknown) =>
    runAction('event', async () => {
      if (!jobId || !execution?.expectedEventType) return
      const payload = data ?? parseInitialContext(eventText)
      await submitJobEvent(jobId, execution.expectedEventType, payload)
      setNotice(`Đã gửi sự kiện ${execution.expectedEventType}.`)
    })

  const navLabel = !online
    ? 'Ngoại tuyến'
    : !localized
      ? runtimeStateLabels[telemetry?.localizationState ?? 'UNKNOWN'] ?? telemetry?.localizationState ?? 'Chưa định vị'
      : !navReady
        ? 'Nav2 chưa sẵn sàng'
        : runtimeStateLabels[telemetry?.navigationState ?? 'IDLE'] ?? telemetry?.navigationState ?? 'Đang rảnh'

  return (
    <div className="flex h-full flex-col gap-3 bg-background p-4 text-foreground">
      {/* Header bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-2.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-base font-bold tracking-tight text-foreground">Vận hành</span>

          <span className="rounded border border-primary/20 bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary">
            {runtime?.displayName ?? 'REAL'}
          </span>

          <span
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
              online
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-rose-200 bg-rose-50 text-rose-700'
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            {online ? 'Trực tuyến' : 'Ngoại tuyến'}
          </span>

          <span className="text-xs text-muted-foreground">
            Pin:{' '}
            <strong className="text-foreground">
              {telemetry?.battery != null ? `${telemetry.battery.toFixed(0)}%` : '—'}
            </strong>
          </span>

          <span className="text-xs text-muted-foreground">
            Trạng thái:{' '}
            <strong className={localized && navReady ? 'text-emerald-700' : 'text-amber-700'}>{navLabel}</strong>
          </span>

          {telemetry && (
            <span className="hidden font-mono text-xs text-muted-foreground xl:inline">
              ({telemetry.pose.x.toFixed(2)}, {telemetry.pose.y.toFixed(2)})
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isReal && (
            runtime?.armed && leaseId ? (
              <button
                type="button"
                onClick={() => void handleDisarm()}
                disabled={Boolean(busy)}
                className="flex items-center gap-1.5 rounded-md border border-border bg-secondary px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                Ngắt điều khiển
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleArm()}
                disabled={!online || Boolean(busy)}
                className="flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4" />
                Cho phép điều khiển
              </button>
            )
          )}

          {telemetry?.activeGoalId && (
            <button
              type="button"
              onClick={() => void handleStopNavigation()}
              disabled={Boolean(busy)}
              className="flex items-center gap-1.5 rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
            >
              <CircleStop className="h-4 w-4" />
              Dừng điều hướng
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleEStop()}
            disabled={!online || Boolean(busy)}
            className="flex items-center gap-2 rounded-md bg-destructive px-4 py-2 text-xs font-bold text-destructive-foreground shadow-xs hover:opacity-90 disabled:opacity-50"
          >
            <AlertOctagon className="h-4 w-4" /> DỪNG KHẨN CẤP
          </button>
        </div>
      </header>

      {/* Main 2-column grid (2D map only on left, Workflow dispatch & controls on right) */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[1.65fr_1fr]">
        {/* Left: 2D Map */}
        <div className="flex min-h-[420px] flex-col gap-2.5 rounded-lg border border-border bg-card p-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {maps.length > 0 ? (
                <select
                  value={activeMapId}
                  onChange={(e) => setSelectedMapId(e.target.value)}
                  className="rounded-md border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground outline-none focus:border-primary"
                >
                  {maps.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} (v{m.version}){(m.status ?? '').toUpperCase() === 'ACTIVE' ? ' ★' : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="rounded-md border border-border bg-secondary px-2.5 py-1.5 text-xs font-semibold text-foreground">
                  {mapLabel}
                </span>
              )}

              {isReal && online && (!navReady || (activeMapId && telemetry?.activeMapId !== activeMapId)) && (
                <button
                  type="button"
                  onClick={() => void handleStartNav2()}
                  disabled={!activeMapId || Boolean(busy)}
                  className="flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  {busy === 'nav2' ? 'Đang bật Nav2...' : 'Bật Nav2'}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setShowEndpoints((v) => !v)}
                className={`rounded-md px-2 py-1 font-medium ${
                  showEndpoints
                    ? 'border border-primary/40 bg-primary/10 text-primary'
                    : 'border border-border bg-secondary text-muted-foreground'
                }`}
              >
                Điểm ({endpoints.length})
              </button>
              <button
                type="button"
                onClick={() => setShowZones((v) => !v)}
                className={`rounded-md px-2 py-1 font-medium ${
                  showZones
                    ? 'border border-amber-400 bg-amber-50 text-amber-700'
                    : 'border border-border bg-secondary text-muted-foreground'
                }`}
              >
                Vùng ({zones.length})
              </button>
              <button
                type="button"
                onClick={() => setShowAllLabels((v) => !v)}
                className={`rounded-md px-2 py-1 font-medium ${
                  showAllLabels
                    ? 'border border-primary bg-primary/10 text-primary'
                    : 'border border-border bg-secondary text-secondary-foreground'
                }`}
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
                title="Đặt lại zoom"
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
                className={`rounded-md px-2.5 py-1.5 font-medium transition ${
                  mapMode === 'GOAL'
                    ? 'bg-primary text-primary-foreground'
                    : 'border border-border bg-secondary text-secondary-foreground hover:bg-muted'
                }`}
              >
                Điểm đích
              </button>
              <button
                type="button"
                disabled={!isReal}
                onClick={() => {
                  setMapMode('INITIAL_POSE')
                  setDraft(null)
                }}
                className={`rounded-md px-2.5 py-1.5 font-medium transition disabled:opacity-45 ${
                  mapMode === 'INITIAL_POSE'
                    ? 'bg-amber-600 text-white'
                    : 'border border-border bg-secondary text-secondary-foreground hover:bg-muted'
                }`}
              >
                <Crosshair className="mr-1 inline h-3.5 w-3.5" />
                Vị trí ban đầu
              </button>

              {draft && (
                <button
                  type="button"
                  onClick={() => void handleMapAction()}
                  disabled={
                    (mapMode === 'GOAL' ? !canSendGoal : !canSetInitialPose) || Boolean(busy)
                  }
                  className="rounded-md bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-45"
                >
                  Xác nhận ({draft.x.toFixed(1)}, {draft.y.toFixed(1)})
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
              <div className="flex h-full items-center justify-center px-4 text-center text-xs text-muted-foreground">
                {mapLoading ? (
                  <span className="flex items-center gap-2">
                    <LoaderCircle className="h-4 w-4 animate-spin" /> Đang tải bản đồ 2D…
                  </span>
                ) : (
                  mapError || 'Chưa có dữ liệu bản đồ 2D.'
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Workflow Dispatch + Execution + Manual Controls */}
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto rounded-lg border border-border bg-card p-3 shadow-xs">
          {/* Workflow & Dispatch */}
          <section className="flex flex-col gap-2.5 rounded-md border border-border bg-secondary p-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
                <Activity className="h-3.5 w-3.5" /> Tạo & điều phối nhiệm vụ
              </h2>
              {selectedWorkflow && (
                <button
                  type="button"
                  onClick={() => setShowSteps((v) => !v)}
                  className="text-[11px] font-medium text-primary hover:underline"
                >
                  {showSteps ? 'Ẩn các bước' : `Xem ${workflowSteps(selectedWorkflow).length} bước`}
                </button>
              )}
            </div>

            <div className="grid grid-cols-[1fr_105px] gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Quy trình</label>
                <select
                  value={workflowId}
                  onChange={(event) => {
                    setWorkflowId(event.target.value)
                    setJobId('')
                    setExecution(null)
                    setSelectedEndpointValues({})
                    setSelectedShelfValues({})
                    setSelectedBookId('')
                    setSelectedBookItemId('')
                    setSelectedFacilityId('')
                    const chosenWf = event.target.value
                      ? workflows.find((w) => w.id === event.target.value)
                      : undefined
                    setScopeType(
                      (chosenWf?.code ?? chosenWf?.type ?? '').toUpperCase() === 'BOOKSHELF_INVENTORY'
                        ? 'SHELVES'
                        : 'ENDPOINTS',
                    )
                    setError('')
                  }}
                  className={fieldClass}
                >
                  {workflows.length === 0 && <option value="">Không có quy trình hoạt động</option>}
                  {workflows.map((wf) => (
                    <option key={wf.id} value={wf.id}>
                      {wf.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Ưu tiên</label>
                <select value={priority} onChange={(e) => setPriority(e.target.value)} className={fieldClass}>
                  <option>LOW</option>
                  <option>NORMAL</option>
                  <option>HIGH</option>
                  <option>URGENT</option>
                </select>
              </div>
            </div>

            {showSteps && selectedWorkflow && (
              <div className="max-h-36 space-y-1 overflow-y-auto rounded-md border border-border bg-card p-2">
                {workflowSteps(selectedWorkflow).map((step) => {
                  const active =
                    execution?.currentStep === step.id ||
                    execution?.currentStep === step.name ||
                    execution?.currentStep ===
                      String(step.configuration?.sequence ?? step.configuration?.id ?? step.sequence)
                  return (
                    <div
                      key={step.id}
                      className={`flex items-center gap-2 rounded px-2 py-1 text-xs ${
                        active ? 'bg-primary/10 font-semibold text-primary' : 'text-muted-foreground'
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${active ? 'bg-primary' : 'bg-border'}`} />
                      <span className="truncate">
                        {step.sequence}. {step.name}
                      </span>
                      <span className="ml-auto shrink-0 text-[10px] uppercase opacity-75">{step.type}</span>
                    </div>
                  )
                })}
              </div>
            )}

            {/* Dynamic Workflow Inputs */}
            <div className="rounded-md border border-border bg-card p-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-foreground">Thông tin cần chọn</p>
                {mapContext && (needsEndpointChoices || needsShelfChoices) && (
                  <span className="max-w-32 truncate rounded-full bg-secondary px-2 py-0.5 text-[10px] text-muted-foreground">
                    {mapContext.name}
                  </span>
                )}
              </div>

              {inputDataLoading || mapContextLoading || facilityDataLoading ? (
                <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> Đang tải danh sách lựa chọn…
                </p>
              ) : (
                <div className="mt-2 max-h-56 space-y-2.5 overflow-y-auto pr-1">
                  {endpointInputs.map((name) => {
                    const choices = name.toLowerCase().includes('charg')
                      ? selectableChargerEndpoints
                      : selectableRegularEndpoints
                    const isMultiple = isMultipleEndpointInput(name)
                    const selected = selectedEndpointValues[name]
                    return (
                      <div key={name}>
                        <p className="mb-1 text-[11px] font-medium text-foreground">
                          {inputLabel(name)}
                          {isMultiple ? ' · chọn một hoặc nhiều' : ''}
                        </p>
                        {isMultiple ? (
                          <div className="max-h-28 divide-y divide-border overflow-y-auto rounded border border-border bg-card">
                            {choices.map((ep) => {
                              const selectedIds = Array.isArray(selected) ? selected : []
                              return (
                                <label
                                  key={ep.id}
                                  className="flex cursor-pointer items-center gap-2 px-2.5 py-1.5 text-xs hover:bg-muted"
                                >
                                  <input
                                    type="checkbox"
                                    checked={selectedIds.includes(ep.id)}
                                    onChange={() =>
                                      setSelectedEndpointValues((cur) => ({
                                        ...cur,
                                        [name]: selectedIds.includes(ep.id)
                                          ? selectedIds.filter((id) => id !== ep.id)
                                          : [...selectedIds, ep.id],
                                      }))
                                    }
                                    className="h-3.5 w-3.5 accent-primary"
                                  />
                                  <span className="min-w-0 flex-1 truncate">{endpointLabel(ep)}</span>
                                  <span className="text-[10px] text-muted-foreground">
                                    {ep.endpointType === 'PARK' ? 'Điểm đỗ' : 'Điều hướng'}
                                  </span>
                                </label>
                              )
                            })}
                            {!choices.length && (
                              <p className="px-2.5 py-2 text-xs text-muted-foreground">
                                Không có điểm phù hợp trên bản đồ.
                              </p>
                            )}
                          </div>
                        ) : (
                          <select
                            value={typeof selected === 'string' ? selected : ''}
                            onChange={(e) =>
                              setSelectedEndpointValues((cur) => ({ ...cur, [name]: e.target.value }))
                            }
                            className={fieldClass}
                          >
                            <option value="">Chọn {inputLabel(name).toLocaleLowerCase('vi-VN')}</option>
                            {choices.map((ep) => (
                              <option key={ep.id} value={ep.id}>
                                {endpointLabel(ep)} ·{' '}
                                {ep.endpointType === 'CHARGER'
                                  ? 'Trạm sạc'
                                  : ep.endpointType === 'PARK'
                                    ? 'Điểm đỗ'
                                    : 'Điều hướng'}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    )
                  })}

                  {shelfInputs.map((name) => {
                    const isMultiple = isMultipleShelfInput(name)
                    const selected = selectedShelfValues[name]
                    const selectedIds = Array.isArray(selected) ? selected : []
                    const selectedCount = Array.isArray(selected) ? selected.length : selected ? 1 : 0
                    return (
                      <div key={name}>
                        <p className="mb-1 text-[11px] font-medium text-foreground">
                          {inputLabel(name)}
                          {isMultiple ? ' · chọn một hoặc nhiều kệ' : ''}
                        </p>
                        {isMultiple ? (
                          <div className="max-h-28 divide-y divide-border overflow-y-auto rounded border border-border bg-card">
                            {selectableShelves.map(({ shelf, aisle }) => (
                              <label
                                key={shelf.id}
                                className="flex cursor-pointer items-center gap-2 px-2.5 py-1.5 text-xs hover:bg-muted"
                              >
                                <input
                                  type="checkbox"
                                  checked={selectedIds.includes(shelf.id)}
                                  onChange={() =>
                                    setSelectedShelfValues((cur) => ({
                                      ...cur,
                                      [name]: selectedIds.includes(shelf.id)
                                        ? selectedIds.filter((id) => id !== shelf.id)
                                        : [...selectedIds, shelf.id],
                                    }))
                                  }
                                  className="h-3.5 w-3.5 accent-primary"
                                />
                                <span className="min-w-0 flex-1 truncate">{shelf.name}</span>
                                <span className="max-w-20 truncate text-[10px] text-muted-foreground">
                                  {aisle.name}
                                </span>
                              </label>
                            ))}
                            {!selectableShelves.length && (
                              <p className="px-2.5 py-2 text-xs text-muted-foreground">
                                Không có kệ đủ điều kiện trên bản đồ này.
                              </p>
                            )}
                          </div>
                        ) : (
                          <select
                            value={typeof selected === 'string' ? selected : ''}
                            onChange={(e) =>
                              setSelectedShelfValues((cur) => ({ ...cur, [name]: e.target.value }))
                            }
                            className={fieldClass}
                          >
                            <option value="">Chọn {inputLabel(name).toLocaleLowerCase('vi-VN')}</option>
                            {selectableShelves.map(({ shelf, aisle }) => (
                              <option key={shelf.id} value={shelf.id}>
                                {shelf.name} · {aisle.name}
                              </option>
                            ))}
                          </select>
                        )}
                        {isMultiple && (
                          <p className="mt-1 text-[10px] text-muted-foreground">Đã chọn {selectedCount} kệ</p>
                        )}
                      </div>
                    )
                  })}

                  {needsBookChoices && (
                    <div className="space-y-2">
                      <label className="block text-[11px] font-medium text-foreground">
                        Sách cần dùng trong quy trình
                        <select
                          value={selectedBookId}
                          onChange={(e) => {
                            setSelectedBookId(e.target.value)
                            setSelectedBookItemId('')
                          }}
                          className={`${fieldClass} mt-1`}
                        >
                          <option value="">Chọn sách</option>
                          {availableBooks.map((book) => (
                            <option key={book.id} value={book.id}>
                              {book.title} · {book.author}
                            </option>
                          ))}
                        </select>
                      </label>
                      {needsBookItemChoice && (
                        <label className="block text-[11px] font-medium text-foreground">
                          Bản sách
                          <select
                            value={selectedBookItemId}
                            onChange={(e) => setSelectedBookItemId(e.target.value)}
                            disabled={!selectedBookId || bookItemsLoading}
                            className={`${fieldClass} mt-1 disabled:opacity-50`}
                          >
                            <option value="">{bookItemsLoading ? 'Đang tải bản sách…' : 'Chọn bản sách'}</option>
                            {availableBookItems.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.barcode} · {item.status}
                              </option>
                            ))}
                          </select>
                          {selectedBookId && !bookItemsLoading && !availableBookItems.length && (
                            <span className="mt-1 block font-normal text-amber-700">
                              Sách này chưa có bản sách để chọn.
                            </span>
                          )}
                        </label>
                      )}
                    </div>
                  )}

                  {facilityInputs.map((name) => (
                    <label key={name} className="block text-[11px] font-medium text-foreground">
                      {inputLabel(name)}
                      <select
                        value={selectedFacilityId}
                        onChange={(e) => setSelectedFacilityId(e.target.value)}
                        className={`${fieldClass} mt-1`}
                      >
                        <option value="">Chọn địa điểm</option>
                        {availableFacilities.map((facility) => (
                          <option key={facility.facilityId} value={facility.facilityId}>
                            {facility.name} · {facility.type}
                          </option>
                        ))}
                      </select>
                      {!availableFacilities.length && (
                        <span className="mt-1 block font-normal text-muted-foreground">
                          Không có địa điểm trên bản đồ đang hoạt động.
                        </span>
                      )}
                    </label>
                  ))}

                  {needsScopeSelection && (
                    <label className="block text-[11px] font-medium text-foreground">
                      Phạm vi
                      <select
                        value={scopeType}
                        onChange={(e) => setScopeType(e.target.value)}
                        className={`${fieldClass} mt-1`}
                      >
                        <option value="ENDPOINTS">Các điểm điều hướng</option>
                        <option value="SHELVES">Các kệ sách</option>
                        <option value="ALL">Toàn bộ bản đồ</option>
                      </select>
                    </label>
                  )}

                  {!needsEndpointChoices &&
                    !needsShelfChoices &&
                    !needsBookChoices &&
                    !needsFacilityChoices &&
                    !unsupportedInputs.length && (
                      <p className="text-xs text-muted-foreground">
                        Workflow tự lấy dữ liệu cần thiết từ robot và các bước đã cấu hình.
                      </p>
                    )}

                  {unsupportedInputs.length > 0 && (
                    <p className="rounded border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs text-amber-900">
                      Workflow yêu cầu dữ liệu chưa hỗ trợ chọn nhanh: {unsupportedInputs.map(inputLabel).join(', ')}.
                    </p>
                  )}

                  {mapContextError && (
                    <p className="rounded border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs text-rose-800">
                      {mapContextError}
                    </p>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handleDispatch()}
              disabled={!canDispatch || Boolean(busy) || (Boolean(jobId) && !terminalJob)}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {busy === 'dispatch' ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              Điều phối
            </button>

            {!canDispatch && (
              <p className="text-[11px] text-amber-700">
                Robot cần trực tuyến, đã định vị và sẵn sàng Nav2
                {isReal ? ', đồng thời đã cấp quyền điều khiển' : ''}.
              </p>
            )}
          </section>

          {/* Job Execution Tracker */}
          <section className="flex flex-col gap-2 rounded-md border border-border bg-secondary p-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">Thực thi nhiệm vụ</h2>
              {execution && <StatusPill status={execution.status} />}
            </div>

            {execution ? (
              <div className="space-y-2 text-xs">
                <div className="grid grid-cols-2 gap-1.5 rounded-md border border-border bg-card p-2.5">
                  <span className="text-muted-foreground">Mã nhiệm vụ</span>
                  <span className="truncate font-mono text-foreground">{execution.jobId}</span>
                  <span className="text-muted-foreground">Bước hiện tại</span>
                  <span className="truncate font-medium text-foreground">
                    {execution.currentStepName ?? execution.currentStep ?? 'Đang chờ robot'}
                  </span>
                  <span className="text-muted-foreground">Loại bước</span>
                  <span className="text-foreground">
                    {workflowStepTypeLabels[execution.currentStepType ?? ''] ?? execution.currentStepType ?? '—'}
                  </span>
                  <span className="text-muted-foreground">Cập nhật</span>
                  <span className="text-foreground">{formatProjectTime(execution.updatedAt)}</span>
                </div>

                {execution.error && (
                  <p className="rounded border border-rose-200 bg-rose-50 p-2 text-xs text-rose-700">
                    {execution.error}
                  </p>
                )}

                {execution.expectedEventType && (
                  <div className="rounded-md border border-amber-200 bg-amber-50 p-2.5">
                    <p className="text-xs font-semibold text-amber-900">
                      {execution.expectedEventType === 'CHARGER_CONNECTED'
                        ? 'Robot đã vào trạm. Xác nhận dây sạc đã được kết nối.'
                        : `Đang chờ ${execution.expectedEventType}`}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {(execution.allowedValues ?? []).map((value) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => void sendEvent({ value })}
                          disabled={Boolean(busy)}
                          className="rounded bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                        >
                          {execution.expectedEventType === 'CHARGER_CONNECTED' && value === 'CONFIRMED'
                            ? 'Đã cắm sạc'
                            : value}
                        </button>
                      ))}
                    </div>
                    {execution.expectedEventType !== 'CHARGER_CONNECTED' && (
                      <>
                        <textarea
                          value={eventText}
                          onChange={(e) => setEventText(e.target.value)}
                          rows={2}
                          className={`${fieldClass} mt-2 font-mono`}
                        />
                        <button
                          type="button"
                          onClick={() => void sendEvent()}
                          disabled={Boolean(busy)}
                          className="mt-1.5 rounded border border-primary px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary/10 disabled:opacity-50"
                        >
                          Gửi sự kiện
                        </button>
                      </>
                    )}
                  </div>
                )}

                {!terminalJob && (
                  <button
                    type="button"
                    onClick={() => void handleCancelJob()}
                    disabled={Boolean(busy) || cancellationPending}
                    className="flex w-full items-center justify-center gap-1.5 rounded border border-rose-300 bg-card py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                  >
                    <CircleStop className="h-3.5 w-3.5" />
                    {cancellationPending ? 'Đang chờ robot xác nhận hủy' : 'Hủy nhiệm vụ'}
                  </button>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Điều phối quy trình để theo dõi trạng thái thực thi trực tiếp.
              </p>
            )}
          </section>

          {/* Collapsible Manual Controls */}
          <section className="rounded-md border border-border bg-secondary">
            <button
              type="button"
              onClick={() => setShowManualControls((v) => !v)}
              className="flex w-full items-center justify-between px-3 py-2 text-xs font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              <span>Điều khiển thủ công</span>
              {showManualControls ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {showManualControls && (
              <div className="grid grid-cols-3 gap-1.5 border-t border-border p-3 text-xs text-foreground">
                <DriveBtn onClick={() => handleDrive(0, 0, 0.45)} title="Xoay trái" disabled={!online || !armedOk}>
                  <RotateCcw className="h-4 w-4" />
                </DriveBtn>
                <DriveBtn onClick={() => handleDrive(0.18, 0, 0)} title="Tiến" disabled={!online || !armedOk}>
                  <ArrowUp className="h-4 w-4" />
                </DriveBtn>
                <DriveBtn onClick={() => handleDrive(0, 0, -0.45)} title="Xoay phải" disabled={!online || !armedOk}>
                  <RotateCw className="h-4 w-4" />
                </DriveBtn>
                <DriveBtn onClick={() => handleDrive(0, 0.16, 0)} title="Ngang trái" disabled={!online || !armedOk}>
                  <ArrowLeft className="h-4 w-4" />
                </DriveBtn>
                <button
                  type="button"
                  onClick={() => void stopManual(runtimeId)}
                  disabled={!online}
                  title="Dừng"
                  className="flex items-center justify-center rounded bg-destructive p-2 text-destructive-foreground hover:opacity-90 disabled:opacity-45"
                >
                  <Square className="h-4 w-4" />
                </button>
                <DriveBtn onClick={() => handleDrive(0, -0.16, 0)} title="Ngang phải" disabled={!online || !armedOk}>
                  <ArrowRight className="h-4 w-4" />
                </DriveBtn>
                <div />
                <DriveBtn onClick={() => handleDrive(-0.18, 0, 0)} title="Lùi" disabled={!online || !armedOk}>
                  <ArrowDown className="h-4 w-4" />
                </DriveBtn>
                <div />
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Toast notification */}
      {(notice || error || telemetry?.error) && (
        <div
          role={error || telemetry?.error ? 'alert' : 'status'}
          className={`fixed bottom-5 right-5 z-50 flex max-w-md items-start gap-2 rounded-lg border p-3 text-sm shadow-xl ${
            error || telemetry?.error
              ? 'border-rose-300 bg-rose-950 text-rose-100'
              : 'border-cyan-400 bg-[#173b46] text-cyan-50'
          }`}
        >
          {error || telemetry?.error ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{error || telemetry?.error || notice}</span>
          <button
            type="button"
            onClick={() => {
              setError('')
              setNotice('')
            }}
            aria-label="Đóng thông báo"
            className="ml-2"
          >
            ×
          </button>
        </div>
      )}
    </div>
  )
}

function DriveBtn({
  onClick,
  title,
  disabled,
  children,
}: {
  onClick: () => void
  title: string
  disabled: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className="flex items-center justify-center rounded border border-border bg-card p-2 hover:bg-muted disabled:opacity-45"
    >
      {children}
    </button>
  )
}

function StatusPill({ status }: { status: string }) {
  const terminal = isTerminalJobStatus(status)
  const failed = ['FAILED', 'CANCELLED'].includes(status.toUpperCase())
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        failed
          ? 'bg-rose-100 text-rose-700'
          : terminal
            ? 'bg-emerald-100 text-emerald-700'
            : 'bg-blue-100 text-blue-700'
      }`}
    >
      {jobStatusLabels[status.toUpperCase()] || status}
    </span>
  )
}
