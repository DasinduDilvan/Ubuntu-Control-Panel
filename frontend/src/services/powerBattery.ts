import { panelFetch } from '../session'

export interface PowerSource {
  name: string
  type: string
  online: boolean
}

export interface PowerSourceInfo {
  status: string
  connected: boolean | null
  sources: PowerSource[]
}

export interface BatteryInfo {
  name: string
  manufacturer: string | null
  model: string | null
  technology: string | null
  status: string | null
  percentage: number | null
  energy_now_uwh: number | null
  energy_full_uwh: number | null
  energy_design_uwh: number | null
  charge_now_uah: number | null
  charge_full_uah: number | null
  charge_design_uah: number | null
  voltage_now_uv: number | null
  current_now_ua: number | null
  power_now_uw: number | null
  health_percentage: number | null
  cycle_count: number | null
  time_to_empty_seconds: number | null
  time_to_full_seconds: number | null
}

export interface BatteryData {
  available: boolean
  message: string | null
  batteries?: BatteryInfo[]
}

export interface PowerProfiles {
  available: boolean
  current: string | null
  supported: string[]
}

export interface PowerSummary {
  mode: string
  percentage: number | null
  status: string
}

export interface PowerBatterySnapshot {
  power_source: PowerSourceInfo
  battery: BatteryData
  power_profiles: PowerProfiles
  summary: PowerSummary
}

const API_URL = '/api'

export async function fetchPowerBattery(): Promise<PowerBatterySnapshot> {
  const response = await panelFetch(`${API_URL}/power-battery/snapshot`)

  if (!response.ok) {
    throw new Error(`Power & Battery API error: ${response.status}`)
  }

  return response.json()
}

export async function updatePowerProfile(profile: string): Promise<void> {
  const response = await panelFetch(`${API_URL}/power-battery/profile`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ profile }),
  })

  if (!response.ok) {
    const result = await response.json().catch(() => null)
    throw new Error(
      result?.detail || `Unable to change power profile (${response.status})`,
    )
  }
}
