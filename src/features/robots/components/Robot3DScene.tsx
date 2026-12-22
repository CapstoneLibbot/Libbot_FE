import { Component, Suspense, useEffect, useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import {
  ContactShadows,
  Environment,
  Grid,
  Html,
  Lightformer,
  OrbitControls,
  useGLTF,
  useProgress,
} from '@react-three/drei'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type {
  RobotHotspot,
  StudioEnvironmentPreset,
  StudioModelConfig,
} from '../data/robot3dShowcaseData'
import {
  DRACO_DECODER_PATH,
  EMBEDDED_BOARDS,
  STUDIO_MODELS,
} from '../data/robot3dShowcaseData'

interface Robot3DSceneProps {
  activeModel: StudioModelConfig
  environment: StudioEnvironmentPreset
  autoRotate: boolean
  showHotspots: boolean
  showFloorGrid: boolean
  showShadows: boolean
  showEmbeddedBoard: boolean
  activeHotspotId: string | null
  onSelectHotspot: (hotspot: RobotHotspot | null) => void
  cameraTargetPosition: [number, number, number]
  cameraTargetLookAt: [number, number, number]
  cameraTransitionKey: number
}

interface CanvasErrorBoundaryState {
  hasError: boolean
  message: string
}

class CanvasErrorBoundary extends Component<
  { children: ReactNode },
  CanvasErrorBoundaryState
> {
  state: CanvasErrorBoundaryState = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): CanvasErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Không thể tải mô hình 3D.',
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center text-slate-200">
          <div className="max-w-md rounded-2xl border border-white/10 bg-black/50 p-6 backdrop-blur-md">
            <p className="text-base font-semibold text-rose-300">
              Không thể hiển thị mô hình 3D
            </p>
            <p className="mt-2 text-xs text-slate-400">{this.state.message}</p>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

function ModelLoadingOverlay() {
  const { progress, active } = useProgress()
  if (!active && progress >= 100) return null

  const rounded = Math.min(100, Math.max(0, Math.round(progress)))

  return (
    <Html center zIndexRange={[50, 0]}>
      <div className="flex w-64 flex-col items-center rounded-2xl border border-white/15 bg-zinc-950/85 px-6 py-5 text-center shadow-2xl backdrop-blur-xl">
        <div className="h-9 w-9 animate-spin rounded-full border-2 border-white/15 border-t-sky-400" />
        <p className="mt-3 text-sm font-medium text-white">
          Đang tải mô hình 3D...
        </p>
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-sky-400 to-indigo-400 transition-all duration-200"
            style={{ width: `${rounded}%` }}
          />
        </div>
        <p className="mt-2 text-xs tabular-nums text-slate-400">{rounded}%</p>
      </div>
    </Html>
  )
}

function useNormalizedGLTF(modelPath: string, floorY = 0) {
  const gltf = useGLTF(modelPath, DRACO_DECODER_PATH)

  return useMemo(() => {
    const cloned = gltf.scene.clone(true)
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh
        mesh.castShadow = true
        mesh.receiveShadow = true
      }
    })

    cloned.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(cloned)
    const center = new THREE.Vector3()
    box.getCenter(center)

    return {
      scene: cloned,
      offset: [-center.x, floorY - box.min.y, -center.z] as [
        number,
        number,
        number,
      ],
    }
  }, [gltf.scene, floorY])
}

function EmbeddedBoard({
  modelPath,
  position,
  rotation,
  scale,
}: {
  modelPath: string
  position: [number, number, number]
  rotation: [number, number, number]
  scale: number
}) {
  const { scene, offset } = useNormalizedGLTF(modelPath, 0)

  return (
    <group position={position} rotation={rotation} scale={scale}>
      <primitive object={scene} position={offset} />
    </group>
  )
}

function StudioModelView({
  activeModel,
  showHotspots,
  showEmbeddedBoard,
  activeHotspotId,
  onSelectHotspot,
}: {
  activeModel: StudioModelConfig
  showHotspots: boolean
  showEmbeddedBoard: boolean
  activeHotspotId: string | null
  onSelectHotspot: (hotspot: RobotHotspot | null) => void
}) {
  const { scene, offset } = useNormalizedGLTF(
    activeModel.modelPath,
    activeModel.displayTransform.floorY,
  )

  return (
    <group
      position={[0, 0, 0]}
      rotation={activeModel.displayTransform.rotation}
      scale={activeModel.displayTransform.scale}
    >
      <primitive object={scene} position={offset} />

      {activeModel.id === 'robot' &&
        showEmbeddedBoard &&
        EMBEDDED_BOARDS.map((board) => (
          <EmbeddedBoard
            key={board.id}
            modelPath={board.modelPath}
            position={board.position}
            rotation={board.rotation}
            scale={board.scale}
          />
        ))}

      {showHotspots &&
        activeModel.hotspots.map((hotspot) => {
          const isActive = hotspot.id === activeHotspotId
          return (
            <Html
              key={hotspot.id}
              position={hotspot.position}
              center
              distanceFactor={1.6}
              zIndexRange={[30, 0]}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onSelectHotspot(isActive ? null : hotspot)
                }}
                title={hotspot.title}
                className={`group relative flex h-7 w-7 items-center justify-center rounded-full border text-xs font-bold shadow-lg transition-all duration-200 ${
                  isActive
                    ? 'scale-125 border-sky-300 bg-sky-500 text-white ring-4 ring-sky-400/35'
                    : 'border-white/70 bg-zinc-900/85 text-white hover:scale-110 hover:border-sky-300 hover:bg-sky-600'
                }`}
              >
                {!isActive && (
                  <span className="absolute inset-0 -z-10 animate-ping rounded-full bg-sky-400/35" />
                )}
                <span>{hotspot.number}</span>
              </button>
            </Html>
          )
        })}
    </group>
  )
}

function CameraRig({
  targetPosition,
  targetLookAt,
  transitionKey,
  autoRotate,
  minDistance,
  maxDistance,
}: {
  targetPosition: [number, number, number]
  targetLookAt: [number, number, number]
  transitionKey: number
  autoRotate: boolean
  minDistance: number
  maxDistance: number
}) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null)
  const { camera } = useThree()

  const desiredPos = useMemo(
    () => new THREE.Vector3(...targetPosition),
    [targetPosition],
  )
  const desiredLookAt = useMemo(
    () => new THREE.Vector3(...targetLookAt),
    [targetLookAt],
  )
  const isAnimatingRef = useRef(false)

  useEffect(() => {
    isAnimatingRef.current = true
  }, [transitionKey, targetPosition, targetLookAt])

  useFrame((_, delta) => {
    const controls = controlsRef.current
    if (!controls) return

    if (isAnimatingRef.current) {
      const step = 1 - Math.exp(-delta * 6)
      camera.position.lerp(desiredPos, step)
      controls.target.lerp(desiredLookAt, step)

      if (
        camera.position.distanceTo(desiredPos) < 0.01 &&
        controls.target.distanceTo(desiredLookAt) < 0.01
      ) {
        camera.position.copy(desiredPos)
        controls.target.copy(desiredLookAt)
        isAnimatingRef.current = false
      }
    }

    controls.update()
  })

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.07}
      autoRotate={autoRotate}
      autoRotateSpeed={1.2}
      minDistance={minDistance}
      maxDistance={maxDistance}
      minPolarAngle={0.08}
      maxPolarAngle={Math.PI / 2 - 0.03}
      onStart={() => {
        isAnimatingRef.current = false
      }}
    />
  )
}

function StudioLighting({
  environment,
}: {
  environment: StudioEnvironmentPreset
}) {
  return (
    <>
      <ambientLight intensity={environment.ambientIntensity} />
      <directionalLight
        position={[2.5, 4, 2.5]}
        intensity={environment.keyIntensity}
        color={environment.keyColor}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0005}
      />
      <directionalLight
        position={[-2.5, 2, 1.5]}
        intensity={environment.fillIntensity}
        color={environment.fillColor}
      />
      <directionalLight
        position={[0, 2.2, -3]}
        intensity={environment.rimIntensity}
        color={environment.rimColor}
      />

      {/* Offline studio HDR reflections using Lightformers (no external HDR network requests) */}
      <Environment resolution={256}>
        <group rotation={[-Math.PI / 3, 0, 1]}>
          <Lightformer
            form="rect"
            intensity={2.2}
            color={environment.keyColor}
            position={[0, 4, -2]}
            scale={[6, 3, 1]}
          />
          <Lightformer
            form="rect"
            intensity={1.3}
            color={environment.fillColor}
            position={[-4, 2, 2]}
            scale={[4, 2, 1]}
            target={[0, 0, 0]}
          />
          <Lightformer
            form="ring"
            intensity={1.6}
            color={environment.rimColor}
            position={[3, 2.5, -3]}
            scale={[3, 3, 1]}
            target={[0, 0, 0]}
          />
          <Lightformer
            form="rect"
            intensity={0.6}
            color="#94a3b8"
            position={[0, -3, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            scale={[8, 8, 1]}
          />
        </group>
      </Environment>
    </>
  )
}

export function Robot3DScene({
  activeModel,
  environment,
  autoRotate,
  showHotspots,
  showFloorGrid,
  showShadows,
  showEmbeddedBoard,
  activeHotspotId,
  onSelectHotspot,
  cameraTargetPosition,
  cameraTargetLookAt,
  cameraTransitionKey,
}: Robot3DSceneProps) {
  return (
    <CanvasErrorBoundary>
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [1.08, 0.78, 1.18], fov: 38, near: 0.05, far: 50 }}
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
        onPointerMissed={() => onSelectHotspot(null)}
        className="h-full w-full"
      >
        <StudioLighting environment={environment} />

        <Suspense fallback={<ModelLoadingOverlay />}>
          <StudioModelView
            activeModel={activeModel}
            showHotspots={showHotspots}
            showEmbeddedBoard={showEmbeddedBoard}
            activeHotspotId={activeHotspotId}
            onSelectHotspot={onSelectHotspot}
          />
        </Suspense>

        {showShadows && (
          <ContactShadows
            position={[0, 0.001, 0]}
            opacity={0.62}
            scale={3.2}
            blur={2.1}
            far={1.2}
            resolution={512}
            color="#000000"
          />
        )}

        {showFloorGrid && (
          <Grid
            position={[0, 0, 0]}
            args={[6, 6]}
            cellSize={0.2}
            cellThickness={0.5}
            cellColor="#334155"
            sectionSize={1}
            sectionThickness={1}
            sectionColor="#475569"
            fadeDistance={4.2}
            fadeStrength={1.5}
          />
        )}

        <CameraRig
          targetPosition={cameraTargetPosition}
          targetLookAt={cameraTargetLookAt}
          transitionKey={cameraTransitionKey}
          autoRotate={autoRotate}
          minDistance={activeModel.cameraControls.minDistance}
          maxDistance={activeModel.cameraControls.maxDistance}
        />
      </Canvas>
    </CanvasErrorBoundary>
  )
}

useGLTF.preload(STUDIO_MODELS.robot.modelPath, DRACO_DECODER_PATH)
useGLTF.preload(STUDIO_MODELS.raspberry.modelPath, DRACO_DECODER_PATH)
useGLTF.preload(STUDIO_MODELS.stm32.modelPath, DRACO_DECODER_PATH)
useGLTF.preload(STUDIO_MODELS.l298n.modelPath, DRACO_DECODER_PATH)
