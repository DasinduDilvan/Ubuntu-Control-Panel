import { panelFetch } from '../session'

const API_URL = '/api/storage'

export interface StorageIO {
  read_bytes: number
  write_bytes: number
  read_count: number
  write_count: number
}

export interface StorageSmart {
  status: 'healthy' | 'warning' | 'unavailable'
  message: string
}

export interface StoragePartition {
  name: string
  path: string
  size_bytes: number
  filesystem: string | null
  label: string | null
  uuid: string | null
  mountpoints: string[]
}

export interface StorageDisk {
  name: string
  path: string
  model: string | null
  transport: string | null
  media_type: string
  size_bytes: number
  partitions: StoragePartition[]
  io: Partial<StorageIO>
  smart: StorageSmart
}

export interface StorageFilesystem {
  device: string
  mountpoint: string
  filesystem: string
  options: string
  total_bytes: number
  used_bytes: number
  free_bytes: number
  usage_percent: number
}

export interface StorageSummary {
  total_bytes: number
  used_bytes: number
  free_bytes: number
  usage_percent: number
  physical_disk_count: number
  partition_count: number
  mounted_filesystem_count: number
}

export interface StorageSnapshot {
  timestamp: string
  summary: StorageSummary
  disks: StorageDisk[]
  filesystems: StorageFilesystem[]
}

export async function fetchStorage(): Promise<StorageSnapshot> {
  const response = await panelFetch(`${API_URL}/snapshot`)

  if (!response.ok) {
    throw new Error(`Storage API error: ${response.status}`)
  }

  return response.json()
}
