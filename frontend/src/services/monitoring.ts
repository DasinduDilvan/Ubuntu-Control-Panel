import { panelFetch } from '../session'

export interface CPUData {
  usage_percent: number;
  per_core_usage: number[];
  logical_cores: number;
  physical_cores: number;
  frequency_current_mhz: number;
  frequency_max_mhz: number;
}

export interface MemoryData {
  total_bytes: number;
  used_bytes: number;
  available_bytes: number;
  usage_percent: number;
  swap_total_bytes: number;
  swap_used_bytes: number;
  swap_percent: number;
}

export interface DiskData {
  total_bytes: number;
  used_bytes: number;
  free_bytes: number;
  usage_percent: number;
  read_bytes: number;
  write_bytes: number;
  read_count: number;
  write_count: number;
}

export interface NetworkInterface {
  name: string;
  is_up: boolean;
  speed_mbps: number;
  bytes_sent: number;
  bytes_received: number;
  packets_sent: number;
  packets_received: number;
  errors_in: number;
  errors_out: number;
}

export interface MonitoringSnapshot {
  timestamp: string;
  cpu: CPUData;
  memory: MemoryData;
  disk: DiskData;
  network: NetworkInterface[];
}

const API_URL = "/api";

export async function getMonitoringSnapshot(): Promise<MonitoringSnapshot> {
  const response = await panelFetch(`${API_URL}/monitoring/snapshot`);

  if (!response.ok) {
    throw new Error(`Monitoring API error: ${response.status}`);
  }

  return response.json();
}
