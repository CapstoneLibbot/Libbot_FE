import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import {
  AlertTriangle,
  Archive,
  Layers3,
  Map as MapIcon,
  Plus,
  RotateCcw,
  Scan,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react'
import { mapAdminApi } from '@/features/maps/api/mapAdminApi'
import { robotAdminApi } from '@/features/robots/api/robotAdminApi'
import type {
  FloorMapSummary,
  FloorOption,
  MapReadinessSummary,
  RobotSummaryRecord,
} from '@/features/robots/types/robotAdmin'
import { MAP_STATUS_META, getMetaLabel } from '@/shared/constants/libbotLabels'

export default function ListMap() {
  const navigate = useNavigate()
  const [floors, setFloors] = useState<FloorOption[]>([])
  const [selectedFloorId, setSelectedFloorId] = useState('')
  const [maps, setMaps] = useState<FloorMapSummary[]>([])
  const [readinessByMap, setReadinessByMap] = useState<Record<string, MapReadinessSummary>>({})
  const [robots, setRobots] = useState<RobotSummaryRecord[]>([])
  const [statusFilter, setStatusFilter] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Add floor modal
  const [floorModalOpen, setFloorModalOpen] = useState(false)
  const [newFloorNumber, setNewFloorNumber] = useState(1)
  const [newFloorName, setNewFloorName] = useState('')
  const [floorBusy, setFloorBusy] = useState(false)

  // Blocking robots dialog when Archive/Delete fails
  const [blockingModal, setBlockingModal] = useState<{
    mapName: string
    actionLabel: string
    reason: string
    robots: RobotSummaryRecord[]
  } | null>(null)

  const loadFloors = useCallback(async () => {
    try {
      const [floorList, robotList] = await Promise.all([
        mapAdminApi.listFloors(),
        robotAdminApi.listRobots(),
      ])
      setFloors(floorList)
      setRobots(Array.isArray(robotList) ? robotList : [])
      if (floorList.length > 0 && !selectedFloorId) {
        setSelectedFloorId(floorList[0].id)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách tầng.')
    } finally {
      setLoading(false)
    }
  }, [selectedFloorId])

  const loadMaps = useCallback(async () => {
    if (!selectedFloorId) {
      setMaps([])
      return
    }
    setError('')
    try {
      const list = await mapAdminApi.listFloorMaps(
        selectedFloorId,
        statusFilter ? (statusFilter as 'DRAFT' | 'READY' | 'ARCHIVED') : undefined,
      )
      const safeList = Array.isArray(list) ? list : []
      setMaps(safeList)

      const readyMaps = safeList.filter((m) => m.status === 'READY')
      const entries = await Promise.all(
        readyMaps.map(async (m) => {
          try {
            const r = await mapAdminApi.getReadiness(m.id)
            return [m.id, r] as const
          } catch {
            return null
          }
        }),
      )
      setReadinessByMap(
        Object.fromEntries(entries.filter((e): e is readonly [string, MapReadinessSummary] => e !== null)),
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách bản đồ.')
    }
  }, [selectedFloorId, statusFilter])

  useEffect(() => {
    void loadFloors()
  }, [loadFloors])

  useEffect(() => {
    void loadMaps()
  }, [loadMaps])

  const handleCreateFloor = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newFloorName.trim()) return
    setFloorBusy(true)
    try {
      const created = await mapAdminApi.createFloor({
        floorNumber: Number(newFloorNumber),
        name: newFloorName.trim(),
      })
      setFloorModalOpen(false)
      setNewFloorName('')
      await loadFloors()
      if (created?.id) setSelectedFloorId(created.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo tầng mới.')
    } finally {
      setFloorBusy(false)
    }
  }

  const robotsUsingMap = (mapId: string) =>
    robots.filter(
      (r) =>
        r.provisioning_state !== 'DECOMMISSIONED' &&
        (r.desired_active_map_id === mapId || r.reported_active_map_id === mapId),
    )

  const handleArchive = async (map: FloorMapSummary) => {
    const using = robotsUsingMap(map.id)
    if (using.length > 0) {
      setBlockingModal({
        mapName: map.name,
        actionLabel: 'lưu trữ',
        reason: 'Bản đồ này đang được gán cho các robot bên dưới. Vui lòng chuyển robot sang bản đồ khác trước.',
        robots: using,
      })
      return
    }
    try {
      await mapAdminApi.archiveMap(map.id)
      await loadMaps()
    } catch (err) {
      setBlockingModal({
        mapName: map.name,
        actionLabel: 'lưu trữ',
        reason: err instanceof Error ? err.message : 'Không thể lưu trữ bản đồ.',
        robots: using,
      })
    }
  }

  const handleDelete = async (map: FloorMapSummary) => {
    const using = robotsUsingMap(map.id)
    if (using.length > 0) {
      setBlockingModal({
        mapName: map.name,
        actionLabel: 'xóa',
        reason: 'Bản đồ này đang được gán cho các robot bên dưới. Vui lòng chuyển robot sang bản đồ khác trước.',
        robots: using,
      })
      return
    }
    try {
      await mapAdminApi.deleteMap(map.id)
      await loadMaps()
    } catch (err) {
      setBlockingModal({
        mapName: map.name,
        actionLabel: 'xóa',
        reason: err instanceof Error ? err.message : 'Không thể xóa bản đồ.',
        robots: using,
      })
    }
  }

  const handleRestore = async (mapId: string) => {
    try {
      await mapAdminApi.restoreMap(mapId)
      await loadMaps()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể khôi phục bản đồ.')
    }
  }

  return (
    <div className="min-h-full bg-[#f8f9fc] p-6">
      <div className="mx-auto max-w-7xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Quản lý Bản đồ</h1>
            <p className="mt-0.5 text-sm text-slate-500">
              Quản lý tầng, quét bản đồ mới và thiết lập trạm sạc, điểm đỗ, vùng cấm và vị trí kệ.
            </p>
          </div>
          <button
            type="button"
            disabled={!selectedFloorId}
            onClick={() => navigate(`/maps/create?floorId=${selectedFloorId}`)}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-primary/90 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Tạo bản đồ mới
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: Floors */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-3">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Danh sách Tầng</h2>
              <button
                type="button"
                onClick={() => setFloorModalOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-primary hover:bg-primary/10"
              >
                <Plus className="h-3.5 w-3.5" /> Thêm tầng
              </button>
            </div>

            {loading ? (
              <p className="text-xs text-slate-500">Đang tải tầng...</p>
            ) : floors.length === 0 ? (
              <p className="text-xs text-slate-500">Chưa có tầng nào.</p>
            ) : (
              <div className="space-y-1.5">
                {floors.map((floor) => (
                  <button
                    key={floor.id}
                    type="button"
                    onClick={() => setSelectedFloorId(floor.id)}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm transition ${
                      selectedFloorId === floor.id
                        ? 'bg-primary text-white shadow-xs'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 font-medium">
                      <Layers3 className="h-4 w-4 opacity-80" />
                      {floor.name}
                    </span>
                    <span className="text-xs opacity-75">T{floor.floorNumber}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right: Maps on Floor */}
          <div className="space-y-4 lg:col-span-9">
            <div className="flex flex-wrap items-center gap-2">
              {[
                { key: '', label: 'Tất cả' },
                { key: 'READY', label: 'Sẵn sàng' },
                { key: 'DRAFT', label: 'Bản nháp (Chưa quét)' },
                { key: 'ARCHIVED', label: 'Đã lưu trữ' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    statusFilter === tab.key
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {maps.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center">
                <MapIcon className="mx-auto h-10 w-10 text-slate-300" />
                <p className="mt-3 text-sm font-medium text-slate-800">
                  Chưa có bản đồ nào ở tầng này
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Bấm &ldquo;Tạo bản đồ mới&rdquo; để chọn robot và bắt đầu quét không gian.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {maps.map((map) => {
                  const statusMeta = getMetaLabel(MAP_STATUS_META, map.status)
                  const readiness = readinessByMap[map.id]
                  const anchoredCount =
                    readiness?.shelves?.filter((s) => s.anchored).length ?? 0
                  const totalShelves = readiness?.shelves?.length ?? 0
                  const activeRobotCount = robotsUsingMap(map.id).length

                  return (
                    <div
                      key={map.id}
                      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-base font-semibold text-slate-900">{map.name}</h3>
                            <div className="mt-1 flex flex-wrap items-center gap-2">
                              <span
                                className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusMeta.toneClass}`}
                              >
                                {statusMeta.label}
                              </span>
                              {activeRobotCount > 0 && (
                                <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-700">
                                  {activeRobotCount} robot đang dùng
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {readiness && (
                          <p className="mt-3 text-xs text-slate-600">
                            {readiness.chargerCount} Trạm sạc • {readiness.parkCount} Điểm đỗ •{' '}
                            {anchoredCount}/{totalShelves} Kệ đã gắn
                          </p>
                        )}
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
                        {map.status === 'DRAFT' && (
                          <button
                            type="button"
                            onClick={() =>
                              navigate(`/maps/create?floorId=${map.floorId}&mapId=${map.id}`)
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-primary/90"
                          >
                            <Scan className="h-3.5 w-3.5" />
                            Quét bản đồ
                          </button>
                        )}

                        {map.status === 'READY' && (
                          <>
                            <button
                              type="button"
                              onClick={() => navigate(`/maps/${map.id}`)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-primary/90"
                            >
                              <SlidersHorizontal className="h-3.5 w-3.5" />
                              Thiết lập
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleArchive(map)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                            >
                              <Archive className="h-3.5 w-3.5" />
                              Lưu trữ
                            </button>
                          </>
                        )}

                        {map.status === 'ARCHIVED' && (
                          <button
                            type="button"
                            onClick={() => void handleRestore(map.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Khôi phục
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => void handleDelete(map)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Xóa
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Add Floor Modal */}
      {floorModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleCreateFloor}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Thêm tầng mới</h3>
              <button
                type="button"
                onClick={() => setFloorModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Số tầng</label>
                <input
                  type="number"
                  value={newFloorNumber}
                  onChange={(e) => setNewFloorNumber(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Tên tầng</label>
                <input
                  type="text"
                  value={newFloorName}
                  onChange={(e) => setNewFloorName(e.target.value)}
                  placeholder="Ví dụ: Tầng 1 - Khu đọc chính"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFloorModalOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={floorBusy}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90 disabled:opacity-50"
              >
                {floorBusy ? 'Đang tạo...' : 'Tạo tầng'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Blocking Robots Modal */}
      {blockingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Không thể {blockingModal.actionLabel} bản đồ &ldquo;{blockingModal.mapName}&rdquo;
                </h3>
                <p className="mt-1.5 text-sm text-slate-600">{blockingModal.reason}</p>
              </div>
            </div>

            {blockingModal.robots.length > 0 && (
              <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-semibold text-slate-700">Robot đang sử dụng bản đồ:</p>
                {blockingModal.robots.map((r) => (
                  <div key={r.id} className="flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-800">
                      {r.name} ({r.serial_number})
                    </span>
                    <Link to="/robots" className="text-xs font-semibold text-primary underline">
                      Đổi bản đồ
                    </Link>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setBlockingModal(null)}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
              >
                Đã hiểu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
