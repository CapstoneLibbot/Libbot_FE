import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  KeyRound,
  Loader2,
  MoreVertical,
  RotateCcw,
  ShieldAlert,
  X,
} from 'lucide-react'
import { robotAdminApi } from '../api/robotAdminApi'
import { RobotMobilePairingCard } from './RobotMobilePairingCard'
import type {
  FloorMapSummary,
  FloorOption,
  MapReadinessSummary,
  RobotSummaryRecord,
} from '../types/robotAdmin'
import {
  CONNECTION_STATE_META,
  LOCALIZATION_STATE_META,
  PROVISIONING_STATE_META,
  UI_ACTION_LABELS,
  getMetaLabel,
} from '@/shared/constants/libbotLabels'

interface RobotDetailDrawerProps {
  robot: RobotSummaryRecord | null
  floors: FloorOption[]
  robotsOnSameMapCount: (mapId: string) => number
  onClose: () => void
  onRefresh: () => Promise<void>
  onOpenOnboarding: (robot: RobotSummaryRecord) => void
  onReissueCredentials: (robot: RobotSummaryRecord) => Promise<void>
  onFactoryReset: (robot: RobotSummaryRecord) => Promise<void>
  onDecommission: (robot: RobotSummaryRecord) => Promise<void>
}

export function RobotDetailDrawer({
  robot,
  floors,
  robotsOnSameMapCount,
  onClose,
  onRefresh,
  onOpenOnboarding,
  onReissueCredentials,
  onFactoryReset,
  onDecommission,
}: RobotDetailDrawerProps) {
  const [activeTab, setActiveTab] = useState<'overview' | 'params' | 'danger'>('overview')
  const [menuOpen, setMenuOpen] = useState(false)
  const [techOpen, setTechOpen] = useState(false)
  const [copiedId, setCopiedId] = useState(false)

  // Map assignment state
  const [selectedFloorId, setSelectedFloorId] = useState('')
  const [floorMaps, setFloorMaps] = useState<FloorMapSummary[]>([])
  const [selectedMapId, setSelectedMapId] = useState('')
  const [readiness, setReadiness] = useState<MapReadinessSummary | null>(null)
  const [mapLoading, setMapLoading] = useState(false)
  const [assignBusy, setAssignBusy] = useState(false)
  const [assignMessage, setAssignMessage] = useState('')
  const [assignError, setAssignError] = useState('')

  // Operational params state
  const [nameDraft, setNameDraft] = useState('')
  const [maxLinear, setMaxLinear] = useState(0.5)
  const [batteryLow, setBatteryLow] = useState(20)
  const [idleReturnSec, setIdleReturnSec] = useState(20)
  const [locTimeoutSec, setLocTimeoutSec] = useState(20)
  const [paramBusy, setParamBusy] = useState(false)
  const [paramNotice, setParamNotice] = useState('')

  // Confirm modals
  const [confirmAction, setConfirmAction] = useState<'reissue' | 'reset' | 'decommission' | null>(null)
  const [actionBusy, setActionBusy] = useState(false)

  const activeMapId = robot?.desired_active_map_id ?? robot?.reported_active_map_id ?? ''
  const syncedRobotMapKeyRef = useRef<string>('')

  useEffect(() => {
    if (!robot) return
    setNameDraft(robot.name)
    setMaxLinear(robot.effective_params.max_linear_speed)
    setBatteryLow(robot.effective_params.battery_low_pct)
    setIdleReturnSec(robot.effective_params.idle_return_park_sec)
    setLocTimeoutSec(robot.effective_params.amcl_localization_timeout_sec)
    setAssignMessage('')
    setAssignError('')
    setParamNotice('')
    setMenuOpen(false)
    setConfirmAction(null)
  }, [robot?.id])

  useEffect(() => {
    if (!robot) {
      syncedRobotMapKeyRef.current = ''
      return
    }
    const syncKey = `${robot.id}:${activeMapId}`
    if (syncedRobotMapKeyRef.current === syncKey) return
    if (floors.length === 0) return

    let cancelled = false
    if (!activeMapId) {
      syncedRobotMapKeyRef.current = syncKey
      setSelectedFloorId((prev) =>
        prev && floors.some((f) => f.id === prev) ? prev : floors[0].id,
      )
      return
    }
    robotAdminApi
      .getMap(activeMapId)
      .then((map) => {
        if (cancelled) return
        syncedRobotMapKeyRef.current = syncKey
        if (map?.floorId && floors.some((f) => f.id === map.floorId)) {
          setSelectedFloorId(map.floorId)
          setSelectedMapId(activeMapId)
        } else {
          setSelectedFloorId(floors[0].id)
        }
      })
      .catch(() => {
        if (!cancelled) {
          syncedRobotMapKeyRef.current = syncKey
          setSelectedFloorId((prev) => prev || floors[0].id)
        }
      })
    return () => {
      cancelled = true
    }
  }, [robot?.id, activeMapId, floors])

  useEffect(() => {
    if (!selectedFloorId) {
      setFloorMaps([])
      return
    }
    let cancelled = false
    setMapLoading(true)
    robotAdminApi
      .listFloorMaps(selectedFloorId, 'READY')
      .then((list) => {
        if (cancelled) return
        setFloorMaps(list)
        if (list.length === 0) {
          setSelectedMapId('')
          setReadiness(null)
        } else {
          setSelectedMapId((prev) => {
            if (prev && list.some((m) => m.id === prev)) return prev
            if (activeMapId && list.some((m) => m.id === activeMapId)) return activeMapId
            return list[0].id
          })
        }
      })
      .catch(() => {
        if (!cancelled) setFloorMaps([])
      })
      .finally(() => {
        if (!cancelled) setMapLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [selectedFloorId, activeMapId])

  useEffect(() => {
    if (!selectedMapId) {
      setReadiness(null)
      return
    }
    let cancelled = false
    robotAdminApi
      .getMapReadiness(selectedMapId)
      .then((data) => {
        if (!cancelled) setReadiness(data)
      })
      .catch(() => {
        if (!cancelled) setReadiness(null)
      })
    return () => {
      cancelled = true
    }
  }, [selectedMapId])

  if (!robot) return null

  const provMeta = getMetaLabel(PROVISIONING_STATE_META, robot.provisioning_state)
  const connMeta = getMetaLabel(CONNECTION_STATE_META, robot.connection_state)
  const locMeta = getMetaLabel(LOCALIZATION_STATE_META, robot.localization_state)

  const alreadyOnSelectedMap = robot.desired_active_map_id === selectedMapId
  const projectedRobotCount = selectedMapId
    ? robotsOnSameMapCount(selectedMapId) + (alreadyOnSelectedMap ? 0 : 1)
    : 0
  const needsMoreParkPoints =
    Boolean(readiness) && projectedRobotCount > (readiness?.parkCount ?? 0)

  const mapSyncPending =
    Boolean(robot.desired_active_map_id) &&
    robot.desired_active_map_id !== robot.reported_active_map_id

  const handleAssignMap = async () => {
    if (!selectedMapId) return
    setAssignBusy(true)
    setAssignError('')
    setAssignMessage('')
    try {
      await robotAdminApi.setActiveMap(robot.id, selectedMapId)
      setAssignMessage('Đã gửi lệnh áp dụng bản đồ xuống robot.')
      await onRefresh()
    } catch (err) {
      setAssignError(err instanceof Error ? err.message : 'Không thể gán bản đồ.')
    } finally {
      setAssignBusy(false)
    }
  }

  const handleSaveParams = async () => {
    setParamBusy(true)
    setParamNotice('')
    try {
      await robotAdminApi.updateRobot(robot.id, {
        model_id: robot.model_id,
        name: nameDraft.trim() || robot.name,
        param_overrides: {
          ...(robot.param_overrides ?? {}),
          max_linear_speed: Number(maxLinear),
          battery_low_pct: Number(batteryLow),
          idle_return_park_sec: Number(idleReturnSec),
          amcl_localization_timeout_sec: Number(locTimeoutSec),
        },
      })
      setParamNotice('Đã lưu thông số vận hành.')
      await onRefresh()
    } catch (err) {
      setParamNotice(err instanceof Error ? err.message : 'Không thể lưu thông số.')
    } finally {
      setParamBusy(false)
    }
  }

  const handleConfirmDanger = async () => {
    if (!confirmAction) return
    setActionBusy(true)
    try {
      if (confirmAction === 'reissue') await onReissueCredentials(robot)
      if (confirmAction === 'reset') await onFactoryReset(robot)
      if (confirmAction === 'decommission') await onDecommission(robot)
      setConfirmAction(null)
    } finally {
      setActionBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-lg font-semibold text-slate-900">{robot.name}</h2>
              <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${provMeta.toneClass}`}>
                {provMeta.label}
              </span>
              <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${connMeta.toneClass}`}>
                {connMeta.label}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Dòng xe: <span className="font-medium text-slate-700">{robot.model_code}</span> • Sê-ri:{' '}
              <span className="font-medium text-slate-700">{robot.serial_number}</span>
            </p>
          </div>

          <div className="relative flex items-center gap-1">
            {robot.provisioning_state === 'REGISTERED' && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                  aria-label="Tùy chọn khác"
                >
                  <MoreVertical className="h-5 w-5" />
                </button>
                {menuOpen && (
                  <div className="absolute right-0 top-9 z-10 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        setConfirmAction('reissue')
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-100"
                    >
                      <KeyRound className="h-4 w-4 text-amber-600" />
                      {UI_ACTION_LABELS.REISSUE_CONFIG}
                    </button>
                  </div>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Đóng"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Registered Reminder Banner */}
        {robot.provisioning_state === 'REGISTERED' && (
          <div className="flex items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-6 py-3">
            <p className="text-xs font-medium text-amber-800">
              Robot này chưa hoàn tất kết nối lần đầu.
            </p>
            <button
              type="button"
              onClick={() => onOpenOnboarding(robot)}
              className="shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700"
            >
              Xem hướng dẫn kết nối
            </button>
          </div>
        )}

        {/* Drawer Tabs */}
        <div className="flex border-b border-slate-200 px-6">
          {[
            { key: 'overview', label: 'Tổng quan & Bản đồ' },
            { key: 'params', label: 'Thông số vận hành' },
            { key: 'danger', label: 'Cài đặt nâng cao' },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key as typeof activeTab)}
              className={`border-b-2 px-3 py-3 text-sm font-medium transition ${activeTab === tab.key
                  ? 'border-primary text-primary'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Drawer Content */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {activeTab === 'overview' && (
            <>
              {/* Live status summary */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200 p-3.5">
                  <p className="text-xs text-slate-500">Định vị hiện tại</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">{locMeta.label}</p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3.5">
                  <p className="text-xs text-slate-500">Mức pin</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {robot.battery_pct != null ? `${Math.round(robot.battery_pct)}%` : 'Chưa có dữ liệu'}
                  </p>
                </div>
              </div>

              {/* Assign Map */}
              <div className="rounded-xl border border-slate-200 p-4">
                <h3 className="text-sm font-semibold text-slate-900">Cấu hình bản đồ hoạt động</h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Chọn Tầng và Bản đồ ở trạng thái Sẵn sàng để robot tải và định vị.
                </p>

                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Tầng</label>
                    <select
                      value={selectedFloorId}
                      onChange={(e) => setSelectedFloorId(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
                    >
                      {floors.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Bản đồ (Sẵn sàng)
                    </label>
                    <select
                      value={selectedMapId}
                      onChange={(e) => setSelectedMapId(e.target.value)}
                      disabled={mapLoading || floorMaps.length === 0}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 disabled:bg-slate-50"
                    >
                      {floorMaps.length === 0 ? (
                        <option value="">Chưa có bản đồ Sẵn sàng</option>
                      ) : (
                        floorMaps.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                </div>

                {readiness && (
                  <div className="mt-3 space-y-2 rounded-lg bg-slate-50 p-3 text-xs">
                    <div className="flex flex-wrap gap-3">
                      <span
                        className={`font-medium ${readiness.chargerCount >= 1 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                      >
                        Trạm sạc: {readiness.chargerCount}
                      </span>
                      <span
                        className={`font-medium ${readiness.parkCount >= 1 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                      >
                        Điểm đỗ (Chờ): {readiness.parkCount}
                      </span>
                    </div>

                    {!readiness.canActivate && (
                      <p className="text-rose-600">
                        Bản đồ này cần có ít nhất 1 Trạm sạc và 1 Điểm đỗ trước khi gán cho robot.
                      </p>
                    )}

                    {readiness.canActivate && needsMoreParkPoints && (
                      <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-amber-800">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          Số robot dùng chung bản đồ ({projectedRobotCount}) đang nhiều hơn số Điểm đỗ ({readiness.parkCount}).{' '}
                          <Link to="/maps" className="font-semibold underline">
                            Bổ sung Điểm đỗ
                          </Link>
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {assignError && <p className="mt-2.5 text-xs text-rose-600">{assignError}</p>}
                {assignMessage && <p className="mt-2.5 text-xs text-emerald-700">{assignMessage}</p>}

                {/* Sync progress */}
                {robot.desired_active_map_id && (
                  <div className="mt-3 rounded-lg border border-slate-200 px-3 py-2.5 text-xs">
                    {mapSyncPending ? (
                      <div className="flex items-center gap-2 text-sky-700">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Đang gửi bản đồ xuống robot...</span>
                      </div>
                    ) : robot.localization_state === 'LOCALIZING' ? (
                      <div className="flex items-center gap-2 text-sky-700">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Đang tự động định vị...</span>
                      </div>
                    ) : robot.localization_state === 'LOCALIZED' ? (
                      <div className="flex items-center gap-2 text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Đã đồng bộ bản đồ và sẵn sàng vận hành.</span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2 text-amber-700">
                        <span>Robot chưa xác định được vị trí trên bản đồ.</span>
                        <Link to="/operations" className="font-semibold underline">
                          Chỉ định vị trí thủ công
                        </Link>
                      </div>
                    )}
                  </div>
                )}

                <div className="mt-4 flex justify-end">
                  <button
                    type="button"
                    disabled={
                      assignBusy ||
                      robot.provisioning_state !== 'ACTIVE' ||
                      !selectedMapId ||
                      !readiness?.canActivate
                    }
                    onClick={handleAssignMap}
                    className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {assignBusy ? 'Đang áp dụng...' : 'Áp dụng bản đồ'}
                  </button>
                </div>
              </div>

              <RobotMobilePairingCard
                robotId={robot.id}
                isDecommissioned={robot.provisioning_state === 'DECOMMISSIONED'}
              />
            </>
          )}

          {activeTab === 'params' && (
            <div className="space-y-4 rounded-xl border border-slate-200 p-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Tên hiển thị</label>
                <input
                  type="text"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Tốc độ tối đa (m/s)
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    value={maxLinear}
                    onChange={(e) => setMaxLinear(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Ngưỡng pin yếu (%)
                  </label>
                  <input
                    type="number"
                    value={batteryLow}
                    onChange={(e) => setBatteryLow(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Tự về điểm đỗ sau khi rảnh (giây)
                  </label>
                  <input
                    type="number"
                    value={idleReturnSec}
                    onChange={(e) => setIdleReturnSec(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Thời gian chờ tự định vị (giây)
                  </label>
                  <input
                    type="number"
                    value={locTimeoutSec}
                    onChange={(e) => setLocTimeoutSec(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {paramNotice && <p className="text-xs text-slate-700">{paramNotice}</p>}

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={paramBusy}
                  onClick={handleSaveParams}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90 disabled:opacity-50"
                >
                  {paramBusy ? 'Đang lưu...' : 'Lưu thông số'}
                </button>
              </div>
            </div>
          )}

          {activeTab === 'danger' && (
            <div className="space-y-3 rounded-xl border border-rose-200 bg-rose-50/40 p-4">
              <div className="flex items-start justify-between gap-4 border-b border-rose-100 pb-3">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">
                    {UI_ACTION_LABELS.FACTORY_RESET}
                  </h4>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Thu hồi khóa kết nối cũ, xóa cấu hình trên robot và đưa về trạng thái chờ kết nối lại từ đầu.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={robot.provisioning_state === 'DECOMMISSIONED'}
                  onClick={() => setConfirmAction('reset')}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {UI_ACTION_LABELS.FACTORY_RESET}
                </button>
              </div>

              <div className="flex items-start justify-between gap-4 pt-1">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">
                    {UI_ACTION_LABELS.DECOMMISSION}
                  </h4>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Chuyển hồ sơ sang ngừng sử dụng vĩnh viễn và ngắt kết nối ngay lập tức.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={robot.provisioning_state === 'DECOMMISSIONED'}
                  onClick={() => setConfirmAction('decommission')}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  <ShieldAlert className="h-3.5 w-3.5" />
                  {UI_ACTION_LABELS.DECOMMISSION}
                </button>
              </div>
            </div>
          )}

          {/* Collapsed Technical Accordion */}
          <div className="rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setTechOpen((prev) => !prev)}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <span>{UI_ACTION_LABELS.TECHNICAL_DETAILS}</span>
              {techOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>
            {techOpen && (
              <div className="divide-y divide-slate-100 border-t border-slate-200 bg-slate-50/70 px-4 py-1 text-xs">
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-slate-500">Mã định danh (ID)</span>
                  <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-700">
                    <span title={robot.id}>
                      {robot.id.slice(0, 8)}...{robot.id.slice(-6)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(robot.id)
                        setCopiedId(true)
                        window.setTimeout(() => setCopiedId(false), 1500)
                      }}
                      className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                      title="Sao chép đầy đủ ID"
                    >
                      {copiedId ? (
                        <Check className="h-3 w-3 text-emerald-600" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-slate-500">Số sê-ri</span>
                  <span className="font-mono text-[11px] font-medium text-slate-800">
                    {robot.serial_number}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-slate-500">Đồng bộ bản đồ</span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${!robot.desired_active_map_id
                        ? 'border-slate-200 bg-white text-slate-500'
                        : robot.desired_active_map_id === robot.reported_active_map_id
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-amber-200 bg-amber-50 text-amber-700'
                      }`}
                  >
                    {!robot.desired_active_map_id
                      ? 'Chưa gán bản đồ'
                      : robot.desired_active_map_id === robot.reported_active_map_id
                        ? 'Đã khớp bản đồ'
                        : 'Đang chờ đồng bộ'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-slate-500">Hệ thống dẫn đường</span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${robot.navigation_ready
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-slate-200 bg-white text-slate-500'
                      }`}
                  >
                    {robot.navigation_ready ? 'Sẵn sàng' : 'Chưa sẵn sàng'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-slate-500">Chế độ quét bản đồ</span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${robot.mapping_active
                        ? 'border-sky-200 bg-sky-50 text-sky-700'
                        : 'border-slate-200 bg-white text-slate-500'
                      }`}
                  >
                    {robot.mapping_active ? 'Đang quét' : 'Không hoạt động'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-slate-500">Tín hiệu gần nhất</span>
                  <span className="text-slate-700">
                    {robot.last_seen_at
                      ? new Date(robot.last_seen_at).toLocaleString('vi-VN', { hour12: false })
                      : 'Chưa ghi nhận'}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Confirm Modal */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">
              {confirmAction === 'reissue'
                ? 'Xác nhận tạo lại khóa kết nối'
                : confirmAction === 'reset'
                  ? 'Xác nhận đặt lại thiết bị gốc'
                  : 'Xác nhận ngừng sử dụng robot'}
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              {confirmAction === 'reissue'
                ? 'Khóa kết nối cũ (nếu có) sẽ bị vô hiệu hóa ngay lập tức. Bạn có chắc muốn tạo khóa mới?'
                : confirmAction === 'reset'
                  ? 'Toàn bộ cấu hình kết nối cũ sẽ bị thu hồi và robot quay về trạng thái chờ kết nối lần đầu.'
                  : 'Robot sẽ bị ngắt kết nối và không thể giao nhiệm vụ mới. Lịch sử nhiệm vụ vẫn được giữ nguyên.'}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setConfirmAction(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleConfirmDanger}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {actionBusy ? 'Đang xử lý...' : 'Xác nhận'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
