import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Gamepad2,
  Loader2,
  OctagonAlert,
  Play,
  Trash2,
} from 'lucide-react'
import { mapAdminApi } from '@/features/maps/api/mapAdminApi'
import { robotAdminApi } from '@/features/robots/api/robotAdminApi'
import { signalRClient } from '@/features/maps/services/signalRClient'
import RealtimeCamera from '@/features/maps/components/RealtimeCamera'
import { MapVectorOverlay } from '@/features/maps/components/MapVectorOverlay'
import type { FloorOption, RobotSummaryRecord } from '@/features/robots/types/robotAdmin'

interface LiveSlamGrid {
  width: number
  height: number
  resolution: number
  origin?: { x: number; y: number; yaw?: number }
  data: number[]
}

export default function CreateMap() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const initialFloorId = searchParams.get('floorId') ?? ''
  const initialMapId = searchParams.get('mapId') ?? ''

  const [floors, setFloors] = useState<FloorOption[]>([])
  const [robots, setRobots] = useState<RobotSummaryRecord[]>([])
  const [selectedFloorId, setSelectedFloorId] = useState(initialFloorId)
  const [selectedRobotId, setSelectedRobotId] = useState('')
  const [mapName, setMapName] = useState('')
  const [draftMapId, setDraftMapId] = useState(initialMapId)

  const [scanning, setScanning] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const [showCamera, setShowCamera] = useState(false)
  const [showDrive, setShowDrive] = useState(true)
  const [error, setError] = useState('')

  const [grid, setGrid] = useState<LiveSlamGrid | null>(null)
  const [robotPose, setRobotPose] = useState<{ x: number; y: number; yaw: number } | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const loadInitial = useCallback(async () => {
    try {
      const [floorList, robotList] = await Promise.all([
        mapAdminApi.listFloors(),
        robotAdminApi.listRobots({ provisioningState: 'ACTIVE', connectionState: 'ONLINE' }),
      ])
      setFloors(floorList)
      const onlineRobots = Array.isArray(robotList) ? robotList : []
      setRobots(onlineRobots)
      if (!selectedFloorId && floorList.length > 0) setSelectedFloorId(floorList[0].id)
      if (onlineRobots.length > 0) setSelectedRobotId(onlineRobots[0].id)
      if (initialMapId) {
        const existing = await mapAdminApi.getMap(initialMapId)
        setMapName(existing.name)
        setSelectedFloorId(existing.floorId)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu khởi tạo.')
    }
  }, [initialMapId, selectedFloorId])

  useEffect(() => {
    void loadInitial()
  }, [loadInitial])

  // SignalR live SLAM grid & telemetry
  useEffect(() => {
    if (!selectedRobotId) return
    void signalRClient.subscribeRobot(selectedRobotId)

    const offMap = signalRClient.subscribe<Record<string, unknown>>('RobotMapUpdated', (payload) => {
      const w = Number(payload.width ?? 0)
      const h = Number(payload.height ?? 0)
      const data = Array.isArray(payload.data) ? (payload.data as number[]) : []
      if (w > 0 && h > 0 && data.length > 0) {
        const originObj = payload.origin as LiveSlamGrid['origin'] | undefined
        const ox = typeof payload.originX === 'number' ? payload.originX : originObj?.x ?? 0
        const oy = typeof payload.originY === 'number' ? payload.originY : originObj?.y ?? 0
        const oyaw = typeof payload.originYaw === 'number' ? payload.originYaw : originObj?.yaw ?? 0
        setGrid({
          width: w,
          height: h,
          resolution: Number(payload.resolution ?? 0.05),
          origin: { x: ox, y: oy, yaw: oyaw },
          data,
        })
      }
    })

    const offTel = signalRClient.subscribe<Record<string, unknown>>(
      'RobotTelemetryUpdated',
      (payload) => {
        if (payload.robotId && payload.robotId !== selectedRobotId) return
        const pose = payload.pose as { x?: number; y?: number; yaw?: number } | undefined
        if (pose && typeof pose.x === 'number' && typeof pose.y === 'number') {
          setRobotPose({ x: pose.x, y: pose.y, yaw: Number(pose.yaw ?? 0) })
        }
      },
    )

    return () => {
      offMap()
      offTel()
      void signalRClient.unsubscribeRobot(selectedRobotId)
    }
  }, [selectedRobotId])

  // Draw live SLAM OccupancyGrid onto Canvas
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !grid) return
    canvas.width = grid.width
    canvas.height = grid.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const imageData = ctx.createImageData(grid.width, grid.height)
    for (let y = 0; y < grid.height; y++) {
      const srcRow = grid.height - 1 - y
      for (let x = 0; x < grid.width; x++) {
        const val = grid.data[srcRow * grid.width + x] ?? -1
        const color = val < 0 ? 205 : val >= 50 ? 30 : 248
        const idx = (y * grid.width + x) * 4
        imageData.data[idx] = color
        imageData.data[idx + 1] = color
        imageData.data[idx + 2] = color
        imageData.data[idx + 3] = 255
      }
    }
    ctx.putImageData(imageData, 0, 0)
  }, [grid])

  // Keyboard WASD manual drive while scanning
  useEffect(() => {
    if (!scanning || !selectedRobotId) return
    const send = (lx: number, az: number) => {
      void signalRClient.sendManualVelocity(selectedRobotId, lx, 0, az)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'w' || e.key === 'ArrowUp') send(0.3, 0)
      if (e.key === 's' || e.key === 'ArrowDown') send(-0.25, 0)
      if (e.key === 'a' || e.key === 'ArrowLeft') send(0, 0.6)
      if (e.key === 'd' || e.key === 'ArrowRight') send(0, -0.6)
    }
    const onKeyUp = () => send(0, 0)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [scanning, selectedRobotId])

  const selectedRobot = useMemo(
    () => robots.find((r) => r.id === selectedRobotId) ?? null,
    [robots, selectedRobotId],
  )

  const handleStartScan = async () => {
    if (!selectedFloorId || !selectedRobotId) {
      setError('Vui lòng chọn Tầng và Robot trực tuyến để bắt đầu quét.')
      return
    }
    if (!draftMapId && !mapName.trim()) {
      setError('Vui lòng nhập tên bản đồ mới.')
      return
    }
    setError('')
    try {
      let mapId = draftMapId
      if (!mapId) {
        const created = await mapAdminApi.createDraftMap(selectedFloorId, {
          name: mapName.trim(),
          sourceRobotId: selectedRobotId,
        })
        mapId = created.id
        setDraftMapId(mapId)
      }
      setGrid(null)
      await robotAdminApi.startMapping(selectedRobotId, mapId)
      setScanning(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể bắt đầu quét bản đồ.')
    }
  }

  const handleFinishScan = async () => {
    if (!selectedRobotId || !draftMapId) return
    setFinishing(true)
    setError('')
    try {
      await robotAdminApi.finishMapping(selectedRobotId, draftMapId)
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 1000))
        const updated = await mapAdminApi.getMap(draftMapId)
        if (updated.status === 'READY') {
          navigate(`/maps/${draftMapId}`)
          return
        }
      }
      setError('Robot đang tải bản đồ lên máy chủ. Vui lòng kiểm tra lại trong Danh sách bản đồ.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể hoàn tất lưu bản đồ.')
    } finally {
      setFinishing(false)
    }
  }

  const handleDiscardDraft = async () => {
    if (selectedRobotId && scanning) {
      await robotAdminApi.stopMapping(selectedRobotId).catch(() => undefined)
    }
    if (draftMapId) {
      await mapAdminApi.deleteMap(draftMapId).catch(() => undefined)
    }
    setScanning(false)
    setGrid(null)
    setDraftMapId('')
    navigate('/maps')
  }

  const handleBack = async () => {
    if (selectedRobotId && scanning) {
      await robotAdminApi.stopMapping(selectedRobotId).catch(() => undefined)
    }
    navigate('/maps')
  }

  const driveBurst = (lx: number, az: number) => {
    if (!selectedRobotId) return
    void signalRClient.sendManualVelocity(selectedRobotId, lx, 0, az)
  }

  return (
    <div className="flex h-full flex-col bg-slate-950 text-white">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-5 py-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại
          </button>
          <h1 className="text-sm font-semibold">Trình quét bản đồ mới</h1>
          {scanning && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              Đang quét không gian
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!scanning ? (
            <button
              type="button"
              onClick={handleStartScan}
              disabled={!selectedRobotId}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-primary/90 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              Bắt đầu quét
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={finishing}
                onClick={handleFinishScan}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {finishing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                {finishing ? 'Đang lưu bản đồ...' : 'Hoàn tất & Lưu bản đồ'}
              </button>
              <button
                type="button"
                onClick={handleDiscardDraft}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hủy quét
              </button>
            </>
          )}
        </div>
      </div>

      {/* Setup bar before scanning */}
      {!scanning && (
        <div className="grid grid-cols-1 gap-3 border-b border-slate-800 bg-slate-900/70 px-5 py-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400">Tầng</label>
            <select
              value={selectedFloorId}
              onChange={(e) => setSelectedFloorId(e.target.value)}
              disabled={Boolean(draftMapId)}
              className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white"
            >
              {floors.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400">Tên bản đồ</label>
            <input
              type="text"
              value={mapName}
              onChange={(e) => setMapName(e.target.value)}
              disabled={Boolean(draftMapId)}
              placeholder="Ví dụ: Tầng 1 - Khu đọc chính"
              className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400">
              Robot thực hiện quét (Trực tuyến)
            </label>
            <select
              value={selectedRobotId}
              onChange={(e) => setSelectedRobotId(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white"
            >
              {robots.length === 0 ? (
                <option value="">Không có robot trực tuyến</option>
              ) : (
                robots.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.serial_number})
                  </option>
                ))
              )}
            </select>
          </div>
        </div>
      )}

      {error && (
        <div className="border-b border-rose-500/30 bg-rose-500/15 px-5 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Main 80%+ Live Canvas */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-slate-950 p-4">
        {grid ? (
          <div className="relative inline-block h-[72vh] w-[72vh] max-h-full max-w-full overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
            <canvas
              ref={canvasRef}
              className="block h-full w-full"
              style={{ imageRendering: 'pixelated' }}
            />
            <MapVectorOverlay
              width={grid.width}
              height={grid.height}
              resolution={grid.resolution}
              originX={grid.origin?.x ?? 0}
              originY={grid.origin?.y ?? 0}
              robots={
                robotPose && selectedRobot
                  ? [{ id: selectedRobot.id, name: selectedRobot.name, pose: robotPose, scanning }]
                  : []
              }
            />
          </div>
        ) : (
          <div className="text-center text-slate-400">
            <p className="text-sm font-medium text-slate-200">
              {scanning
                ? 'Đang chờ dữ liệu quét trực tiếp từ robot...'
                : 'Chọn Tầng, đặt tên và bấm "Bắt đầu quét" để mở không gian quét'}
            </p>
            <p className="mt-1 text-xs">
              Vùng trắng: đường đi • Vùng đen: tường/kệ • Vùng xám: chưa quét
            </p>
          </div>
        )}

        {/* Floating Bottom-Right Controls (Camera PiP + Manual Drive) */}
        <div className="absolute bottom-4 right-4 flex flex-col items-end gap-2">
          {showCamera && selectedRobot && (
            <div className="w-72 overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5 text-xs">
                <span>Camera trực tiếp</span>
                <button type="button" onClick={() => setShowCamera(false)} className="text-slate-400">
                  Đóng
                </button>
              </div>
              <RealtimeCamera
                robotId={selectedRobot.id}
                connected={selectedRobot.connection_state === 'ONLINE'}
                mappingActive={scanning}
              />
            </div>
          )}

          {showDrive && (
            <div className="w-60 rounded-xl border border-slate-700 bg-slate-900/95 p-3 shadow-2xl backdrop-blur">
              <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-200">
                <span>Lái thủ công (WASD)</span>
                <button
                  type="button"
                  onClick={() => setShowCamera((v) => !v)}
                  className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700"
                >
                  <Camera className="h-3 w-3" /> Camera
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5 text-xs">
                <div />
                <button
                  type="button"
                  onMouseDown={() => driveBurst(0.3, 0)}
                  onMouseUp={() => driveBurst(0, 0)}
                  className="rounded-lg bg-slate-800 py-2 hover:bg-slate-700"
                >
                  Tiến
                </button>
                <div />
                <button
                  type="button"
                  onMouseDown={() => driveBurst(0, 0.6)}
                  onMouseUp={() => driveBurst(0, 0)}
                  className="rounded-lg bg-slate-800 py-2 hover:bg-slate-700"
                >
                  Xoay trái
                </button>
                <button
                  type="button"
                  onClick={() => selectedRobotId && void robotAdminApi.manualStop(selectedRobotId)}
                  className="inline-flex items-center justify-center rounded-lg bg-rose-600 py-2 font-semibold text-white hover:bg-rose-700"
                >
                  <OctagonAlert className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onMouseDown={() => driveBurst(0, -0.6)}
                  onMouseUp={() => driveBurst(0, 0)}
                  className="rounded-lg bg-slate-800 py-2 hover:bg-slate-700"
                >
                  Xoay phải
                </button>
                <div />
                <button
                  type="button"
                  onMouseDown={() => driveBurst(-0.25, 0)}
                  onMouseUp={() => driveBurst(0, 0)}
                  className="rounded-lg bg-slate-800 py-2 hover:bg-slate-700"
                >
                  Lùi
                </button>
                <div />
              </div>
            </div>
          )}

          {!showDrive && (
            <button
              type="button"
              onClick={() => setShowDrive(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-white shadow-lg"
            >
              <Gamepad2 className="h-4 w-4" /> Mở bảng lái
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
