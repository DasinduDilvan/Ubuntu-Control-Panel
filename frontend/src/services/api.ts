import { panelFetch } from '../session'

const API_BASE = '/api'

export interface SystemOverview {
  system: {
    hostname: string;
    operating_system: string;
    kernel_version: string;
    architecture: string;
  };
  cpu: {
    usage_percent: number;
    logical_cores: number;
    physical_cores: number | null;
  };
  memory: {
    total_bytes: number;
    used_bytes: number;
    available_bytes: number;
    usage_percent: number;
  };
  disk: {
    total_bytes: number;
    used_bytes: number;
    free_bytes: number;
    usage_percent: number;
  };
  uptime_seconds: number;
}

export async function getSystemOverview(): Promise<SystemOverview> {
  const response = await panelFetch(`${API_BASE}/overview/`)

  if (!response.ok) {
    throw new Error(`API error: ${response.status}`)
  }

  return response.json()
}

export async function checkBackend() {
  const response = await panelFetch(`${API_BASE}/health`)

  if (!response.ok) {
    throw new Error('Backend unavailable')
  }

  return response.json()
}
