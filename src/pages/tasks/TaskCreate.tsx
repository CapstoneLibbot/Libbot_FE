import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardCheck,
  GitBranch,
  MapPin,
  Play,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router'
import { apiErrorMessage } from '@/features/operations/api'
import { extractStudioNodes } from '@/features/workflows/workflowGraphModel'
import { WorkflowStateGraph } from '@/features/workflows/WorkflowStateGraph'
import { shelfApi, type EndpointRecord, type InventoryShelfRecord } from '@/lib/shelfApi'
import { apiPost, type BackendJob } from '@/lib/jobApi'
import { bookApi } from '@/features/books/api/bookApi'
import type { BookItemRecord, BookRecord } from '@/features/books/types/book'
import {
  getWorkflowFromApi,
  getWorkflowsPageFromApi,
  type WorkflowListItem,
  type WorkflowRecord,
} from '@/lib/workflowApi'
import { getWorkflowTypeLabel, WorkflowStatus } from '@/types/workflow'

type WorkflowTargetType = 'BOOKSHELF_INVENTORY' | 'LIBRARY_PATROL' | 'SEARCH_AND_GUIDE_TO_BOOK' | 'SEARCH_AND_GUIDE_TO_FACILITY' | null
type ShelfOption = InventoryShelfRecord & {
  startEndpoint: EndpointRecord | null
  endEndpoint: EndpointRecord | null
  floorId: string | null
  mapId: string | null
}

const inputClassName =
  'h-10 w-full rounded-md border border-[#d7d9e2] bg-white px-3 text-sm text-[#17181c] outline-none transition placeholder:text-[#89909d] focus:border-primary focus:ring-2 focus:ring-primary/15'
const selectClassName =
  'h-10 w-full rounded-md border border-[#d7d9e2] bg-white px-3 text-sm text-[#17181c] outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15'
const SCOPE_MAP_ID = '520FF4F7-A297-475A-86AD-06D2FA57B711'
const SCOPE_FLOOR_ID = 'AD5FF492-212E-45A3-9873-E03354DFFD8A'
const DEFAULT_ROBOT_ID = '8D3CE411-B0C6-474C-ABE4-8E312E008F07'

function isSameId(left: string | null | undefined, right: string): boolean {
  return left?.toLowerCase() === right.toLowerCase()
}

function isWorkflowActive(workflow: WorkflowListItem): boolean {
  return workflow.status === WorkflowStatus.Active
}

function getTargetType(
  workflow: WorkflowRecord | null,
  workflowSummary: WorkflowListItem | null,
): WorkflowTargetType {
  // Detail is the source of truth. The list fallback keeps the target picker
  // available with APIs that omit `code` from the detail DTO.
  const code = (workflow?.code ?? workflowSummary?.code ?? workflow?.type ?? '').toUpperCase()
  return ['BOOKSHELF_INVENTORY', 'LIBRARY_PATROL', 'SEARCH_AND_GUIDE_TO_BOOK', 'SEARCH_AND_GUIDE_TO_FACILITY'].includes(code)
    ? code as WorkflowTargetType : null
}

function TaskCreate() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const requestedWorkflowId = searchParams.get('workflowId')
  const [workflows, setWorkflows] = useState<WorkflowListItem[]>([])
  const [selectedWorkflowDetail, setSelectedWorkflowDetail] = useState<WorkflowRecord | null>(null)
  const [workflowId, setWorkflowId] = useState('')
  const [loadingWorkflows, setLoadingWorkflows] = useState(true)
  const [loadingWorkflowDetail, setLoadingWorkflowDetail] = useState(false)
  const [loadingTargets, setLoadingTargets] = useState(false)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const [previewMessage, setPreviewMessage] = useState('')
  const [priority, setPriority] = useState<'Normal' | 'High'>('Normal')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [shelves, setShelves] = useState<ShelfOption[]>([])
  const [endpoints, setEndpoints] = useState<EndpointRecord[]>([])
  const [selectedShelfIds, setSelectedShelfIds] = useState<string[]>([])
  const [selectedEndpointIds, setSelectedEndpointIds] = useState<string[]>([])
  const [books, setBooks] = useState<BookRecord[]>([])
  const [selectedBookId, setSelectedBookId] = useState('')
  const [selectedBookItemId, setSelectedBookItemId] = useState('')
  const [bookItems, setBookItems] = useState<BookItemRecord[]>([])
  const [shelfLevelLabels, setShelfLevelLabels] = useState<Map<string, string>>(new Map())
  const [shelfLevelTargets, setShelfLevelTargets] = useState<Map<string, EndpointRecord>>(new Map())
  const [selectedNodeKey, setSelectedNodeKey] = useState<string | null>(null)

  const loadWorkflows = async () => {
    setLoadingWorkflows(true)
    setError('')
    try {
      const firstPage = await getWorkflowsPageFromApi({ page: 1, pageSize: 100 })
      const otherPages = await Promise.all(
        Array.from({ length: Math.max(0, firstPage.totalPages - 1) }, (_, index) =>
          getWorkflowsPageFromApi({ page: index + 2, pageSize: 100 }),
        ),
      )
      const activeWorkflows = [firstPage, ...otherPages]
        .flatMap((page) => page.items)
        .filter(isWorkflowActive)
      setWorkflows(activeWorkflows)
      setWorkflowId((current) => {
        if (current && activeWorkflows.some((workflow) => workflow.id === current)) return current
        const preferred = activeWorkflows.find((workflow) => workflow.id === requestedWorkflowId)
          ?? activeWorkflows.find((workflow) => workflow.type.toUpperCase() === 'GENERAL')
          ?? activeWorkflows[0]
        setName(preferred?.name ?? '')
        setDescription(preferred?.description ?? '')
        return preferred?.id ?? ''
      })
    } catch (cause) {
      setError(apiErrorMessage(cause, 'Không thể tải danh sách quy trình.'))
    } finally {
      setLoadingWorkflows(false)
    }
  }

  useEffect(() => {
    void loadWorkflows()
  }, [requestedWorkflowId])

  useEffect(() => {
    if (!previewMessage) return undefined
    const timeoutId = window.setTimeout(() => setPreviewMessage(''), 4500)
    return () => window.clearTimeout(timeoutId)
  }, [previewMessage])

  const selectedWorkflow = selectedWorkflowDetail
  const selectedWorkflowSummary = workflows.find((workflow) => workflow.id === workflowId) ?? null
  const targetType = getTargetType(selectedWorkflow, selectedWorkflowSummary)
  const workflowTypeLabel = selectedWorkflow
    ? getWorkflowTypeLabel(selectedWorkflow.type, selectedWorkflow.code)
    : ''

  const studio = useMemo(
    () => selectedWorkflow
      ? extractStudioNodes(selectedWorkflow)
      : { nodes: [], edges: [] },
    [selectedWorkflow],
  )
  const selectedNode = studio.nodes.find((node) => node.key === selectedNodeKey)
    ?? studio.nodes[0]
    ?? null

  useEffect(() => {
    let active = true
    setSelectedWorkflowDetail(null)
    if (!workflowId) {
      setLoadingWorkflowDetail(false)
      return () => { active = false }
    }

    setLoadingWorkflowDetail(true)
    void getWorkflowFromApi(workflowId)
      .then((workflow) => {
        if (active) setSelectedWorkflowDetail(workflow)
      })
      .catch((cause: unknown) => {
        if (active) setError(apiErrorMessage(cause, 'Không thể tải chi tiết quy trình.'))
      })
      .finally(() => {
        if (active) setLoadingWorkflowDetail(false)
      })
    return () => { active = false }
  }, [workflowId])

  useEffect(() => {
    let active = true
    setError('')
    setShelves([])
    setEndpoints([])
    setSelectedShelfIds([])
    setSelectedEndpointIds([])
    setBooks([])
    setBookItems([])
    setSelectedBookId('')
    setSelectedBookItemId('')
    setShelfLevelLabels(new Map())
    setShelfLevelTargets(new Map())

    if (!targetType) {
      setLoadingTargets(false)
      return () => { active = false }
    }

    setLoadingTargets(true)
    const loadTargets = async () => {
      try {
        if (targetType === 'BOOKSHELF_INVENTORY') {
          const [allShelves, allEndpoints, allAisles] = await Promise.all([
            shelfApi.listInventoryShelves(),
            shelfApi.listEndpoints(),
            shelfApi.listInventoryAisles(),
          ])
          if (!active) return
          const endpointsById = new Map(allEndpoints.map((endpoint) => [endpoint.id, endpoint]))
          const missingEndpointIds = [...new Set(allShelves.flatMap((shelf) => [
            shelf.startEndpointId,
            shelf.endEndpointId,
          ]))].filter((id) => !endpointsById.has(id))
          const resolvedEndpoints = await Promise.all(missingEndpointIds.map(async (id) => {
            try {
              return await shelfApi.getInventoryEndpoint(id)
            } catch {
              return null
            }
          }))
          resolvedEndpoints.forEach((endpoint) => {
            if (endpoint) endpointsById.set(endpoint.id, endpoint)
          })
          if (!active) return
          const aisleById = new Map(allAisles.map((aisle) => [aisle.id, aisle]))
          const availableShelves = allShelves.map((shelf) => {
            const startEndpoint = endpointsById.get(shelf.startEndpointId) ?? null
            const endEndpoint = endpointsById.get(shelf.endEndpointId) ?? null
            return {
              ...shelf,
              startEndpoint,
              endEndpoint,
              floorId: aisleById.get(shelf.aisleId)?.floorId ?? null,
              mapId: startEndpoint?.mapId ?? endEndpoint?.mapId ?? null,
            }
          }).filter((shelf) => (
            isSameId(shelf.floorId, SCOPE_FLOOR_ID)
            && isSameId(shelf.startEndpoint?.mapId, SCOPE_MAP_ID)
            && isSameId(shelf.endEndpoint?.mapId, SCOPE_MAP_ID)
          ))
          setShelves(availableShelves)
        } else if (targetType === 'LIBRARY_PATROL') {
          const allEndpoints = await shelfApi.listEndpoints()
          if (!active) return
          setEndpoints(allEndpoints.filter((endpoint) => isSameId(endpoint.mapId, SCOPE_MAP_ID)))
        } else if (targetType === 'SEARCH_AND_GUIDE_TO_BOOK') {
          const [bookPage, allLevels, allShelves, allEndpoints] = await Promise.all([
            bookApi.getBooks({ page: 1, pageSize: 100 }),
            shelfApi.listInventoryShelfLevels(),
            shelfApi.listInventoryShelves(),
            shelfApi.listEndpoints(),
          ])
          const otherBookPages = await Promise.all(Array.from(
            { length: Math.max(0, bookPage.totalPages - 1) },
            (_, index) => bookApi.getBooks({ page: index + 2, pageSize: 100 }),
          ))
          if (!active) return
          const shelfNameById = new Map(allShelves.map((shelf) => [shelf.id, shelf.name]))
          setShelfLevelLabels(new Map(allLevels.map((level) => [
            level.id,
            `${shelfNameById.get(level.shelfId) ?? 'Kệ chưa xác định'} · tầng ${level.levelNumber}`,
          ])))
          const shelfById = new Map(allShelves.map((shelf) => [shelf.id, shelf]))
          const endpointById = new Map(allEndpoints.map((endpoint) => [endpoint.id, endpoint]))
          setShelfLevelTargets(new Map(allLevels.flatMap((level) => {
            const shelf = shelfById.get(level.shelfId)
            const endpoint = shelf ? endpointById.get(shelf.endEndpointId) ?? endpointById.get(shelf.startEndpointId) : null
            return endpoint ? [[level.id, endpoint] as const] : []
          })))
          setBooks([bookPage, ...otherBookPages].flatMap((page) => page.items))
        } else if (targetType === 'SEARCH_AND_GUIDE_TO_FACILITY') {
          const allEndpoints = await shelfApi.listEndpoints()
          if (!active) return
          setEndpoints(allEndpoints)
        }
      } catch (cause) {
        if (active) setError(apiErrorMessage(cause, 'Không thể tải danh sách kệ hoặc endpoint.'))
      } finally {
        if (active) setLoadingTargets(false)
      }
    }
    void loadTargets()
    return () => { active = false }
  }, [targetType, workflowId])

  useEffect(() => {
    let active = true
    setBookItems([])
    setSelectedBookItemId('')
    if (targetType !== 'SEARCH_AND_GUIDE_TO_BOOK' || !selectedBookId) return () => { active = false }
    void bookApi.getBookById(selectedBookId, 'items')
      .then((book) => { if (active) setBookItems(book.items ?? []) })
      .catch((cause: unknown) => { if (active) setError(apiErrorMessage(cause, 'Không thể tải bản sách.')) })
    return () => { active = false }
  }, [targetType, selectedBookId])

  const handleSelectWorkflow = (nextId: string) => {
    const workflow = workflows.find((item) => item.id === nextId)
    setWorkflowId(nextId)
    setSelectedWorkflowDetail(null)
    setName(workflow?.name ?? '')
    setDescription(workflow?.description ?? '')
    setSelectedNodeKey(null)
    setPreviewMessage('')
  }

  const toggleId = (id: string, selected: string[], setSelected: (next: string[]) => void) => {
    setSelected(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id])
  }

  const handleCreateJob = async () => {
    if (!selectedWorkflow || !workflowId) {
      setError('Hãy chọn quy trình trước khi tạo nhiệm vụ.')
      return
    }
    if (targetType === 'BOOKSHELF_INVENTORY' && selectedShelfIds.length === 0) {
      setError('Hãy chọn ít nhất một kệ cần kiểm kê.')
      return
    }
    if (targetType === 'LIBRARY_PATROL' && selectedEndpointIds.length === 0) {
      setError('Hãy chọn ít nhất một endpoint tuần tra.')
      return
    }
    if (targetType === 'SEARCH_AND_GUIDE_TO_BOOK' && (!selectedBookId || !selectedBookItemId)) {
      setError('Hãy chọn sách và một bản sách để hướng dẫn.')
      return
    }
    if (targetType === 'SEARCH_AND_GUIDE_TO_FACILITY' && selectedEndpointIds.length !== 1) {
      setError('Hãy chọn đúng một endpoint để hướng dẫn.')
      return
    }

    let scopeContext: Record<string, unknown> = {}
    let mapId: string | undefined
    if (targetType === 'BOOKSHELF_INVENTORY') {
      const selectedShelves = shelves.filter((shelf) => selectedShelfIds.includes(shelf.id))
      const floorIds = [...new Set(selectedShelves.map((shelf) => shelf.floorId).filter((id): id is string => Boolean(id)))]
      const mapIds = [...new Set(selectedShelves.map((shelf) => shelf.mapId).filter((id): id is string => Boolean(id)))]
      if (floorIds.length !== 1 || mapIds.length !== 1) {
        setError('Các kệ được chọn phải cùng một tầng và một bản đồ để tạo nhiệm vụ kiểm kê.')
        return
      }
      mapId = SCOPE_MAP_ID
      scopeContext = {
        scope_type: 'SHELVES',
        floor_id: floorIds[0],
        target_shelves: selectedShelfIds,
      }
    } else if (targetType === 'LIBRARY_PATROL') {
      const selectedEndpoints = endpoints.filter((endpoint) => selectedEndpointIds.includes(endpoint.id))
      const mapIds = [...new Set(selectedEndpoints.map((endpoint) => endpoint.mapId).filter((id): id is string => Boolean(id)))]
      if (mapIds.length !== 1) {
        setError('Các endpoint được chọn phải cùng một bản đồ để tạo nhiệm vụ tuần tra.')
        return
      }
      mapId = SCOPE_MAP_ID
      scopeContext = {
        scope_type: 'ENDPOINTS',
        floor_id: SCOPE_FLOOR_ID,
        target_endpoints: selectedEndpointIds,
      }
    } else if (targetType === 'SEARCH_AND_GUIDE_TO_BOOK') {
      const item = bookItems.find((candidate) => candidate.id === selectedBookItemId)
      const shelfLevelId = item?.currentShelfLevelId ?? item?.expectedShelfLevelId
      const endpoint = shelfLevelId ? shelfLevelTargets.get(shelfLevelId) : null
      if (!item || !endpoint) {
        setError('Không xác định được endpoint của kệ chứa bản sách đã chọn.')
        return
      }
      mapId = endpoint.mapId
      scopeContext = {
        scope_type: 'BOOK',
        book_id: selectedBookId,
        book_item_id: selectedBookItemId,
        shelf_level_id: shelfLevelId,
        target: { x: endpoint.positionX, y: endpoint.positionY, theta: endpoint.theta },
      }
    } else if (targetType === 'SEARCH_AND_GUIDE_TO_FACILITY') {
      const endpoint = endpoints.find((candidate) => candidate.id === selectedEndpointIds[0])
      if (!endpoint) {
        setError('Endpoint được chọn không còn tồn tại.')
        return
      }
      mapId = endpoint.mapId
      scopeContext = {
        scope_type: 'ENDPOINT',
        endpoint_id: endpoint.id,
        target: { x: endpoint.positionX, y: endpoint.positionY, theta: endpoint.theta },
      }
    }

    setCreating(true)
    setError('')
    setPreviewMessage('')
    let createdJobId = ''
    try {
      const job = await apiPost<BackendJob>('/api/jobs', {
        workflowId,
        priority: priority.toUpperCase(),
        name: name.trim() || selectedWorkflow.name,
        description: description.trim() || null,
        robotId: DEFAULT_ROBOT_ID,
        ...(mapId ? { mapId } : {}),
        scopeContext,
      })
      createdJobId = job.id
      await apiPost<unknown>(`/api/jobs/${encodeURIComponent(job.id)}/start`)
      navigate(`/tasks/${encodeURIComponent(job.id)}`)
    } catch (cause) {
      const message = apiErrorMessage(cause, 'Không thể tạo nhiệm vụ.')
      setError(createdJobId
        ? `Nhiệm vụ đã được tạo (${createdJobId}) nhưng không thể khởi chạy: ${message}`
        : message)
    } finally {
      setCreating(false)
    }
  }

  const renderTargetPicker = () => {
    if (!targetType) return null

    if (targetType === 'SEARCH_AND_GUIDE_TO_BOOK') {
      return (
        <section className="flex h-full min-h-0 flex-col rounded-lg border border-[#d9dce5] bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-[#252933]"><ClipboardCheck className="h-4 w-4 text-primary" />Chọn sách cần tìm</h2>
            <span className="text-xs text-[#687386]">{books.length} đầu sách</span>
          </div>
          <p className="mt-1 text-xs text-[#687386]">Chọn đầu sách để xem và chọn bản sách cùng vị trí kệ/tầng.</p>
          {loadingTargets ? <p className="mt-4 text-sm text-[#687386]">Đang tải danh sách sách...</p> : (
            <div className="mt-3 min-h-0 flex-1 divide-y divide-[#e9ebef] overflow-y-auto border border-[#e2e5eb]">
              {books.map((book) => {
                const expanded = selectedBookId === book.id
                return <div key={book.id}>
                  <button type="button" onClick={() => setSelectedBookId(expanded ? '' : book.id)} className={`flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-[#f8f9fb] ${expanded ? 'bg-blue-50' : ''}`}>
                    <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-[#252933]">{book.title}</span><span className="block truncate text-xs text-[#687386]">{book.author} · {book.isbn}</span></span>
                    {expanded && <Check className="h-4 w-4 shrink-0 text-primary" />}
                  </button>
                  {expanded && <div className="border-t border-[#dbeafe] bg-[#f8fbff] px-3 py-2.5">
                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-[#64748b]">Bản sách</p>
                    {bookItems.length ? <div className="space-y-1.5">{bookItems.map((item) => {
                      const levelId = item.currentShelfLevelId ?? item.expectedShelfLevelId
                      const location = levelId ? shelfLevelLabels.get(levelId) : null
                      return <label key={item.id} className="flex cursor-pointer items-center gap-2 rounded border border-[#d9e2f0] bg-white px-2.5 py-2 text-xs hover:border-primary">
                        <input type="radio" name="book-item" checked={selectedBookItemId === item.id} onChange={() => setSelectedBookItemId(item.id)} className="h-3.5 w-3.5 accent-primary" />
                        <span className="min-w-0 flex-1"><span className="block font-semibold text-[#252933]">{item.barcode}</span><span className="block truncate text-[#687386]">{location ?? 'Chưa gán kệ/tầng'}</span></span>
                      </label>
                    })}</div> : <p className="text-xs text-[#687386]">Sách này chưa có bản sách.</p>}
                  </div>}
                </div>
              })}
              {!books.length && <p className="px-4 py-6 text-center text-sm text-[#687386]">Chưa có đầu sách nào.</p>}
            </div>
          )}
        </section>
      )
    }

    if (targetType === 'BOOKSHELF_INVENTORY') {
      return (
        <section className="flex h-full min-h-0 flex-col rounded-lg border border-[#d9dce5] bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-[#252933]">
              <ClipboardCheck className="h-4 w-4 text-primary" />
              Chọn kệ cần kiểm kê
            </h2>
            <span className="text-xs text-[#687386]">{selectedShelfIds.length} đã chọn</span>
          </div>
          <p className="mt-1 text-xs text-[#687386]">
            Chọn một hoặc nhiều kệ cần đưa vào nhiệm vụ kiểm kê.
          </p>
          {loadingTargets ? (
            <p className="mt-4 text-sm text-[#687386]">Đang tải danh sách kệ...</p>
          ) : shelves.length ? (
            <div className="mt-3 min-h-0 flex-1 divide-y divide-[#e9ebef] overflow-y-auto border border-[#e2e5eb]">
              {shelves.map((shelf) => {
                const start = shelf.startEndpoint
                const end = shelf.endEndpoint
                const selectable = shelf.status.toLowerCase() === 'active'
                  && !!start?.isActive
                  && !!end?.isActive
                return (
                  <label
                    key={shelf.id}
                    className={`flex gap-3 px-3 py-3 ${selectable ? 'cursor-pointer hover:bg-[#f8f9fb]' : 'cursor-not-allowed bg-[#fafbfc]'}`}
                  >
                    <input
                      type="checkbox"
                      checked={selectedShelfIds.includes(shelf.id)}
                      disabled={!selectable}
                      onChange={() => toggleId(shelf.id, selectedShelfIds, setSelectedShelfIds)}
                      className="mt-1 h-4 w-4 accent-primary disabled:opacity-40"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-[#252933]">{shelf.name}</span>
                        {start && end ? (
                          <span className="mt-1 block text-xs leading-relaxed text-[#687386]">
                            Endpoint: {start.name} → {end.name}
                          </span>
                        ) : (
                          <span className="mt-1 block text-xs text-rose-700">Thiếu endpoint đầu hoặc cuối của kệ.</span>
                        )}
                    </span>
                    {selectedShelfIds.includes(shelf.id) && <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />}
                  </label>
                )
              })}
            </div>
          ) : (
            <p className="mt-3 border border-dashed border-[#cfd3dd] px-4 py-6 text-center text-sm text-[#687386]">
              Không tìm thấy kệ nào.
            </p>
          )}
        </section>
      )
    }

    const isFacilityGuidance = targetType === 'SEARCH_AND_GUIDE_TO_FACILITY'
    const activeEndpoints = isFacilityGuidance ? endpoints : endpoints.filter((endpoint) => endpoint.isActive)
    return (
      <section className="flex h-full min-h-0 flex-col rounded-lg border border-[#d9dce5] bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-[#252933]">
            <MapPin className="h-4 w-4 text-primary" />
            Chọn địa điểm tuần tra
          </h2>
          <span className="text-xs text-[#687386]">{selectedEndpointIds.length} đã chọn</span>
        </div>
        <p className="mt-1 text-xs text-[#687386]">Chọn endpoint làm các điểm dừng trong lộ trình tuần tra.</p>
        {loadingTargets ? (
          <p className="mt-4 text-sm text-[#687386]">Đang tải danh sách endpoint...</p>
        ) : activeEndpoints.length ? (
          <div className="mt-3 min-h-0 flex-1 divide-y divide-[#e9ebef] overflow-y-auto border border-[#e2e5eb]">
            {activeEndpoints.map((endpoint) => (
              <label key={endpoint.id} className="flex cursor-pointer items-center gap-3 px-3 py-3 hover:bg-[#f8f9fb]">
                <input
                  type={isFacilityGuidance ? 'radio' : 'checkbox'}
                  checked={selectedEndpointIds.includes(endpoint.id)}
                  name={isFacilityGuidance ? 'facility-endpoint' : undefined}
                  onChange={() => isFacilityGuidance ? setSelectedEndpointIds([endpoint.id]) : toggleId(endpoint.id, selectedEndpointIds, setSelectedEndpointIds)}
                  className="h-4 w-4 accent-primary"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-[#252933]">{endpoint.name}</span>
                </span>
                {selectedEndpointIds.includes(endpoint.id) && <Check className="h-4 w-4 shrink-0 text-primary" />}
              </label>
            ))}
          </div>
        ) : (
          <p className="mt-3 border border-dashed border-[#cfd3dd] px-4 py-6 text-center text-sm text-[#687386]">
            Không tìm thấy endpoint đang hoạt động.
          </p>
        )}
      </section>
    )
  }

  return (
    <div className="h-full min-h-0 overflow-hidden bg-[#f4f5f8] p-3 md:p-4">
      <div className="mx-auto flex h-full min-h-0 w-full max-w-[1440px] flex-col gap-3">
        {error && (
          <div role="alert" className="flex shrink-0 items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex shrink-0 items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-[#d7d9e2] bg-white px-3 text-sm font-medium text-[#334155] transition hover:bg-[#f8fafc]"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại
          </button>
          <div className="flex items-center justify-end gap-3">
            {previewMessage && (
              <div
                role="status"
                className="flex max-w-sm items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-950 shadow-sm animate-in fade-in slide-in-from-right-2 duration-300"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <p>{previewMessage}</p>
              </div>
            )}
            <button
              type="button"
              onClick={() => void handleCreateJob()}
              disabled={!selectedWorkflow || creating || loadingWorkflowDetail}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play className="h-4 w-4" />
              {creating ? 'Đang tạo và khởi chạy...' : 'Tạo và khởi chạy nhiệm vụ'}
            </button>
          </div>
        </div>

        <div
          className="grid w-full min-h-0 flex-1 gap-3 overflow-x-auto overflow-y-hidden"
          style={{ gridTemplateColumns: 'minmax(280px, 0.8fr) minmax(0, 1.45fr) minmax(300px, 0.9fr)' }}
        >
          <div className="min-h-0 min-w-0 overflow-hidden pr-1">
            <section className="rounded-lg border border-[#d9dce5] bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[#596174]">1. Quy trình</h2>
                <button
                  type="button"
                  onClick={() => void loadWorkflows()}
                  disabled={loadingWorkflows}
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${loadingWorkflows ? 'animate-spin' : ''}`} />
                  Làm mới
                </button>
              </div>
              <select
                value={workflowId}
                onChange={(event) => handleSelectWorkflow(event.target.value)}
                disabled={loadingWorkflows || workflows.length === 0}
                className={`mt-3 ${selectClassName}`}
              >
                {workflows.length === 0 && (
                  <option value="">{loadingWorkflows ? 'Đang tải quy trình...' : 'Không có quy trình đang hoạt động'}</option>
                )}
                {workflows.map((workflow) => (
                  <option key={workflow.id} value={workflow.id}>
                    {workflow.name}
                  </option>
                ))}
              </select>
            <div className="mt-3 border-t border-[#e9ebef] pt-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#596174]">2. Mức độ ưu tiên</h2>
              <label className="mt-3 block text-xs font-semibold text-[#334155]">
                Ưu tiên thực hiện
                <select
                  value={priority}
                  onChange={(event) => setPriority(event.target.value as 'Normal' | 'High')}
                  className={`mt-1.5 ${selectClassName}`}
                >
                  <option value="Normal">Bình thường</option>
                  <option value="High">Ưu tiên thực hiện nhiệm vụ</option>
                </select>
              </label>
            </div>

            <div className="mt-3 border-t border-[#e9ebef] pt-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#596174]">3. Thông tin nhiệm vụ</h2>
              <div className="mt-3 space-y-3">
                <label className="block text-xs font-semibold text-[#334155]">
                  Tên nhiệm vụ
                  <input
                    type="text"
                    maxLength={150}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Nhập tên nhiệm vụ..."
                    className={`mt-1.5 ${inputClassName}`}
                  />
                </label>
                <label className="block text-xs font-semibold text-[#334155]">
                  Mô tả
                  <textarea
                    rows={3}
                    maxLength={1000}
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    placeholder="Mô tả nhiệm vụ..."
                    className="mt-1.5 w-full rounded-md border border-[#d7d9e2] bg-white p-2.5 text-sm text-[#17181c] outline-none transition placeholder:text-[#89909d] focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                </label>
              </div>
            </div>
            </section>

          </div>

          <section className="flex min-h-[520px] min-w-0 flex-1 flex-col rounded-lg border border-[#d9dce5] bg-white shadow-xs md:min-h-0">
            <div className="flex items-center justify-between gap-3 border-b border-[#e2e8f0] px-5 py-3">
              <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-[#252933]">
                <GitBranch className="h-4 w-4 text-primary" />
                Sơ đồ quy trình
              </h2>
              {selectedWorkflow && (
                <span className="text-xs text-[#64748b]">
                  {studio.nodes.length} bước · {workflowTypeLabel}
                </span>
              )}
            </div>
            {loadingWorkflowDetail ? (
              <div className="flex flex-1 items-center justify-center p-10 text-sm text-[#64748b]">
                Đang tải sơ đồ workflow...
              </div>
            ) : selectedWorkflow ? (
              <div className="min-h-0 flex-1 overflow-hidden p-3">
                <div className="h-full min-h-0 overflow-hidden rounded-md border border-[#e2e8f0] bg-[#f8fafc]">
                  <WorkflowStateGraph
                    nodes={studio.nodes}
                    edges={studio.edges}
                    selectedKey={selectedNode?.key ?? null}
                    onSelectNode={setSelectedNodeKey}
                    fillContainer
                  />
                </div>
              </div>
            ) : (
              <div className="flex flex-1 items-center justify-center p-10 text-sm text-[#64748b]">
                Chọn một quy trình bên trái để xem sơ đồ các bước.
              </div>
            )}
          </section>
          <aside className="min-h-0 min-w-0 overflow-hidden">
            {renderTargetPicker() ?? (
              <section className="flex h-full items-center justify-center rounded-lg border border-dashed border-[#cfd3dd] bg-white p-6 text-center text-sm text-[#687386]">
                Chọn workflow kiểm kê hoặc tuần tra để cấu hình phạm vi thực hiện.
              </section>
            )}
          </aside>
        </div>
      </div>
    </div>
  )
}

export default TaskCreate
