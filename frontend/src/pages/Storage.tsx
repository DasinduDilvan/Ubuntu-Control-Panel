import { usePanelRefresh } from '../usePanelRefresh'

import { useCallback, useState } from 'react'
import {
  HardDrive,
  Database,
  FolderOpen,
  Activity,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  CircleHelp,
  Disc3,
  ArrowDownToLine,
  ArrowUpFromLine,
  Server,
} from 'lucide-react'

import {
  fetchStorage,
  type StorageSnapshot,
  type StorageDisk,
  type StorageSmart,
} from '../services/storage'

import './Storage.css'

type StorageProps = {
  refreshKey?: number
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'

  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  )

  return `${(bytes / Math.pow(1024, index)).toFixed(2)} ${units[index]}`
}

function formatDate(timestamp: string): string {
  const date = new Date(timestamp)

  if (Number.isNaN(date.getTime())) return 'Unknown'

  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function getSmartIcon(status: StorageSmart['status']) {
  if (status === 'healthy') return <CheckCircle2 size={16} />
  if (status === 'warning') return <AlertTriangle size={16} />
  return <CircleHelp size={16} />
}

function getSmartClass(status: StorageSmart['status']) {
  if (status === 'healthy') return 'storage-status-healthy'
  if (status === 'warning') return 'storage-status-warning'
  return 'storage-status-unavailable'
}

function getUsageClass(percent: number) {
  if (percent >= 90) return 'storage-usage-danger'
  if (percent >= 75) return 'storage-usage-warning'
  return 'storage-usage-normal'
}

function getMediaIcon(mediaType: string) {
  if (mediaType.toLowerCase().includes('nvme')) {
    return <Disc3 size={21} />
  }

  return <HardDrive size={21} />
}

function StatCard({
  title,
  value,
  description,
  icon,
  className = '',
}: {
  title: string
  value: string
  description: string
  icon: React.ReactNode
  className?: string
}) {
  return (
    <div className={`storage-stat-card ${className}`}>
      <div className="storage-stat-top">
        <span className="storage-stat-icon">{icon}</span>
        <span className="storage-stat-title">{title}</span>
      </div>

      <div className="storage-stat-value">{value}</div>
      <div className="storage-stat-description">{description}</div>
    </div>
  )
}

function DiskCard({ disk }: { disk: StorageDisk }) {
  const smart = disk.smart

  return (
    <div className="storage-disk-card">
      <div className="storage-disk-header">
        <div className="storage-disk-identity">
          <div className="storage-disk-icon">
            {getMediaIcon(disk.media_type)}
          </div>

          <div>
            <h3>{disk.name}</h3>
            <p>{disk.model || disk.path}</p>
          </div>
        </div>

        <span className="storage-media-badge">
          {disk.media_type}
        </span>
      </div>

      <div className="storage-disk-capacity">
        <span>Disk Capacity</span>
        <strong>{formatBytes(disk.size_bytes)}</strong>
      </div>

      <div className="storage-disk-details">
        <div>
          <span>Device</span>
          <strong>{disk.path}</strong>
        </div>

        <div>
          <span>Transport</span>
          <strong>{disk.transport?.toUpperCase() || 'Unknown'}</strong>
        </div>

        <div>
          <span>Partitions</span>
          <strong>{disk.partitions.length}</strong>
        </div>
      </div>

      <div className="storage-smart-row">
        <div className="storage-smart-label">
          {getSmartIcon(smart.status)}
          <span>SMART Health</span>
        </div>

        <span className={`storage-smart-status ${getSmartClass(smart.status)}`}>
          {smart.status === 'healthy'
            ? 'Healthy'
            : smart.status === 'warning'
              ? 'Warning'
              : 'Unavailable'}
        </span>
      </div>

      <p className="storage-smart-message">{smart.message}</p>

      {disk.partitions.length > 0 && (
        <div className="storage-disk-partitions">
          <h4>Partitions</h4>

          {disk.partitions.map((partition) => (
            <div className="storage-partition-row" key={partition.path}>
              <div className="storage-partition-info">
                <Database size={15} />
                <div>
                  <strong>{partition.name}</strong>
                  <span>
                    {partition.filesystem || 'Unknown filesystem'}
                    {partition.label ? ` · ${partition.label}` : ''}
                  </span>
                </div>
              </div>

              <div className="storage-partition-size">
                {formatBytes(partition.size_bytes)}
              </div>
            </div>
          ))}
        </div>
      )}

      {disk.io && (
        <div className="storage-disk-io">
          <div>
            <ArrowDownToLine size={14} />
            <span>Read</span>
            <strong>{formatBytes(disk.io.read_bytes ?? 0)}</strong>
          </div>

          <div>
            <ArrowUpFromLine size={14} />
            <span>Written</span>
            <strong>{formatBytes(disk.io.write_bytes ?? 0)}</strong>
          </div>
        </div>
      )}
    </div>
  )
}

function Storage({ refreshKey = 0 }: StorageProps) {
  const [data, setData] = useState<StorageSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    try {
      setError(null)

      const result = await fetchStorage()
      setData(result)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load storage information.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  usePanelRefresh(loadData, refreshKey)

  if (loading && !data) {
    return (
      <div className="storage-state">
        <RefreshCw size={24} className="storage-spin" />
        <p>Loading storage information...</p>
      </div>
    )
  }

  if (error && !data) {
    return (
      <div className="storage-state storage-error-state">
        <AlertCircle size={26} />
        <h3>Unable to load storage information</h3>
        <p>{error}</p>
        <button onClick={loadData}>Try Again</button>
      </div>
    )
  }

  if (!data) return null

  const summary = data.summary

  return (
    <div className="storage-page">

      {/* Storage Overview */}
      <section className="storage-stats-grid">
        <StatCard
          title="Total Storage"
          value={formatBytes(summary.total_bytes)}
          description={`${summary.physical_disk_count} physical disks detected`}
          icon={<HardDrive size={20} />}
        />

        <StatCard
          title="Used Space"
          value={formatBytes(summary.used_bytes)}
          description={`${summary.usage_percent}% storage utilization`}
          icon={<Database size={20} />}
          className="storage-stat-used"
        />

        <StatCard
          title="Available Space"
          value={formatBytes(summary.free_bytes)}
          description="Available mounted filesystem space"
          icon={<FolderOpen size={20} />}
          className="storage-stat-free"
        />

        <StatCard
          title="Partitions"
          value={String(summary.partition_count)}
          description={`${summary.mounted_filesystem_count} mounted filesystems`}
          icon={<Server size={20} />}
        />
      </section>

      {/* Storage Usage */}
      <section className="storage-panel">
        <div className="storage-section-heading">
          <div>
            <h2>Storage Usage</h2>
            <p>Overall mounted filesystem utilization</p>
          </div>

          <span className="storage-percentage">
            {summary.usage_percent}%
          </span>
        </div>

        <div className="storage-progress-track">
          <div
            className={`storage-progress-fill ${getUsageClass(summary.usage_percent)}`}
            style={{
              width: `${Math.min(Math.max(summary.usage_percent, 0), 100)}%`,
            }}
          />
        </div>

        <div className="storage-usage-legend">
          <span>
            <i className="storage-legend-used" />
            Used: {formatBytes(summary.used_bytes)}
          </span>

          <span>
            <i className="storage-legend-free" />
            Free: {formatBytes(summary.free_bytes)}
          </span>
        </div>
      </section>

      {/* Physical Disks */}
      <section className="storage-section">
        <div className="storage-section-heading">
          <div>
            <h2>Physical Disks</h2>
            <p>Detected storage devices and their health information</p>
          </div>

          <span className="storage-count-badge">
            {data.disks.length} Devices
          </span>
        </div>

        {data.disks.length > 0 ? (
          <div className="storage-disks-grid">
            {data.disks.map((disk) => (
              <DiskCard key={disk.name} disk={disk} />
            ))}
          </div>
        ) : (
          <div className="storage-empty">
            <HardDrive size={26} />
            <p>No physical disks detected.</p>
          </div>
        )}
      </section>

      {/* Mounted Filesystems */}
      <section className="storage-panel">
        <div className="storage-section-heading">
          <div>
            <h2>Mounted Filesystems</h2>
            <p>Filesystem usage and mount point information</p>
          </div>

          <span className="storage-count-badge">
            {data.filesystems.length} Filesystems
          </span>
        </div>

        {data.filesystems.length > 0 ? (
          <div className="storage-table-wrapper">
            <table className="storage-table">
              <thead>
                <tr>
                  <th>Device</th>
                  <th>Mount Point</th>
                  <th>Filesystem</th>
                  <th>Total</th>
                  <th>Used</th>
                  <th>Free</th>
                  <th>Usage</th>
                </tr>
              </thead>

              <tbody>
                {data.filesystems.map((filesystem, index) => (
                  <tr key={`${filesystem.device}-${filesystem.mountpoint}-${index}`}>
                    <td className="storage-device-cell">
                      {filesystem.device}
                    </td>

                    <td>{filesystem.mountpoint}</td>
                    <td>{filesystem.filesystem || 'Unknown'}</td>
                    <td>{formatBytes(filesystem.total_bytes)}</td>
                    <td>{formatBytes(filesystem.used_bytes)}</td>
                    <td>{formatBytes(filesystem.free_bytes)}</td>

                    <td>
                      <div className="storage-table-usage">
                        <div className="storage-mini-track">
                          <div
                            className={`storage-mini-fill ${getUsageClass(filesystem.usage_percent)}`}
                            style={{
                              width: `${Math.min(Math.max(filesystem.usage_percent, 0), 100)}%`,
                            }}
                          />
                        </div>

                        <span>{filesystem.usage_percent.toFixed(1)}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="storage-empty">
            <FolderOpen size={26} />
            <p>No mounted filesystems found.</p>
          </div>
        )}
      </section>

      {/* Disk Activity */}
      <section className="storage-panel">
        <div className="storage-section-heading">
          <div>
            <h2>Disk I/O Statistics</h2>
            <p>Cumulative read and write activity since boot</p>
          </div>

          <Activity size={20} className="storage-heading-icon" />
        </div>

        {data.disks.length > 0 ? (
          <div className="storage-io-grid">
            {data.disks.map((disk) => (
              <div className="storage-io-card" key={disk.name}>
                <div className="storage-io-device">
                  <HardDrive size={17} />
                  <strong>{disk.name}</strong>
                </div>

                <div className="storage-io-stat">
                  <div>
                    <ArrowDownToLine size={15} />
                    <span>Read Operations</span>
                  </div>
                  <strong>
                    {(disk.io.read_count ?? 0).toLocaleString()}
                  </strong>
                </div>

                <div className="storage-io-stat">
                  <div>
                    <ArrowUpFromLine size={15} />
                    <span>Write Operations</span>
                  </div>
                  <strong>
                    {(disk.io.write_count ?? 0).toLocaleString()}
                  </strong>
                </div>

                <div className="storage-io-stat">
                  <div>
                    <ArrowDownToLine size={15} />
                    <span>Data Read</span>
                  </div>
                  <strong>{formatBytes(disk.io.read_bytes ?? 0)}</strong>
                </div>

                <div className="storage-io-stat">
                  <div>
                    <ArrowUpFromLine size={15} />
                    <span>Data Written</span>
                  </div>
                  <strong>{formatBytes(disk.io.write_bytes ?? 0)}</strong>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="storage-empty">
            <Activity size={26} />
            <p>No disk activity information available.</p>
          </div>
        )}
      </section>

      {/* Footer */}
      <div className="storage-footer">
        <span>
          Last updated: {formatDate(data.timestamp)}
        </span>

        {error && (
          <span className="storage-refresh-warning">
            <AlertCircle size={14} />
            Refresh failed: showing previous data
          </span>
        )}
      </div>

    </div>
  )
}

export default Storage
