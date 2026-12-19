import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { authenticatedFetch } from '@/services/http/authTokens'
import { formatProjectTime } from '@/lib/dateTime'
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bot,
  CheckCircle2,
  Gauge,
  Map as MapIcon,
  Power,
  RotateCcw,
  RotateCw,
  Save,
  ShieldCheck,
  Square,
} from 'lucide-react'
import { Link } from 'react-router'

import LiveOccupancyMap from '../../features/maps/components/LiveOccupancyMap'
import RealtimeCamera from '../../features/maps/components/RealtimeCamera'
import { signalRClient } from '../../features/maps/services/signalRClient'
import type { LiveOccupancyGrid, Pose2D, RobotRuntime } from '../../features/maps/types/runtime'
import { robotAdminApi } from '../../features/robots/api/robotAdminApi'
import type { RobotSessionSnapshot, RobotSummaryRecord } from '../../features/robots/types/robotAdmin'

type FloorOption = {
  id: string
  name: string
  floorNumber?: number
}

const HELD_KEYS = new Set(['w', 's', 'a', 'd', 'q', 'e'])

function messageOf(error: unknown) {
  return error instanceof Error
    ? error.message
    : 'Không thể thực hiện yêu cầu.'
}

function CreateMap() {
  const [floors, setFloors] = useState<FloorOption[]>([])
  const [selectedFloorId, setSelectedFloorId] = useState('')
  const [robots, setRobots] = useState<RobotSummaryRecord[]>([])
  const [selectedRobotId, setSelectedRobotId] = useState('')
  const [session, setSession] = useState<RobotSessionSnapshot | null>(null)
  const [mapPose, setMapPose] = useState<Pose2D | undefined>(undefined)
  const [grid, setGrid] = useState<LiveOccupancyGrid | null>(null)
  const [speed, setSpeed] = useState(0.2)
  const [mapName, setMapName] = useState('Bản đồ LibBot')
  const [activeDraftMapId, setActiveDraftMapId] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [noticeTone, setNoticeTone] = useState<'info' | 'success' | 'error'>('info')
  const [busy, setBusy] = useState(false)

  const held = useRef(new Set<string>())
  const selectedRobotIdRef = useRef('')
  selectedRobotIdRef.current = selectedRobotId

  const showNotice = useCallback(
    (message: string, tone: 'info' | 'success' | 'error' = 'info') => {
      setNotice(message)
      setNoticeTone(tone)
    },
    [],
  )

  const loadInitialData = useCallback(async () => {
    try {
      const [floorsRes, activeRobots] = await Promise.all([
        authenticatedFetch('/api/floors').then(async (r) => {
          if (!r.ok) return []
          return (await r.json()) as FloorOption[]
        }).catch(() => []),
        robotAdminApi.listRobots({ provisioningState: 'ACTIVE' }).catch(() => []),
      ])
      setFloors(floorsRes)
      if (!selectedFloorId && floorsRes.length > 0) {
        setSelectedFloorId(floorsRes[0].id)
      }
      setRobots(activeRobots)
      if (!selectedRobotId && activeRobots.length > 0) {
        const preferred = activeRobots.find((r) => r.connection_state === 'ONLINE') ?? activeRobots[0]
        setSelectedRobotId(preferred.id)
      }
    } catch (error) {
      showNotice(messageOf(error), 'error')
    }
  }, [selectedFloorId, selectedRobotId, showNotice])

  useEffect(() => {
    void loadInitialData()
  }, [loadInitialData])

  const selectedRobot = useMemo(
    () => robots.find((r) => r.id === selectedRobotId) ?? null,
    [robots, selectedRobotId],
  )

  const connected = session
    ? session.connectionState === 'ONLINE'
    : selectedRobot?.connection_state === 'ONLINE'
  const navActive = Boolean(session?.navigationActive)
  const mappingActive = Boolean(session?.mappingActive)
  const batteryPct = session?.batteryPct ?? selectedRobot?.battery_pct ?? null
  const maxLinearSpeed = selectedRobot?.effective_params?.max_linear_speed ?? 0.5
  const maxAngularSpeed = selectedRobot?.effective_params?.max_angular_speed ?? 1.0

  const stopManual = useCallback(async () => {
    held.current.clear()
    const rid = selectedRobotIdRef.current
    if (!rid) return
    try {
      await signalRClient.sendManualVelocity(rid, 0, 0, 0)
    } catch {
      // Dead-man switch on robot stops motion automatically within 0.3-0.5s
    }
  }, [])

  useEffect(() => {
    if (!selectedRobotId) {
      setSession(null)
      return
    }
    void signalRClient.subscribeRobot(selectedRobotId)
    const offSession = signalRClient.subscribe<RobotSessionSnapshot>(
      'RobotSessionUpdated',
      (payload) => {
        if (payload.robotId === selectedRobotId) {
          setSession(payload)
        }
      },
    )
    const offTelemetry = signalRClient.subscribe<RobotRuntime>(
      'RobotTelemetryUpdated',
      (payload) => {
        if (payload.id.toLowerCase() === selectedRobotId.toLowerCase() && payload.telemetry?.pose) {
          setMapPose(payload.telemetry.pose)
        }
      },
    )
    const offMap = signalRClient.subscribe<LiveOccupancyGrid>(
      'RobotMapUpdated',
      (payload) => {
        setGrid(payload)
      },
    )

    return () => {
      offSession()
      offTelemetry()
      offMap()
      void signalRClient.unsubscribeRobot(selectedRobotId)
      void stopManual()
    }
  }, [selectedRobotId, stopManual])

  useEffect(() => {
    const release = () => {
      if (held.current.size > 0) {
        void stopManual()
      }
    }

    const keyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return
      }
      const key = event.key.toLowerCase()
      if (!HELD_KEYS.has(key)) return
      event.preventDefault()
      held.current.add(key)
    }

    const keyUp = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase()
      if (!HELD_KEYS.has(key)) return
      held.current.delete(key)
      if (held.current.size === 0) {
        void stopManual()
      }
    }

    window.addEventListener('blur', release)
    window.addEventListener('keydown', keyDown)
    window.addEventListener('keyup', keyUp)
    document.addEventListener('visibilitychange', release)

    return () => {
      window.removeEventListener('blur', release)
      window.removeEventListener('keydown', keyDown)
      window.removeEventListener('keyup', keyUp)
      document.removeEventListener('visibilitychange', release)
    }
  }, [stopManual])

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!connected || !selectedRobotId || held.current.size === 0) {
        return
      }
      const keys = held.current
      const clampedLinear = Math.min(speed, maxLinearSpeed)
      const vx = (Number(keys.has('w')) - Number(keys.has('s'))) * clampedLinear
      const vy = (Number(keys.has('a')) - Number(keys.has('d'))) * clampedLinear
      const wz = (Number(keys.has('q')) - Number(keys.has('e'))) * Math.min(maxAngularSpeed, clampedLinear * 2.5)

      void signalRClient.sendManualVelocity(selectedRobotId, vx, vy, wz).catch((error) => {
        showNotice(messageOf(error), 'error')
        void stopManual()
      })
    }, 120)

    return () => window.clearInterval(timer)
  }, [connected, maxAngularSpeed, maxLinearSpeed, selectedRobotId, showNotice, speed, stopManual])

  const handleStartMapping = async () => {
    if (!selectedFloorId || !selectedRobotId || !mapName.trim()) return
    setBusy(true)
    setNotice('')
    try {
      let draftId = activeDraftMapId
      if (!draftId) {
        const createRes = await authenticatedFetch(`/api/floors/${selectedFloorId}/maps`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: mapName.trim(),
            sourceRobotId: selectedRobotId,
          }),
        })
        if (!createRes.ok) {
          const err = (await createRes.json().catch(() => ({}))) as { message?: string }
          throw new Error(err.message ?? `Không thể tạo bản đồ nháp (HTTP ${createRes.status}).`)
        }
        const created = (await createRes.json()) as { id: string }
        draftId = created.id
        setActiveDraftMapId(draftId)
      }

      await robotAdminApi.startMapping(selectedRobotId, draftId)
      showNotice('Đã tạo bản đồ DRAFT và gửi lệnh bật SLAM. Hãy lái robot đi quét kín khu vực.', 'success')
    } catch (error) {
      showNotice(messageOf(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleFinishMapping = async () => {
    if (!selectedRobotId || !activeDraftMapId) return
    setBusy(true)
    showNotice('Đang kết thúc quét SLAM, lưu tạm trên robot và upload .pgm/.yaml về Backend…')
    try {
      await stopManual()
      await robotAdminApi.finishMapping(selectedRobotId, activeDraftMapId)
      setActiveDraftMapId(null)
      showNotice(
        'Đã gửi lệnh hoàn tất quét. Khi upload xong, bản đồ sẽ chuyển sang READY để gắn điểm và kích hoạt.',
        'success',
      )
    } catch (error) {
      showNotice(messageOf(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  const pointerDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
    key: string,
  ) => {
    event.preventDefault()
    held.current.add(key)
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const pointerUp = (key: string) => {
    held.current.delete(key)
    if (held.current.size === 0) {
      void stopManual()
    }
  }

  const controlsDisabled = !selectedRobotId || !connected || busy

  const manualButton = (
    key: string,
    label: string,
    icon: React.ReactNode,
  ) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={controlsDisabled}
      onPointerDown={(event) => pointerDown(event, key)}
      onPointerUp={() => pointerUp(key)}
      onPointerCancel={() => pointerUp(key)}
      onLostPointerCapture={() => pointerUp(key)}
      className="flex h-12 select-none items-center justify-center border border-[#d9dce5] bg-white text-[#3f4654] shadow-sm hover:border-primary hover:bg-primary/5 hover:text-primary disabled:bg-[#f1f2f4] disabled:text-[#a3a8b2]"
    >
      {icon}
    </button>
  )

  return (
    <div className="min-h-full bg-[#f9f7fd] p-5 sm:p-8">
      <div className="mx-auto max-w-[1600px] space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <Link
              to="/maps"
              aria-label="Quay lại danh sách bản đồ"
              className="mt-0.5 flex h-9 w-9 items-center justify-center border border-[#d9dce5] bg-white text-[#596174] hover:border-primary hover:text-primary"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>

            <div>
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary/10">
                  <MapIcon className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-[#17181c]">
                    Quét bản đồ SLAM
                  </h1>
                  <p className="mt-0.5 text-sm text-[#596174]">
                    Chọn Tầng & Robot ACTIVE để quét bản đồ mới (DRAFT → READY).
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div
            className={`inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold ${
              connected
                ? 'bg-[#d9f7e7] text-[#087443]'
                : 'bg-[#fee8e8] text-[#b42318]'
            }`}
          >
            <span className="relative flex h-2 w-2">
              {connected && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-50" />
              )}
              <span className="relative inline-flex h-2 w-2 rounded-full bg-current" />
            </span>
            {connected ? 'ROBOT ĐANG ONLINE' : 'ROBOT OFFLINE'}
          </div>
        </div>

        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <section className="min-w-0 overflow-hidden border border-[#d9dce5] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#d9dce5] px-5 py-4">
              <div>
                <h2 className="font-semibold text-[#252933]">Bản đồ trực tiếp (SLAM)</h2>
                <p className="mt-1 text-xs text-[#747b8b]">
                  {grid
                    ? `Cập nhật ${formatProjectTime(grid.timestamp)}`
                    : 'Đang chờ dữ liệu SLAM'}
                </p>
              </div>

              <span
                className={`rounded-full px-2.5 py-1 text-[10px] font-bold tracking-wide ${
                  mappingActive
                    ? 'bg-[#d9f7e7] text-[#087443]'
                    : navActive
                      ? 'bg-[#e3efff] text-primary'
                      : 'bg-[#eef0f3] text-[#596174]'
                }`}
              >
                {mappingActive
                  ? 'SLAM ĐANG CHẠY'
                  : navActive
                    ? 'NAV2 ĐANG CHẠY'
                    : 'SẴN SÀNG QUÉT'}
              </span>
            </div>

            <div className="grid gap-4 p-4 2xl:grid-cols-[minmax(0,1.25fr)_minmax(300px,.75fr)]">
              <LiveOccupancyMap
                grid={grid}
                orientVertically
                robot={mapPose}
                mappingActive={mappingActive}
              />
              <RealtimeCamera
                runtimeId={selectedRobotId}
                connected={connected}
                mappingActive={mappingActive}
              />
            </div>

            <div className="grid gap-3 border-t border-[#d9dce5] bg-[#f8f9fb] px-5 py-3 text-sm sm:grid-cols-3">
              <div>
                <span className="text-xs text-[#747b8b]">Vị trí</span>
                <p className="mt-0.5 font-mono font-semibold text-[#252933]">
                  {mapPose
                    ? `${mapPose.x.toFixed(2)} m, ${mapPose.y.toFixed(2)} m`
                    : '—'}
                </p>
              </div>
              <div>
                <span className="text-xs text-[#747b8b]">Hướng</span>
                <p className="mt-0.5 font-mono font-semibold text-[#252933]">
                  {mapPose
                    ? `${((mapPose.yaw * 180) / Math.PI).toFixed(0)}°`
                    : '—'}
                </p>
              </div>
              <div>
                <span className="text-xs text-[#747b8b]">Pin</span>
                <p className="mt-0.5 font-mono font-semibold text-[#252933]">
                  {batteryPct == null
                    ? '—'
                    : `${batteryPct.toFixed(0)}%`}
                </p>
              </div>
            </div>
          </section>

          <aside className="space-y-4">
            <section className="border border-[#d9dce5] bg-white p-4 space-y-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" />
                <h2 className="font-semibold text-[#252933]">1. Ngữ cảnh quét bản đồ</h2>
              </div>

              <label className="block text-xs font-medium text-[#596174]">
                Tầng (FLOOR)
                <select
                  value={selectedFloorId}
                  onChange={(e) => setSelectedFloorId(e.target.value)}
                  className="mt-1 h-10 w-full border border-[#d9dce5] bg-white px-3 text-sm text-[#252933] outline-none focus:border-primary"
                >
                  <option value="">Chọn tầng</option>
                  {floors.map((floor) => (
                    <option key={floor.id} value={floor.id}>
                      {floor.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-medium text-[#596174]">
                Robot đi quét (ACTIVE)
                <select
                  value={selectedRobotId}
                  onChange={(e) => setSelectedRobotId(e.target.value)}
                  className="mt-1 h-10 w-full border border-[#d9dce5] bg-white px-3 text-sm text-[#252933] outline-none focus:border-primary"
                >
                  <option value="">Chọn robot</option>
                  {robots.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.connection_state})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-medium text-[#596174]">
                Tên bản đồ mới
                <input
                  value={mapName}
                  onChange={(event) => setMapName(event.target.value)}
                  maxLength={120}
                  placeholder="Nhập tên bản đồ"
                  className="mt-1 h-10 w-full border border-[#d9dce5] bg-white px-3 text-sm text-[#252933] outline-none focus:border-primary"
                />
              </label>

              <div className="grid grid-cols-1 gap-2 pt-1">
                <button
                  type="button"
                  disabled={!selectedFloorId || !selectedRobotId || !connected || !mapName.trim() || mappingActive || busy}
                  onClick={() => void handleStartMapping()}
                  className="flex h-10 items-center justify-center gap-2 bg-primary px-3 text-sm font-semibold text-white hover:bg-primary/90 disabled:opacity-50"
                >
                  <Power className="h-4 w-4" />
                  Bắt đầu quét SLAM (DRAFT)
                </button>

                <button
                  type="button"
                  disabled={!selectedRobotId || !connected || !activeDraftMapId || busy}
                  onClick={() => void handleFinishMapping()}
                  className="flex h-10 items-center justify-center gap-2 bg-[#087443] px-3 text-sm font-semibold text-white hover:bg-[#066139] disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  Kết thúc &amp; Lưu bản đồ (READY)
                </button>
              </div>
            </section>

            <section className="border border-[#d9dce5] bg-white p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Bot className="h-4 w-4 text-primary" />
                  <h2 className="font-semibold text-[#252933]">2. Lái tay qua SignalR</h2>
                </div>
                <button
                  type="button"
                  disabled={controlsDisabled}
                  onClick={() => void stopManual()}
                  className="inline-flex items-center gap-1 border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                >
                  <Square className="h-3 w-3" />
                  Dừng
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {manualButton('q', 'Xoay trái', <RotateCcw className="h-5 w-5" />)}
                {manualButton('w', 'Tiến', <ArrowUp className="h-5 w-5" />)}
                {manualButton('e', 'Xoay phải', <RotateCw className="h-5 w-5" />)}
                {manualButton('a', 'Sang trái', <ArrowLeft className="h-5 w-5" />)}
                {manualButton('s', 'Lùi', <ArrowDown className="h-5 w-5" />)}
                {manualButton('d', 'Sang phải', <ArrowRight className="h-5 w-5" />)}
              </div>

              <div className="mt-4 space-y-2">
                <label
                  htmlFor="robot-speed"
                  className="flex items-center justify-between text-xs text-[#596174]"
                >
                  <span className="flex items-center gap-1.5">
                    <Gauge className="h-3.5 w-3.5" />
                    Tốc độ tối đa
                  </span>
                  <strong className="font-mono text-[#252933]">
                    {speed.toFixed(2)} m/s
                  </strong>
                </label>
                <input
                  id="robot-speed"
                  type="range"
                  min={0.05}
                  max={maxLinearSpeed}
                  step={0.05}
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                  className="w-full accent-primary"
                />
                <p className="text-[11px] text-[#747b8b]">
                  Hỗ trợ phím W/A/S/D (tiến/lùi/ngang) &amp; Q/E (xoay). Thả tay tự phanh sau 0.3–0.5s.
                </p>
              </div>
            </section>
          </aside>
        </div>

        {notice && (
          <div
            role={noticeTone === 'error' ? 'alert' : 'status'}
            className={`flex items-start gap-3 border px-4 py-3 text-sm ${
              noticeTone === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : noticeTone === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            {noticeTone === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{notice}</span>
          </div>
        )}
      </div>
    </div>
  )
}

export default CreateMap
