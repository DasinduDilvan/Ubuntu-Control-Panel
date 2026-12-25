import { usePanelRefresh } from '../usePanelRefresh'

import { useCallback, useState } from 'react'
import {
  Cpu,
  MemoryStick,
  Monitor,
  Thermometer,
  Fan,
  HardDrive,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Server,
  CircuitBoard,
} from 'lucide-react'

import {
  fetchDeviceHealth,
  type DeviceHealthSnapshot,
  type DiskHealth,
  type TemperatureSensor,
} from '../services/deviceHealth'

import './DeviceHealth.css'

type DeviceHealthProps = {
  refreshKey?: number
}

function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return 'Unavailable'

  const gb = bytes / (1024 ** 3)
  return `${gb.toFixed(2)} GB`
}

function formatValue(value: string | null | undefined): string {
  return value?.trim() || 'Unavailable'
}

function getTemperatureClass(temperature: number): string {
  if (temperature >= 95) return 'critical'
  if (temperature >= 85) return 'warning'
  return 'normal'
}

function StatusIcon({ status }: { status: string }) {
  if (status === 'healthy' || status === 'detected') {
    return <CheckCircle2 size={16} />
  }

  if (status === 'warning') {
    return <AlertTriangle size={16} />
  }

  return <XCircle size={16} />
}

function TemperatureCard({
  sensor,
}: {
  sensor: TemperatureSensor
}) {
  const status = getTemperatureClass(sensor.current_celsius)

  return (
    <div className="dh-temperature-item">
      <div className="dh-temperature-top">
        <div className="dh-temperature-icon">
          <Thermometer size={19} />
        </div>

        <span className={`dh-status-badge ${status}`}>
          {status}
        </span>
      </div>

      <h4>{sensor.label}</h4>

      <div className="dh-temperature-value">
        {sensor.current_celsius.toFixed(1)}
        <span>°C</span>
      </div>

      <div className="dh-temperature-details">
        <span>
          High: {sensor.high_celsius !== null
            ? `${sensor.high_celsius} °C`
            : 'N/A'}
        </span>

        <span>
          Critical: {sensor.critical_celsius !== null
            ? `${sensor.critical_celsius} °C`
            : 'N/A'}
        </span>
      </div>
    </div>
  )
}

function DiskCard({ disk }: { disk: DiskHealth }) {
  return (
    <div className="dh-disk-item">
      <div className="dh-disk-icon">
        <HardDrive size={21} />
      </div>

      <div className="dh-disk-info">
        <h4>{disk.name}</h4>
        <p>{disk.model}</p>

        <div className="dh-disk-meta">
          <span>{formatBytes(disk.size_bytes)}</span>
          <span>{disk.transport || 'Unknown interface'}</span>
          <span>
            {disk.rotational === null
              ? 'Drive type unknown'
              : disk.rotational
                ? 'HDD'
                : 'SSD'}
          </span>
        </div>

        <div className={`dh-smart-status ${disk.smart_status}`}>
          <StatusIcon status={disk.smart_status} />
          <span>
            {disk.smart_status === 'healthy'
              ? 'SMART Healthy'
              : disk.smart_status === 'warning'
                ? 'SMART Warning'
                : 'SMART Unavailable'}
          </span>
        </div>

        <p className="dh-smart-message">{disk.smart_message}</p>
      </div>
    </div>
  )
}

function DeviceHealth({ refreshKey = 0 }: DeviceHealthProps) {
  const [data, setData] = useState<DeviceHealthSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)

  const loadData = useCallback(async () => {
    try {
      setError(null)

      const snapshot = await fetchDeviceHealth()

      setData(snapshot)
      setLastUpdated(new Date())
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load device health information.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  usePanelRefresh(loadData, refreshKey)

  if (loading && !data) {
    return (
      <div className="dh-loading">
        <RefreshCw size={24} className="dh-loading-icon" />
        <p>Detecting hardware and checking device health...</p>
      </div>
    )
  }

  if (error && !data) {
    return (
      <div className="dh-error">
        <AlertTriangle size={25} />
        <h3>Unable to load Device Health</h3>
        <p>{error}</p>
        <button type="button" onClick={loadData}>
          <RefreshCw size={15} />
          Retry
        </button>
      </div>
    )
  }

  if (!data) return null

  const overview = data.overview

  return (
    <div className="device-health-page">

      {error && (
        <div className="dh-inline-error">
          <AlertTriangle size={16} />
          {error}
        </div>
      )}

      {/* Page status */}
      <div className="dh-page-status">
        <div className="dh-live-status">
          <span className="dh-live-dot" />
          Hardware information loaded
        </div>

        <span>
          Last updated:{' '}
          {lastUpdated?.toLocaleTimeString() || 'N/A'}
        </span>
      </div>

      {/* System overview */}
      <section className="dh-section">
        <div className="dh-section-heading">
          <div>
            <h3>Hardware Overview</h3>
            <p>System information and hardware specifications</p>
          </div>
        </div>

        <div className="dh-overview-grid">

          <div className="dh-overview-card">
            <div className="dh-card-icon blue">
              <Monitor size={21} />
            </div>
            <div>
              <span>System Model</span>
              <strong>{formatValue(overview.model)}</strong>
              <small>{formatValue(overview.manufacturer)}</small>
            </div>
          </div>

          <div className="dh-overview-card">
            <div className="dh-card-icon purple">
              <Cpu size={21} />
            </div>
            <div>
              <span>Processor</span>
              <strong>{overview.logical_cores ?? 'N/A'} Logical Cores</strong>
              <small>
                {overview.physical_cores ?? 'N/A'} Physical Cores
              </small>
            </div>
          </div>

          <div className="dh-overview-card">
            <div className="dh-card-icon green">
              <MemoryStick size={21} />
            </div>
            <div>
              <span>Installed Memory</span>
              <strong>{formatBytes(overview.memory_total_bytes)}</strong>
              <small>System RAM</small>
            </div>
          </div>

          <div className="dh-overview-card">
            <div className="dh-card-icon orange">
              <Server size={21} />
            </div>
            <div>
              <span>Architecture</span>
              <strong>{formatValue(overview.architecture)}</strong>
              <small>{formatValue(overview.kernel)}</small>
            </div>
          </div>

        </div>
      </section>

      {/* Temperature sensors */}
      <section className="dh-section">
        <div className="dh-section-heading">
          <div>
            <h3>Temperature Sensors</h3>
            <p>Available hardware temperature readings</p>
          </div>

          <span className="dh-count">
            {data.temperatures.length} Sensors
          </span>
        </div>

        {data.temperatures.length > 0 ? (
          <div className="dh-temperature-grid">
            {data.temperatures.map((sensor, index) => (
              <TemperatureCard
                key={`${sensor.sensor}-${sensor.label}-${index}`}
                sensor={sensor}
              />
            ))}
          </div>
        ) : (
          <div className="dh-empty-state">
            <Thermometer size={24} />
            <strong>No temperature sensors detected</strong>
            <p>
              Ubuntu has not exposed any temperature readings.
              Check whether sensor drivers are available.
            </p>
          </div>
        )}
      </section>

      {/* Cooling system */}
      <section className="dh-section">
        <div className="dh-section-heading">
          <div>
            <h3>Cooling System</h3>
            <p>Detected fan speed information</p>
          </div>

          <span className="dh-count">
            {data.fans.length} Fans
          </span>
        </div>

        {data.fans.length > 0 ? (
          <div className="dh-fan-grid">
            {data.fans.map((fan, index) => (
              <div className="dh-fan-card" key={`${fan.sensor}-${index}`}>
                <div className="dh-fan-icon">
                  <Fan size={22} />
                </div>

                <div>
                  <strong>{fan.label}</strong>
                  <p>
                    {fan.speed_rpm !== null
                      ? `${fan.speed_rpm} RPM`
                      : 'Speed unavailable'}
                  </p>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="dh-empty-state compact">
            <Fan size={23} />
            <strong>No fan readings available</strong>
            <p>Fan sensors may not be exposed by this hardware.</p>
          </div>
        )}
      </section>

      {/* Disk health */}
      <section className="dh-section">
        <div className="dh-section-heading">
          <div>
            <h3>Disk Health</h3>
            <p>Detected physical storage devices and SMART status</p>
          </div>

          <span className="dh-count">
            {data.disks.length} Drives
          </span>
        </div>

        {data.disks.length > 0 ? (
          <div className="dh-disk-grid">
            {data.disks.map((disk: DiskHealth) => (
              <DiskCard key={disk.name} disk={disk} />
            ))}
          </div>
        ) : (
          <div className="dh-empty-state compact">
            <HardDrive size={23} />
            <strong>No physical disks detected</strong>
            <p>Check whether the lsblk utility is available.</p>
          </div>
        )}
      </section>

      {/* Hardware components */}
      <section className="dh-section">
        <div className="dh-section-heading">
          <div>
            <h3>Hardware Components</h3>
            <p>Detected major hardware components</p>
          </div>

          <span className="dh-count">
            {data.components.length} Components
          </span>
        </div>

        <div className="dh-components-grid">
          {data.components.map((component, index) => (
            <div className="dh-component-card" key={`${component.name}-${index}`}>
              <div className="dh-component-icon">
                {component.name === 'Processor' ? (
                  <Cpu size={20} />
                ) : component.name === 'Memory' ? (
                  <MemoryStick size={20} />
                ) : component.name === 'Motherboard' ? (
                  <CircuitBoard size={20} />
                ) : (
                  <Monitor size={20} />
                )}
              </div>

              <div className="dh-component-info">
                <span>{component.name}</span>
                <strong>{component.model}</strong>
              </div>

              <span className={`dh-component-status ${component.status}`}>
                <StatusIcon status={component.status} />
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Health alerts */}
      <section className="dh-section">
        <div className="dh-section-heading">
          <div>
            <h3>Health Alerts</h3>
            <p>Detected temperature and disk health warnings</p>
          </div>

          <span className="dh-count">
            {data.alerts.length} Alerts
          </span>
        </div>

        {data.alerts.length > 0 ? (
          <div className="dh-alert-list">
            {data.alerts.map((alert, index) => (
              <div
                className={`dh-alert-item ${alert.severity}`}
                key={`${alert.title}-${index}`}
              >
                <AlertTriangle size={19} />
                <div>
                  <strong>{alert.title}</strong>
                  <p>{alert.message}</p>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="dh-no-alerts">
            <CheckCircle2 size={22} />
            <div>
              <strong>No detected health alerts</strong>
              <p>
                No temperature or SMART warnings were detected.
                Unavailable readings are not treated as healthy.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* System details */}
      <section className="dh-section">
        <div className="dh-section-heading">
          <div>
            <h3>System Details</h3>
            <p>Additional system and firmware information</p>
          </div>
        </div>

        <div className="dh-details-card">
          <div className="dh-detail-row">
            <span>Hostname</span>
            <strong>{formatValue(overview.hostname)}</strong>
          </div>

          <div className="dh-detail-row">
            <span>Operating System</span>
            <strong>{formatValue(overview.operating_system)}</strong>
          </div>

          <div className="dh-detail-row">
            <span>Kernel Version</span>
            <strong>{formatValue(overview.kernel)}</strong>
          </div>

          <div className="dh-detail-row">
            <span>BIOS Version</span>
            <strong>{formatValue(overview.bios_version)}</strong>
          </div>

          <div className="dh-detail-row">
            <span>BIOS Date</span>
            <strong>{formatValue(overview.bios_date)}</strong>
          </div>

          <div className="dh-detail-row">
            <span>Processor</span>
            <strong>{formatValue(overview.processor)}</strong>
          </div>
        </div>
      </section>

    </div>
  )
}

export default DeviceHealth
