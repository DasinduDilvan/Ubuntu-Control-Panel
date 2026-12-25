import { panelFetch } from '../session'
const API_BASE = '/api/backup-cloud'

export interface BackupRemote {
  name: string
  provider: string
}

// Keep this interface aligned with backend/app/modules/backup_cloud/schemas.py.
export interface BackupFolder {
  id?: string
  source: string
  remote: string
  destination: string
  enabled: boolean
  exclude_patterns: string[]
}

export interface BackupRestrictions {
  wifi_restriction_enabled: boolean
  allowed_ssids: string[]
  ac_power_only: boolean
}

export interface BackupLog {
  job_id: string
  updated_at: string
  tail: string[]
}

export interface BackupSnapshot {
  rclone: {
    installed: boolean
    path: string | null
    version: string | null
  }
  config_exists: boolean
  config_path: string | null
  remotes: BackupRemote[]
  folders: BackupFolder[]
  restrictions: BackupRestrictions
  wifi: {
    available: boolean
    connected: boolean
    ssid: string | null
  }
  scheduler: {
    available: boolean
    service: string
    timer: string
    message?: string
  }
  logs: BackupLog[]
}

export interface BackupJob {
  job_id: string
  status: 'running' | 'success' | 'failed' | 'unknown' | string
  started_at?: string
  source?: string
  destination?: string
  return_code?: number | null
  message?: string
}

interface ApiError {
  detail?: string | { msg?: string }[]
  message?: string
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await panelFetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    })
  } catch {
    throw new Error('Cannot connect to the Ubuntu Control Panel API. Check that the FastAPI backend is running.')
  }

  const body = await response.json().catch(() => ({})) as ApiError
  if (!response.ok) {
    const detail = Array.isArray(body.detail)
      ? body.detail.map(item => item.msg).filter(Boolean).join(', ')
      : body.detail
    throw new Error(detail || body.message || `Request failed (${response.status})`)
  }
  return body as T
}

export const fetchBackupCloud = () => request<BackupSnapshot>('/snapshot')

export const createDriveRemote = (name: string) =>
  request<{ created: boolean; remote: string; message: string }>('/accounts', {
    method: 'POST',
    body: JSON.stringify({ name, provider: 'drive' }),
  })

export const reconnectDriveRemote = (remote: string) =>
  request<{ ok: boolean; stdout: string; message: string }>(
    `/accounts/${encodeURIComponent(remote)}/reconnect`,
    { method: 'POST' },
  )

export const checkDriveRemote = (remote: string) =>
  request<{ connected: boolean; message: string }>(`/accounts/${encodeURIComponent(remote)}/check`)

export const deleteDriveRemote = (remote: string) =>
  request<{ ok: boolean; message: string }>(`/accounts/${encodeURIComponent(remote)}`, {
    method: 'DELETE',
  })

export const saveBackupFolders = (folders: BackupFolder[]) =>
  request<{ folders: BackupFolder[] }>('/folders', {
    method: 'PUT',
    body: JSON.stringify({ folders }),
  })

export const saveBackupRestrictions = (settings: BackupRestrictions) =>
  request<{ restrictions: BackupRestrictions }>('/restrictions', {
    method: 'PUT',
    body: JSON.stringify({ settings }),
  })

export const startBackup = (folderId: string) =>
  request<BackupJob>('/run', {
    method: 'POST',
    body: JSON.stringify({ folder_id: folderId }),
  })

export const fetchBackupJob = (jobId: string) =>
  request<BackupJob>(`/jobs/${encodeURIComponent(jobId)}`)

export const fetchBackupLogs = (limit = 20) =>
  request<{ logs: BackupLog[] }>(`/logs?limit=${limit}`)

export const fetchBackupScheduler = () =>
  request<BackupSnapshot['scheduler']>('/scheduler')