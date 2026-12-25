import { panelFetch } from '../session'

export interface DeviceOverview {
  hostname: string
  manufacturer: string | null
  model: string | null
  bios_version: string | null
  bios_date: string | null
  architecture: string
  operating_system: string
  kernel: string
  processor: string
  logical_cores: number | null
  physical_cores: number | null
  memory_total_bytes: number
}

export interface TemperatureSensor {
  sensor: string
  label: string
  current_celsius: number
  high_celsius: number | null
  critical_celsius: number | null
}

export interface FanSensor {
  sensor: string
  label: string
  speed_rpm: number | null
}

export interface DiskHealth {
  name: string
  model: string
  size_bytes: number | null
  transport: string | null
  rotational: boolean | null
  smart_status: 'healthy' | 'warning' | 'unavailable'
  smart_message: string
}

export interface HardwareComponent {
  name: string
  model: string
  status: 'detected' | 'unavailable'
}

export interface HealthAlert {
  severity: 'warning' | 'critical'
  title: string
  message: string
}

export interface DeviceHealthSnapshot {
  overview: DeviceOverview
  temperatures: TemperatureSensor[]
  fans: FanSensor[]
  disks: DiskHealth[]
  components: HardwareComponent[]
  alerts: HealthAlert[]
}

const API_URL = '/api'

export async function fetchDeviceHealth(): Promise<DeviceHealthSnapshot> {
  const response = await panelFetch(`${API_URL}/device-health/snapshot`)

  if (!response.ok) {
    throw new Error(`Device Health API error: ${response.status}`)
  }

  return response.json()
}
