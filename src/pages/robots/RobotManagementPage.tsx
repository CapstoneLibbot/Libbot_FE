import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import {
  Battery,
  Bot,
  Box,
  KeyRound,
  MoreHorizontal,
  Plus,
  Search,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { robotAdminApi } from '@/features/robots/api/robotAdminApi'
import { CreateRobotModal } from '@/features/robots/components/CreateRobotModal'
import { OnboardingWizardModal } from '@/features/robots/components/OnboardingWizardModal'
import { RobotDetailDrawer } from '@/features/robots/components/RobotDetailDrawer'
import { RobotModelsTab } from '@/features/robots/components/RobotModelsTab'
import type {
  DeviceJsonPayload,
  FloorOption,
  RobotModelRecord,
  RobotProvisioningResult,
  RobotSummaryRecord,
} from '@/features/robots/types/robotAdmin'
import { signalRClient } from '@/features/maps/services/signalRClient'
import {
  CONNECTION_STATE_META,
  LOCALIZATION_STATE_META,
  PROVISIONING_STATE_META,
  UI_ACTION_LABELS,
  getMetaLabel,
} from '@/shared/constants/libbotLabels'

export default function RobotManagementPage() {
  const [pageTab, setPageTab] = useState<'robots' | 'models'>('robots')
  const [robots, setRobots] = useState<RobotSummaryRecord[]>([])
  const [models, setModels] = useState<RobotModelRecord[]>([])
  const [floors, setFloors] = useState<FloorOption[]>([])
  const [mapNamesById, setMapNamesById] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Server-side filters
  const [search, setSearch] = useState('')
  const [provisioningFilter, setProvisioningFilter] = useState('')
  const [connectionFilter, setConnectionFilter] = useState('')
  const [localizationFilter, setLocalizationFilter] = useState('')
  const [floorFilter, setFloorFilter] = useState('')

  // Modals & Drawers
  const [createOpen, setCreateOpen] = useState(false)
  const [selectedRobotId, setSelectedRobotId] = useState<string | null>(null)
  const [onboardingRobotId, setOnboardingRobotId] = useState<string | null>(null)
  const [onboardingPayload, setOnboardingPayload] = useState<DeviceJsonPayload | null>(null)
  const [rowMenuId, setRowMenuId] = useState<string | null>(null)

  const loadMeta = useCallback(async () => {
    try {
      const [modelList, floorList] = await Promise.all([
        robotAdminApi.listModels(true),
        robotAdminApi.listFloors(),
      ])
      setModels(modelList)
      setFloors(floorList)

      const mapEntries = await Promise.all(
        floorList.map(async (f) => {
          try {
            const maps = await robotAdminApi.listFloorMaps(f.id)
            return maps.map((m) => [m.id, `${f.name} — ${m.name}`] as const)
          } catch {
            return [] as const
          }
        }),
      )
      setMapNamesById(Object.fromEntries(mapEntries.flat()))
    } catch {
      // non-fatal metadata load
    }
  }, [])

  const loadRobots = useCallback(async () => {
    setError('')
    try {
      const list = await robotAdminApi.listRobots({
        search: search || undefined,
        provisioningState: provisioningFilter || undefined,
        connectionState: connectionFilter || undefined,
        localizationState: localizationFilter || undefined,
        floorId: floorFilter || undefined,
      })
      setRobots(Array.isArray(list) ? list : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách robot.')
    } finally {
      setLoading(false)
    }
  }, [search, provisioningFilter, connectionFilter, localizationFilter, floorFilter])

  useEffect(() => {
    void loadMeta()
  }, [loadMeta])

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadRobots()
    }, 180)
    return () => clearTimeout(timer)
  }, [loadRobots])

  // Subscribe SignalR for live status updates (especially while onboarding)
  useEffect(() => {
    const watchIds = new Set<string>()
    if (onboardingRobotId) watchIds.add(onboardingRobotId)
    if (selectedRobotId) watchIds.add(selectedRobotId)
    robots.slice(0, 15).forEach((r) => watchIds.add(r.id))

    const ids = [...watchIds]
    ids.forEach((id) => {
      void signalRClient.subscribeRobot(id)
    })

    const offTelemetry = signalRClient.subscribe('RobotTelemetryUpdated', (payload) => {
      if (!payload || typeof payload !== 'object') return
      const p = payload as Record<string, unknown>
      const rid = String(p.robotId ?? p.robot_id ?? '')
      if (!rid) return
      const batteryVal = typeof p.battery === 'number' ? p.battery : typeof p.batteryPct === 'number' ? p.batteryPct : undefined
      const locState = typeof p.localizationState === 'string' ? p.localizationState : undefined
      const activeMap = typeof p.activeMapId === 'string' ? p.activeMapId : typeof p.reportedActiveMapId === 'string' ? p.reportedActiveMapId : undefined
      setRobots((prev) =>
        prev.map((r) =>
          r.id === rid
            ? {
                ...r,
                connection_state: 'ONLINE',
                ...(batteryVal !== undefined ? { battery_pct: batteryVal } : {}),
                ...(locState ? { localization_state: locState as RobotSummaryRecord['localization_state'] } : {}),
                ...(activeMap ? { reported_active_map_id: activeMap } : {}),
              }
            : r,
        ),
      )
    })
    let sessionTimer: number | null = null
    const offSession = signalRClient.subscribe('RobotSessionUpdated', () => {
      if (sessionTimer) window.clearTimeout(sessionTimer)
      sessionTimer = window.setTimeout(() => void loadRobots(), 800)
    })

    return () => {
      if (sessionTimer) window.clearTimeout(sessionTimer)
      offTelemetry()
      offSession()
      ids.forEach((id) => {
        void signalRClient.unsubscribeRobot(id)
      })
    }
  }, [onboardingRobotId, selectedRobotId, robots.length, loadRobots])

  const selectedRobot = useMemo(
    () => robots.find((r) => r.id === selectedRobotId) ?? null,
    [robots, selectedRobotId],
  )

  const onboardingRobot = useMemo(
    () => robots.find((r) => r.id === onboardingRobotId) ?? null,
    [robots, onboardingRobotId],
  )

  const robotsOnSameMapCount = useCallback(
    (mapId: string) =>
      robots.filter(
        (r) =>
          r.provisioning_state !== 'DECOMMISSIONED' &&
          (r.desired_active_map_id === mapId || r.reported_active_map_id === mapId),
      ).length,
    [robots],
  )

  const handleCreated = async (result: RobotProvisioningResult) => {
    setCreateOpen(false)
    setOnboardingPayload(result.device_json)
    setOnboardingRobotId(result.robot.id)
    await loadRobots()
  }

  const handleReissueCredentials = async (robot: RobotSummaryRecord) => {
    const result = await robotAdminApi.reissueCredentials(robot.id)
    setOnboardingPayload(result.device_json)
    setOnboardingRobotId(result.robot.id)
    await loadRobots()
  }

  const handleFactoryReset = async (robot: RobotSummaryRecord) => {
    const result = await robotAdminApi.factoryResetRobot(robot.id)
    setOnboardingPayload(result.device_json)
    setOnboardingRobotId(result.robot.id)
    await loadRobots()
  }

  const handleDecommission = async (robot: RobotSummaryRecord) => {
    await robotAdminApi.decommissionRobot(robot.id)
    await loadRobots()
  }

  return (
    <div className="min-h-full bg-[#f8f9fc] p-6">
      <div className="mx-auto max-w-7xl space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Quản lý Robot</h1>
            <p className="mt-0.5 text-sm text-slate-500">
              Quản lý hồ sơ robot, thiết lập kết nối, gán bản đồ hoạt động và cấu hình dòng xe.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/robots/3d"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50"
            >
              <Box className="h-4 w-4 text-sky-600" />
              Xem 3D Studio
            </Link>

            {pageTab === 'robots' && (
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-primary/90"
              >
                <Plus className="h-4 w-4" />
                Thêm robot
              </button>
            )}
          </div>
        </div>

        {/* Top Tabs */}
        <div className="flex gap-1 border-b border-slate-200">
          <button
            type="button"
            onClick={() => setPageTab('robots')}
            className={`border-b-2 px-4 py-2.5 text-sm font-medium transition ${
              pageTab === 'robots'
                ? 'border-primary text-primary'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Danh sách Robot ({robots.length})
          </button>
          <button
            type="button"
            onClick={() => setPageTab('models')}
            className={`border-b-2 px-4 py-2.5 text-sm font-medium transition ${
              pageTab === 'models'
                ? 'border-primary text-primary'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Dòng xe ({models.length})
          </button>
        </div>

        {pageTab === 'models' ? (
          <RobotModelsTab models={models} onRefresh={loadMeta} />
        ) : (
          <>
            {/* Filter Bar */}
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:grid-cols-2 lg:grid-cols-5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm tên hoặc số sê-ri..."
                  className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm"
                />
              </div>

              <select
                value={provisioningFilter}
                onChange={(e) => setProvisioningFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              >
                <option value="">Tất cả trạng thái hồ sơ</option>
                <option value="REGISTERED">Chờ kết nối lần đầu</option>
                <option value="ACTIVE">Đã kích hoạt</option>
                <option value="DECOMMISSIONED">Ngừng sử dụng</option>
              </select>

              <select
                value={connectionFilter}
                onChange={(e) => setConnectionFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              >
                <option value="">Tất cả kết nối</option>
                <option value="ONLINE">Trực tuyến</option>
                <option value="OFFLINE">Ngoại tuyến</option>
              </select>

              <select
                value={localizationFilter}
                onChange={(e) => setLocalizationFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              >
                <option value="">Tất cả định vị</option>
                <option value="LOCALIZED">Đã xác định vị trí</option>
                <option value="UNLOCALIZED">Chưa xác định vị trí</option>
              </select>

              <select
                value={floorFilter}
                onChange={(e) => setFloorFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              >
                <option value="">Tất cả tầng</option>
                {floors.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {error}
              </div>
            )}

            {/* Robot Table */}
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
              {loading ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  Đang tải danh sách robot...
                </div>
              ) : robots.length === 0 ? (
                <div className="p-12 text-center">
                  <Bot className="mx-auto h-10 w-10 text-slate-300" />
                  <p className="mt-3 text-sm font-medium text-slate-800">
                    Chưa có robot nào phù hợp
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Bấm &ldquo;Thêm robot&rdquo; để đăng ký xe mới hoặc thử xóa bộ lọc hiện tại.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500 uppercase">
                      <tr>
                        <th className="px-4 py-3">Robot</th>
                        <th className="px-4 py-3">Dòng xe</th>
                        <th className="px-4 py-3">Trạng thái</th>
                        <th className="px-4 py-3">Pin</th>
                        <th className="px-4 py-3">Bản đồ đang áp dụng</th>
                        <th className="px-4 py-3 text-right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {robots.map((robot) => {
                        const provMeta = getMetaLabel(PROVISIONING_STATE_META, robot.provisioning_state)
                        const connMeta = getMetaLabel(CONNECTION_STATE_META, robot.connection_state)
                        const locMeta = getMetaLabel(LOCALIZATION_STATE_META, robot.localization_state)
                        const activeMapId =
                          robot.reported_active_map_id ?? robot.desired_active_map_id
                        const activeMapLabel = activeMapId
                          ? mapNamesById[activeMapId] ?? 'Đã gán bản đồ'
                          : 'Chưa gán bản đồ'

                        return (
                          <tr
                            key={robot.id}
                            onClick={() => setSelectedRobotId(robot.id)}
                            className="cursor-pointer transition hover:bg-slate-50/80"
                          >
                            <td className="px-4 py-3.5">
                              <div className="font-semibold text-slate-900">{robot.name}</div>
                              <div className="text-xs text-slate-500">{robot.serial_number}</div>
                            </td>

                            <td className="px-4 py-3.5 text-slate-700">{robot.model_code}</td>

                            <td className="px-4 py-3.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-xs font-medium ${provMeta.toneClass}`}
                                >
                                  {provMeta.label}
                                </span>
                                {robot.provisioning_state === 'ACTIVE' && (
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${connMeta.toneClass}`}
                                  >
                                    {robot.connection_state === 'ONLINE' ? (
                                      <Wifi className="h-3 w-3" />
                                    ) : (
                                      <WifiOff className="h-3 w-3" />
                                    )}
                                    {connMeta.label}
                                  </span>
                                )}
                                {robot.connection_state === 'ONLINE' && activeMapId && (
                                  <span
                                    className={`rounded-full border px-2 py-0.5 text-xs font-medium ${locMeta.toneClass}`}
                                  >
                                    {locMeta.label}
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="px-4 py-3.5">
                              {robot.battery_pct != null ? (
                                <span className="inline-flex items-center gap-1 text-slate-700">
                                  <Battery className="h-4 w-4 text-slate-400" />
                                  {Math.round(robot.battery_pct)}%
                                </span>
                              ) : (
                                <span className="text-xs text-slate-400">—</span>
                              )}
                            </td>

                            <td className="px-4 py-3.5 text-xs text-slate-600">{activeMapLabel}</td>

                            <td
                              className="relative px-4 py-3.5 text-right"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-2">
                                {robot.provisioning_state === 'REGISTERED' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOnboardingPayload(null)
                                      setOnboardingRobotId(robot.id)
                                    }}
                                    className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
                                  >
                                    Hướng dẫn kết nối
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() =>
                                    setRowMenuId((prev) => (prev === robot.id ? null : robot.id))
                                  }
                                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                  aria-label="Tùy chọn"
                                >
                                  <MoreHorizontal className="h-4 w-4" />
                                </button>
                              </div>

                              {rowMenuId === robot.id && (
                                <div className="absolute right-4 top-11 z-20 w-56 rounded-xl border border-slate-200 bg-white p-1.5 text-left shadow-lg">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRowMenuId(null)
                                      setSelectedRobotId(robot.id)
                                    }}
                                    className="w-full rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"
                                  >
                                    Xem chi tiết &amp; gán bản đồ
                                  </button>
                                  {robot.provisioning_state === 'REGISTERED' && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRowMenuId(null)
                                        void handleReissueCredentials(robot)
                                      }}
                                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-amber-700 hover:bg-amber-50"
                                    >
                                      <KeyRound className="h-4 w-4" />
                                      {UI_ACTION_LABELS.REISSUE_CONFIG}
                                    </button>
                                  )}
                                </div>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Create Robot Modal */}
      <CreateRobotModal
        open={createOpen}
        models={models}
        onClose={() => setCreateOpen(false)}
        onCreated={handleCreated}
      />

      {/* 3-Step Onboarding Modal */}
      <OnboardingWizardModal
        open={Boolean(onboardingRobotId && onboardingRobot)}
        robot={onboardingRobot}
        connectionPayload={onboardingPayload}
        onClose={() => {
          setOnboardingRobotId(null)
          setOnboardingPayload(null)
        }}
        onGoToAssignMap={(robotId) => {
          setOnboardingRobotId(null)
          setOnboardingPayload(null)
          setSelectedRobotId(robotId)
        }}
      />

      {/* Robot Detail Drawer */}
      <RobotDetailDrawer
        robot={selectedRobot}
        floors={floors}
        robotsOnSameMapCount={robotsOnSameMapCount}
        onClose={() => setSelectedRobotId(null)}
        onRefresh={loadRobots}
        onOpenOnboarding={(robot) => {
          setOnboardingPayload(null)
          setOnboardingRobotId(robot.id)
        }}
        onReissueCredentials={handleReissueCredentials}
        onFactoryReset={handleFactoryReset}
        onDecommission={handleDecommission}
      />
    </div>
  )
}
