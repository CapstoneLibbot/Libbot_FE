import { useEffect, useState } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Compass,
  LoaderCircle,
  Map as MapIcon,
  Radio,
  RotateCcw,
  RotateCw,
  Save,
  Square,
} from 'lucide-react'

import OperationsMap2D from '../maps/components/OperationsMap2D'
import RealtimeCamera from '../maps/components/RealtimeCamera'
import {
  apiClient,
  getRobotRuntimes,
  sendManualStop,
  sendManualVelocity,
  setAutonomousMappingMode,
  setMappingMode,
} from '../maps/api/runtimeApi'
import { signalRClient } from '../maps/services/signalRClient'
import type { LiveOccupancyGrid, OccupancyMapMetadata, RobotRuntime } from '../maps/types/runtime'
import { occupancyGridToMapMetadata } from '../maps/utils/occupancyGrid'
import { apiErrorMessage } from '../dispatch/api'

export default function MappingV2Page() {
  const [runtime, setRuntime] = useState<RobotRuntime | null>(null)
  const [mapMeta, setMapMeta] = useState<OccupancyMapMetadata | null>(null)
  const [newMapName, setNewMapName] = useState('')
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const telemetry = runtime?.telemetry ?? null
  const online = Boolean(runtime?.connected && !runtime.stale)
  const mappingActive = Boolean(runtime?.mappingActive)

  useEffect(() => {
    const refresh = () =>
      void getRobotRuntimes()
        .then((list) => setRuntime(list.find((r) => r.id.toLowerCase() === 'real') ?? null))
        .catch(() => {})
    refresh()
    const timer = window.setInterval(refresh, 2500)
    void signalRClient.start().then(() => signalRClient.subscribeRuntime('real')).catch(() => {})
    const offMap = signalRClient.subscribe<{ runtimeId?: string; map?: LiveOccupancyGrid }>(
      'RobotMapUpdated',
      (evt) => {
        if ((evt.runtimeId ?? '').toLowerCase() === 'real' && evt.map) {
          setMapMeta(occupancyGridToMapMetadata(evt.map))
        }
      },
    )
    const offTel = signalRClient.subscribe<{ runtimeId?: string; telemetry?: RobotRuntime['telemetry'] }>(
      'RobotTelemetryUpdated',
      (evt) => {
        if ((evt.runtimeId ?? '').toLowerCase() === 'real' && evt.telemetry) {
          setRuntime((cur) => (cur ? { ...cur, connected: true, stale: false, telemetry: evt.telemetry! } : cur))
        }
      },
    )
    return () => {
      window.clearInterval(timer)
      offMap()
      offTel()
    }
  }, [])

  const runAction = async (tag: string, fn: () => Promise<void>) => {
    setBusy(tag)
    setError('')
    setNotice('')
    try {
      await fn()
    } catch (err) {
      setError(apiErrorMessage(err, 'Thao tác thất bại.'))
    } finally {
      setBusy('')
    }
  }

  const handleDrive = (vx: number, vy: number, wz: number) => {
    void sendManualVelocity('real', { linearX: vx, linearY: vy, angularZ: wz }).catch((err) =>
      setError(apiErrorMessage(err, 'Không gửi được lệnh lái tay.')),
    )
  }

  const handleSaveMap = () =>
    runAction('save-map', async () => {
      if (!newMapName.trim()) throw new Error('Nhập tên bản đồ trước khi lưu.')
      await apiClient.post('/robot-runtimes/real/maps', { name: newMapName.trim() })
      setNotice(`Đã lưu bản đồ "${newMapName.trim()}" lên hệ thống.`)
      setNewMapName('')
    })

  return (
    <div className="flex h-full flex-col gap-3 bg-background p-4 text-foreground">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-2.5 shadow-xs">
        <div className="flex items-center gap-3">
          <span className="text-base font-bold tracking-tight text-foreground">Vẽ bản đồ (SLAM) v2</span>
          <span className="text-xs text-muted-foreground">Theo dõi Camera trực tiếp khi lái robot quét bản đồ mới</span>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span className="text-muted-foreground">
            SLAM: <strong className={mappingActive ? 'text-emerald-700' : 'text-foreground'}>{mappingActive ? 'ĐANG QUÉT' : 'TẮT'}</strong>
          </span>
          <span
            className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold ${
              online ? 'border border-emerald-200 bg-emerald-50 text-emerald-700' : 'border border-rose-200 bg-rose-50 text-rose-700'
            }`}
          >
            <Radio className="h-3.5 w-3.5" /> {online ? 'Robot Trực tuyến' : 'Robot Ngoại tuyến'}
          </span>
        </div>
      </header>

      {(error || notice) && (
        <div
          className={`rounded-md border px-3 py-2 text-xs font-medium ${
            error ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {error || notice}
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-[400px_1fr] gap-3">
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
          <RealtimeCamera
            runtimeId="real"
            connected={online}
            mappingActive={mappingActive}
            title="Camera trực tiếp (Mapping)"
          />

          <div className="space-y-3 rounded-lg border border-border bg-card p-3 text-xs shadow-xs">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => runAction('slam', () => setMappingMode('real', !mappingActive))}
                disabled={!online || Boolean(busy)}
                className={`rounded-md py-2 font-semibold text-white ${mappingActive ? 'bg-destructive' : 'bg-primary hover:bg-primary/90'}`}
              >
                <MapIcon className="mr-1 inline h-3.5 w-3.5" />
                {mappingActive ? 'Dừng SLAM' : 'Bật SLAM'}
              </button>
              <button
                type="button"
                onClick={() => runAction('auto-slam', () => setAutonomousMappingMode('real', !mappingActive))}
                disabled={!online || Boolean(busy)}
                className="rounded-md bg-indigo-600 py-2 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Compass className="mr-1 inline h-3.5 w-3.5" /> Tự hành vẽ
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 rounded-md border border-border bg-secondary p-2 text-foreground">
              <button type="button" onClick={() => handleDrive(0, 0, 0.45)} className="flex items-center justify-center rounded border border-border bg-card py-2 hover:bg-muted" title="Xoay trái"><RotateCcw className="h-4 w-4" /></button>
              <button type="button" onClick={() => handleDrive(0.16, 0, 0)} className="flex items-center justify-center rounded border border-border bg-card py-2 hover:bg-muted" title="Tiến"><ArrowUp className="h-4 w-4" /></button>
              <button type="button" onClick={() => handleDrive(0, 0, -0.45)} className="flex items-center justify-center rounded border border-border bg-card py-2 hover:bg-muted" title="Xoay phải"><RotateCw className="h-4 w-4" /></button>
              <button type="button" onClick={() => handleDrive(0, 0.15, 0)} className="flex items-center justify-center rounded border border-border bg-card py-2 hover:bg-muted" title="Ngang trái"><ArrowLeft className="h-4 w-4" /></button>
              <button type="button" onClick={() => void sendManualStop('real')} className="flex items-center justify-center rounded bg-destructive py-2 text-destructive-foreground hover:opacity-90" title="Dừng"><Square className="h-4 w-4" /></button>
              <button type="button" onClick={() => handleDrive(0, -0.15, 0)} className="flex items-center justify-center rounded border border-border bg-card py-2 hover:bg-muted" title="Ngang phải"><ArrowRight className="h-4 w-4" /></button>
              <div />
              <button type="button" onClick={() => handleDrive(-0.16, 0, 0)} className="flex items-center justify-center rounded border border-border bg-card py-2 hover:bg-muted" title="Lùi"><ArrowDown className="h-4 w-4" /></button>
              <div />
            </div>

            <div className="space-y-2 rounded-md border border-border bg-secondary p-2.5">
              <input
                value={newMapName}
                onChange={(e) => setNewMapName(e.target.value)}
                placeholder="Tên bản đồ mới (VD: Tang1_V5)"
                className="w-full rounded border border-input bg-card px-2.5 py-1.5 text-foreground outline-none focus:border-primary"
              />
              <button
                type="button"
                onClick={() => void handleSaveMap()}
                disabled={!online || !mappingActive || Boolean(busy)}
                className="flex w-full items-center justify-center gap-1.5 rounded-md bg-emerald-600 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {busy === 'save-map' ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                Lưu bản đồ lên hệ thống
              </button>
            </div>
          </div>
        </div>

        <div className="flex min-h-0 flex-col rounded-lg border border-border bg-card p-3 shadow-xs">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-foreground">Bản đồ SLAM trực tiếp (/map)</span>
            {telemetry?.autonomousMappingMessage && (
              <span className="text-muted-foreground">{telemetry.autonomousMappingMessage}</span>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-hidden rounded-md border border-border bg-muted">
            {mapMeta ? (
              <OperationsMap2D map={mapMeta} robot={telemetry?.pose} />
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                Bấm "Bật SLAM" hoặc "Tự hành vẽ" để bắt đầu dựng bản đồ 2D trực tiếp.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
