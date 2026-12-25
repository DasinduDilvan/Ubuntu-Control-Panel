import { usePanelRefresh } from '../usePanelRefresh'

import { useCallback, useState } from 'react'
import {
  Battery,
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  BatteryWarning,
  Zap,
  Plug,
  Activity,
  Clock,
  Gauge,
  ShieldCheck,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Power,
  Leaf,
} from 'lucide-react'

import {
  fetchPowerBattery,
  updatePowerProfile,
  type BatteryInfo,
  type PowerBatterySnapshot,
} from '../services/powerBattery'

import './PowerBattery.css'

type PowerBatteryProps = {
  refreshKey?: number
}

function formatEnergy(value: number | null): string {
  if (value === null) return 'Unavailable'
  return `${(value / 1_000_000).toFixed(2)} Wh`
}

function formatVoltage(value: number | null): string {
  if (value === null) return 'Unavailable'
  return `${(value / 1_000_000).toFixed(2)} V`
}

function formatPower(value: number | null): string {
  if (value === null) return 'Unavailable'
  return `${(value / 1_000_000).toFixed(2)} W`
}

function formatDuration(seconds: number | null): string {
  if (seconds === null || seconds <= 0) return 'Unavailable'

  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)

  if (hours > 0) return `${hours}h ${minutes}m`
  return `${minutes} minutes`
}

function formatLabel(value: string | null | undefined): string {
  if (!value) return 'Unavailable'

  return value
    .replaceAll('-', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function BatteryLevel({ percentage, size }: { percentage: number | null; size: number }) {
  if (percentage === null) return <Battery size={size} />
  if (percentage <= 20) return <BatteryLow size={size} />
  if (percentage <= 50) return <BatteryWarning size={size} />
  return <BatteryFull size={size} />
}

function getHealthClass(percentage: number | null): string {
  if (percentage === null) return 'unavailable'
  if (percentage >= 80) return 'good'
  if (percentage >= 60) return 'warning'
  return 'critical'
}

function BatteryCard({ battery }: { battery: BatteryInfo }) {
  const percentage = battery.percentage

  return (
    <div className="pb-battery-card">
      <div className="pb-battery-heading">
        <div className="pb-battery-icon">
          <BatteryLevel percentage={percentage} size={25} />
        </div>

        <div>
          <h3>{battery.name}</h3>
          <p>
            {battery.manufacturer || battery.model || 'Battery device'}
          </p>
        </div>

        <span className={`pb-battery-status ${battery.status || 'unknown'}`}>
          {formatLabel(battery.status)}
        </span>
      </div>

      <div className="pb-charge-section">
        <div className="pb-charge-value">
          {percentage !== null ? `${percentage}%` : 'N/A'}
        </div>

        <div className="pb-charge-track">
          <div
            className={`pb-charge-fill ${
              percentage !== null && percentage <= 20
                ? 'low'
                : ''
            }`}
            style={{
              width: `${Math.max(0, Math.min(100, percentage ?? 0))}%`,
            }}
          />
        </div>

        <div className="pb-charge-labels">
          <span>Battery charge</span>
          <span>
            {percentage !== null ? `${percentage}% remaining` : 'Unavailable'}
          </span>
        </div>
      </div>

      <div className="pb-battery-specs">
        <div>
          <span>Current Capacity</span>
          <strong>{formatEnergy(battery.energy_now_uwh)}</strong>
        </div>

        <div>
          <span>Full Capacity</span>
          <strong>{formatEnergy(battery.energy_full_uwh)}</strong>
        </div>

        <div>
          <span>Design Capacity</span>
          <strong>{formatEnergy(battery.energy_design_uwh)}</strong>
        </div>

        <div>
          <span>Voltage</span>
          <strong>{formatVoltage(battery.voltage_now_uv)}</strong>
        </div>
      </div>
    </div>
  )
}

function PowerProfileCard({
  profile,
  current,
  disabled,
  onSelect,
}: {
  profile: string
  current: string | null
  disabled: boolean
  onSelect: (profile: string) => void
}) {
  const active = current === profile

  const profileInfo: Record<string, {
    description: string
    icon: typeof Zap
  }> = {
    'power-saver': {
      description: 'Prioritize battery life and reduce power consumption.',
      icon: Leaf,
    },
    balanced: {
      description: 'Balance system performance and energy efficiency.',
      icon: Gauge,
    },
    performance: {
      description: 'Prioritize system performance where supported.',
      icon: Zap,
    },
  }

  const info = profileInfo[profile] || {
    description: 'System power profile.',
    icon: Power,
  }

  const Icon = info.icon

  return (
    <button
      type="button"
      className={`pb-profile-card ${active ? 'active' : ''}`}
      onClick={() => onSelect(profile)}
      disabled={disabled || active}
    >
      <div className="pb-profile-icon">
        <Icon size={21} />
      </div>

      <div className="pb-profile-info">
        <strong>{formatLabel(profile)}</strong>
        <p>{info.description}</p>
      </div>

      {active && (
        <span className="pb-profile-active">
          <CheckCircle2 size={16} />
          Active
        </span>
      )}
    </button>
  )
}

function PowerBattery({ refreshKey = 0 }: PowerBatteryProps) {
  const [data, setData] = useState<PowerBatterySnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [changingProfile, setChangingProfile] = useState(false)
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)

  const loadData = useCallback(async () => {
    try {
      setError(null)

      const snapshot = await fetchPowerBattery()

      setData(snapshot)
      setLastUpdated(new Date())
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load power information.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  usePanelRefresh(loadData, refreshKey)

  const handleProfileChange = async (profile: string) => {
    try {
      setChangingProfile(true)
      setProfileError(null)

      await updatePowerProfile(profile)
      await loadData()
    } catch (err) {
      setProfileError(
        err instanceof Error
          ? err.message
          : 'Unable to change power profile.',
      )
    } finally {
      setChangingProfile(false)
    }
  }

  if (loading && !data) {
    return (
      <div className="pb-loading">
        <RefreshCw size={25} className="pb-spin" />
        <p>Loading power and battery information...</p>
      </div>
    )
  }

  if (error && !data) {
    return (
      <div className="pb-error">
        <AlertTriangle size={25} />
        <h3>Unable to load Power & Battery</h3>
        <p>{error}</p>

        <button type="button" onClick={loadData}>
          <RefreshCw size={15} />
          Retry
        </button>
      </div>
    )
  }

  if (!data) return null

  const battery = data.battery
  const primaryBattery = battery.batteries?.[0]

  const health = primaryBattery?.health_percentage ?? null
  const healthClass = getHealthClass(health)

  return (
    <div className="power-battery-page">

      {error && (
        <div className="pb-inline-error">
          <AlertTriangle size={16} />
          {error}
        </div>
      )}

      {/* Page status */}
      <div className="pb-page-status">
        <div className="pb-live-status">
          <span className="pb-live-dot" />
          Power information loaded
        </div>

        <span>
          Last updated: {lastUpdated?.toLocaleTimeString() || 'N/A'}
        </span>
      </div>

      {/* Power overview */}
      <section className="pb-section">
        <div className="pb-section-heading">
          <div>
            <h3>Power Overview</h3>
            <p>Current power source and battery status</p>
          </div>
        </div>

        <div className="pb-overview-grid">

          <div className="pb-overview-card">
            <div className="pb-overview-icon blue">
              <Plug size={22} />
            </div>

            <div>
              <span>Power Source</span>
              <strong>{data.power_source.status}</strong>
              <small>
                {data.power_source.connected === null
                  ? 'Connection status unavailable'
                  : data.power_source.connected
                    ? 'External power connected'
                    : 'External power disconnected'}
              </small>
            </div>
          </div>

          <div className="pb-overview-card">
            <div className="pb-overview-icon green">
              <BatteryLevel percentage={data.summary.percentage} size={22} />
            </div>

            <div>
              <span>Battery Level</span>
              <strong>
                {data.summary.percentage !== null
                  ? `${data.summary.percentage}%`
                  : 'Unavailable'}
              </strong>
              <small>{data.summary.status}</small>
            </div>
          </div>

          <div className="pb-overview-card">
            <div className="pb-overview-icon purple">
              <Power size={22} />
            </div>

            <div>
              <span>Power Mode</span>
              <strong>{data.summary.mode}</strong>
              <small>Current operating source</small>
            </div>
          </div>

          <div className="pb-overview-card">
            <div className="pb-overview-icon orange">
              <Activity size={22} />
            </div>

            <div>
              <span>Charging Status</span>
              <strong>
                {primaryBattery
                  ? formatLabel(primaryBattery.status)
                  : 'No Battery'}
              </strong>
              <small>Battery charging state</small>
            </div>
          </div>

        </div>
      </section>

      {/* Battery information */}
      <section className="pb-section">
        <div className="pb-section-heading">
          <div>
            <h3>Battery Information</h3>
            <p>Charge level and battery specifications</p>
          </div>

          <span className="pb-count">
            {battery.available
              ? `${battery.batteries?.length || 0} Batteries`
              : 'No Battery'}
          </span>
        </div>

        {battery.available && battery.batteries?.length ? (
          <div className="pb-battery-list">
            {battery.batteries.map((item) => (
              <BatteryCard key={item.name} battery={item} />
            ))}
          </div>
        ) : (
          <div className="pb-empty-state">
            <Battery size={27} />
            <strong>No battery detected</strong>
            <p>
              {battery.message ||
                'This system does not expose battery information.'}
            </p>
          </div>
        )}
      </section>

      {/* Battery health */}
      <section className="pb-section">
        <div className="pb-section-heading">
          <div>
            <h3>Battery Health</h3>
            <p>Battery capacity and condition information</p>
          </div>
        </div>

        {primaryBattery ? (
          <div className="pb-health-card">
            <div className="pb-health-main">
              <div className="pb-health-icon">
                <ShieldCheck size={25} />
              </div>

              <div>
                <span>Estimated Battery Health</span>
                <strong className={healthClass}>
                  {health !== null ? `${health}%` : 'Unavailable'}
                </strong>
                <small>
                  {health === null
                    ? 'Design capacity information unavailable'
                    : 'Based on full charge capacity compared with design capacity'}
                </small>
              </div>
            </div>

            <div className="pb-health-track">
              <div
                className={`pb-health-fill ${healthClass}`}
                style={{
                  width: `${Math.max(0, Math.min(100, health ?? 0))}%`,
                }}
              />
            </div>

            <div className="pb-health-details">
              <div>
                <span>Design Capacity</span>
                <strong>
                  {formatEnergy(primaryBattery.energy_design_uwh)}
                </strong>
              </div>

              <div>
                <span>Current Full Capacity</span>
                <strong>
                  {formatEnergy(primaryBattery.energy_full_uwh)}
                </strong>
              </div>

              <div>
                <span>Cycle Count</span>
                <strong>
                  {primaryBattery.cycle_count ?? 'Unavailable'}
                </strong>
              </div>

              <div>
                <span>Battery Technology</span>
                <strong>
                  {formatLabel(primaryBattery.technology)}
                </strong>
              </div>
            </div>
          </div>
        ) : (
          <div className="pb-empty-state compact">
            <ShieldCheck size={24} />
            <strong>Battery health unavailable</strong>
            <p>A battery was not detected on this system.</p>
          </div>
        )}
      </section>

      {/* Power consumption */}
      <section className="pb-section">
        <div className="pb-section-heading">
          <div>
            <h3>Power Consumption</h3>
            <p>Available battery electrical readings</p>
          </div>
        </div>

        {primaryBattery ? (
          <div className="pb-consumption-grid">

            <div className="pb-consumption-card">
              <div className="pb-consumption-icon blue">
                <Zap size={20} />
              </div>
              <span>Power Rate</span>
              <strong>{formatPower(primaryBattery.power_now_uw)}</strong>
            </div>

            <div className="pb-consumption-card">
              <div className="pb-consumption-icon purple">
                <Activity size={20} />
              </div>
              <span>Current</span>
              <strong>
                {primaryBattery.current_now_ua !== null
                  ? `${(primaryBattery.current_now_ua / 1_000_000).toFixed(2)} A`
                  : 'Unavailable'}
              </strong>
            </div>

            <div className="pb-consumption-card">
              <div className="pb-consumption-icon green">
                <BatteryCharging size={20} />
              </div>
              <span>Voltage</span>
              <strong>{formatVoltage(primaryBattery.voltage_now_uv)}</strong>
            </div>

            <div className="pb-consumption-card">
              <div className="pb-consumption-icon orange">
                <Clock size={20} />
              </div>
              <span>Estimated Time</span>
              <strong>
                {primaryBattery.status === 'charging'
                  ? formatDuration(primaryBattery.time_to_full_seconds)
                  : formatDuration(primaryBattery.time_to_empty_seconds)}
              </strong>
              <small>
                {primaryBattery.status === 'charging'
                  ? 'Until fully charged'
                  : 'Remaining battery time'}
              </small>
            </div>

          </div>
        ) : (
          <div className="pb-empty-state compact">
            <Activity size={24} />
            <strong>Power readings unavailable</strong>
            <p>Battery electrical readings require battery hardware.</p>
          </div>
        )}
      </section>

      {/* Power profiles */}
      <section className="pb-section">
        <div className="pb-section-heading">
          <div>
            <h3>Power Profiles</h3>
            <p>Choose how your system balances performance and efficiency</p>
          </div>

          <span className="pb-count">
            {data.power_profiles.available
              ? 'Supported'
              : 'Unavailable'}
          </span>
        </div>

        {profileError && (
          <div className="pb-inline-error">
            <AlertTriangle size={16} />
            {profileError}
          </div>
        )}

        {data.power_profiles.available ? (
          <div className="pb-profile-grid">
            {data.power_profiles.supported.map((profile) => (
              <PowerProfileCard
                key={profile}
                profile={profile}
                current={data.power_profiles.current}
                disabled={changingProfile}
                onSelect={handleProfileChange}
              />
            ))}
          </div>
        ) : (
          <div className="pb-empty-state compact">
            <Gauge size={24} />
            <strong>Power profiles unavailable</strong>
            <p>
              Install and enable power-profiles-daemon if your system supports it.
            </p>
          </div>
        )}

        {changingProfile && (
          <div className="pb-changing-status">
            <RefreshCw size={14} className="pb-spin" />
            Changing power profile...
          </div>
        )}
      </section>

      {/* Power source details */}
      <section className="pb-section">
        <div className="pb-section-heading">
          <div>
            <h3>Power Source Details</h3>
            <p>Detected external power connections</p>
          </div>

          <span className="pb-count">
            {data.power_source.sources.length} Sources
          </span>
        </div>

        {data.power_source.sources.length > 0 ? (
          <div className="pb-source-list">
            {data.power_source.sources.map((source) => (
              <div className="pb-source-item" key={source.name}>
                <div className="pb-source-icon">
                  <Plug size={20} />
                </div>

                <div className="pb-source-info">
                  <strong>{source.name}</strong>
                  <span>{formatLabel(source.type)}</span>
                </div>

                <span className={`pb-source-status ${
                  source.online ? 'online' : 'offline'
                }`}>
                  {source.online ? 'Connected' : 'Disconnected'}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="pb-empty-state compact">
            <Plug size={24} />
            <strong>No external power connection detected</strong>
            <p>External power information is unavailable.</p>
          </div>
        )}
      </section>

    </div>
  )
}

export default PowerBattery
