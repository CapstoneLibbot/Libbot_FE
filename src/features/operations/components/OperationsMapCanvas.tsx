import { useCallback, useEffect, useRef, useState } from 'react'
import { Layers, OctagonAlert, Tag, X } from 'lucide-react'
import RealtimeCamera from '@/features/maps/components/RealtimeCamera'
import { MapVectorOverlay } from '@/features/maps/components/MapVectorOverlay'
import { signalRClient } from '@/features/maps/services/signalRClient'
import type { MapEndpointRecord, MapZoneRecord } from '@/features/maps/api/mapAdminApi'
import type { SnapshotRobot } from '../operationsApi'
import { UI_ACTION_LABELS } from '@/shared/constants/libbotLabels'

interface OperationsMapCanvasProps {
  previewUrl: string | null
  resolution: number
  originX: number
  originY: number
  endpoints: MapEndpointRecord[]
  zones: MapZoneRecord[]
  robots: SnapshotRobot[]
  selectedRobotId: string
  onSelectRobot: (robotId: string) => void
  placingInitialPose: boolean
  onCancelInitialPose: () => void
  onSubmitInitialPose: (pose: { x: number; y: number; yaw: number }) => Promise<void>
  showCamera: boolean
  onCloseCamera: () => void
  showManualDrive: boolean
  onCloseManualDrive: () => void
  onEmergencyStop: () => void
}

const SHOW_LABELS_STORAGE_KEY = 'libbot.operations.showLabels'
const SHOW_ZONES_STORAGE_KEY = 'libbot.operations.showZones'

function readBooleanStorage(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key)
    if (raw === 'true') return true
    if (raw === 'false') return false
    return fallback
  } catch {
    return fallback
  }
}

export function OperationsMapCanvas({
  previewUrl,
  resolution,
  originX,
  originY,
  endpoints,
  zones,
  robots,
  selectedRobotId,
  onSelectRobot,
  placingInitialPose,
  onCancelInitialPose,
  onSubmitInitialPose,
  showCamera,
  onCloseCamera,
  showManualDrive,
  onCloseManualDrive,
  onEmergencyStop,
}: OperationsMapCanvasProps) {
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [poseDraft, setPoseDraft] = useState<{ x: number; y: number; yaw: number } | null>(null)
  const [submittingPose, setSubmittingPose] = useState(false)
  const [showLabels, setShowLabels] = useState(() =>
    readBooleanStorage(SHOW_LABELS_STORAGE_KEY, false),
  )
  const [showZones, setShowZones] = useState(() =>
    readBooleanStorage(SHOW_ZONES_STORAGE_KEY, true),
  )
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const draggingPoseAnchorRef = useRef<{ x: number; y: number } | null>(null)
  const holdDriveTimerRef = useRef<number | null>(null)

  useEffect(() => {
    try {
      localStorage.setItem(SHOW_LABELS_STORAGE_KEY, String(showLabels))
    } catch {
      // ignore storage errors
    }
  }, [showLabels])

  useEffect(() => {
    try {
      localStorage.setItem(SHOW_ZONES_STORAGE_KEY, String(showZones))
    } catch {
      // ignore storage errors
    }
  }, [showZones])

  useEffect(() => {
    if (!previewUrl) {
      setImg(null)
      return
    }
    const image = new Image()
    image.onload = () => setImg(image)
    image.src = previewUrl
  }, [previewUrl])

  useEffect(() => {
    if (!placingInitialPose) setPoseDraft(null)
  }, [placingInitialPose])

  // Keyboard WASD manual drive when floating drive panel is open
  useEffect(() => {
    if (!showManualDrive || !selectedRobotId) return
    const send = (lx: number, az: number) => {
      void signalRClient.sendManualVelocity(selectedRobotId, lx, 0, az)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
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
  }, [showManualDrive, selectedRobotId])

  const worldToPixel = useCallback(
    (wx: number, wy: number, imgHeight: number) => ({
      px: (wx - originX) / resolution,
      py: imgHeight - (wy - originY) / resolution,
    }),
    [originX, originY, resolution],
  )

  const pixelToWorld = useCallback(
    (px: number, py: number, imgHeight: number) => ({
      x: Number((originX + px * resolution).toFixed(3)),
      y: Number((originY + (imgHeight - py) * resolution).toFixed(3)),
    }),
    [originX, originY, resolution],
  )

  // Draw map, zones, endpoints, plannedPath, and robots
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !img) return
    canvas.width = img.width
    canvas.height = img.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0)
  }, [img])

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas || !img) return
    const rect = canvas.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * canvas.width
    const py = ((e.clientY - rect.top) / rect.height) * canvas.height

    if (placingInitialPose) {
      const pt = pixelToWorld(px, py, canvas.height)
      draggingPoseAnchorRef.current = pt
      setPoseDraft((prev) => ({ x: pt.x, y: pt.y, yaw: prev?.yaw ?? 0 }))
      return
    }

    // Check if user clicked on a robot icon (2-way sync)
    const hitThresholdPx = Math.max(14, 0.45 / resolution)
    for (const robot of robots) {
      const pose = robot.session?.pose
      if (!pose) continue
      const rp = worldToPixel(pose.x, pose.y, canvas.height)
      if (Math.hypot(rp.px - px, rp.py - py) <= hitThresholdPx) {
        onSelectRobot(robot.id)
        return
      }
    }
  }

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!placingInitialPose || !draggingPoseAnchorRef.current) return
    const canvas = canvasRef.current
    if (!canvas || !img) return
    const rect = canvas.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * canvas.width
    const py = ((e.clientY - rect.top) / rect.height) * canvas.height
    const pt = pixelToWorld(px, py, canvas.height)
    const dx = pt.x - draggingPoseAnchorRef.current.x
    const dy = pt.y - draggingPoseAnchorRef.current.y
    if (Math.hypot(dx, dy) > 0.08) {
      setPoseDraft({
        x: draggingPoseAnchorRef.current.x,
        y: draggingPoseAnchorRef.current.y,
        yaw: Number(Math.atan2(dy, dx).toFixed(3)),
      })
    }
  }

  const handleCanvasMouseUp = () => {
    draggingPoseAnchorRef.current = null
  }

  const selectedRobot = robots.find((r) => r.id === selectedRobotId)
  const driveBurst = useCallback(
    (lx: number, az: number) => {
      if (!selectedRobotId) return
      void signalRClient.sendManualVelocity(selectedRobotId, lx, 0, az)
    },
    [selectedRobotId],
  )

  const stopHoldDrive = useCallback(() => {
    if (holdDriveTimerRef.current !== null) {
      window.clearInterval(holdDriveTimerRef.current)
      holdDriveTimerRef.current = null
    }
    driveBurst(0, 0)
  }, [driveBurst])

  const startHoldDrive = useCallback(
    (lx: number, az: number) => {
      if (holdDriveTimerRef.current !== null) {
        window.clearInterval(holdDriveTimerRef.current)
      }
      driveBurst(lx, az)
      holdDriveTimerRef.current = window.setInterval(() => {
        driveBurst(lx, az)
      }, 100)
    },
    [driveBurst],
  )

  useEffect(() => {
    return () => {
      if (holdDriveTimerRef.current !== null) {
        window.clearInterval(holdDriveTimerRef.current)
      }
    }
  }, [])

  return (
    <div className="relative flex flex-1 items-center justify-center overflow-auto bg-slate-100 p-3 pb-14">
      <div className="absolute bottom-3 left-1/2 z-10 flex max-w-[95%] -translate-x-1/2 flex-wrap items-center gap-3 rounded-full border border-slate-200 bg-white/95 px-4 py-1.5 text-[11px] text-slate-600 shadow-sm backdrop-blur">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
          Trạm sạc
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
          Điểm đỗ
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-slate-600" />
          Điểm đi
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border border-red-500 bg-red-500/20" />
          Vùng cấm
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border border-amber-500 bg-amber-500/25" />
          Chạy chậm
        </span>
        <span className="h-3.5 w-px bg-slate-200" />
        <button
          type="button"
          onClick={() => setShowLabels((prev) => !prev)}
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium transition-colors ${
            showLabels
              ? 'border-blue-300 bg-blue-50 text-blue-700'
              : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Tag className="h-3 w-3" />
          Hiện tên
        </button>
        <button
          type="button"
          onClick={() => setShowZones((prev) => !prev)}
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium transition-colors ${
            showZones
              ? 'border-blue-300 bg-blue-50 text-blue-700'
              : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Layers className="h-3 w-3" />
          Vùng
        </button>
      </div>
      {img ? (
        <div className="relative inline-block h-[80vh] w-[80vh] max-h-full max-w-full overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm">
          <canvas
            ref={canvasRef}
            onMouseDown={handleCanvasMouseDown}
            onMouseMove={handleCanvasMouseMove}
            onMouseUp={handleCanvasMouseUp}
            onMouseLeave={handleCanvasMouseUp}
            className={`block h-full w-full select-none ${
              placingInitialPose ? 'cursor-crosshair' : 'cursor-pointer'
            }`}
            style={{ imageRendering: 'pixelated' }}
          />
          <MapVectorOverlay
            width={img.width}
            height={img.height}
            resolution={resolution}
            originX={originX}
            originY={originY}
            zones={zones}
            endpoints={endpoints}
            compactEndpoints
            showLabels={showLabels}
            showZones={showZones}
            plannedPath={selectedRobot?.session?.plannedPath ?? null}
            robots={robots
              .filter((r) => Boolean(r.session?.pose))
              .map((r) => ({
                id: r.id,
                name: r.name,
                pose: r.session!.pose!,
                selected: r.id === selectedRobotId,
              }))}
            draftPose={
              poseDraft
                ? { x: poseDraft.x, y: poseDraft.y, theta: poseDraft.yaw, color: '#ea580c' }
                : null
            }
            onSelectRobot={onSelectRobot}
          />
        </div>
      ) : (
        <p className="text-sm text-slate-500">Đang tải ảnh bản đồ...</p>
      )}

      {/* Initial Pose Overlay Bar */}
      {placingInitialPose && (
        <div className="absolute top-4 left-1/2 z-20 flex -translate-x-1/2 flex-wrap items-center gap-3 rounded-xl border border-orange-200 bg-white px-4 py-2.5 text-xs shadow-lg">
          <span className="font-semibold text-orange-700">
            Nhấn giữ &amp; kéo trên bản đồ để chọn vị trí và hướng robot
          </span>
          {poseDraft && (
            <>
              <input
                type="range"
                min={-3.14}
                max={3.14}
                step={0.05}
                value={poseDraft.yaw}
                onChange={(e) => setPoseDraft({ ...poseDraft, yaw: Number(e.target.value) })}
                className="w-28"
              />
              <button
                type="button"
                disabled={submittingPose}
                onClick={async () => {
                  setSubmittingPose(true)
                  try {
                    await onSubmitInitialPose(poseDraft)
                    setPoseDraft(null)
                  } finally {
                    setSubmittingPose(false)
                  }
                }}
                className="rounded-lg bg-orange-600 px-3 py-1.5 font-medium text-white hover:bg-orange-700 disabled:opacity-50"
              >
                {submittingPose ? 'Đang gửi...' : 'Xác nhận vị trí'}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onCancelInitialPose}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-slate-600 hover:bg-slate-50"
          >
            Hủy
          </button>
        </div>
      )}

      {/* Floating Camera PiP */}
      {showCamera && selectedRobot && (
        <div className="absolute bottom-4 left-4 z-20 w-80 overflow-hidden rounded-xl border border-slate-700 bg-slate-900 text-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2 text-xs">
            <span className="font-medium">Camera trực tiếp — {selectedRobot.name}</span>
            <button type="button" onClick={onCloseCamera} className="text-slate-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
          <RealtimeCamera
            robotId={selectedRobot.id}
            connected={selectedRobot.connectionState === 'ONLINE'}
            mappingActive={Boolean(selectedRobot.session?.mappingActive)}
          />
        </div>
      )}

      {/* Floating Manual Drive PiP */}
      {showManualDrive && selectedRobot && (
        <div className="absolute bottom-4 right-4 z-20 w-60 rounded-xl border border-slate-700 bg-slate-900/95 p-3 text-white shadow-2xl backdrop-blur">
          <div className="mb-2 flex items-center justify-between text-xs font-semibold">
            <span>Lái thủ công (WASD)</span>
            <button type="button" onClick={onCloseManualDrive} className="text-slate-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-xs">
            <div />
            <button
              type="button"
              onMouseDown={() => startHoldDrive(0.3, 0)}
              onMouseUp={stopHoldDrive}
              onMouseLeave={stopHoldDrive}
              onTouchStart={() => startHoldDrive(0.3, 0)}
              onTouchEnd={stopHoldDrive}
              className="rounded-lg bg-slate-800 py-2 hover:bg-slate-700"
            >
              Tiến
            </button>
            <div />
            <button
              type="button"
              onMouseDown={() => startHoldDrive(0, 0.6)}
              onMouseUp={stopHoldDrive}
              onMouseLeave={stopHoldDrive}
              onTouchStart={() => startHoldDrive(0, 0.6)}
              onTouchEnd={stopHoldDrive}
              className="rounded-lg bg-slate-800 py-2 hover:bg-slate-700"
            >
              Xoay trái
            </button>
            <button
              type="button"
              onClick={onEmergencyStop}
              title={UI_ACTION_LABELS.EMERGENCY_STOP}
              className="inline-flex items-center justify-center rounded-lg bg-rose-600 py-2 font-semibold text-white hover:bg-rose-700"
            >
              <OctagonAlert className="h-4 w-4" />
            </button>
            <button
              type="button"
              onMouseDown={() => startHoldDrive(0, -0.6)}
              onMouseUp={stopHoldDrive}
              onMouseLeave={stopHoldDrive}
              onTouchStart={() => startHoldDrive(0, -0.6)}
              onTouchEnd={stopHoldDrive}
              className="rounded-lg bg-slate-800 py-2 hover:bg-slate-700"
            >
              Xoay phải
            </button>
            <div />
            <button
              type="button"
              onMouseDown={() => startHoldDrive(-0.25, 0)}
              onMouseUp={stopHoldDrive}
              onMouseLeave={stopHoldDrive}
              onTouchStart={() => startHoldDrive(-0.25, 0)}
              onTouchEnd={stopHoldDrive}
              className="rounded-lg bg-slate-800 py-2 hover:bg-slate-700"
            >
              Lùi
            </button>
            <div />
          </div>
          <p className="mt-2 text-center text-[11px] text-rose-300">
            Nút đỏ giữa: {UI_ACTION_LABELS.EMERGENCY_STOP}
          </p>
        </div>
      )}
    </div>
  )
}
