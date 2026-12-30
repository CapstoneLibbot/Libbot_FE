import { useEffect, useMemo, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import { operationsApi, type OperationalWorkflow } from '@/features/operations/operationsApi'
import { mapAdminApi, type MapEndpointRecord, type ShelfAnchorRecord } from '@/features/maps/api/mapAdminApi'
import { robotAdminApi } from '@/features/robots/api/robotAdminApi'
import type { FloorMapSummary, FloorOption, RobotSummaryRecord } from '@/features/robots/types/robotAdmin'
import {
  createScheduleInApi,
  updateScheduleInApi,
  type SchedulePayloadData,
  type ScheduleType,
  type WorkflowSchedule,
} from '@/lib/scheduleApi'
import { apiErrorMessage } from '@/services/http/error'

type Props = {
  open: boolean
  editing: WorkflowSchedule | null
  onClose: () => void
  onSaved: () => void
}

const WEEKDAY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '1', label: 'T2' },
  { value: '2', label: 'T3' },
  { value: '3', label: 'T4' },
  { value: '4', label: 'T5' },
  { value: '5', label: 'T6' },
  { value: '6', label: 'T7' },
  { value: '0', label: 'CN' },
]

function todayDateInput(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function normalizeTimeInput(raw?: string | null): string {
  if (!raw) return '08:00'
  return raw.slice(0, 5)
}

function toApiTime(hhmm: string): string {
  return hhmm.length === 5 ? `${hhmm}:00` : hhmm
}

function parsePayloadData(raw?: string | null): SchedulePayloadData {
  if (!raw) return {}
  try {
    return JSON.parse(raw) as SchedulePayloadData
  } catch {
    return {}
  }
}

export function ScheduleFormModal({ open, editing, onClose, onSaved }: Props) {
  const [name, setName] = useState('')
  const [workflowId, setWorkflowId] = useState('')
  const [robotId, setRobotId] = useState('')
  const [floorId, setFloorId] = useState('')
  const [mapId, setMapId] = useState('')
  const [scheduleType, setScheduleType] = useState<ScheduleType>('ONCE')
  const [startDate, setStartDate] = useState(todayDateInput)
  const [endDate, setEndDate] = useState('')
  const [scheduleTime, setScheduleTime] = useState('08:00')
  const [selectedDays, setSelectedDays] = useState<string[]>(['1', '3', '5'])
  const [isActive, setIsActive] = useState(true)

  const [selectedShelfIds, setSelectedShelfIds] = useState<string[]>([])
  const [selectedEndpointIds, setSelectedEndpointIds] = useState<string[]>([])

  const [workflows, setWorkflows] = useState<OperationalWorkflow[]>([])
  const [robots, setRobots] = useState<RobotSummaryRecord[]>([])
  const [floors, setFloors] = useState<FloorOption[]>([])
  const [readyMaps, setReadyMaps] = useState<FloorMapSummary[]>([])
  const [shelves, setShelves] = useState<Array<{ id: string; name: string }>>([])
  const [endpoints, setEndpoints] = useState<MapEndpointRecord[]>([])
  const [shelfAnchors, setShelfAnchors] = useState<ShelfAnchorRecord[]>([])

  const [loadingInit, setLoadingInit] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setLoadingInit(true)
    setError('')

    Promise.all([
      operationsApi.listOperationalWorkflows().catch(() => []),
      robotAdminApi.listRobots({ provisioningState: 'ACTIVE' }).catch(() => []),
      operationsApi.listFloors().catch(() => []),
    ])
      .then(([wfList, robotList, floorList]) => {
        if (cancelled) return
        const activeWfs = (Array.isArray(wfList) ? wfList : []).filter(
          (w) => String(w.status ?? '').toUpperCase() === 'ACTIVE',
        )
        const activeRobots = Array.isArray(robotList) ? robotList : []
        const allFloors = Array.isArray(floorList) ? floorList : []

        setWorkflows(activeWfs)
        setRobots(activeRobots)
        setFloors(allFloors)

        if (editing) {
          const parsed = parsePayloadData(editing.data)
          setName(editing.name)
          setWorkflowId(editing.workflowId)
          setRobotId(editing.robotId ?? activeRobots[0]?.id ?? '')
          setScheduleType((editing.scheduleType as ScheduleType) || 'ONCE')
          setStartDate(editing.startDate)
          setEndDate(editing.endDate ?? '')
          setScheduleTime(normalizeTimeInput(editing.scheduleTime))
          setSelectedDays(
            editing.daysOfWeek
              ? editing.daysOfWeek.split(',').map((d) => d.trim()).filter(Boolean)
              : ['1', '3', '5'],
          )
          setIsActive(editing.isActive)
          setSelectedShelfIds(parsed.shelfIds ?? [])
          setSelectedEndpointIds(parsed.endpointIds ?? [])
          if (allFloors.length > 0) setFloorId(allFloors[0].id)
          if (editing.mapId) setMapId(editing.mapId)
        } else {
          setName('')
          setWorkflowId(activeWfs[0]?.id ?? '')
          const preferredRobot = activeRobots.find((r) => r.connection_state === 'ONLINE') ?? activeRobots[0]
          setRobotId(preferredRobot?.id ?? '')
          setScheduleType('ONCE')
          setStartDate(todayDateInput())
          setEndDate('')
          setScheduleTime('08:00')
          setSelectedDays(['1', '3', '5'])
          setIsActive(true)
          setSelectedShelfIds([])
          setSelectedEndpointIds([])
          if (allFloors.length > 0) setFloorId(allFloors[0].id)
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingInit(false)
      })

    return () => {
      cancelled = true
    }
  }, [open, editing])

  useEffect(() => {
    if (!open || !floorId) {
      setReadyMaps([])
      setShelves([])
      return
    }
    let cancelled = false
    Promise.all([
      operationsApi.listReadyMaps(floorId).catch(() => []),
      operationsApi.listShelvesOnFloor(floorId).catch(() => []),
    ]).then(([maps, floorShelves]) => {
      if (cancelled) return
      setReadyMaps(maps)
      setShelves(floorShelves)
      if (!editing?.mapId || !maps.some((m) => m.id === mapId)) {
        setMapId((prev) => (maps.some((m) => m.id === prev) ? prev : maps[0]?.id ?? ''))
      }
    })
    return () => {
      cancelled = true
    }
  }, [open, floorId, editing?.mapId, mapId])

  useEffect(() => {
    if (!open || !mapId) {
      setEndpoints([])
      setShelfAnchors([])
      return
    }
    let cancelled = false
    Promise.all([
      mapAdminApi.getEndpoints(mapId).catch(() => []),
      mapAdminApi.getShelfAnchors(mapId).catch(() => []),
    ]).then(([eps, anchors]) => {
      if (cancelled) return
      setEndpoints(eps.filter((e) => e.isActive !== false))
      setShelfAnchors(anchors)
    })
    return () => {
      cancelled = true
    }
  }, [open, mapId])

  const selectedWorkflow = useMemo(
    () => workflows.find((w) => w.id === workflowId) ?? null,
    [workflows, workflowId],
  )

  const workflowCode = useMemo(
    () => (selectedWorkflow?.code ?? selectedWorkflow?.type ?? '').toUpperCase(),
    [selectedWorkflow],
  )

  const anchoredShelfIds = useMemo(
    () => new Set(shelfAnchors.map((a) => a.shelfId)),
    [shelfAnchors],
  )

  const availableShelves = useMemo(
    () => shelves.filter((s) => anchoredShelfIds.has(s.id)),
    [shelves, anchoredShelfIds],
  )

  const patrolEndpoints = useMemo(
    () => endpoints.filter((e) => e.endpointType !== 'CHARGER'),
    [endpoints],
  )

  const toggleItem = (list: string[], id: string, setter: (next: string[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id])
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')

    if (!name.trim()) {
      setError('Vui lòng nhập tên lịch chạy.')
      return
    }
    if (!workflowId || !robotId || !mapId) {
      setError('Vui lòng chọn đầy đủ Quy trình, Robot và Bản đồ.')
      return
    }
    if (scheduleType === 'WEEKLY' && selectedDays.length === 0) {
      setError('Vui lòng chọn ít nhất 1 ngày trong tuần.')
      return
    }
    if (workflowCode === 'BOOKSHELF_INVENTORY' && selectedShelfIds.length === 0) {
      setError('Quy trình kiểm kê cần chọn ít nhất 1 kệ sách.')
      return
    }
    if (workflowCode === 'LIBRARY_PATROL' && selectedEndpointIds.length === 0) {
      setError('Quy trình tuần tra cần chọn ít nhất 1 điểm tuần tra.')
      return
    }

    const payloadData: SchedulePayloadData = {}
    if (workflowCode === 'BOOKSHELF_INVENTORY') payloadData.shelfIds = selectedShelfIds
    if (workflowCode === 'LIBRARY_PATROL') payloadData.endpointIds = selectedEndpointIds

    const payload = {
      workflowId,
      robotId,
      mapId,
      name: name.trim(),
      scheduleType,
      scheduleTime: toApiTime(scheduleTime),
      startDate,
      endDate: scheduleType === 'ONCE' ? null : endDate || null,
      daysOfWeek: scheduleType === 'WEEKLY' ? selectedDays.join(',') : null,
      timeZoneId: 'SE Asia Standard Time',
      isActive,
      data: Object.keys(payloadData).length > 0 ? JSON.stringify(payloadData) : null,
    }

    setSaving(true)
    try {
      if (editing) {
        await updateScheduleInApi(editing.id, payload)
      } else {
        await createScheduleInApi(payload)
      }
      onSaved()
      onClose()
    } catch (err) {
      setError(apiErrorMessage(err, 'Không thể lưu lịch chạy quy trình.'))
    } finally {
      setSaving(false)
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#e3e5ec] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#eceef4] px-6 py-4">
          <h2 className="text-lg font-semibold text-[#1f2430]">
            {editing ? 'Chỉnh sửa lịch chạy quy trình' : 'Tạo lịch chạy quy trình'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#687082] hover:bg-[#f4f5f8]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {loadingInit ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-[#687082]">
            <Loader2 className="h-4 w-4 animate-spin" />
            Đang tải dữ liệu...
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 p-6">
            {error && (
              <div className="rounded-xl border border-[#f5c2c7] bg-[#fff2f4] px-4 py-2.5 text-sm text-[#b42318]">
                {error}
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#5a6274]">
                Tên lịch
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="VD: Kiểm kê dãy A mỗi sáng"
                className="w-full rounded-xl border border-[#dcdfe8] px-3.5 py-2 text-sm text-[#1f2430] focus:border-[#4b6bfb] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#5a6274]">
                  Quy trình (Workflow)
                </label>
                <select
                  value={workflowId}
                  onChange={(e) => setWorkflowId(e.target.value)}
                  className="w-full rounded-xl border border-[#dcdfe8] bg-white px-3.5 py-2 text-sm text-[#1f2430] focus:border-[#4b6bfb] focus:outline-none"
                >
                  {workflows.map((wf) => (
                    <option key={wf.id} value={wf.id}>
                      {wf.name} ({wf.code ?? wf.type})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#5a6274]">
                  Robot thực thi
                </label>
                <select
                  value={robotId}
                  onChange={(e) => setRobotId(e.target.value)}
                  className="w-full rounded-xl border border-[#dcdfe8] bg-white px-3.5 py-2 text-sm text-[#1f2430] focus:border-[#4b6bfb] focus:outline-none"
                >
                  {robots.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.connection_state})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#5a6274]">
                  Tầng
                </label>
                <select
                  value={floorId}
                  onChange={(e) => setFloorId(e.target.value)}
                  className="w-full rounded-xl border border-[#dcdfe8] bg-white px-3.5 py-2 text-sm text-[#1f2430] focus:border-[#4b6bfb] focus:outline-none"
                >
                  {floors.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#5a6274]">
                  Bản đồ (Map)
                </label>
                <select
                  value={mapId}
                  onChange={(e) => setMapId(e.target.value)}
                  className="w-full rounded-xl border border-[#dcdfe8] bg-white px-3.5 py-2 text-sm text-[#1f2430] focus:border-[#4b6bfb] focus:outline-none"
                >
                  {readyMaps.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {workflowCode === 'BOOKSHELF_INVENTORY' && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#5a6274]">
                  Kệ sách cần kiểm kê ({selectedShelfIds.length} đã chọn)
                </label>
                <div className="max-h-36 overflow-y-auto rounded-xl border border-[#dcdfe8] p-2.5">
                  {availableShelves.length === 0 ? (
                    <p className="text-xs text-[#687082]">Không có kệ sách nào có anchor trên bản đồ này.</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                      {availableShelves.map((shelf) => (
                        <label
                          key={shelf.id}
                          className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-xs hover:bg-[#f5f6fa]"
                        >
                          <input
                            type="checkbox"
                            checked={selectedShelfIds.includes(shelf.id)}
                            onChange={() => toggleItem(selectedShelfIds, shelf.id, setSelectedShelfIds)}
                          />
                          <span className="truncate">{shelf.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {workflowCode === 'LIBRARY_PATROL' && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#5a6274]">
                  Điểm tuần tra ({selectedEndpointIds.length} đã chọn)
                </label>
                <div className="max-h-36 overflow-y-auto rounded-xl border border-[#dcdfe8] p-2.5">
                  {patrolEndpoints.length === 0 ? (
                    <p className="text-xs text-[#687082]">Không có điểm nào trên bản đồ này.</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                      {patrolEndpoints.map((ep) => (
                        <label
                          key={ep.id}
                          className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-xs hover:bg-[#f5f6fa]"
                        >
                          <input
                            type="checkbox"
                            checked={selectedEndpointIds.includes(ep.id)}
                            onChange={() => toggleItem(selectedEndpointIds, ep.id, setSelectedEndpointIds)}
                          />
                          <span className="truncate">{ep.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#5a6274]">
                  Tần suất
                </label>
                <select
                  value={scheduleType}
                  onChange={(e) => setScheduleType(e.target.value as ScheduleType)}
                  className="w-full rounded-xl border border-[#dcdfe8] bg-white px-3.5 py-2 text-sm text-[#1f2430] focus:border-[#4b6bfb] focus:outline-none"
                >
                  <option value="ONCE">Một lần (đúng ngày giờ)</option>
                  <option value="DAILY">Hằng ngày</option>
                  <option value="WEEKLY">Hằng tuần</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#5a6274]">
                  {scheduleType === 'ONCE' ? 'Ngày chạy' : 'Ngày bắt đầu'}
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-xl border border-[#dcdfe8] px-3.5 py-2 text-sm text-[#1f2430] focus:border-[#4b6bfb] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#5a6274]">
                  Giờ chạy (UTC+7)
                </label>
                <input
                  type="time"
                  value={scheduleTime}
                  onChange={(e) => setScheduleTime(e.target.value)}
                  className="w-full rounded-xl border border-[#dcdfe8] px-3.5 py-2 text-sm text-[#1f2430] focus:border-[#4b6bfb] focus:outline-none"
                />
              </div>
            </div>

            {scheduleType !== 'ONCE' && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#5a6274]">
                    Ngày kết thúc (tùy chọn)
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-xl border border-[#dcdfe8] px-3.5 py-2 text-sm text-[#1f2430] focus:border-[#4b6bfb] focus:outline-none"
                  />
                </div>

                {scheduleType === 'WEEKLY' && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#5a6274]">
                      Các ngày trong tuần
                    </label>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {WEEKDAY_OPTIONS.map((day) => {
                        const active = selectedDays.includes(day.value)
                        return (
                          <button
                            key={day.value}
                            type="button"
                            onClick={() => toggleItem(selectedDays, day.value, setSelectedDays)}
                            className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                              active
                                ? 'bg-[#4b6bfb] text-white'
                                : 'border border-[#dcdfe8] bg-white text-[#4b5263] hover:bg-[#f4f5f8]'
                            }`}
                          >
                            {day.label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            <label className="flex cursor-pointer items-center gap-2 pt-1 text-sm text-[#2d3342]">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
              />
              Kích hoạt lịch ngay sau khi lưu
            </label>

            <div className="flex justify-end gap-2.5 border-t border-[#eceef4] pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[#dcdfe8] px-4 py-2 text-sm font-medium text-[#4b5263] hover:bg-[#f5f6fa]"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-[#4b6bfb] px-4 py-2 text-sm font-medium text-white hover:bg-[#3c5be8] disabled:opacity-60"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {editing ? 'Lưu thay đổi' : 'Tạo lịch'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
