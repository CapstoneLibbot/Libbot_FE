export interface RobotCapabilities {
  has_camera: boolean
  has_speaker: boolean
  has_auto_dock: boolean
}

export interface RobotEffectiveParams {
  max_linear_speed: number
  max_angular_speed: number
  footprint_radius: number
  battery_low_pct: number
  telemetry_hz: number
  book_detect_conf_threshold: number
  shelf_clearance_m: number
  amcl_localization_timeout_sec: number
  idle_return_park_sec: number
}

export interface RobotModelRecord {
  id: string
  code: string
  capabilities: RobotCapabilities
  default_params: RobotEffectiveParams
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface RobotModelUpsertPayload {
  code: string
  capabilities: RobotCapabilities
  default_params: RobotEffectiveParams
  is_active?: boolean
}

export interface RobotSummaryRecord {
  id: string
  model_id: string
  model_code: string
  serial_number: string
  name: string
  provisioning_state: 'REGISTERED' | 'ACTIVE' | 'DECOMMISSIONED' | string
  connection_state: 'ONLINE' | 'OFFLINE' | string
  localization_state: 'UNLOCALIZED' | 'LOCALIZING' | 'LOCALIZED' | string
  desired_active_map_id: string | null
  reported_active_map_id: string | null
  navigation_ready: boolean
  mapping_active: boolean
  navigation_active: boolean
  battery_pct: number | null
  last_seen_at: string | null
  capabilities: RobotCapabilities
  effective_params: RobotEffectiveParams
  param_overrides: Record<string, unknown> | null
}

export interface DeviceJsonPayload {
  robot_id: string
  serial_number: string
  mqtt_secret: string
  broker_host: string
  broker_port: number
  broker_use_tls: boolean
  api_base_url: string
}

export interface RobotProvisioningResult {
  robot: RobotSummaryRecord
  device_json: DeviceJsonPayload
}

export interface RobotSessionSnapshot {
  robotId: string
  provisioningState: string
  connectionState: string
  localizationState: string
  desiredActiveMapId: string | null
  reportedActiveMapId: string | null
  hasSyncedConfig: boolean
  navigationReady: boolean
  mappingActive: boolean
  navigationActive: boolean
  isCharging: boolean
  batteryPct: number | null
  lastSeenAtUtc: string | null
}

export interface FloorOption {
  id: string
  floorNumber: number
  name: string
  status?: string
}

export interface FloorMapSummary {
  id: string
  floorId: string
  name: string
  status: 'DRAFT' | 'READY' | 'ARCHIVED' | string
  sourceRobotId?: string | null
  resolution?: number | null
  width?: number | null
  height?: number | null
  createdAt?: string | null
}

export interface MapReadinessSummary {
  mapId: string
  status: string
  canActivate: boolean
  chargerCount: number
  parkCount: number
  assignedRobotsCount?: number
  unanchoredShelvesCount?: number
  shelves: {
    shelfId: string
    shelfName: string
    aisleName: string
    anchored: boolean
  }[]
}
