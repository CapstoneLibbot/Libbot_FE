import { useCallback, useEffect, useRef } from 'react'
import { OctagonAlert, X } from 'lucide-react'
import { signalRClient } from '@/features/maps/services/signalRClient'

type ManualDrivePadProps = {
  robotId: string
  robotName?: string
  onClose: () => void
  onEmergencyStop: () => void
}

/**
 * Floating WASD + button manual drive control pad (shared by Operations & Map Setup).
 */
export function ManualDrivePad({
  robotId,
  robotName,
  onClose,
  onEmergencyStop,
}: ManualDrivePadProps) {
  const holdDriveTimerRef = useRef<number | null>(null)

  const driveBurst = useCallback(
    (lx: number, az: number) => {
      void signalRClient.sendManualVelocity(robotId, lx, 0, az)
    },
    [robotId],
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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'w' || e.key === 'ArrowUp') driveBurst(0.3, 0)
      if (e.key === 's' || e.key === 'ArrowDown') driveBurst(-0.25, 0)
      if (e.key === 'a' || e.key === 'ArrowLeft') driveBurst(0, 0.6)
      if (e.key === 'd' || e.key === 'ArrowRight') driveBurst(0, -0.6)
    }
    const onKeyUp = () => driveBurst(0, 0)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [driveBurst])

  return (
    <div className="absolute right-4 bottom-4 z-20 w-60 rounded-xl border border-slate-700 bg-slate-900/95 p-3 text-white shadow-2xl backdrop-blur">
      <div className="mb-2 flex items-center justify-between text-xs font-semibold">
        <span className="truncate">
          Lái thủ công (WASD){robotName ? ` — ${robotName}` : ''}
        </span>
        <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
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
          title="Dừng khẩn cấp (E-Stop)"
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
        Nút đỏ giữa: Dừng khẩn cấp (E-Stop)
      </p>
    </div>
  )
}
