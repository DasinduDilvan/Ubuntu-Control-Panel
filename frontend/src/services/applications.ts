import { panelFetch } from '../session'

const API_BASE_URL =
  `/api/applications`;

export type PackageSource = "apt" | "snap" | "flatpak";
export type StartupSource = "user" | "system";

export interface ApplicationsSnapshot {
  running_count: number;
  installed_count: number;
  startup_count: number;
  available_updates: number;
  updated_at: string;
}

export interface ProcessInfo {
  pid: number;
  name: string;
  username: string | null;
  status: string;
  cpu_percent: number;
  memory_percent: number;
  memory_mb: number;
  command: string | null;
}

export interface ProcessListResponse {
  total: number;
  processes: ProcessInfo[];
  updated_at: string;
}

export interface InstalledApplication {
  id: string;
  name: string;
  comment: string | null;
  version: string | null;
  icon: string | null;
  category: string | null;
  source: PackageSource | "desktop";
  executable: string | null;
  desktop_file: string | null;
  can_launch: boolean;
}

export interface InstalledApplicationListResponse {
  total: number;
  applications: InstalledApplication[];
  updated_at: string;
}

export interface StartupApplication {
  id: string;
  name: string;
  comment: string | null;
  command: string;
  enabled: boolean;
  hidden: boolean;
  source: StartupSource;
}

export interface StartupApplicationListResponse {
  total: number;
  applications: StartupApplication[];
}

export interface StartupApplicationCreate {
  name: string;
  command: string;
  comment?: string;
  enabled: boolean;
}

export interface PackageUpdate {
  name: string;
  current_version: string | null;
  available_version: string | null;
  source: PackageSource;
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
  managers: PackageManagerStatus[];
  updates: PackageUpdate[];
}

export interface ActionResponse {
  success: boolean;
  pid?: number;
  application_id?: string;
  message: string;
}

export interface UpdateInstallResponse {
  success: boolean;
  message: string;
  output: string | null;
}

async function request<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  let response: Response;

  try {
    response = await panelFetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...options.headers,
      },
    });
  } catch {
    throw new Error(
      "Cannot connect to the Ubuntu Control Panel backend. Check whether the backend is running.",
    );
  }

  const data = await response.json().catch(() => null);

  if (!response.ok || data?.success === false) {
    const message =
      data?.detail ||
      data?.message ||
      `Request failed with status ${response.status}`;

    throw new Error(
      typeof message === "string"
        ? message
        : JSON.stringify(message),
    );
  }

  return data as T;
}

// ---------------------------------------------------------
// Snapshot
// ---------------------------------------------------------

export function getApplicationsSnapshot() {
  return request<ApplicationsSnapshot>("/snapshot");
}

// ---------------------------------------------------------
// Running applications
// ---------------------------------------------------------

export function getRunningProcesses() {
  return request<ProcessListResponse>("/processes");
}

export function terminateProcess(pid: number) {
  return request<ActionResponse>(
    `/processes/${pid}/terminate`,
    { method: "POST" },
  );
}

// ---------------------------------------------------------
// Installed applications
// ---------------------------------------------------------

export function getInstalledApplications() {
  return request<InstalledApplicationListResponse>("/installed");
}

export function launchApplication(appId: string) {
  return request<ActionResponse>(
    `/installed/${encodeURIComponent(appId)}/launch`,
    { method: "POST" },
  );
}

export function uninstallApplication(appId: string) {
  return request<ActionResponse>(
    `/installed/${encodeURIComponent(appId)}?confirm=true`,
    { method: "DELETE" },
  );
}

// ---------------------------------------------------------
// Startup applications
// ---------------------------------------------------------

export function getStartupApplications() {
  return request<StartupApplicationListResponse>("/startup");
}

export function createStartupApplication(
  application: StartupApplicationCreate,
) {
  return request<ActionResponse>("/startup", {
    method: "POST",
    body: JSON.stringify(application),
  });
}

export function updateStartupApplication(
  entryId: string,
  enabled: boolean,
) {
  return request<ActionResponse>(
    `/startup/${encodeURIComponent(entryId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ enabled }),
    },
  );
}

export function removeStartupApplication(entryId: string) {
  return request<ActionResponse>(
    `/startup/${encodeURIComponent(entryId)}`,
    { method: "DELETE" },
  );
}

// ---------------------------------------------------------
// Application updates
// ---------------------------------------------------------

export function getApplicationUpdates() {
  return request<UpdateCheckResponse>("/updates");
}

export function checkApplicationUpdates() {
  return request<UpdateCheckResponse>("/updates/check", {
    method: "POST",
  });
}

export function installApplicationUpdates(
  packages: string[],
  source: PackageSource,
) {
  return request<UpdateInstallResponse>("/updates/install", {
    method: "POST",
    body: JSON.stringify({
      packages,
      source,
    }),
  });
}
