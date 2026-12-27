import { useState, type ChangeEvent, type DragEvent } from 'react'
import { AlertTriangle, CheckCircle2, ImagePlus, Loader2, ScanSearch, Sparkles, Upload } from 'lucide-react'
import { authenticatedFetch } from '@/services/http/authTokens'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '')
  .replace(/\/$/, '')
  .replace(/\/api$/i, '')

interface VisionInspectBook {
  qr_code: string | null
  level_number: number
  is_tilted: boolean
  status: string
}

interface VisionInspectResponse {
  status: string
  tiers: {
    expected_levels: number
    detected_levels: number
    coverage_complete: boolean
    divider_source: string
  }
  books: VisionInspectBook[]
  tilted_qr_codes: string[]
  visual_check_status: string
  tilt_model_used: string | null
  summary: {
    total_books: number
    ok_count: number
    missing_qr_count: number
    tilted_count: number
  }
  inference_ms: number
  image_base64?: string
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const commaIndex = result.indexOf(',')
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result)
    }
    reader.onerror = () => reject(new Error('Không thể đọc file ảnh đã chọn.'))
    reader.readAsDataURL(file)
  })
}

export default function VisionInspectPage() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string>('')
  const [expectedLevels, setExpectedLevels] = useState<number>(2)
  const [threshold, setThreshold] = useState<number>(0.5)
  const [checkTilt, setCheckTilt] = useState<boolean>(true)
  const [isLoading, setIsLoading] = useState<boolean>(false)
  const [error, setError] = useState<string>('')
  const [result, setResult] = useState<VisionInspectResponse | null>(null)

  function handleSelectFile(file: File | null) {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setError('Vui lòng chọn file ảnh hợp lệ (JPG, PNG, WEBP...).')
      return
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setSelectedFile(file)
    setPreviewUrl(URL.createObjectURL(file))
    setResult(null)
    setError('')
  }

  function onFileInputChange(event: ChangeEvent<HTMLInputElement>) {
    handleSelectFile(event.target.files?.[0] ?? null)
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    handleSelectFile(event.dataTransfer.files?.[0] ?? null)
  }

  async function handleInspect() {
    if (!selectedFile) {
      setError('Vui lòng tải lên một ảnh kệ sách trước khi kiểm tra.')
      return
    }
    setIsLoading(true)
    setError('')
    try {
      const imageBase64 = await fileToBase64(selectedFile)
      const response = await authenticatedFetch(`${API_BASE_URL}/api/workflow-data/inventory/inspect-frame`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image_base64: imageBase64,
          threshold,
          expected_levels: expectedLevels,
          include_missing_qr: true,
          with_overlay: true,
          check_tilt: checkTilt,
        }),
      })
      const text = await response.text()
      const payload = text ? JSON.parse(text) : {}
      if (!response.ok) {
        throw new Error((payload as { message?: string }).message ?? `Lỗi API (${response.status})`)
      }
      setResult(payload as VisionInspectResponse)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể phân tích ảnh.')
    } finally {
      setIsLoading(false)
    }
  }

  const overlayDataUrl = result?.image_base64 ? `data:image/jpeg;base64,${result.image_base64}` : ''

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-[#17181c]">
            <ScanSearch className="h-6 w-6 text-primary" />
            Kiểm thử nhận diện kệ sách
          </h1>
          <p className="mt-1 text-sm text-[#596174]">
            Tải ảnh kệ sách để xem trực quan vùng nhận diện sách (ONNX), mã QR, chia tầng và phát hiện sách nghiêng (Gemini).
          </p>
        </div>
      </header>

      <section className="grid gap-5 border border-[#e4e6eb] bg-white p-5 lg:grid-cols-[1.2fr_1fr]">
        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={onDrop}
          className="flex min-h-[190px] cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-[#cfd5e2] bg-[#fafafd] p-5 text-center transition-colors hover:border-primary hover:bg-[#f4f6fc]"
        >
          <input type="file" accept="image/*" onChange={onFileInputChange} className="hidden" />
          <ImagePlus className="mb-2 h-8 w-8 text-primary" />
          <p className="text-sm font-semibold text-[#17181c]">
            {selectedFile ? selectedFile.name : 'Kéo thả ảnh vào đây hoặc bấm để chọn ảnh'}
          </p>
          <p className="mt-1 text-xs text-[#687386]">
            {selectedFile ? `${(selectedFile.size / 1024).toFixed(1)} KB` : 'Hỗ trợ JPG, PNG, WEBP'}
          </p>
        </label>

        <div className="flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="expected-levels" className="block text-xs font-medium text-[#596174]">
                  Số tầng dự kiến
                </label>
                <input
                  id="expected-levels"
                  type="number"
                  min={1}
                  max={6}
                  value={expectedLevels}
                  onChange={(e) => setExpectedLevels(Math.min(6, Math.max(1, Number(e.target.value) || 2)))}
                  className="mt-1 h-9 w-full rounded border border-[#d9dce5] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="vision-threshold" className="block text-xs font-medium text-[#596174]">
                  Ngưỡng nhận diện ({threshold.toFixed(2)})
                </label>
                <input
                  id="vision-threshold"
                  type="range"
                  min={0.1}
                  max={0.95}
                  step={0.05}
                  value={threshold}
                  onChange={(e) => setThreshold(Number(e.target.value))}
                  className="mt-3 w-full accent-primary"
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 rounded border border-[#e4e6eb] bg-[#fcfcfd] px-3 py-2.5 text-sm">
              <input
                type="checkbox"
                checked={checkTilt}
                onChange={(e) => setCheckTilt(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
              <Sparkles className="h-4 w-4 text-amber-600" />
              <span>Kiểm tra sách nghiêng</span>
            </label>
          </div>

          <button
            type="button"
            disabled={!selectedFile || isLoading}
            onClick={() => void handleInspect()}
            className="inline-flex h-10 items-center justify-center gap-2 rounded bg-primary px-4 text-sm font-semibold text-white hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {isLoading ? 'Đang phân tích ảnh...' : 'Phân tích ảnh'}
          </button>
        </div>
      </section>

      {error && (
        <div role="alert" className="flex items-center gap-2 border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {(previewUrl || overlayDataUrl) && (
        <section className="grid gap-5 lg:grid-cols-2">
          <div className="border border-[#e4e6eb] bg-white p-4">
            <h2 className="mb-3 text-sm font-semibold text-[#17181c]">Ảnh gốc</h2>
            {previewUrl ? (
              <img src={previewUrl} alt="Ảnh gốc" className="max-h-[460px] w-full rounded border border-[#edf0f4] bg-[#fafafd] object-contain" />
            ) : (
              <div className="flex h-64 items-center justify-center text-sm text-[#687386]">Chưa có ảnh</div>
            )}
          </div>

          <div className="border border-[#e4e6eb] bg-white p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#17181c]">Ảnh kết quả nhận diện (Overlay)</h2>
              {result && <span className="text-xs text-[#687386]">{result.inference_ms} ms</span>}
            </div>
            {isLoading ? (
              <div className="flex h-64 items-center justify-center gap-2 text-sm text-[#687386]">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                Đang chạy...
              </div>
            ) : overlayDataUrl ? (
              <img src={overlayDataUrl} alt="Ảnh kết quả nhận diện" className="max-h-[460px] w-full rounded border border-[#edf0f4] bg-[#fafafd] object-contain" />
            ) : (
              <div className="flex h-64 items-center justify-center text-sm text-[#687386]">
                Bấm &ldquo;Phân tích ảnh&rdquo; để xem kết quả overlay.
              </div>
            )}
          </div>
        </section>
      )}

      {result && (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard label="Tổng sách phát hiện" value={result.summary.total_books} />
            <StatCard label="Đọc được QR" value={result.summary.ok_count} tone="green" />
            <StatCard label="Không đọc được QR" value={result.summary.missing_qr_count} tone={result.summary.missing_qr_count > 0 ? 'red' : undefined} />
            <StatCard label="Sách nghiêng" value={result.summary.tilted_count} tone={result.summary.tilted_count > 0 ? 'amber' : undefined} />
            <StatCard label="Số tầng phát hiện" value={`${result.tiers.detected_levels}/${result.tiers.expected_levels}`} />
          </section>

          <section className="border border-[#e4e6eb] bg-white">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e4e6eb] px-5 py-3">
              <h2 className="text-sm font-semibold text-[#17181c]">Chi tiết từng cuốn phát hiện ({result.books.length})</h2>
            </header>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#fafafd] text-xs uppercase text-[#687386]">
                  <tr>
                    <th className="px-5 py-3 font-medium">#</th>
                    <th className="px-4 py-3 font-medium">Mã QR</th>
                    <th className="px-4 py-3 font-medium">Tầng</th>
                    <th className="px-4 py-3 font-medium">Trạng thái QR</th>
                    <th className="px-4 py-3 font-medium">Nghiêng (Gemini)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf0f4]">
                  {result.books.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-6 text-center text-sm text-[#687386]">Không phát hiện cuốn sách nào trong ảnh.</td>
                    </tr>
                  ) : (
                    result.books.map((book, idx) => (
                      <tr key={`${book.qr_code ?? 'missing'}-${book.level_number}-${idx}`}>
                        <td className="px-5 py-3 text-xs text-[#687386]">{idx + 1}</td>
                        <td className="px-4 py-3 font-mono text-xs">{book.qr_code || '—'}</td>
                        <td className="px-4 py-3">Tầng {book.level_number}</td>
                        <td className="px-4 py-3">
                          {book.status === 'OK' ? (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" />OK
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-2 py-1 text-[10px] font-semibold text-rose-700">
                              <AlertTriangle className="h-3 w-3" />{book.status}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {book.is_tilted ? (
                            <span className="inline-flex items-center rounded bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800">Nghiêng</span>
                          ) : (
                            <span className="text-xs text-[#8d96a5]">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  )
}

function StatCard({ label, value, tone }: { label: string; value: number | string; tone?: 'green' | 'red' | 'amber' }) {
  const color = tone === 'green' ? 'text-emerald-700' : tone === 'red' ? 'text-rose-700' : tone === 'amber' ? 'text-amber-700' : 'text-[#17181c]'
  return (
    <div className="border border-[#e4e6eb] bg-white px-4 py-3">
      <p className="text-xs text-[#687386]">{label}</p>
      <p className={`mt-1 text-xl font-semibold ${color}`}>{value}</p>
    </div>
  )
}
