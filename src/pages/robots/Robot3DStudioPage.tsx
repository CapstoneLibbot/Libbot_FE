import { useCallback, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Box,
  Camera,
  ChevronRight,
  CircuitBoard,
  Cpu,
  Eye,
  EyeOff,
  Grid3x3,
  Info,
  Layers,
  Maximize2,
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  RotateCw,
  Sun,
} from 'lucide-react'
import { Robot3DScene } from '@/features/robots/components/Robot3DScene'
import {
  STUDIO_ENVIRONMENTS,
  STUDIO_MODELS,
  type CameraPreset,
  type RobotHotspot,
  type StudioModelId,
} from '@/features/robots/data/robot3dShowcaseData'

const MODEL_IDS: StudioModelId[] = ['robot', 'raspberry', 'stm32', 'l298n']

export default function Robot3DStudioPage() {
  const navigate = useNavigate()
  const containerRef = useRef<HTMLDivElement | null>(null)

  const [activeModelId, setActiveModelId] = useState<StudioModelId>('robot')
  const [envId, setEnvId] = useState(STUDIO_ENVIRONMENTS[0].id)
  const [autoRotate, setAutoRotate] = useState(true)
  const [showHotspots, setShowHotspots] = useState(true)
  const [showFloorGrid, setShowFloorGrid] = useState(false)
  const [showShadows, setShowShadows] = useState(true)
  const [showEmbeddedBoard, setShowEmbeddedBoard] = useState(true)
  const [showInfoPanel, setShowInfoPanel] = useState(true)
  const [isFullscreen, setIsFullscreen] = useState(false)

  const activeModel = STUDIO_MODELS[activeModelId]
  const activeEnvironment =
    STUDIO_ENVIRONMENTS.find((env) => env.id === envId) ?? STUDIO_ENVIRONMENTS[0]

  const [activePresetId, setActivePresetId] = useState(
    activeModel.cameraPresets[0].id,
  )
  const [activeHotspot, setActiveHotspot] = useState<RobotHotspot | null>(null)
  const [cameraPosition, setCameraPosition] = useState<[number, number, number]>(
    activeModel.cameraPresets[0].position,
  )
  const [cameraTarget, setCameraTarget] = useState<[number, number, number]>(
    activeModel.cameraPresets[0].target,
  )
  const [cameraTransitionKey, setCameraTransitionKey] = useState(0)

  const handleSelectModel = useCallback((modelId: StudioModelId) => {
    const nextModel = STUDIO_MODELS[modelId]
    const overview = nextModel.cameraPresets[0]
    setActiveModelId(modelId)
    setActiveHotspot(null)
    setActivePresetId(overview.id)
    setAutoRotate(true)
    setCameraPosition(overview.position)
    setCameraTarget(overview.target)
    setCameraTransitionKey((k) => k + 1)
  }, [])

  const handleSelectCameraPreset = useCallback((preset: CameraPreset) => {
    setActivePresetId(preset.id)
    setActiveHotspot(null)
    setCameraPosition(preset.position)
    setCameraTarget(preset.target)
    setCameraTransitionKey((k) => k + 1)
  }, [])

  const handleSelectHotspot = useCallback((hotspot: RobotHotspot | null) => {
    setActiveHotspot(hotspot)
    if (hotspot) {
      setActivePresetId('')
      setAutoRotate(false)
      setCameraPosition(hotspot.cameraPosition)
      setCameraTarget(hotspot.cameraTarget)
      setCameraTransitionKey((k) => k + 1)
      setShowInfoPanel(true)
    }
  }, [])

  const handleResetView = useCallback(() => {
    const overview = activeModel.cameraPresets[0]
    setActivePresetId(overview.id)
    setActiveHotspot(null)
    setAutoRotate(true)
    setCameraPosition(overview.position)
    setCameraTarget(overview.target)
    setCameraTransitionKey((k) => k + 1)
  }, [activeModel])

  const handleToggleFullscreen = useCallback(async () => {
    if (!containerRef.current) return
    try {
      if (!document.fullscreenElement) {
        await containerRef.current.requestFullscreen()
        setIsFullscreen(true)
      } else {
        await document.exitFullscreen()
        setIsFullscreen(false)
      }
    } catch {
      // Ignore fullscreen errors if browser blocks it
    }
  }, [])

  return (
    <div
      ref={containerRef}
      className="relative flex h-full min-h-[640px] w-full flex-col overflow-hidden text-slate-100 select-none"
      style={{ background: activeEnvironment.backdropStyle }}
    >
      {/* Subtle ambient glow behind the model */}
      <div
        className="pointer-events-none absolute inset-0 opacity-40"
        style={{
          background:
            'radial-gradient(circle at 46% 52%, rgba(56, 189, 248, 0.12), transparent 52%)',
        }}
      />

      {/* Top Studio Bar */}
      <header className="relative z-20 flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/robots')}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3.5 text-xs font-medium text-slate-200 backdrop-blur-md transition hover:border-white/25 hover:bg-white/10"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Quản lý Robot</span>
          </button>

          {/* Dual-Model Switcher */}
          <div className="flex items-center gap-1 rounded-full border border-white/12 bg-black/40 p-1 backdrop-blur-xl">
            {MODEL_IDS.map((modelId) => {
              const cfg = STUDIO_MODELS[modelId]
              const isSelected = modelId === activeModelId
              const Icon = modelId === 'robot' ? Bot : CircuitBoard
              return (
                <button
                  key={modelId}
                  type="button"
                  onClick={() => handleSelectModel(modelId)}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition ${
                    isSelected
                      ? 'bg-sky-500 text-white shadow-sm shadow-sky-500/30'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{cfg.shortLabel}</span>
                </button>
              )
            })}
          </div>

          <span className="hidden rounded-md border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-sky-300 uppercase xl:inline-block">
            {activeModel.badge}
          </span>
        </div>

        {/* Studio Quick Toggles */}
        <div className="flex items-center gap-1.5 rounded-full border border-white/10 bg-black/35 p-1 backdrop-blur-xl">
          {activeModelId === 'robot' && (
            <button
              type="button"
              onClick={() => setShowEmbeddedBoard((v) => !v)}
              title="Hiện/ẩn các bo mạch (Raspberry Pi, STM32, L298N) bên trong xe"
              className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition ${
                showEmbeddedBoard
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30'
                  : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Bo mạch</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowHotspots((v) => !v)}
            title={showHotspots ? 'Ẩn điểm chú thích' : 'Hiện điểm chú thích'}
            className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition ${
              showHotspots
                ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/30'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            {showHotspots ? (
              <Eye className="h-3.5 w-3.5" />
            ) : (
              <EyeOff className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">Chú thích</span>
          </button>

          <button
            type="button"
            onClick={() => setShowFloorGrid((v) => !v)}
            title="Bật/tắt lưới sàn"
            className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition ${
              showFloorGrid
                ? 'bg-white/15 text-white'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Grid3x3 className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Lưới sàn</span>
          </button>

          <button
            type="button"
            onClick={() => setShowShadows((v) => !v)}
            title="Bật/tắt đổ bóng"
            className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition ${
              showShadows
                ? 'bg-white/15 text-white'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Sun className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Đổ bóng</span>
          </button>

          <button
            type="button"
            onClick={handleResetView}
            title="Đặt lại góc nhìn"
            className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Reset</span>
          </button>

          <button
            type="button"
            onClick={() => setShowInfoPanel((v) => !v)}
            title={showInfoPanel ? 'Thu gọn bảng thông tin' : 'Mở bảng thông tin'}
            className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition ${
              showInfoPanel
                ? 'bg-white/15 text-white'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            {showInfoPanel ? (
              <PanelRightClose className="h-3.5 w-3.5" />
            ) : (
              <PanelRightOpen className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">Thông tin</span>
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            title={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </header>

      {/* Main Studio Stage */}
      <div className="relative flex min-h-0 flex-1">
        {/* 3D Canvas */}
        <div className="relative h-full flex-1">
          <Robot3DScene
            activeModel={activeModel}
            environment={activeEnvironment}
            autoRotate={autoRotate}
            showHotspots={showHotspots}
            showFloorGrid={showFloorGrid}
            showShadows={showShadows}
            showEmbeddedBoard={showEmbeddedBoard}
            activeHotspotId={activeHotspot?.id ?? null}
            onSelectHotspot={handleSelectHotspot}
            cameraTargetPosition={cameraPosition}
            cameraTargetLookAt={cameraTarget}
            cameraTransitionKey={cameraTransitionKey}
          />

          {/* Top-left subtle telemetry card */}
          <div className="pointer-events-none absolute top-3 left-4 z-10 hidden rounded-2xl border border-white/10 bg-black/35 px-4 py-3 text-xs backdrop-blur-xl sm:block sm:left-6">
            <div className="flex items-center gap-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              <Box className="h-3.5 w-3.5 text-sky-400" />
              <span>Model Studio</span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-x-5 gap-y-1 text-[11px]">
              <span className="text-slate-400">Mô hình</span>
              <span className="text-right font-medium text-slate-200">
                {activeModel.shortLabel}
              </span>
              <span className="text-slate-400">Định dạng</span>
              <span className="text-right font-medium text-slate-200">
                GLB · Draco/PBR
              </span>
              <span className="text-slate-400">Môi trường</span>
              <span className="text-right font-medium text-slate-200">
                {activeEnvironment.label}
              </span>
              <span className="text-slate-400">Thao tác</span>
              <span className="text-right font-medium text-slate-200">
                Kéo xoay · Cuộn zoom
              </span>
            </div>
          </div>

          {/* Bottom Floating Studio Dock (Orbs + Camera Presets) */}
          <div className="pointer-events-none absolute inset-x-0 bottom-5 z-20 flex justify-center px-4">
            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-full border border-white/12 bg-black/50 px-3 py-2 shadow-2xl backdrop-blur-xl">
              {/* Auto-rotate button */}
              <button
                type="button"
                onClick={() => setAutoRotate((v) => !v)}
                title={autoRotate ? 'Tạm dừng xoay tự động' : 'Tự động xoay'}
                className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
                  autoRotate
                    ? 'bg-sky-500 text-white shadow-md shadow-sky-500/30'
                    : 'bg-white/5 text-slate-300 hover:bg-white/15'
                }`}
              >
                <RotateCw
                  className={`h-4 w-4 ${autoRotate ? 'animate-spin' : ''}`}
                  style={autoRotate ? { animationDuration: '5s' } : undefined}
                />
              </button>

              <div className="h-5 w-px bg-white/15" />

              {/* Environment Lighting Orbs */}
              <div className="flex items-center gap-2 px-1">
                {STUDIO_ENVIRONMENTS.map((env) => {
                  const isActive = env.id === envId
                  return (
                    <button
                      key={env.id}
                      type="button"
                      onClick={() => setEnvId(env.id)}
                      title={env.label}
                      className={`h-7 w-7 rounded-full bg-gradient-to-br ${env.swatchClass} transition-transform ${
                        isActive
                          ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-zinc-900'
                          : 'opacity-75 hover:scale-105 hover:opacity-100'
                      }`}
                    />
                  )
                })}
              </div>

              <div className="hidden h-5 w-px bg-white/15 sm:block" />

              {/* Camera Angle Presets */}
              <div className="hidden items-center gap-1 sm:flex">
                <Camera className="mr-1 h-3.5 w-3.5 text-slate-400" />
                {activeModel.cameraPresets.map((preset) => {
                  const isActive = preset.id === activePresetId
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectCameraPreset(preset)}
                      className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                        isActive
                          ? 'bg-white text-zinc-950 shadow-sm'
                          : 'text-slate-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {preset.label}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Right Info & Components Panel */}
        {showInfoPanel && (
          <aside className="relative z-20 flex w-full max-w-sm flex-col border-l border-white/10 bg-zinc-950/75 backdrop-blur-2xl max-lg:absolute max-lg:inset-y-0 max-lg:right-0">
            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {(activeModelId !== 'robot' || true) && (
                <div className="flex items-center justify-between gap-2 lg:hidden">
                  {activeModelId !== 'robot' ? (
                    <button
                      type="button"
                      onClick={() => handleSelectModel('robot')}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-slate-300 transition hover:bg-white/10 hover:text-white"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>Về Robot</span>
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    onClick={() => setShowInfoPanel(false)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                  >
                    <PanelRightClose className="h-4 w-4" />
                  </button>
                </div>
              )}

              {activeModelId !== 'robot' && (
                <button
                  type="button"
                  onClick={() => handleSelectModel('robot')}
                  className="hidden items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white lg:inline-flex"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Về Robot 3 tầng</span>
                </button>
              )}

              {/* Active Hotspot Detail */}
              {activeHotspot && (
                <div className="rounded-2xl border border-sky-400/35 bg-sky-500/10 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sky-500 text-xs font-bold text-white">
                        {activeHotspot.number}
                      </span>
                      <div>
                        <h2 className="text-sm font-semibold text-white">
                          {activeHotspot.title}
                        </h2>
                        <p className="text-[11px] text-sky-300">
                          {activeHotspot.subtitle}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetView}
                      className="rounded-md px-2 py-0.5 text-[11px] text-slate-300 hover:bg-white/10 hover:text-white"
                    >
                      Bỏ chọn
                    </button>
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-slate-200">
                    {activeHotspot.description}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {activeHotspot.specs.map((spec) => (
                      <span
                        key={spec}
                        className="rounded-md border border-white/10 bg-black/30 px-2 py-0.5 text-[11px] text-slate-200"
                      >
                        {spec}
                      </span>
                    ))}
                  </div>
                  {activeHotspot.linkedModelId && (
                    <button
                      type="button"
                      onClick={() =>
                        handleSelectModel(activeHotspot.linkedModelId!)
                      }
                      className="mt-3.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-500 px-3 py-2 text-xs font-semibold text-white shadow-md shadow-sky-500/25 transition hover:bg-sky-400"
                    >
                      <CircuitBoard className="h-3.5 w-3.5" />
                      <span>
                        {activeHotspot.linkedActionLabel ?? 'Xem chi tiết'}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}

              {/* Interactive Components List */}
              <div>
                <div className="mb-2.5 flex items-center justify-between">
                  <h2 className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-slate-300 uppercase">
                    <Cpu className="h-3.5 w-3.5 text-sky-400" />
                    <span>
                      Bộ phận chính ({activeModel.hotspots.length})
                    </span>
                  </h2>
                  <span className="text-[11px] text-slate-400">
                    Bấm để soi cận cảnh
                  </span>
                </div>

                <div className="space-y-2">
                  {activeModel.hotspots.map((hotspot) => {
                    const isActive = activeHotspot?.id === hotspot.id
                    return (
                      <button
                        key={hotspot.id}
                        type="button"
                        onClick={() =>
                          handleSelectHotspot(isActive ? null : hotspot)
                        }
                        className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition ${
                          isActive
                            ? 'border-sky-400/50 bg-sky-500/15 text-white'
                            : 'border-white/8 bg-white/[0.03] text-slate-300 hover:border-white/20 hover:bg-white/[0.07]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                              isActive
                                ? 'bg-sky-500 text-white'
                                : 'bg-white/10 text-slate-200'
                            }`}
                          >
                            {hotspot.number}
                          </span>
                          <div>
                            <p className="text-xs font-semibold text-white">
                              {hotspot.title}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              {hotspot.subtitle}
                            </p>
                          </div>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Footer Tip */}
              <div className="flex items-start gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-[11px] text-slate-400">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
                <span>
                  {activeModelId === 'robot'
                    ? 'Bấm vào các điểm đánh số (tầng 1 & tầng 2) để soi chi tiết bo mạch Raspberry Pi, STM32 hoặc L298N.'
                    : 'Bạn có thể kéo xoay, cuộn để phóng to từng linh kiện trên bo mạch hoặc quay lại xem tổng thể Robot 3 tầng.'}
                </span>
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  )
}
