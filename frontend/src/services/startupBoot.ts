import { panelFetch } from '../session'

const API_BASE =
  `/api/startup-boot`;

async function request<T>(endpoint: string): Promise<T> {
  const response = await panelFetch(`${API_BASE}${endpoint}`);

  if (!response.ok) {
    let message = `Request failed (${response.status})`;

    try {
      const body = await response.json();
      message = body.detail ?? message;
    } catch {
      // Keep the HTTP status message.
    }

    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

export interface BootOverview {
  checked_at: string;
  hostname: string;
  kernel: string;
  architecture: string;
  boot_time: string;
  uptime_seconds: number;
  uptime_human: string;
  firmware_time: string | null;
  loader_time: string | null;
  kernel_time: string | null;
  userspace_time: string | null;
  total_boot_time: string | null;
  boot_analysis: string | null;
}

export interface StartupApplication {
  id: string;
  name: string;
  command: string | null;
  comment: string | null;
  enabled: boolean;
  source: "user" | "system";
  path: string;
  hidden: boolean;
  user_managed: boolean;
}

export interface StartupApplicationList {
  total: number;
  enabled: number;
  disabled: number;
  applications: StartupApplication[];
}

export interface ServiceStartupEntry {
  manageable: boolean;
  name: string;
  state: string;
  preset: string | null;
  enabled: boolean;
  description: string | null;
}

export interface ServiceStartupList {
  total: number;
  enabled: number;
  disabled: number;
  masked: number;
  services: ServiceStartupEntry[];
}

export interface BootServiceTiming {
  service: string;
  duration: string;
  duration_seconds: number | null;
}

export interface BootServiceTimingList {
  total: number;
  services: BootServiceTiming[];
}

export interface FailedBootService {
  name: string;
  load_state: string;
  active_state: string;
  sub_state: string;
  description: string | null;
}

export interface FailedBootServiceList {
  total: number;
  services: FailedBootService[];
}

export interface BootHistoryEntry {
  boot_offset: string;
  boot_id: string;
  period: string;
}

export interface BootHistoryList {
  total: number;
  boots: BootHistoryEntry[];
}

export interface ShutdownHistoryEntry {
  event: string;
  details: string;
}

export interface ShutdownHistoryList {
  total: number;
  events: ShutdownHistoryEntry[];
}

export interface KernelInfo {
  kernel: string;
  architecture: string;
  command_line: string;
  grub_settings: Record<string, string>;
  grub_config_path: string;
}

export interface BootLogEntry {
  message: string;
}

export interface BootLogsResponse {
  boot: string;
  total: number;
  logs: BootLogEntry[];
  message: string | null;
}

export interface StartupBootSnapshot {
  overview: BootOverview;
  startup_applications: number;
  enabled_services: number;
  failed_services: number;
  slow_services: BootServiceTiming[];
  recent_boots: number;
}

export const getStartupBootSnapshot = () =>
  request<StartupBootSnapshot>("/snapshot");

export const getBootOverview = () =>
  request<BootOverview>("/overview");

export const getStartupApplications = () =>
  request<StartupApplicationList>("/applications");

export const getServiceStartup = () =>
  request<ServiceStartupList>("/services");

export const getSlowBootServices = (limit = 20) =>
  request<BootServiceTimingList>(`/slow-services?limit=${limit}`);

export const getFailedBootServices = () =>
  request<FailedBootServiceList>("/failed-services");

export const getBootHistory = (limit = 20) =>
  request<BootHistoryList>(`/history?limit=${limit}`);

export const getShutdownHistory = (limit = 30) =>
  request<ShutdownHistoryList>(`/shutdown-history?limit=${limit}`);

export const getKernelInfo = () =>
  request<KernelInfo>("/kernel");

export const getBootLogs = (
  boot: "current" | "previous" = "current",
  limit = 100,
) =>
  request<BootLogsResponse>(
    `/logs?boot=${boot}&limit=${limit}`,
  );
