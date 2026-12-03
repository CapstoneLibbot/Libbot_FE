import { BatteryCharging, Bot, Radio, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'

import { getRobotRuntimes } from '../../features/maps/api/runtimeApi'

function OperationBanner() {
  const [battery, setBattery] = useState<number | null>(null)

  useEffect(() => {
    let active = true
    const refresh = async () => {
      try {
        const runtimes = await getRobotRuntimes()
        const robot = runtimes.find((runtime) => runtime.kind === 'REAL' && runtime.id.toLowerCase() === 'real')
        const value = robot?.connected && !robot.stale ? robot.telemetry?.battery : null
        if (active) setBattery(typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100 ? value : null)
      } catch {
        if (active) setBattery(null)
      }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 5000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [])

  return (
    <div className="operation-banner shrink-0">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/18"><Bot className="h-4 w-4" /></span>
        <p className="truncate text-sm"><span className="font-semibold">LibBot đang trực tuyến</span><span className="hidden text-white/75 sm:inline"> · Robot #12 sẵn sàng nhận nhiệm vụ tiếp theo</span></p>
      </div>
      <div className="hidden items-center gap-4 text-xs font-medium md:flex">
        <span className="inline-flex items-center gap-1.5 text-white/85"><Radio className="h-3.5 w-3.5 animate-pulse" />Dữ liệu trực tiếp</span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/14 px-2.5 py-1" title={battery === null ? 'Không có dữ liệu pin robot' : 'Pin robot'}><BatteryCharging className="h-3.5 w-3.5" />{battery === null ? '—' : `${Math.round(battery)}%`}</span>
        <Sparkles className="h-4 w-4 text-[#a5f3fc]" />
      </div>
    </div>
  )
}

export default OperationBanner
