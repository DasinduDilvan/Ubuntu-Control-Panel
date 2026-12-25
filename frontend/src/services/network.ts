import { panelFetch } from '../session'

const API_URL = '/api/network'

export interface NetworkTraffic {
  bytes_sent: number
  bytes_received: number
  packets_sent: number
  packets_received: number
  errors_in: number
  errors_out: number
  dropped_in: number
  dropped_out: number
}

export interface WifiInfo {
  connected: boolean
  ssid: string | null
  signal_dbm: number | null
  frequency_mhz: number | null
  tx_bitrate_mbps: number | null
}

export interface NetworkInterface {
  name: string
  type: string
  is_up: boolean
  speed_mbps: number | null
  mtu: number | null
  mac_address: string | null
  ipv4_addresses: string[]
  ipv6_addresses: string[]
  connection: string | null
  manager_state: string | null
  wifi: WifiInfo | null
  traffic: NetworkTraffic | null
}

export interface NetworkGateway {
  interface: string
  address: string
}

export interface NetworkSummary {
  connection_status: string
  active_interface: string | null
  ipv4_address: string | null
  default_gateway: string | null
  active_interface_count: number
  total_interface_count: number
  wifi_connected: boolean
  wifi_ssid: string | null
}

export interface NetworkConnection {
  name: string
  type: string
  device: string
}

export interface NetworkSnapshot {
  timestamp: string
  summary: NetworkSummary
  gateway: NetworkGateway | null
  interfaces: NetworkInterface[]
  connections: NetworkConnection[]
}

export async function fetchNetwork(): Promise<NetworkSnapshot> {
  const response = await panelFetch(`${API_URL}/snapshot`)

  if (!response.ok) {
    throw new Error(`Network API error: ${response.status}`)
  }

  return response.json()
}
