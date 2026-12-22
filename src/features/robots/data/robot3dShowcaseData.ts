export type StudioModelId = 'robot' | 'raspberry' | 'stm32' | 'l298n'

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
  linkedModelId?: StudioModelId
  linkedActionLabel?: string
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

export interface StudioModelConfig {
  id: StudioModelId
  shortLabel: string
  modelPath: string
  badge: string
  name: string
  tagline: string
  description: string
  stats: { label: string; value: string }[]
  displayTransform: {
    floorY: number
    scale: number
    rotation: [number, number, number]
  }
  cameraControls: {
    minDistance: number
    maxDistance: number
  }
  cameraPresets: CameraPreset[]
  hotspots: RobotHotspot[]
}

export const DRACO_DECODER_PATH = '/draco/'

/**
 * Vị trí lắp đặt bo mạch Raspberry Pi (tầng 2) và 2x L298N + STM32 (tầng 1) bên trong Robot 3 tầng.
 */
export const EMBEDDED_BOARDS = [
  {
    id: 'raspberry' as const,
    modelPath: '/models/raspberry.glb',
    position: [0, 0.402, -0.01] as [number, number, number],
    rotation: [0, 0, 0] as [number, number, number],
    scale: 0.24,
  },
  {
    id: 'l298n-rear' as const,
    modelPath: '/models/l298n.glb',
    position: [-0.12, 0.239, -0.09] as [number, number, number],
    rotation: [0, -Math.PI / 2, 0] as [number, number, number],
    scale: 0.145,
  },
  {
    id: 'l298n-front' as const,
    modelPath: '/models/l298n.glb',
    position: [0.06, 0.239, -0.09] as [number, number, number],
    rotation: [0, -Math.PI / 2, 0] as [number, number, number],
    scale: 0.145,
  },
  {
    id: 'stm32' as const,
    modelPath: '/models/stm32.glb',
    position: [0.04, 0.239, 0.1] as [number, number, number],
    rotation: [0, 0, 0] as [number, number, number],
    scale: 0.175,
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

export const STUDIO_MODELS: Record<StudioModelId, StudioModelConfig> = {
  robot: {
    id: 'robot',
    shortLabel: 'Robot 3 tầng',
    modelPath: '/models/robot.glb',
    badge: 'PBR · 3D STUDIO',
    name: 'Libbot Autonomous Robot',
    tagline: 'Robot tự hành 3 tầng tích hợp LiDAR, Camera AI & bánh Mecanum',
    description:
      'Mô hình 3D phần cứng Libbot với kết cấu khung 3 tầng trụ đồng, cụm LiDAR quét bản đồ trên nóc, Camera AI nhận diện sách, cảm biến siêu âm mặt trước và 4 bánh Mecanum đa hướng.',
    stats: [
      { label: 'Hệ truyền động', value: '4x Mecanum + DC' },
      { label: 'Cảm biến chính', value: 'LiDAR + Camera + Siêu âm' },
      { label: 'Kết cấu khung', value: '3 tầng Mica / Trụ đồng' },
      { label: 'Bộ xử lý trung tâm', value: 'Raspberry Pi (Tầng 2)' },
    ],
    displayTransform: {
      floorY: 0,
      scale: 1,
      rotation: [0, 0, 0],
    },
    cameraControls: {
      minDistance: 0.45,
      maxDistance: 3.6,
    },
    cameraPresets: [
      {
        id: 'overview',
        label: 'Toàn cảnh',
        position: [1.08, 0.78, 1.18],
        target: [0, 0.32, 0],
      },
      {
        id: 'front',
        label: 'Mặt trước',
        position: [0, 0.38, 1.38],
        target: [0, 0.32, 0],
      },
      {
        id: 'side',
        label: 'Mặt bên',
        position: [1.38, 0.4, 0.05],
        target: [0, 0.32, 0],
      },
      {
        id: 'top',
        label: 'Từ trên',
        position: [0.02, 1.52, 0.38],
        target: [0, 0.3, 0],
      },
    ],
    hotspots: [
      {
        id: 'lidar-module',
        number: 1,
        title: 'Cụm cảm biến LiDAR 360°',
        subtitle: 'Nóc tầng 3 · Quét bản đồ SLAM',
        description:
          'Quét laser 360° theo thời gian thực để dựng bản đồ thư viện (Occupancy Grid), định vị vị trí robot và phát hiện chướng ngại vật xung quanh.',
        specs: ['Quét 360°', 'Hỗ trợ SLAM / Nav2', 'Gắn trên nóc tầng 3'],
        position: [0.0, 0.63, -0.02],
        cameraPosition: [0.46, 0.9, 0.64],
        cameraTarget: [0.0, 0.58, -0.02],
      },
      {
        id: 'camera-module',
        number: 2,
        title: 'Cụm Camera AI & Quét mã',
        subtitle: 'Tầng 3 · Mép trước',
        description:
          'Thu nhận hình ảnh kệ sách, nhận diện nhãn/mã sách và hỗ trợ định vị thị giác khi robot tuần tra hành lang thư viện.',
        specs: ['Độ phân giải HD/FullHD', 'Góc nhìn rộng', 'Kết nối trực tiếp Pi'],
        position: [0.12, 0.54, 0.22],
        cameraPosition: [0.46, 0.68, 0.74],
        cameraTarget: [0.08, 0.5, 0.15],
      },
      {
        id: 'raspberry-bay',
        number: 3,
        title: 'Khoang điều khiển Raspberry Pi',
        subtitle: 'Tầng 2 · Trung tâm xử lý',
        description:
          'Khoang tầng giữa là nơi lắp đặt bo mạch Raspberry Pi điều hành toàn bộ luồng dữ liệu LiDAR, Camera, thuật toán điều hướng và giao tiếp điều khiển động cơ.',
        specs: ['Bo mạch Raspberry Pi', 'Xử lý ROS2 / SignalR', 'Giao tiếp GPIO & USB'],
        position: [0.0, 0.43, -0.01],
        cameraPosition: [0.64, 0.56, 0.7],
        cameraTarget: [0.0, 0.41, -0.01],
        linkedModelId: 'raspberry',
        linkedActionLabel: 'Soi chi tiết bo mạch Raspberry Pi',
      },
      {
        id: 'ultrasonic-sensor',
        number: 4,
        title: 'Cảm biến siêu âm HC-SR04',
        subtitle: 'Tầng 1 · Mặt trước',
        description:
          'Đo khoảng cách vật cản tầm thấp phía trước để robot giảm tốc hoặc dừng khẩn cấp, bổ sung vùng mù dưới tầm quét LiDAR.',
        specs: ['Tầm đo 2cm – 400cm', 'Phản hồi tức thời', 'Bảo vệ va chạm'],
        position: [0.08, 0.22, 0.29],
        cameraPosition: [0.32, 0.32, 0.86],
        cameraTarget: [0.04, 0.22, 0.22],
      },
      {
        id: 'mecanum-wheel',
        number: 5,
        title: 'Bánh xe Mecanum & Động cơ DC',
        subtitle: 'Hệ truyền động · 4 bánh độc lập',
        description:
          'Cho phép robot tiến, lùi, đi ngang và xoay tại chỗ linh hoạt trong các lối đi hẹp giữa các dãy kệ sách.',
        specs: ['Con lăn nghiêng 45°', '4 động cơ DC độc lập', 'Xoay tại chỗ 360°'],
        position: [0.33, 0.12, 0.19],
        cameraPosition: [0.85, 0.28, 0.65],
        cameraTarget: [0.22, 0.14, 0.1],
      },
      {
        id: 'chassis-frame',
        number: 6,
        title: 'Khung 3 tầng & Trụ đồng',
        subtitle: 'Kết cấu cơ khí module',
        description:
          'Ba tấm khung kết hợp trụ nối bằng đồng giúp phân tách rõ tầng động cơ/nguồn (tầng 1), tầng xử lý Raspberry Pi (tầng 2) và tầng cảm biến (tầng 3).',
        specs: ['Thiết kế 3 tầng', 'Trụ đồng lục giác', 'Dễ tháo lắp bảo trì'],
        position: [-0.26, 0.44, 0.2],
        cameraPosition: [-0.84, 0.62, 0.78],
        cameraTarget: [-0.08, 0.36, 0.06],
      },
      {
        id: 'l298n-driver',
        number: 7,
        title: '2x Mạch cầu H L298N',
        subtitle: 'Tầng 1 · Điều khiển động cơ trước & sau',
        description:
          'Cặp mạch cầu H L298N đặt song song tại tầng dưới cùng: một mạch phụ trách cụm 2 động cơ bánh trước, mạch còn lại phụ trách cụm 2 động cơ bánh sau theo xung PWM từ STM32.',
        specs: ['2x Cầu H kép L298N', 'Điều khiển 4 động cơ DC', 'Đặt tại tầng 1'],
        position: [-0.03, 0.285, -0.09],
        cameraPosition: [-0.42, 0.42, 0.52],
        cameraTarget: [-0.03, 0.255, -0.09],
        linkedModelId: 'l298n',
        linkedActionLabel: 'Soi chi tiết mạch L298N',
      },
      {
        id: 'stm32-mcu',
        number: 8,
        title: 'Vi điều khiển STM32',
        subtitle: 'Tầng 1 · Điều khiển thời gian thực',
        description:
          'Bo mạch vi điều khiển STM32 đặt tại tầng 1, giao tiếp UART/USB với Raspberry Pi để tính toán động học Mecanum, đọc encoder và phát xung điều khiển cặp mạch L298N.',
        specs: ['ARM Cortex-M', 'Phát xung PWM / Đọc Encoder', 'Đặt tại tầng 1'],
        position: [0.04, 0.265, 0.1],
        cameraPosition: [0.5, 0.4, 0.58],
        cameraTarget: [0.04, 0.245, 0.1],
        linkedModelId: 'stm32',
        linkedActionLabel: 'Soi chi tiết mạch STM32',
      },
    ],
  },
  raspberry: {
    id: 'raspberry',
    shortLabel: 'Raspberry Pi',
    modelPath: '/models/raspberry.glb',
    badge: 'CORE CONTROLLER · 3D',
    name: 'Raspberry Pi Control Board',
    tagline: 'Bo mạch xử lý trung tâm điều khiển cảm biến, LiDAR & truyền động',
    description:
      'Mô hình 3D chi tiết bo mạch Raspberry Pi gắn tại tầng 2 của Libbot — đảm nhiệm thu thập dữ liệu LiDAR/Camera, chạy thuật toán điều hướng và xuất tín hiệu điều khiển xuống mạch động cơ.',
    stats: [
      { label: 'Vai trò', value: 'Bộ xử lý trung tâm' },
      { label: 'Mở rộng IO', value: '40-pin GPIO Header' },
      { label: 'Kết nối ngoại vi', value: 'USB · RJ45 · CSI' },
      { label: 'Vị trí lắp đặt', value: 'Tầng 2 trên Robot' },
    ],
    displayTransform: {
      floorY: 0.1,
      scale: 1,
      rotation: [0, 0, 0],
    },
    cameraControls: {
      minDistance: 0.45,
      maxDistance: 3.2,
    },
    cameraPresets: [
      {
        id: 'overview',
        label: 'Toàn cảnh',
        position: [0.68, 0.84, 0.82],
        target: [0, 0.18, 0],
      },
      {
        id: 'top',
        label: 'Mặt trên PCB',
        position: [0.0, 1.28, 0.18],
        target: [0, 0.18, 0],
      },
      {
        id: 'ports',
        label: 'Cổng USB/LAN',
        position: [0.05, 0.56, -0.95],
        target: [0, 0.2, -0.1],
      },
      {
        id: 'gpio',
        label: 'Hàng chân GPIO',
        position: [-0.95, 0.58, 0.12],
        target: [-0.15, 0.18, 0],
      },
    ],
    hotspots: [
      {
        id: 'soc-core',
        number: 1,
        title: 'Cụm SoC & Bộ nhớ trung tâm',
        subtitle: 'Trung tâm PCB · Xử lý chính',
        description:
          'Bộ vi xử lý ARM đa nhân và RAM chạy hệ điều hành nhúng, xử lý luồng ảnh Camera AI, dữ liệu quét LiDAR và kết nối WebSocket/SignalR về hệ thống quản lý.',
        specs: ['CPU ARM đa nhân', 'Xử lý SLAM & AI', 'Kết nối Wi-Fi / LAN'],
        position: [0.0, 0.28, 0.02],
        cameraPosition: [0.38, 0.72, 0.46],
        cameraTarget: [0.0, 0.2, 0.02],
      },
      {
        id: 'gpio-pins',
        number: 2,
        title: 'Hàng 40-pin GPIO',
        subtitle: 'Cạnh trái · Giao tiếp phần cứng',
        description:
          'Cổng giao tiếp đa năng kết nối với cảm biến siêu âm HC-SR04, mạch điều khiển động cơ (Motor Driver) và tín hiệu PWM/UART.',
        specs: ['40 chân GPIO', 'Hỗ trợ PWM / I2C / UART', 'Đọc cảm biến siêu âm'],
        position: [-0.42, 0.26, 0.0],
        cameraPosition: [-0.88, 0.56, 0.26],
        cameraTarget: [-0.3, 0.2, 0.0],
      },
      {
        id: 'usb-rj45',
        number: 3,
        title: 'Cụm cổng USB & Ethernet RJ45',
        subtitle: 'Cạnh trên · Kết nối LiDAR & mạng',
        description:
          'Kết nối trực tiếp với cụm cảm biến LiDAR qua USB-Serial, thiết bị ngoại vi và cổng mạng dây phục vụ cấu hình/debug.',
        specs: ['Cổng USB tốc độ cao', 'Ethernet Gigabit', 'Kết nối LiDAR 360°'],
        position: [0.0, 0.31, -0.25],
        cameraPosition: [0.16, 0.6, -0.88],
        cameraTarget: [0.0, 0.22, -0.18],
      },
      {
        id: 'power-hdmi',
        number: 4,
        title: 'Cổng nguồn USB-C & Micro-HDMI',
        subtitle: 'Cạnh phải · Cấp nguồn & xuất hình',
        description:
          'Nhận nguồn ổn áp 5V từ khối pin tầng dưới của robot và hỗ trợ xuất hình ra màn hình ngoài khi bảo trì hệ thống.',
        specs: ['Nguồn vào 5V USB-C', '2x Micro-HDMI', 'Ổn áp từ pin robot'],
        position: [0.36, 0.26, 0.1],
        cameraPosition: [0.88, 0.54, 0.34],
        cameraTarget: [0.24, 0.2, 0.08],
      },
      {
        id: 'csi-connector',
        number: 5,
        title: 'Khe cắm Camera CSI / Display',
        subtitle: 'Cạnh dưới · Giao tiếp băng thông cao',
        description:
          'Kết nối trực tiếp với cụm Camera AI gắn trên tầng 3 thông qua cáp ribbon tốc độ cao, giảm độ trễ truyền ảnh.',
        specs: ['Chuẩn MIPI CSI', 'Truyền ảnh độ trễ thấp', 'Nối lên Camera tầng 3'],
        position: [0.14, 0.25, 0.24],
        cameraPosition: [0.36, 0.56, 0.78],
        cameraTarget: [0.1, 0.2, 0.18],
      },
    ],
  },
  stm32: {
    id: 'stm32',
    shortLabel: 'STM32',
    modelPath: '/models/stm32.glb',
    badge: 'REALTIME MCU · 3D',
    name: 'STM32 Microcontroller Board',
    tagline: 'Vi điều khiển thời gian thực (Tầng 1) — Động học Mecanum & Encoder',
    description:
      'Bo mạch vi điều khiển STM32 đặt ở tầng cuối của Libbot, đảm nhiệm nhận lệnh vận tốc từ Raspberry Pi, đọc xung encoder bánh xe, tính PID và xuất tín hiệu PWM điều khiển mạch công suất L298N.',
    stats: [
      { label: 'Vai trò', value: 'Điều khiển thời gian thực' },
      { label: 'Giao tiếp', value: 'UART / USB / SPI' },
      { label: 'Nhiệm vụ chính', value: 'PID + Động học Mecanum' },
      { label: 'Vị trí lắp đặt', value: 'Tầng 1 (Cuối xe)' },
    ],
    displayTransform: {
      floorY: 0.1,
      scale: 1,
      rotation: [0, 0, 0],
    },
    cameraControls: {
      minDistance: 0.45,
      maxDistance: 3.2,
    },
    cameraPresets: [
      {
        id: 'overview',
        label: 'Toàn cảnh',
        position: [0.68, 0.84, 0.82],
        target: [0, 0.16, 0],
      },
      {
        id: 'top',
        label: 'Mặt trên PCB',
        position: [0.0, 1.28, 0.18],
        target: [0, 0.16, 0],
      },
      {
        id: 'side',
        label: 'Mặt bên',
        position: [1.05, 0.42, 0.1],
        target: [0, 0.16, 0],
      },
    ],
    hotspots: [
      {
        id: 'stm32-chip',
        number: 1,
        title: 'Chip vi điều khiển STM32',
        subtitle: 'Trung tâm PCB · ARM Cortex-M',
        description:
          'Thực thi vòng lặp điều khiển PID tần số cao, giải mã xung encoder 4 bánh xe và xử lý tín hiệu cảm biến siêu âm.',
        specs: ['ARM Cortex-M', 'Timer PWM đa kênh', 'Phản hồi thời gian thực'],
        position: [0.0, 0.22, 0.0],
        cameraPosition: [0.38, 0.72, 0.46],
        cameraTarget: [0.0, 0.16, 0.0],
      },
      {
        id: 'stm32-headers',
        number: 2,
        title: 'Hàng chân GPIO / PWM / Encoder',
        subtitle: 'Hai cạnh bo mạch',
        description:
          'Đấu nối trực tiếp sang các chân IN1–IN4, ENA/ENB của mạch cầu H L298N và dây tín hiệu encoder từ 4 động cơ DC.',
        specs: ['Kênh PWM động cơ', 'Ngắt ngoài đọc Encoder', 'UART về Raspberry Pi'],
        position: [0.0, 0.2, 0.26],
        cameraPosition: [0.22, 0.54, 0.86],
        cameraTarget: [0.0, 0.16, 0.18],
      },
    ],
  },
  l298n: {
    id: 'l298n',
    shortLabel: 'L298N',
    modelPath: '/models/l298n.glb',
    badge: 'MOTOR DRIVER · 3D',
    name: 'L298N Dual H-Bridge Driver',
    tagline: 'Mạch công suất cầu H kép (Tầng 1) — Truyền động động cơ DC',
    description:
      'Module điều khiển động cơ L298N lắp tại tầng cuối của Libbot, khuếch đại tín hiệu điều khiển từ STM32 và cấp dòng trực tiếp từ nguồn pin cho các động cơ DC bánh Mecanum.',
    stats: [
      { label: 'Cấu trúc', value: 'Cầu H kép (Dual H-Bridge)' },
      { label: 'Tản nhiệt', value: 'Khối nhôm gắn IC' },
      { label: 'Điều khiển', value: 'PWM + Đảo chiều quay' },
      { label: 'Vị trí lắp đặt', value: 'Tầng 1 (Cuối xe)' },
    ],
    displayTransform: {
      floorY: 0.1,
      scale: 1,
      rotation: [0, 0, 0],
    },
    cameraControls: {
      minDistance: 0.45,
      maxDistance: 3.2,
    },
    cameraPresets: [
      {
        id: 'overview',
        label: 'Toàn cảnh',
        position: [0.78, 0.84, 0.88],
        target: [0, 0.22, 0],
      },
      {
        id: 'top',
        label: 'Từ trên',
        position: [0.0, 1.32, 0.22],
        target: [0, 0.22, 0],
      },
      {
        id: 'terminals',
        label: 'Cầu đấu dây',
        position: [0.0, 0.56, 1.02],
        target: [0, 0.2, 0.1],
      },
    ],
    hotspots: [
      {
        id: 'l298n-heatsink',
        number: 1,
        title: 'IC L298N & Khối tản nhiệt nhôm',
        subtitle: 'Trung tâm module · Chịu tải dòng',
        description:
          'Khối tản nhiệt lớn giúp IC cầu H hoạt động ổn định khi robot tăng tốc, mang tải sách hoặc xoay tại chỗ.',
        specs: ['Cầu H công suất', 'Tản nhiệt nhôm', 'Chống quá nhiệt'],
        position: [0.0, 0.42, -0.05],
        cameraPosition: [0.56, 0.72, 0.62],
        cameraTarget: [0.0, 0.3, 0.0],
      },
      {
        id: 'l298n-terminals',
        number: 2,
        title: 'Cầu đấu nguồn & Ngõ ra động cơ',
        subtitle: 'Cạnh bo mạch · Terminal Block',
        description:
          'Nhận nguồn DC từ khối pin tầng dưới, cấp áp 5V logic và xuất 2 kênh công suất ra động cơ DC.',
        specs: ['Ngõ vào nguồn 12V', 'Ngõ ra Motor A / B', 'Cổng logic PWM từ STM32'],
        position: [0.0, 0.22, 0.28],
        cameraPosition: [0.22, 0.52, 0.92],
        cameraTarget: [0.0, 0.2, 0.18],
      },
    ],
  },
}
