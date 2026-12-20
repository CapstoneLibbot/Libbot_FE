import { BatteryCharging, Bot, Radio, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'

import { robotAdminApi } from '@/features/robots/api/robotAdminApi'
import type { RobotSummaryRecord } from '@/features/robots/types/robotAdmin'
import { signalRClient } from '@/features/maps/services/signalRClient'

function OperationBanner() {
  const [robots, setRobots] = useState<RobotSummaryRecord[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    const refresh = async () => {
      try {
        const list = await robotAdminApi.listRobots({ provisioningState: 'ACTIVE' })
        if (active) {
          setRobots(Array.isArray(list) ? list : [])
          setLoadError(null)
        }
      } catch (cause) {
        if (active) {
          setLoadError(cause instanceof Error ? cause.message : 'Không thể tải trạng thái đội xe.')
        }
      }
    }

    const offTel = signalRClient.subscribe('RobotTelemetryUpdated', (payload) => {
      if (!active || !payload || typeof payload !== 'object') return
      const p = payload as Record<string, unknown>
      const rid = String(p.robotId ?? p.robot_id ?? '')
      if (!rid) return
      const batteryVal = typeof p.battery === 'number' ? p.battery : typeof p.batteryPct === 'number' ? p.batteryPct : undefined
      const locState = typeof p.localizationState === 'string' ? p.localizationState : undefined
      setRobots((prev) =>
        prev.map((r) =>
          r.id === rid
            ? {
                ...r,
                connection_state: 'ONLINE',
                ...(batteryVal !== undefined ? { battery_pct: batteryVal } : {}),
                ...(locState ? { localization_state: locState as RobotSummaryRecord['localization_state'] } : {}),
              }
            : r,
        ),
      )
    })
    let sessionTimer: number | null = null
    const offSession = signalRClient.subscribe('RobotSessionUpdated', () => {
      if (sessionTimer) window.clearTimeout(sessionTimer)
      sessionTimer = window.setTimeout(() => void refresh(), 800)
    })
    void signalRClient.subscribeLibrarian()
    void refresh()

    return () => {
      active = false
      if (sessionTimer) window.clearTimeout(sessionTimer)
      offTel()
      offSession()
      void signalRClient.unsubscribeLibrarian()
    }
  }, [])

  const onlineRobots = robots.filter((r) => r.connection_state === 'ONLINE')
  const connected = onlineRobots.length > 0
  const primaryRobot = onlineRobots[0] ?? robots[0] ?? null
  const battery = connected ? primaryRobot?.battery_pct : null
  const validBattery =
    typeof battery === 'number' && Number.isFinite(battery) && battery >= 0 && battery <= 100

  const headline = connected
    ? `${onlineRobots.length} robot đang trực tuyến${primaryRobot ? ` (${primaryRobot.name})` : ''}`
    : robots.length > 0
      ? 'Đội xe đang ngoại tuyến'
      : 'Chưa có robot kích hoạt'

  return (
    <div className="operation-banner shrink-0">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/18">
          <Bot className="h-4 w-4" />
        </span>
        <p className="truncate text-sm">
          <span className="font-semibold">{headline}</span>
        </p>
      </div>
      <div className="hidden items-center gap-4 text-xs font-medium md:flex">
        <span className="inline-flex items-center gap-1.5 text-white/85" title={loadError ?? headline}>
          <Radio className={`h-3.5 w-3.5 ${connected ? 'animate-pulse' : ''}`} />
          {connected ? 'Dữ liệu trực tiếp' : 'Ngoại tuyến'}
        </span>
        <span
          className="inline-flex items-center gap-1.5 rounded-full bg-white/14 px-2.5 py-1"
          title={validBattery ? 'Pin robot' : loadError ?? 'Chưa có dữ liệu pin'}
        >
          <BatteryCharging className="h-3.5 w-3.5" />
          {validBattery ? `${Math.round(battery)}%` : '—'}
        </span>
        <Sparkles className="h-4 w-4 text-[#a5f3fc]" />
      </div>
    </div>
  )
}

export default OperationBanner
