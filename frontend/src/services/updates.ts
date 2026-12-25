import { panelFetch } from '../session'

const API_BASE_URL = "/api/updates";

// Types

export type PackageSource = "apt" | "snap" | "flatpak";

export interface PackageUpdate {
  name: string;
  current_version: string | null;
  available_version: string | null;
  source: PackageSource;
  is_security: boolean;
}

export interface PackageManagerStatus {
  manager: PackageSource;
  installed: boolean;
  update_count: number;
  message: string | null;
}

export interface UpdateCheckResponse {
  checked_at: string;
  total_updates: number;
  security_updates: number;
  managers: PackageManagerStatus[];
  updates: PackageUpdate[];
}

export interface UpdateSnapshot {
  total_updates: number;
  security_updates: number;
  apt_updates: number;
  snap_updates: number;
  flatpak_updates: number;
  checked_at: string | null;
}

export interface UpdateCheckRequest {
  refresh_metadata?: boolean;
}

export interface UpdateInstallRequest {
  source: PackageSource;
  packages: string[];
  confirm: boolean;
}

export interface UpdateInstallResponse {
  success: boolean;
  message: string;
  output: string | null;
}

export interface UpdateHistoryEntry {
  id: string;
  source: PackageSource;
  packages: string[];
  success: boolean;
  message: string;
  completed_at: string;
}

// API helper

async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await panelFetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;

    try {
      const errorData = await response.json();
      message = errorData.detail || message;
    } catch {
      // Keep the default error message.
    }

    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

// API functions

export async function getUpdates(): Promise<UpdateCheckResponse> {
  return apiRequest<UpdateCheckResponse>("/");
}

export async function getUpdatesSnapshot(): Promise<UpdateSnapshot> {
  return apiRequest<UpdateSnapshot>("/snapshot");
}

export async function checkForUpdates(
  payload: UpdateCheckRequest = {},
): Promise<UpdateCheckResponse> {
  return apiRequest<UpdateCheckResponse>("/check", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getHistory() {
  return apiRequest<UpdateHistoryEntry[]>("/history");
}
