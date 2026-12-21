export interface RobotHotspot {
  id: string
  number: number
  title: string
  subtitle: string
  description: string
  specs: string[]
  position: [number, number, number]
  cameraPosition: [number, number, number]
  cameraTarget: [number, number, number]
}

export interface CameraPreset {
  id: string
  label: string
  position: [number, number, number]
  target: [number, number, number]
}

export interface StudioEnvironmentPreset {
  id: string
  label: string
  backdropStyle: string
  swatchClass: string
  ambientIntensity: number
  keyColor: string
  keyIntensity: number
  fillColor: string
  fillIntensity: number
  rimColor: string
  rimIntensity: number
}

export const ROBOT_3D_METADATA = {
  modelPath: '/models/robot.glb',
  badge: 'PBR · 3D STUDIO',
  name: 'Libbot Autonomous Robot',
  tagline: 'Robot tự hành hỗ trợ kiểm kê & vận chuyển sách thư viện (Nội dung mẫu)',
  description:
    'Mô hình 3D trực quan hóa cấu trúc phần cứng của Libbot với khung 2 tầng, cụm cảm biến quan sát phía trước và hệ truyền động 4 bánh Mecanum đa hướng.',
  stats: [
    { label: 'Hệ truyền động', value: '4x Mecanum' },
    { label: 'Cảm biến chính', value: 'Camera AI + Siêu âm' },
    { label: 'Kết cấu khung', value: '2 tầng Nhôm / Đồng' },
    { label: 'Định dạng 3D', value: 'GLB (PBR)' },
  ],
}

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'overview',
    label: 'Toàn cảnh',
    position: [1.05, 0.72, 1.15],
    target: [0, 0.28, 0],
  },
  {
    id: 'front',
    label: 'Mặt trước',
    position: [0, 0.34, 1.35],
    target: [0, 0.28, 0],
  },
  {
    id: 'side',
    label: 'Mặt bên',
    position: [1.35, 0.36, 0.05],
    target: [0, 0.28, 0],
  },
  {
    id: 'top',
    label: 'Từ trên',
    position: [0.02, 1.45, 0.35],
    target: [0, 0.25, 0],
  },
]

export const STUDIO_ENVIRONMENTS: StudioEnvironmentPreset[] = [
  {
    id: 'dark-studio',
    label: 'Studio Tối',
    backdropStyle:
      'radial-gradient(circle at 50% 42%, #2a2d37 0%, #171920 55%, #0e1015 100%)',
    swatchClass: 'from-slate-600 via-zinc-800 to-black',
    ambientIntensity: 0.45,
    keyColor: '#ffffff',
    keyIntensity: 2.4,
    fillColor: '#cbd5e1',
    fillIntensity: 1.2,
    rimColor: '#94a3b8',
    rimIntensity: 1.8,
  },
  {
    id: 'silver-studio',
    label: 'Studio Sáng',
    backdropStyle:
      'radial-gradient(circle at 50% 42%, #3a404d 0%, #242832 58%, #161920 100%)',
    swatchClass: 'from-slate-200 via-slate-400 to-slate-600',
    ambientIntensity: 0.75,
    keyColor: '#f8fafc',
    keyIntensity: 2.8,
    fillColor: '#e2e8f0',
    fillIntensity: 1.8,
    rimColor: '#ffffff',
    rimIntensity: 2.0,
  },
  {
    id: 'warm-lab',
    label: 'Lab Ấm',
    backdropStyle:
      'radial-gradient(circle at 50% 42%, #342c28 0%, #1f1a18 58%, #120f0e 100%)',
    swatchClass: 'from-amber-300 via-stone-500 to-stone-900',
    ambientIntensity: 0.5,
    keyColor: '#fff1db',
    keyIntensity: 2.5,
    fillColor: '#fed7aa',
    fillIntensity: 1.1,
    rimColor: '#93c5fd',
    rimIntensity: 1.5,
  },
  {
    id: 'cyber-rim',
    label: 'Neon Tech',
    backdropStyle:
      'radial-gradient(circle at 50% 42%, #1d253d 0%, #111524 58%, #090b12 100%)',
    swatchClass: 'from-cyan-400 via-indigo-500 to-fuchsia-500',
    ambientIntensity: 0.4,
    keyColor: '#e0f2fe',
    keyIntensity: 2.1,
    fillColor: '#38bdf8',
    fillIntensity: 1.4,
    rimColor: '#c084fc',
    rimIntensity: 2.6,
  },
]

export const ROBOT_HOTSPOTS: RobotHotspot[] = [
  {
    id: 'camera-module',
    number: 1,
    title: 'Cụm Camera AI & Quét mã',
    subtitle: 'Tầng trên · Góc trước',
    description:
      'Thu nhận hình ảnh kệ sách, nhận diện nhãn/mã sách và hỗ trợ định vị thị giác trong hành lang thư viện.',
    specs: ['Độ phân giải HD/FullHD', 'Góc nhìn rộng', 'Gắn trên khung tầng 2'],
    position: [0.06, 0.55, 0.14],
    cameraPosition: [0.42, 0.68, 0.72],
    cameraTarget: [0.04, 0.5, 0.1],
  },
  {
    id: 'ultrasonic-sensor',
    number: 2,
    title: 'Cảm biến siêu âm HC-SR04',
    subtitle: 'Mặt trước · Tránh vật cản',
    description:
      'Đo khoảng cách vật cản phía trước theo thời gian thực để robot giảm tốc hoặc chuyển hướng an toàn.',
    specs: ['Tầm đo 2cm – 400cm', 'Phản hồi tức thời', 'Bảo vệ va chạm'],
    position: [0.0, 0.25, 0.34],
    cameraPosition: [0.22, 0.34, 0.85],
    cameraTarget: [0, 0.24, 0.25],
  },
  {
    id: 'mecanum-wheel',
    number: 3,
    title: 'Bánh xe Mecanum đa hướng',
    subtitle: 'Hệ truyền động · 4 bánh độc lập',
    description:
      'Cho phép robot tiến, lùi, đi ngang và xoay tại chỗ trong các lối đi hẹp giữa các dãy kệ sách.',
    specs: ['Con lăn nghiêng 45°', '4 động cơ DC độc lập', 'Xoay tại chỗ 360°'],
    position: [0.33, 0.12, 0.18],
    cameraPosition: [0.85, 0.28, 0.65],
    cameraTarget: [0.22, 0.14, 0.1],
  },
  {
    id: 'chassis-frame',
    number: 4,
    title: 'Khung 2 tầng & Trụ đồng',
    subtitle: 'Kết cấu cơ khí',
    description:
      'Khung nền cứng cáp kết hợp các trụ nối bằng đồng giúp phân tách tầng nguồn/động cơ và tầng cảm biến phía trên.',
    specs: ['Thiết kế module 2 tầng', 'Trụ đỡ kim loại', 'Dễ tháo lắp bảo trì'],
    position: [-0.24, 0.39, 0.22],
    cameraPosition: [-0.82, 0.56, 0.78],
    cameraTarget: [-0.1, 0.35, 0.1],
  },
  {
    id: 'core-electronics',
    number: 5,
    title: 'Khoang điều khiển & Nguồn',
    subtitle: 'Tầng giữa · Trung tâm xử lý',
    description:
      'Chứa bo mạch điều khiển trung tâm, mạch công suất động cơ và khối pin cung cấp năng lượng cho toàn hệ thống.',
    specs: ['Mạch điều khiển trung tâm', 'Driver động cơ', 'Pin sạc dung lượng cao'],
    position: [-0.08, 0.24, -0.04],
    cameraPosition: [-0.75, 0.45, -0.68],
    cameraTarget: [0, 0.24, 0],
  },
]
