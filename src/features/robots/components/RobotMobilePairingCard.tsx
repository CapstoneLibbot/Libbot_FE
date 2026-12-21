import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, Loader2, Smartphone, Unlink } from 'lucide-react'
import { robotAdminApi } from '../api/robotAdminApi'
import { signalRClient } from '@/features/maps/services/signalRClient'
import { formatViDateTime } from '@/shared/constants/libbotLabels'

interface RobotMobilePairingCardProps {
  robotId: string
  isDecommissioned: boolean
}

export function RobotMobilePairingCard({
  robotId,
  isDecommissioned,
}: RobotMobilePairingCardProps) {
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  const [isPaired, setIsPaired] = useState(false)
  const [deviceName, setDeviceName] = useState<string | null>(null)
  const [pairedAtUtc, setPairedAtUtc] = useState<string | null>(null)
  const [notice, setNotice] = useState('')

  const [pairingCode, setPairingCode] = useState<string | null>(null)
  const [expiresAtUtc, setExpiresAtUtc] = useState<string | null>(null)
  const [secondsLeft, setSecondsLeft] = useState(0)

  const loadStatus = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await robotAdminApi.getMobileDeviceStatus(robotId)
      setIsPaired(Boolean(res.isPaired))
      setDeviceName(res.deviceName ?? null)
      setPairedAtUtc(res.pairedAtUtc ?? null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể kiểm tra trạng thái màn hình.')
    } finally {
      setLoading(false)
    }
  }, [robotId])

  useEffect(() => {
    setPairingCode(null)
    setExpiresAtUtc(null)
    setNotice('')
    void loadStatus()
  }, [loadStatus])

  useEffect(() => {
    void signalRClient.subscribeRobot(robotId).catch(() => {})
    const off = signalRClient.subscribe<{
      robotId?: string
      isPaired?: boolean
      deviceName?: string | null
      pairedAtUtc?: string | null
    }>('MobileDeviceStatusChanged', (payload) => {
      if (!payload || payload.robotId?.toLowerCase() !== robotId.toLowerCase()) return
      if (payload.isPaired) {
        setPairingCode(null)
        setExpiresAtUtc(null)
        setIsPaired(true)
        setDeviceName(payload.deviceName ?? null)
        setPairedAtUtc(payload.pairedAtUtc ?? null)
        setNotice('Màn hình đã kết nối thành công với robot.')
      } else {
        setIsPaired(false)
        setDeviceName(null)
        setPairedAtUtc(null)
        setNotice('')
      }
    })
    return () => {
      off()
      void signalRClient.unsubscribeRobot(robotId).catch(() => {})
    }
  }, [robotId])

  useEffect(() => {
    if (!expiresAtUtc) {
      setSecondsLeft(0)
      return
    }
    const updateCountdown = () => {
      const diff = Math.max(0, Math.floor((new Date(expiresAtUtc).getTime() - Date.now()) / 1000))
      setSecondsLeft(diff)
      if (diff === 0) {
        setPairingCode(null)
        setExpiresAtUtc(null)
      }
    }
    updateCountdown()
    const timer = window.setInterval(updateCountdown, 1000)
    return () => window.clearInterval(timer)
  }, [expiresAtUtc])

  const handleGenerateCode = async () => {
    setBusy(true)
    setError('')
    try {
      const res = await robotAdminApi.createMobilePairingCode(robotId)
      setPairingCode(res.pairingCode)
      setExpiresAtUtc(res.expiresAtUtc)
      setCopied(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo mã kết nối.')
    } finally {
      setBusy(false)
    }
  }

  const handleRevoke = async () => {
    setBusy(true)
    setError('')
    try {
      await robotAdminApi.revokeMobileDevices(robotId)
      setIsPaired(false)
      setDeviceName(null)
      setPairedAtUtc(null)
      setPairingCode(null)
      setExpiresAtUtc(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể ngắt kết nối màn hình.')
    } finally {
      setBusy(false)
    }
  }

  const handleCopy = () => {
    if (!pairingCode) return
    void navigator.clipboard.writeText(pairingCode)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  const mins = Math.floor(secondsLeft / 60)
  const secs = String(secondsLeft % 60).padStart(2, '0')

  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Smartphone className="h-4 w-4 text-slate-600" />
          <h4 className="text-sm font-semibold text-slate-800">
            Màn hình trên Robot
          </h4>
        </div>
        {isPaired && !loading && (
          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
            Đã kết nối
          </span>
        )}
      </div>

      {loading ? (
        <div className="mt-3 flex items-center gap-2 text-xs text-slate-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>Đang kiểm tra trạng thái kết nối...</span>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          {notice && (
            <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
              {notice}
            </p>
          )}
          {pairingCode ? (
            <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-medium text-blue-700">
                    Mã kết nối 6 chữ số (hết hạn sau {mins}:{secs})
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold tracking-[0.25em] text-slate-900">
                    {pairingCode}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Đã chép' : 'Sao chép'}
                </button>
              </div>
              <p className="mt-2 text-[11px] text-slate-600">
                Nhập mã này vào mục <strong>Cài đặt</strong> trên màn hình gắn trên robot.
              </p>
            </div>
          ) : isPaired ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-700">
              <p>
                Màn hình:{' '}
                <span className="font-semibold text-slate-900">
                  {deviceName || 'Màn hình trên robot'}
                </span>
              </p>
              {pairedAtUtc && (
                <p className="mt-1 text-[11px] text-slate-500">
                  Kết nối lúc: {formatViDateTime(pairedAtUtc)}
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              Chưa có màn hình nào được kết nối với robot này.
            </p>
          )}

          {error && <p className="text-xs text-rose-600">{error}</p>}

          <div className="flex flex-wrap items-center justify-end gap-2">
            {isPaired && (
              <button
                type="button"
                disabled={busy}
                onClick={handleRevoke}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
              >
                <Unlink className="h-3.5 w-3.5" />
                Ngắt kết nối
              </button>
            )}
            <button
              type="button"
              disabled={busy || isDecommissioned}
              onClick={handleGenerateCode}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy
                ? 'Đang xử lý...'
                : isPaired || pairingCode
                  ? 'Cấp mã kết nối mới'
                  : 'Tạo mã kết nối'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
