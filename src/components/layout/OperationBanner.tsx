import { BatteryCharging, Bot, Radio, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'

import { getRobotRuntimes } from '../../features/maps/api/runtimeApi'
import { signalRClient } from '../../features/maps/services/signalRClient'
import type { RobotRuntime } from '../../features/maps/types/runtime'

function OperationBanner() {
  const [runtime, setRuntime] = useState<RobotRuntime | null>(null)
  const [runtimeError, setRuntimeError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    const refresh = async () => {
      try {
        const runtimes = await getRobotRuntimes()
        const robot = runtimes.find((item) => item.kind === 'REAL' && item.id.toLowerCase() === 'real')
        if (active) {
          setRuntime(robot ?? null)
          setRuntimeError(null)
        }
      } catch (cause) {
        if (active) {
          setRuntimeError(cause instanceof Error ? cause.message : 'Không thể tải trạng thái robot.')
        }
      }
    }

    const unsubscribeTelemetry = signalRClient.subscribe<RobotRuntime>(
      'RobotTelemetryUpdated',
      (payload) => {
        if (payload.kind === 'REAL' && payload.id.toLowerCase() === 'real') {
          setRuntime(payload)
          setRuntimeError(null)
        }
      },
    )
    void signalRClient.subscribeRuntime('real')
    void refresh()
    const timer = window.setInterval(() => void refresh(), 3000)
    return () => {
      active = false
      window.clearInterval(timer)
      unsubscribeTelemetry()
      void signalRClient.unsubscribeRuntime('real')
    }
  }, [])

  const connected = Boolean(runtime?.connected && !runtime.stale)
  const battery = connected ? runtime?.telemetry?.battery : null
  const validBattery = typeof battery === 'number' && Number.isFinite(battery) && battery >= 0 && battery <= 100
  const statusLabel = runtime === null ? 'Đang kết nối' : connected ? 'Đang trực tuyến' : 'Mất kết nối'

  return (
    <div className="operation-banner shrink-0">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/18"><Bot className="h-4 w-4" /></span>
        <p className="truncate text-sm"><span className="font-semibold">{runtime?.displayName || 'LibBot'} {statusLabel.toLowerCase()}</span></p>
      </div>
      <div className="hidden items-center gap-4 text-xs font-medium md:flex">
        <span className="inline-flex items-center gap-1.5 text-white/85" title={runtimeError ?? statusLabel}>
          <Radio className={`h-3.5 w-3.5 ${connected ? 'animate-pulse' : ''}`} />
          {connected ? 'Dữ liệu trực tiếp' : statusLabel}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/14 px-2.5 py-1" title={validBattery ? 'Pin robot' : runtimeError ?? 'Không có dữ liệu pin robot'}>
          <BatteryCharging className="h-3.5 w-3.5" />{validBattery ? `${Math.round(battery)}%` : '—'}
        </span>
        <Sparkles className="h-4 w-4 text-[#a5f3fc]" />
      </div>
    </div>
  )
}

export default OperationBanner
