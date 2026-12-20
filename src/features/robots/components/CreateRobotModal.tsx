import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { robotAdminApi } from '../api/robotAdminApi'
import type { RobotModelRecord, RobotProvisioningResult } from '../types/robotAdmin'

interface CreateRobotModalProps {
  open: boolean
  models: RobotModelRecord[]
  onClose: () => void
  onCreated: (result: RobotProvisioningResult) => void
}

export function CreateRobotModal({ open, models, onClose, onCreated }: CreateRobotModalProps) {
  const [name, setName] = useState('')
  const [serialNumber, setSerialNumber] = useState('')
  const [modelId, setModelId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (open) {
      setName('')
      setSerialNumber('')
      setModelId(models[0]?.id ?? '')
      setError('')
    }
  }, [open, models])

  if (!open) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !serialNumber.trim() || !modelId) {
      setError('Vui lòng nhập đầy đủ Tên hiển thị, Số sê-ri và Dòng xe.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const result = await robotAdminApi.createRobot({
        model_id: modelId,
        serial_number: serialNumber.trim(),
        name: name.trim(),
      })
      onCreated(result)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo hồ sơ robot.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">Thêm robot mới</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 px-6 py-5">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Tên hiển thị</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ví dụ: Xe Tầng 1 - 01"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Số sê-ri trên thân xe
            </label>
            <input
              type="text"
              value={serialNumber}
              onChange={(e) => setSerialNumber(e.target.value)}
              placeholder="Ví dụ: LIBBOT-M1-0001"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Dòng xe</label>
            <select
              value={modelId}
              onChange={(e) => setModelId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              {models.length === 0 ? (
                <option value="">Chưa có dòng xe nào</option>
              ) : (
                models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.code}
                  </option>
                ))
              )}
            </select>
          </div>

          {error && <p className="text-xs text-rose-600">{error}</p>}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={busy || models.length === 0}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90 disabled:opacity-50"
          >
            {busy ? 'Đang tạo...' : 'Tạo hồ sơ'}
          </button>
        </div>
      </form>
    </div>
  )
}
