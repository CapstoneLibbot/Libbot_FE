import { useState } from 'react'
import { Plus, Pencil, X } from 'lucide-react'
import { robotAdminApi } from '../api/robotAdminApi'
import type { RobotModelRecord, RobotModelUpsertPayload } from '../types/robotAdmin'

interface RobotModelsTabProps {
  models: RobotModelRecord[]
  onRefresh: () => Promise<void>
}

const DEFAULT_PAYLOAD: RobotModelUpsertPayload = {
  code: '',
  capabilities: {
    has_camera: true,
    has_speaker: true,
    has_auto_dock: true,
  },
  default_params: {
    max_linear_speed: 0.5,
    max_angular_speed: 1.0,
    footprint_radius: 0.3,
    battery_low_pct: 20,
    telemetry_hz: 5,
    book_detect_conf_threshold: 0.5,
    shelf_clearance_m: 0.4,
    amcl_localization_timeout_sec: 20,
    idle_return_park_sec: 20,
  },
  is_active: true,
}

export function RobotModelsTab({ models, onRefresh }: RobotModelsTabProps) {
  const [editingModel, setEditingModel] = useState<RobotModelRecord | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [form, setForm] = useState<RobotModelUpsertPayload>(DEFAULT_PAYLOAD)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const openCreate = () => {
    setEditingModel(null)
    setForm(DEFAULT_PAYLOAD)
    setError('')
    setModalOpen(true)
  }

  const openEdit = (model: RobotModelRecord) => {
    setEditingModel(model)
    setForm({
      code: model.code,
      capabilities: { ...model.capabilities },
      default_params: { ...model.default_params },
      is_active: model.is_active,
    })
    setError('')
    setModalOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.code.trim()) {
      setError('Vui lòng nhập mã dòng xe.')
      return
    }
    setBusy(true)
    setError('')
    try {
      if (editingModel) {
        await robotAdminApi.updateModel(editingModel.id, form)
      } else {
        await robotAdminApi.createModel(form)
      }
      setModalOpen(false)
      await onRefresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu dòng xe.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-600">
          Cấu hình phần cứng và thông số vận hành mặc định theo từng dòng xe.
        </p>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-white hover:bg-primary/90"
        >
          <Plus className="h-4 w-4" />
          Thêm dòng xe
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {models.map((model) => (
          <div
            key={model.id}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            <div>
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-900">{model.code}</h3>
                <button
                  type="button"
                  onClick={() => openEdit(model)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Chỉnh sửa dòng xe"
                >
                  <Pencil className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                {model.capabilities.has_camera && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-700">Camera</span>
                )}
                {model.capabilities.has_speaker && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-700">Loa phát thanh</span>
                )}
                {model.capabilities.has_auto_dock && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-700">Tự động sạc</span>
                )}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
              <div>Tốc độ: {model.default_params.max_linear_speed} m/s</div>
              <div>Pin yếu: {model.default_params.battery_low_pct}%</div>
              <div>Bán kính: {model.default_params.footprint_radius} m</div>
              <div>Về đỗ: {model.default_params.idle_return_park_sec}s</div>
            </div>
          </div>
        ))}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                {editingModel ? `Chỉnh sửa dòng xe: ${editingModel.code}` : 'Thêm dòng xe mới'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 px-6 py-5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Mã dòng xe</label>
                <input
                  type="text"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  placeholder="Ví dụ: LIBBOT-M1"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <p className="mb-2 text-xs font-medium text-slate-700">Thiết bị phần cứng đi kèm</p>
                <div className="flex flex-wrap gap-4 text-sm text-slate-700">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={form.capabilities.has_camera}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          capabilities: { ...form.capabilities, has_camera: e.target.checked },
                        })
                      }
                    />
                    Camera
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={form.capabilities.has_speaker}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          capabilities: { ...form.capabilities, has_speaker: e.target.checked },
                        })
                      }
                    />
                    Loa phát thanh
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={form.capabilities.has_auto_dock}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          capabilities: { ...form.capabilities, has_auto_dock: e.target.checked },
                        })
                      }
                    />
                    Tự động sạc
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Tốc độ tối đa (m/s)
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    value={form.default_params.max_linear_speed}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        default_params: {
                          ...form.default_params,
                          max_linear_speed: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Ngưỡng pin yếu (%)
                  </label>
                  <input
                    type="number"
                    value={form.default_params.battery_low_pct}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        default_params: {
                          ...form.default_params,
                          battery_low_pct: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Bán kính thân xe (m)
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    value={form.default_params.footprint_radius}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        default_params: {
                          ...form.default_params,
                          footprint_radius: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Tự về điểm đỗ khi rảnh (giây)
                  </label>
                  <input
                    type="number"
                    value={form.default_params.idle_return_park_sec}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        default_params: {
                          ...form.default_params,
                          idle_return_park_sec: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {error && <p className="text-xs text-rose-600">{error}</p>}
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-6 py-3.5">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90 disabled:opacity-50"
              >
                {busy ? 'Đang lưu...' : 'Lưu dòng xe'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
