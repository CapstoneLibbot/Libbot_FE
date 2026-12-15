import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BatteryCharging,
  Bot,
  Check,
  ClipboardList,
  Clock3,
  MapPin,
  Radio,
  RefreshCw,
  Settings2,
  X,
} from 'lucide-react'

import LiveOccupancyMap from '@/features/maps/components/LiveOccupancyMap'
import {
  createRobotBatteryConfig,
  getActiveRobotBatteryConfig,
  getLatestRobotMapGrid,
  getLatestSavedRobotMap,
  getRobotRuntimes,
  getSavedRobotMapDetails,
} from '@/features/maps/api/runtimeApi'
import { getAuthSession } from '@/services/http/authTokens'
import type {
  LiveOccupancyGrid,
  RobotRuntime,
} from '@/features/maps/types/runtime'
import { signalRClient } from '@/features/maps/services/signalRClient'

const RUNTIME_ID = 'real'
const LIBBOT_ROBOT_ID = '8D3CE411-B0C6-474C-ABE4-8E312E008F07'

type RobotSettings = {
  chargeThreshold: number | null
}

const SAMPLE_CURRENT_TASK = {
  name: 'Tuần tra khu vực tầng 1',
  status: 'Đang thực hiện',
  location: 'Tầng 1',
  progress: '3 / 8 điểm',
  startedAt: '14:00',
}

function LibBotMonitorPage() {
  const [runtime, setRuntime] = useState<RobotRuntime | null>(null)
  const [savedGrid, setSavedGrid] = useState<LiveOccupancyGrid | null>(null)
  const [liveGrid, setLiveGrid] = useState<LiveOccupancyGrid | null>(null)
  const [mapName, setMapName] = useState('')
  const [loadingMap, setLoadingMap] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [mapError, setMapError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [robotSettings, setRobotSettings] = useState<RobotSettings>({ chargeThreshold: null })
  const [settingsDraft, setSettingsDraft] = useState('')
  const [batteryConfigError, setBatteryConfigError] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsError, setSettingsError] = useState<string | null>(null)
  const [settingsSaving, setSettingsSaving] = useState(false)

  const refreshRuntime = useCallback(async () => {
    try {
      const runtimes = await getRobotRuntimes()
      const realRuntime = runtimes.find(
        (item) => item.id.toLowerCase() === RUNTIME_ID && item.kind === 'REAL',
      )
      setRuntime(realRuntime ?? null)
      setError(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tải được trạng thái robot.')
    }
  }, [])

  const refreshLiveMap = useCallback(async () => {
    try {
      const grid = await getLatestRobotMapGrid()
      if (grid) {
        setLiveGrid(grid)
        setMapError(null)
      }
    } catch (cause) {
      setMapError(cause instanceof Error ? cause.message : 'Không tải được bản đồ trực tiếp.')
    }
  }, [])

  const refreshBatteryConfig = useCallback(async () => {
    try {
      const config = await getActiveRobotBatteryConfig()
      setRobotSettings({ chargeThreshold: config?.batteryThreshold ?? null })
      setBatteryConfigError(null)
    } catch (cause) {
      setBatteryConfigError(cause instanceof Error ? cause.message : 'Không thể tải ngưỡng cấu hình pin.')
    }
  }, [])

  const refresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.all([refreshRuntime(), refreshLiveMap(), refreshBatteryConfig()])
    setRefreshing(false)
  }, [refreshBatteryConfig, refreshLiveMap, refreshRuntime])

  useEffect(() => {
    void refreshRuntime()
    const timer = window.setInterval(() => void refreshRuntime(), 3000)
    return () => window.clearInterval(timer)
  }, [refreshRuntime])

  useEffect(() => {
    void refreshBatteryConfig()
  }, [refreshBatteryConfig])

  useEffect(() => {
    const unsubscribeTelemetry = signalRClient.subscribe<RobotRuntime>(
      'RobotTelemetryUpdated',
      (payload) => {
        if (payload.id.toLowerCase() === RUNTIME_ID) setRuntime(payload)
      },
    )
    const unsubscribeMap = signalRClient.subscribe<LiveOccupancyGrid>(
      'RobotMapUpdated',
      (grid) => setLiveGrid(grid),
    )
    void signalRClient.subscribeRuntime(RUNTIME_ID)

    return () => {
      unsubscribeTelemetry()
      unsubscribeMap()
      void signalRClient.unsubscribeRuntime(RUNTIME_ID)
    }
  }, [])

  useEffect(() => {
    let active = true
    const loadMap = async () => {
      setLoadingMap(true)
      setMapError(null)
      try {
        const activeMapId = runtime?.telemetry?.activeMapId
        const savedMap = activeMapId
          ? await getSavedRobotMapDetails(activeMapId)
          : await (async () => {
              const latest = await getLatestSavedRobotMap()
              return latest ? getSavedRobotMapDetails(latest.id) : null
            })()

        if (active) {
          setSavedGrid(savedMap?.grid ?? null)
          setMapName(savedMap?.map.name ?? '')
        }
      } catch (cause) {
        if (active) {
          setMapError(cause instanceof Error ? cause.message : 'Không tải được bản đồ đã lưu.')
        }
      } finally {
        if (active) setLoadingMap(false)
      }
    }

    void loadMap()
    return () => {
      active = false
    }
  }, [runtime?.telemetry?.activeMapId])

  useEffect(() => {
    void refreshLiveMap()
    const timer = window.setInterval(() => void refreshLiveMap(), 2000)
    return () => window.clearInterval(timer)
  }, [refreshLiveMap])

  const grid = liveGrid ?? savedGrid
  const telemetry = runtime?.telemetry
  const connected = Boolean(runtime?.connected && !runtime.stale)
  const lastSeen = runtime?.lastTelemetryAt ?? telemetry?.timestamp
  const position = useMemo(() => {
    const pose = telemetry?.pose
    return pose && Number.isFinite(pose.x) && Number.isFinite(pose.y)
      ? `${pose.x.toFixed(2)}, ${pose.y.toFixed(2)} m`
      : 'Chưa có dữ liệu vị trí'
  }, [telemetry?.pose])

  return (
    <div className="flex min-h-full flex-col bg-[#f9f7fd]">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#e1e2e8] bg-white px-5 py-5 sm:px-8">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#17181c]">LibBot</h1>
            <p className="mt-0.5 text-sm text-[#596174]">Theo dõi vị trí robot trên bản đồ thực tế</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={refreshing}
          className="flex h-10 items-center gap-2 rounded-lg border border-[#d7d9e2] bg-white px-4 text-sm font-medium text-[#3f4654] transition hover:bg-[#f1eff5] disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          Làm mới
        </button>
      </header>

      <main className="flex flex-1 flex-col gap-5 p-5 sm:p-8">
        {error && (
          <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            Không thể cập nhật trạng thái robot: {error}
          </div>
        )}

        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatusCard
            icon={<Radio className="h-4 w-4" />}
            label="Kết nối"
            value={connected ? 'Đang trực tuyến' : 'Mất kết nối'}
            tone={connected ? 'green' : 'red'}
          />
          <StatusCard
            icon={<MapPin className="h-4 w-4" />}
            label="Vị trí (X, Y)"
            value={position}
          />
          <StatusCard
            icon={<Bot className="h-4 w-4" />}
            label="Hướng robot"
            value={typeof telemetry?.pose?.yaw === 'number'
              ? `${((telemetry.pose.yaw * 180) / Math.PI).toFixed(1)}°`
              : '—'}
          />
          <StatusCard
            icon={<BatteryCharging className="h-4 w-4" />}
            label="Pin"
            value={typeof telemetry?.battery === 'number' ? `${Math.round(telemetry.battery)}%` : '—'}
            hint={batteryConfigError
              ? 'Không thể tải ngưỡng cấu hình'
              : robotSettings.chargeThreshold == null
                ? 'Chưa có ngưỡng cấu hình'
                : `Ngưỡng cấu hình: ${robotSettings.chargeThreshold}%`}
            onClick={() => {
              setSettingsDraft(robotSettings.chargeThreshold == null ? '' : String(robotSettings.chargeThreshold))
              setSettingsError(null)
              setSettingsOpen(true)
            }}
          />
        </section>

        <section className="rounded-xl border border-[#e1e2e8] bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <ClipboardList className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-semibold text-[#20232b]">Nhiệm vụ đang thực hiện</h2>
                <p className="mt-1 text-xs text-amber-700">
                  Dữ liệu minh họa · chưa kết nối API nhiệm vụ
                </p>
              </div>
            </div>
            <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
              {SAMPLE_CURRENT_TASK.status}
            </span>
          </div>
          <h3 className="mt-4 text-base font-semibold text-[#20232b]">{SAMPLE_CURRENT_TASK.name}</h3>
          <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
            <TaskDetail icon={<MapPin className="h-4 w-4" />} label="Khu vực" value={SAMPLE_CURRENT_TASK.location} />
            <TaskDetail icon={<ClipboardList className="h-4 w-4" />} label="Tiến độ" value={SAMPLE_CURRENT_TASK.progress} />
            <TaskDetail icon={<Clock3 className="h-4 w-4" />} label="Bắt đầu" value={SAMPLE_CURRENT_TASK.startedAt} />
          </div>
        </section>

        <section className="min-h-[520px] flex-1 overflow-hidden rounded-xl border border-[#dedee5] bg-[#101820] shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#141419] px-4 py-3 text-white sm:px-5">
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold">{mapName || 'Bản đồ robot'}</h2>
              <p className="mt-0.5 text-xs text-[#a2a3ad]">
                {lastSeen
                  ? `Cập nhật vị trí: ${new Date(lastSeen).toLocaleString('vi-VN')}`
                  : 'Đang chờ dữ liệu vị trí từ robot'}
              </p>
            </div>
            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${connected ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'}`}>
              {connected ? 'REAL · LIVE' : 'REAL · OFFLINE'}
            </span>
          </div>

          {loadingMap && !grid ? (
            <div className="grid min-h-[460px] place-items-center text-sm text-slate-300">Đang tải bản đồ...</div>
          ) : grid ? (
            <LiveOccupancyMap
              grid={grid}
              robot={connected ? telemetry?.pose : undefined}
              orientVertically
            />
          ) : (
            <div className="grid min-h-[460px] place-items-center px-6 text-center text-sm text-slate-300">
              <div>
                <p className="font-medium text-white">Chưa có bản đồ thực tế</p>
                <p className="mt-2">Robot chưa có bản đồ đã lưu hoặc dữ liệu bản đồ trực tiếp.</p>
              </div>
            </div>
          )}
        </section>

        {mapError && (
          <p role="status" className="text-sm text-amber-700">
            Không thể cập nhật bản đồ trực tiếp: {mapError}
          </p>
        )}
      </main>

      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSettingsOpen(false)
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="robot-charge-settings-title"
            className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl"
            onSubmit={async (event) => {
              event.preventDefault()
              const threshold = Number(settingsDraft)
              if (!Number.isInteger(threshold) || threshold < 0 || threshold > 100) {
                setSettingsError('Ngưỡng pin phải là số nguyên từ 0 đến 100.')
                return
              }
              const accountId = getAuthSession()?.id
              if (!accountId) {
                setSettingsError('Không thể xác định mã tài khoản từ token đăng nhập.')
                return
              }
              setSettingsSaving(true)
              setSettingsError(null)
              try {
                const config = await createRobotBatteryConfig(accountId, LIBBOT_ROBOT_ID, threshold)
                setRobotSettings({ chargeThreshold: config.batteryThreshold })
                setBatteryConfigError(null)
                setSettingsOpen(false)
              } catch (cause) {
                setSettingsError(cause instanceof Error ? cause.message : 'Không thể lưu cài đặt tự sạc.')
              } finally {
                setSettingsSaving(false)
              }
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-primary">
                  <Settings2 className="h-5 w-5" />
                  <h2 id="robot-charge-settings-title" className="text-lg font-semibold text-[#20232b]">
                    Cài đặt tự sạc
                  </h2>
                </div>
                <p className="mt-1 text-sm text-[#687386]">Cấu hình ngưỡng pin cho robot LibBot.</p>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Đóng cài đặt"
                className="rounded-md p-1 text-[#737b8c] hover:bg-[#f1eff5]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5">
              <label htmlFor="charge-threshold" className="block text-sm font-medium text-[#20232b]">
                Ngưỡng pin (%)
              </label>
              <div className="mt-2 flex items-center gap-3">
                <input
                  id="charge-threshold"
                  type="range"
                  min="0"
                  max="100"
                  value={Number(settingsDraft) || 0}
                  onChange={(event) => setSettingsDraft(event.target.value)}
                  className="h-2 min-w-0 flex-1 cursor-pointer accent-primary"
                />
                <div className="relative w-24 shrink-0">
                  <input
                    className="battery-threshold-input h-10 w-full rounded-md border border-[#d7d9e2] px-3 pr-9 text-right text-sm outline-none focus:border-primary"
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    required
                    value={settingsDraft}
                    onChange={(event) => {
                      const value = event.target.value
                      if (value === '') {
                        setSettingsDraft('')
                        return
                      }
                      const nextValue = Number(value)
                      if (nextValue > 100) {
                        setSettingsDraft('100')
                      } else if (nextValue < 0) {
                        setSettingsDraft('0')
                      } else if (Number.isFinite(nextValue)) {
                        setSettingsDraft(value)
                      }
                    }}
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-[#687386]">%</span>
                </div>
              </div>
              <p className="mt-2 text-xs text-[#687386]">
                Nhập số nguyên từ 0 đến 100. Robot sẽ được cài đặt đi sạc khi pin còn {settingsDraft || '—'}%.
              </p>
            </div>

            {settingsError && <p role="alert" className="mt-3 text-sm text-rose-700">{settingsError}</p>}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                disabled={settingsSaving}
                className="h-10 rounded-lg border border-[#d7d9e2] px-4 text-sm font-medium text-[#3f4654] hover:bg-[#f1eff5]"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={settingsSaving || settingsDraft === '' || !Number.isInteger(Number(settingsDraft))
                  || Number(settingsDraft) < 0 || Number(settingsDraft) > 100}
                className="flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                {settingsSaving ? 'Đang lưu...' : 'Lưu cài đặt'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

function StatusCard({
  icon,
  label,
  value,
  tone,
  hint,
  onClick,
}: {
  icon: React.ReactNode
  label: string
  value: string
  tone?: 'green' | 'red'
  hint?: string
  onClick?: () => void
}) {
  const toneClass = tone === 'green'
    ? 'text-emerald-700'
    : tone === 'red'
      ? 'text-rose-700'
      : 'text-[#20232b]'

  const content = (
    <>
      <div className="flex items-center gap-2 text-xs font-medium text-[#737b8c]">
        <span className="text-primary">{icon}</span>
        {label}
      </div>
      <p className={`mt-2 truncate text-sm font-semibold ${toneClass}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-[#737b8c]">{hint}</p>}
    </>
  )
  const className = `w-full rounded-xl border border-[#e1e2e8] bg-white p-4 text-left shadow-sm ${onClick ? 'transition hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary' : ''}`

  return onClick
    ? <button type="button" onClick={onClick} className={className}>{content}</button>
    : <div className={className}>{content}</div>
}

function TaskDetail({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode
  label: string
  value: string
}) {
  return (
    <div className="flex items-center gap-2 text-[#596174]">
      <span className="text-primary">{icon}</span>
      <span className="text-xs">{label}:</span>
      <span className="font-medium text-[#20232b]">{value}</span>
    </div>
  )
}

export default LibBotMonitorPage
