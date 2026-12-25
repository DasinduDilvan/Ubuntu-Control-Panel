import { panelFetch } from '../session'

const API_BASE_URL = `/api/services`;

// Types
export interface ServicesSnapshot {
  total: number;
  running: number;
  stopped: number;
  failed: number;
  updated_at: string;
}

export interface ServiceInfo {
  id: string;
  name: string;
  description: string | null;
  load_state: string;
  active_state: string;
  sub_state: string;
  startup_enabled: boolean | null;
  service_type: string | null;
  is_system_service: boolean;
}

export interface ServiceListResponse {
  total: number;
  running: number;
  stopped: number;
  failed: number;
  services: ServiceInfo[];
  updated_at: string;
}

export interface ServiceDetail extends ServiceInfo {
  actions: string[];
  fragment_path: string | null;
  main_pid: number | null;
  user: string | null;
  memory_bytes: number | null;
  active_enter_timestamp: string | null;
}

export interface ServiceLogEntry {
  timestamp: string | null;
  message: string;
}

export interface ServiceLogsResponse {
  service_id: string;
  total: number;
  logs: ServiceLogEntry[];
}

// Common API request handler

async function apiRequest<T>(
  endpoint: string,
  options?: RequestInit,
): Promise<T> {
  const response = await panelFetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;

    try {
      const error = await response.json();
      message = error.detail ?? message;
    } catch {
      // Keep the default error message.
    }

    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

// API functions

export async function getServices(): Promise<ServiceListResponse> {
  return apiRequest<ServiceListResponse>("");
}


export async function getServicesSnapshot(): Promise<ServicesSnapshot> {
  return apiRequest<ServicesSnapshot>("/snapshot");
}

export async function getServiceDetails(
  serviceId: string,
): Promise<ServiceDetail> {
  return apiRequest<ServiceDetail>(
    `/${encodeURIComponent(serviceId)}`,
  );
}

export async function getServiceLogs(
  serviceId: string,
  limit = 100,
): Promise<ServiceLogsResponse> {
  return apiRequest<ServiceLogsResponse>(
    `/${encodeURIComponent(serviceId)}/logs?limit=${limit}`,
  );
}

export function changeService(id: string, action: string) {
  return apiRequest(`/${encodeURIComponent(id)}/actions/${action}`, { method: "POST" });
}
