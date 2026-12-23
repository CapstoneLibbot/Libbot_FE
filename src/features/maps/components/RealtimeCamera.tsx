import { useEffect, useRef, useState } from 'react'
import { Camera, RefreshCw, ScanSearch } from 'lucide-react'

import {
  inspectRobotShelf,
  robotAdminApi,
  type ShelfInspectionResult,
} from '@/features/robots/api/robotAdminApi'

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const pendingStopTimers = new Map<string, number>()

type RealtimeCameraProps = {
  robotId: string
  connected: boolean
  mappingActive: boolean
  scanActive?: boolean
  enableShelfOverlay?: boolean
  allowManualOverlayToggle?: boolean
  title?: string
  activityLabel?: string
  latestScan?: { barcode: string; known: boolean; misplaced: boolean; status?: string } | null
}

export default function RealtimeCamera({
  robotId,
  connected,
  mappingActive,
  scanActive = false,
  enableShelfOverlay = false,
  allowManualOverlayToggle = false,
  title = 'Camera AI quét barcode',
  activityLabel = 'AI đang tìm QR/barcode',
  latestScan = null,
}: RealtimeCameraProps) {
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  const [overlayActive, setOverlayActive] = useState(enableShelfOverlay)
  const [inspection, setInspection] = useState<ShelfInspectionResult | null>(null)
  const [webrtcActive, setWebrtcActive] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const isRobotUuid = UUID_REGEX.test(robotId)

  useEffect(() => {
    setOverlayActive(enableShelfOverlay)
  }, [enableShelfOverlay])

  useEffect(() => {
    if (!connected || !overlayActive) return
    let cancelled = false
    let timerId: number | undefined

    const poll = async () => {
      try {
        const res = await inspectRobotShelf(robotId, true)
        if (!cancelled && res.status === 'ok') {
          setInspection(res)
        }
      } catch {
        // Keep streaming raw video if transient inspect call fails
      } finally {
        if (!cancelled) {
          timerId = window.setTimeout(() => {
            void poll()
          }, 400)
        }
      }
    }

    void poll()
    return () => {
      cancelled = true
      if (timerId !== undefined) window.clearTimeout(timerId)
    }
  }, [connected, overlayActive, robotId])

  useEffect(() => {
    if (!connected || !isRobotUuid) return
    const existingTimer = pendingStopTimers.get(robotId)
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer)
      pendingStopTimers.delete(robotId)
    }
    return () => {
      const timer = window.setTimeout(() => {
        pendingStopTimers.delete(robotId)
        void robotAdminApi.stopCameraStream(robotId).catch(() => {})
      }, 450)
      pendingStopTimers.set(robotId, timer)
    }
  }, [connected, isRobotUuid, robotId])

  useEffect(() => {
    if (!connected) {
      setWebrtcActive(false)
      return
    }

    const controller = new AbortController()
    let peerConnection: RTCPeerConnection | null = null
    setFailed(false)

    const startWebRtcWhep = async () => {
      const { whepUrl } = await robotAdminApi.issueStreamToken(robotId)
      if (controller.signal.aborted) return

      for (let retry = 0; retry < 12; retry += 1) {
        if (controller.signal.aborted) return
        const pc = new RTCPeerConnection()
        peerConnection = pc
        pc.addTransceiver('video', { direction: 'recvonly' })
        pc.ontrack = (event) => {
          if (videoRef.current && event.streams[0]) {
            videoRef.current.srcObject = event.streams[0]
            setWebrtcActive(true)
            setFailed(false)
          }
        }
        pc.onconnectionstatechange = () => {
          if (controller.signal.aborted) return
          if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
            setWebrtcActive(false)
            setFailed(true)
          }
        }

        const offer = await pc.createOffer()
        await pc.setLocalDescription(offer)
        const whepRes = await fetch(whepUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/sdp' },
          body: offer.sdp,
          signal: controller.signal,
        })
        if (whepRes.ok) {
          const answerSdp = await whepRes.text()
          await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp })
          return
        }

        pc.close()
        peerConnection = null
        if (whepRes.status !== 404 || retry === 11) {
          throw new Error(`WHEP returned HTTP ${whepRes.status}.`)
        }
        await new Promise((resolve) => window.setTimeout(resolve, 750))
      }
    }

    const consumeStream = async () => {
      if (!isRobotUuid) {
        setWebrtcActive(false)
        setFailed(true)
        return
      }
      try {
        await startWebRtcWhep()
      } catch {
        setWebrtcActive(false)
        if (!controller.signal.aborted) setFailed(true)
      }
    }

    void consumeStream()
    return () => {
      controller.abort()
      if (peerConnection) peerConnection.close()
    }
  }, [connected, isRobotUuid, robotId, attempt])

  const reconnect = () => {
    setFailed(false)
    setAttempt((value) => value + 1)
  }

  return (
    <section
      className="flex min-w-0 flex-col overflow-hidden border border-[#d9dce5] bg-white"
      aria-label="Camera robot trực tiếp"
    >
      <div className="flex items-center justify-between gap-3 border-b border-[#d9dce5] px-4 py-3">
        <div>
          <h3 className="text-sm font-semibold text-[#252933]">{title}</h3>
          <p className="mt-0.5 text-xs text-[#747b8b]">IMX500 · video trực tiếp</p>
        </div>

        <div className="flex items-center gap-2">
          {(enableShelfOverlay || allowManualOverlayToggle) && connected && (
            <button
              type="button"
              onClick={() => setOverlayActive((prev) => !prev)}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold transition ${
                overlayActive
                  ? 'bg-primary text-white'
                  : 'border border-[#d7d9e2] bg-white text-[#596174] hover:text-[#17181c]'
              }`}
            >
              <ScanSearch className="h-3 w-3" />
              {overlayActive ? 'Detect Kệ ON' : 'Detect Kệ OFF'}
            </button>
          )}
          <span
            className={`rounded-full px-2.5 py-1 text-[10px] font-bold tracking-wide ${
              connected && !failed
                ? 'bg-[#d9f7e7] text-[#087443]'
                : 'bg-[#fee8e8] text-[#b42318]'
            }`}
          >
            {connected && !failed
              ? mappingActive
                ? 'LIVE · MAPPING'
                : 'LIVE'
              : 'OFFLINE'}
          </span>
        </div>
      </div>

      <div className="relative grid min-h-[280px] flex-1 place-items-center bg-[#101820]">
        {connected && overlayActive && inspection?.image_base64 ? (
          <img
            src={`data:image/jpeg;base64,${inspection.image_base64}`}
            alt="Nhận diện kệ sách trực tiếp"
            className="h-full min-h-[280px] w-full object-contain"
          />
        ) : connected ? (
          <>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={webrtcActive ? 'h-full min-h-[280px] w-full object-contain' : 'hidden'}
            />
            {!webrtcActive && (
              <canvas
                ref={canvasRef}
                key={attempt}
                aria-label="Live camera stream from robot"
                className="h-full min-h-[280px] w-full object-contain"
              />
            )}
          </>
        ) : (
          <Camera className="h-10 w-10 text-slate-500" />
        )}

        {connected && overlayActive && inspection?.summary && (
          <div className="pointer-events-none absolute left-2 top-2 flex flex-wrap gap-1.5 text-[10px] font-semibold">
            <span className="rounded bg-slate-950/80 px-2 py-0.5 text-white">
              {inspection.summary.total_books} sách
            </span>
            <span className="rounded bg-emerald-950/85 px-2 py-0.5 text-emerald-300">
              {inspection.summary.ok_count} QR
            </span>
            {inspection.summary.tilted_count > 0 && (
              <span className="rounded bg-amber-950/85 px-2 py-0.5 text-amber-300">
                {inspection.summary.tilted_count} nghiêng
              </span>
            )}
            {inspection.summary.missing_qr_count > 0 && (
              <span className="rounded bg-rose-950/85 px-2 py-0.5 text-rose-300">
                {inspection.summary.missing_qr_count} thiếu QR
              </span>
            )}
          </div>
        )}

        {(!connected || failed) && (
          <div className="absolute inset-0 grid place-content-center justify-items-center gap-3 bg-[#101820] p-6 text-center text-sm text-slate-300">
            <Camera className="h-8 w-8 text-slate-500" />
            <span>
              {connected
                ? 'Không nhận được hình ảnh camera.'
                : 'Robot đang mất kết nối.'}
            </span>

            {connected && (
              <button
                type="button"
                onClick={reconnect}
                className="inline-flex items-center gap-2 border border-slate-500 bg-slate-800 px-3 py-2 text-xs font-medium text-white hover:bg-slate-700"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Kết nối lại
              </button>
            )}
          </div>
        )}

        {connected && !failed && scanActive && (
          <div className="pointer-events-none absolute inset-x-8 inset-y-10 border border-dashed border-cyan-300/80 shadow-[0_0_0_999px_rgba(8,15,22,0.16)]">
            <span className="absolute -top-5 left-0 bg-cyan-400 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-950">
              {activityLabel}
            </span>
            <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 animate-pulse bg-emerald-300/90 shadow-[0_0_10px_rgba(110,231,183,0.9)]" />
          </div>
        )}

        {connected && !failed && latestScan && (
          <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 bg-slate-950/85 px-3 py-2 text-[10px] text-white">
            <span className="font-mono font-semibold">{latestScan.barcode}</span>
            <span className={latestScan.status?.toUpperCase() === 'AMBIGUOUS' || latestScan.misplaced
              ? 'text-amber-300'
              : latestScan.known
                ? 'text-emerald-300'
                : latestScan.status?.toUpperCase() === 'SCANNED'
                  ? 'text-cyan-300'
                  : 'text-rose-300'}>
              {latestScan.status?.toUpperCase() === 'AMBIGUOUS'
                ? 'Mã trùng trên nhiều tầng'
                : latestScan.status?.toUpperCase() === 'SCANNED'
                  ? 'Đang xác minh'
                  : latestScan.misplaced
                    ? 'Sai kệ'
                    : latestScan.known
                      ? 'Đã nhận diện'
                      : 'Không có trong CSDL'}
            </span>
          </div>
        )}
      </div>
    </section>
  )
}
