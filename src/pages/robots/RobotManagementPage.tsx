import { useCallback, useEffect, useState } from 'react'
import { Bot, Download, KeyRound, Plus, PowerOff, RefreshCw, Settings2 } from 'lucide-react'
import {
  downloadDeviceJsonFile,
  robotAdminApi,
} from '@/features/robots/api/robotAdminApi'
import type {
  DeviceJsonPayload,
  RobotCapabilities,
  RobotEffectiveParams,
  RobotModelRecord,
  RobotSummaryRecord,
} from '@/features/robots/types/robotAdmin'

const DEFAULT_CAPABILITIES: RobotCapabilities = {
  has_camera: true,
  has_speaker: true,
  has_auto_dock: true,
}

const DEFAULT_PARAMS: RobotEffectiveParams = {
  max_linear_speed: 0.5,
  max_angular_speed: 1.0,
  footprint_radius: 0.3,
  battery_low_pct: 20,
  telemetry_hz: 5,
  book_detect_conf_threshold: 0.5,
  shelf_clearance_m: 0.4,
  amcl_localization_timeout_sec: 20,
  idle_return_park_sec: 20,
}

export default function RobotManagementPage() {
  const [tab, setTab] = useState<'robots' | 'models'>('robots')
  const [robots, setRobots] = useState<RobotSummaryRecord[]>([])
  const [models, setModels] = useState<RobotModelRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [issuedDeviceJson, setIssuedDeviceJson] = useState<DeviceJsonPayload | null>(null)

  // Create robot form
  const [showCreateRobot, setShowCreateRobot] = useState(false)
  const [robotName, setRobotName] = useState('')
  const [robotSerial, setRobotSerial] = useState('')
  const [robotModelId, setRobotModelId] = useState('')
  const [robotOverridesText, setRobotOverridesText] = useState('')

  // Create / edit model form
  const [showCreateModel, setShowCreateModel] = useState(false)
  const [editingModelId, setEditingModelId] = useState<string | null>(null)
  const [modelCode, setModelCode] = useState('')
  const [modelCaps, setModelCaps] = useState<RobotCapabilities>(DEFAULT_CAPABILITIES)
  const [modelParams, setModelParams] = useState<RobotEffectiveParams>(DEFAULT_PARAMS)

  const loadAll = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [robotList, modelList] = await Promise.all([
        robotAdminApi.listRobots(),
        robotAdminApi.listModels(true),
      ])
      setRobots(robotList)
      setModels(modelList)
      if (!robotModelId && modelList.length > 0) {
        const active = modelList.find((m) => m.is_active) ?? modelList[0]
        setRobotModelId(active.id)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được dữ liệu robot.')
    } finally {
      setLoading(false)
    }
  }, [robotModelId])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const handleCreateRobot = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    try {
      let overrides: Record<string, unknown> | null = null
      if (robotOverridesText.trim()) {
        overrides = JSON.parse(robotOverridesText) as Record<string, unknown>
      }
      const res = await robotAdminApi.createRobot({
        model_id: robotModelId,
        serial_number: robotSerial,
        name: robotName,
        param_overrides: overrides,
      })
      setIssuedDeviceJson(res.device_json)
      setShowCreateRobot(false)
      setRobotName('')
      setRobotSerial('')
      setRobotOverridesText('')
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo robot mới.')
    }
  }

  const handleReissue = async (robot: RobotSummaryRecord) => {
    setError(null)
    try {
      const res = await robotAdminApi.reissueCredentials(robot.id)
      setIssuedDeviceJson(res.device_json)
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cấp lại device.json.')
    }
  }

  const handleFactoryReset = async (robot: RobotSummaryRecord) => {
    if (!window.confirm(`Factory Reset robot "${robot.name}" (${robot.serial_number})? Secret cũ sẽ bị thu hồi và robot quay về trạng thái REGISTERED.`)) return
    setError(null)
    try {
      const res = await robotAdminApi.factoryResetRobot(robot.id)
      setIssuedDeviceJson(res.device_json)
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể Factory Reset robot.')
    }
  }

  const handleDecommission = async (robot: RobotSummaryRecord) => {
    if (!window.confirm(`Ngừng sử dụng robot "${robot.name}" (${robot.serial_number})?`)) return
    setError(null)
    try {
      await robotAdminApi.decommissionRobot(robot.id)
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể ngừng sử dụng robot.')
    }
  }

  const handleSaveModel = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    try {
      if (editingModelId) {
        await robotAdminApi.updateModel(editingModelId, {
          code: modelCode,
          capabilities: modelCaps,
          default_params: modelParams,
          is_active: true,
        })
      } else {
        await robotAdminApi.createModel({
          code: modelCode,
          capabilities: modelCaps,
          default_params: modelParams,
          is_active: true,
        })
      }
      setShowCreateModel(false)
      setEditingModelId(null)
      setModelCode('')
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu dòng máy.')
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Quản lý Robot &amp; Dòng máy</h1>
          <p className="text-sm text-muted-foreground">
            Tạo dòng máy (ROBOT_MODEL), cấp phát robot mới và tải file device.json một lần duy nhất.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-xs font-medium hover:bg-muted"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Làm mới
          </button>
          {tab === 'robots' ? (
            <button
              type="button"
              onClick={() => setShowCreateRobot((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-medium text-primary-foreground hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" />
              Tạo Robot mới
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setEditingModelId(null)
                setModelCode('')
                setModelCaps(DEFAULT_CAPABILITIES)
                setModelParams(DEFAULT_PARAMS)
                setShowCreateModel((v) => !v)
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-medium text-primary-foreground hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" />
              Tạo Dòng máy
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {issuedDeviceJson && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                Đã sinh device.json cho {issuedDeviceJson.serial_number} (chỉ hiển thị 1 lần)
              </h3>
              <p className="text-xs text-muted-foreground">
                <strong>Cách 2 (Wi-Fi Hotspot — Khuyên dùng):</strong> Kết nối Wi-Fi <code>LIBBOT-SETUP</code>, mở{' '}
                <code>http://192.168.4.1</code>, nhập PIN (<code>LIBBOT_FACTORY_SETUP_PIN</code>) để upload file này, sau đó nhập Wi-Fi thư viện.
                <br />
                <strong>Cách 1 (CLI/SSH):</strong> Chạy <code>./scripts/provision_robot.sh device.json pi@&lt;ip&gt;</code>.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => downloadDeviceJsonFile(issuedDeviceJson, issuedDeviceJson.serial_number)}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
              >
                <Download className="h-3.5 w-3.5" />
                Tải device.json
              </button>
              <button
                type="button"
                onClick={() => setIssuedDeviceJson(null)}
                className="rounded-md border border-border px-2.5 py-1.5 text-xs"
              >
                Đóng
              </button>
            </div>
          </div>
          <pre className="overflow-x-auto rounded bg-background/80 p-3 text-xs">
            {JSON.stringify(issuedDeviceJson, null, 2)}
          </pre>
        </div>
      )}

      <div className="flex gap-2 border-b border-border pb-2">
        <button
          type="button"
          onClick={() => setTab('robots')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${
            tab === 'robots' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'
          }`}
        >
          <Bot className="h-4 w-4" />
          Danh sách Robot ({robots.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('models')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${
            tab === 'models' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'
          }`}
        >
          <Settings2 className="h-4 w-4" />
          Dòng máy ({models.length})
        </button>
      </div>

      {tab === 'robots' && (
        <div className="space-y-4">
          {showCreateRobot && (
            <form onSubmit={(e) => void handleCreateRobot(e)} className="grid gap-4 rounded-lg border border-border bg-card p-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Dòng máy (ROBOT_MODEL)</label>
                <select
                  value={robotModelId}
                  onChange={(e) => setRobotModelId(e.target.value)}
                  required
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                >
                  {models.filter((m) => m.is_active).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.code}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Số sê-ri (Serial Number)</label>
                <input
                  value={robotSerial}
                  onChange={(e) => setRobotSerial(e.target.value)}
                  placeholder="LIBBOT-M1-0001"
                  required
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Tên hiển thị</label>
                <input
                  value={robotName}
                  onChange={(e) => setRobotName(e.target.value)}
                  placeholder="Libbot Tầng 1 - Xe 01"
                  required
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Param overrides (JSON, tùy chọn)</label>
                <input
                  value={robotOverridesText}
                  onChange={(e) => setRobotOverridesText(e.target.value)}
                  placeholder='{"max_linear_speed": 0.35}'
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 sm:col-span-2">
                <button type="button" onClick={() => setShowCreateRobot(false)} className="rounded-md border border-border px-3 py-1.5 text-xs">
                  Hủy
                </button>
                <button type="submit" className="rounded-md bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground">
                  Tạo &amp; Sinh device.json
                </button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Robot</th>
                  <th className="px-4 py-3">Model</th>
                  <th className="px-4 py-3">Cấp phát</th>
                  <th className="px-4 py-3">Kết nối / Định vị</th>
                  <th className="px-4 py-3">Pin</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">
                      Đang tải...
                    </td>
                  </tr>
                ) : robots.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">
                      Chưa có robot nào. Bấm &quot;Tạo Robot mới&quot; để bắt đầu.
                    </td>
                  </tr>
                ) : (
                  robots.map((robot) => (
                    <tr key={robot.id}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">{robot.name}</div>
                        <div className="text-xs font-mono text-muted-foreground">{robot.serial_number}</div>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium">{robot.model_code}</td>
                      <td className="px-4 py-3">
                        <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">
                          {robot.provisioning_state}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span
                          className={`mr-2 inline-block rounded-full px-2 py-0.5 font-medium ${
                            robot.connection_state === 'ONLINE'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {robot.connection_state}
                        </span>
                        <span className="text-muted-foreground">{robot.localization_state}</span>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {robot.battery_pct !== null ? `${Math.round(robot.battery_pct)}%` : '—'}
                      </td>
                      <td className="px-4 py-3 text-right space-x-2">
                        {robot.provisioning_state === 'REGISTERED' && (
                          <button
                            type="button"
                            onClick={() => void handleReissue(robot)}
                            className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs hover:bg-muted"
                          >
                            <KeyRound className="h-3 w-3" />
                            Cấp lại device.json
                          </button>
                        )}
                        {robot.provisioning_state === 'ACTIVE' && (
                          <button
                            type="button"
                            onClick={() => void handleFactoryReset(robot)}
                            className="inline-flex items-center gap-1 rounded border border-amber-500/40 px-2 py-1 text-xs text-amber-700 hover:bg-amber-500/10 dark:text-amber-300"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Factory Reset
                          </button>
                        )}
                        {robot.provisioning_state !== 'DECOMMISSIONED' && (
                          <button
                            type="button"
                            onClick={() => void handleDecommission(robot)}
                            className="inline-flex items-center gap-1 rounded border border-destructive/40 px-2 py-1 text-xs text-destructive hover:bg-destructive/10"
                          >
                            <PowerOff className="h-3 w-3" />
                            Ngừng dùng
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'models' && (
        <div className="space-y-4">
          {showCreateModel && (
            <form onSubmit={(e) => void handleSaveModel(e)} className="space-y-4 rounded-lg border border-border bg-card p-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Mã dòng máy (Code)</label>
                  <input
                    value={modelCode}
                    onChange={(e) => setModelCode(e.target.value)}
                    placeholder="LIBBOT-M1"
                    required
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div className="flex items-end gap-4 text-xs">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={modelCaps.has_camera}
                      onChange={(e) => setModelCaps({ ...modelCaps, has_camera: e.target.checked })}
                    />
                    Camera
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={modelCaps.has_speaker}
                      onChange={(e) => setModelCaps({ ...modelCaps, has_speaker: e.target.checked })}
                    />
                    Loa TTS
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={modelCaps.has_auto_dock}
                      onChange={(e) => setModelCaps({ ...modelCaps, has_auto_dock: e.target.checked })}
                    />
                    Tự sạc
                  </label>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs">Max Linear Speed (m/s)</label>
                  <input
                    type="number"
                    step="0.05"
                    value={modelParams.max_linear_speed}
                    onChange={(e) => setModelParams({ ...modelParams, max_linear_speed: Number(e.target.value) })}
                    className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs">Max Angular Speed (rad/s)</label>
                  <input
                    type="number"
                    step="0.05"
                    value={modelParams.max_angular_speed}
                    onChange={(e) => setModelParams({ ...modelParams, max_angular_speed: Number(e.target.value) })}
                    className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs">Footprint Radius (m)</label>
                  <input
                    type="number"
                    step="0.05"
                    value={modelParams.footprint_radius}
                    onChange={(e) => setModelParams({ ...modelParams, footprint_radius: Number(e.target.value) })}
                    className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs">Battery Low (%)</label>
                  <input
                    type="number"
                    value={modelParams.battery_low_pct}
                    onChange={(e) => setModelParams({ ...modelParams, battery_low_pct: Number(e.target.value) })}
                    className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs">Telemetry Hz</label>
                  <input
                    type="number"
                    value={modelParams.telemetry_hz}
                    onChange={(e) => setModelParams({ ...modelParams, telemetry_hz: Number(e.target.value) })}
                    className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs">Book Detect Conf (0–1)</label>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    max="1"
                    value={modelParams.book_detect_conf_threshold}
                    onChange={(e) => setModelParams({ ...modelParams, book_detect_conf_threshold: Number(e.target.value) })}
                    className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs">Shelf Clearance (m)</label>
                  <input
                    type="number"
                    step="0.05"
                    value={modelParams.shelf_clearance_m}
                    onChange={(e) => setModelParams({ ...modelParams, shelf_clearance_m: Number(e.target.value) })}
                    className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs">AMCL Timeout (s)</label>
                  <input
                    type="number"
                    step="1"
                    value={modelParams.amcl_localization_timeout_sec}
                    onChange={(e) => setModelParams({ ...modelParams, amcl_localization_timeout_sec: Number(e.target.value) })}
                    className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs">Idle Return PARK (s)</label>
                  <input
                    type="number"
                    step="1"
                    value={modelParams.idle_return_park_sec}
                    onChange={(e) => setModelParams({ ...modelParams, idle_return_park_sec: Number(e.target.value) })}
                    className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowCreateModel(false)} className="rounded-md border border-border px-3 py-1.5 text-xs">
                  Hủy
                </button>
                <button type="submit" className="rounded-md bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground">
                  {editingModelId ? 'Cập nhật Model' : 'Tạo Model'}
                </button>
              </div>
            </form>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            {models.map((m) => (
              <div key={m.id} className="rounded-lg border border-border bg-card p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-foreground">{m.code}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingModelId(m.id)
                      setModelCode(m.code)
                      setModelCaps(m.capabilities)
                      setModelParams(m.default_params)
                      setShowCreateModel(true)
                    }}
                    className="rounded border border-border px-2 py-1 text-xs hover:bg-muted"
                  >
                    Sửa
                  </button>
                </div>
                <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                  <span>Camera: {m.capabilities.has_camera ? 'Có' : 'Không'}</span>
                  <span>• Loa: {m.capabilities.has_speaker ? 'Có' : 'Không'}</span>
                  <span>• Tự sạc: {m.capabilities.has_auto_dock ? 'Có' : 'Không'}</span>
                </div>
                <div className="text-xs text-muted-foreground">
                  Vận tốc: {m.default_params.max_linear_speed} m/s • Pin yếu: {m.default_params.battery_low_pct}% • Telemetry: {m.default_params.telemetry_hz} Hz
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
