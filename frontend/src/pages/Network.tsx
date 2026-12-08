
import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  AlertCircle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Cable,
  CheckCircle2,
  CircleHelp,
  Globe,
  Globe2,
  HardDrive,
  Laptop,
  Network as NetworkIcon,
  Radio,
  Router,
  Signal,
  SignalHigh,
  SignalLow,
  SignalMedium,
  Wifi,
  WifiOff,
} from 'lucide-react'

import {
  fetchNetwork,
  type NetworkSnapshot,
  type NetworkInterface,
  type WifiInfo,
} from '../services/network'

import './Network.css'

type NetworkProps = {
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

function formatTime(timestamp: string): string {
  const date = new Date(timestamp)

  if (Number.isNaN(date.getTime())) return 'Unknown'

  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function formatFrequency(frequency: number | null): string {
  if (frequency === null) return 'Unavailable'

  return frequency >= 1000
    ? `${(frequency / 1000).toFixed(2)} GHz`
    : `${frequency} MHz`
}

function getInterfaceLabel(type: string): string {
  const labels: Record<string, string> = {
    wifi: 'Wi-Fi',
    ethernet: 'Ethernet',
    loopback: 'Loopback',
    other: 'Other',
  }

  return labels[type] || type
}

function getInterfaceIcon(type: string) {
  switch (type) {
    case 'wifi':
      return <Wifi size={20} />
    case 'ethernet':
      return <Cable size={20} />
    case 'loopback':
      return <Globe size={20} />
    default:
      return <NetworkIcon size={20} />
  }
}

function getSignalIcon(signal: number | null) {
  if (signal === null) return <CircleHelp size={17} />
  if (signal >= -55) return <SignalHigh size={17} />
  if (signal >= -67) return <SignalMedium size={17} />
  return <SignalLow size={17} />
}

function getSignalLabel(signal: number | null): string {
  if (signal === null) return 'Unavailable'
  if (signal >= -55) return 'Excellent'
  if (signal >= -67) return 'Good'
  if (signal >= -75) return 'Fair'
  return 'Weak'
}

function getSignalPercentage(signal: number | null): number {
  if (signal === null) return 0

  return Math.min(
    100,
    Math.max(0, Math.round(((signal + 100) / 60) * 100)),
  )
}

function StatCard({
  title,
  value,
  description,
  icon,
}: {
  title: string
  value: string
  description: string
  icon: React.ReactNode
}) {
  return (
    <div className="network-stat-card">
      <div className="network-stat-top">
        <span className="network-stat-icon">{icon}</span>
        <span className="network-stat-title">{title}</span>
      </div>

      <div className="network-stat-value">{value}</div>
      <div className="network-stat-description">{description}</div>
    </div>
  )
}

function WifiCard({ wifi }: { wifi: WifiInfo }) {
  const percentage = getSignalPercentage(wifi.signal_dbm)

  return (
    <div className="network-wifi-card">
      <div className="network-wifi-header">
        <div className="network-wifi-identity">
          <div className="network-wifi-icon">
            <Wifi size={21} />
          </div>

          <div>
            <h3>Wi-Fi Connection</h3>
            <p>{wifi.ssid || 'SSID unavailable'}</p>
          </div>
        </div>

        <span
          className={`network-connection-badge ${
            wifi.connected ? 'network-connected' : 'network-disconnected'
          }`}
        >
          {wifi.connected ? 'Connected' : 'Disconnected'}
        </span>
      </div>

      {wifi.connected ? (
        <>
          <div className="network-signal-section">
            <div className="network-signal-heading">
              <div>
                {getSignalIcon(wifi.signal_dbm)}
                <span>Signal Strength</span>
              </div>

              <strong>{getSignalLabel(wifi.signal_dbm)}</strong>
            </div>

            <div className="network-signal-track">
              <div
                className="network-signal-fill"
                style={{ width: `${percentage}%` }}
              />
            </div>

            <div className="network-signal-value">
              {wifi.signal_dbm !== null
                ? `${wifi.signal_dbm} dBm`
                : 'Unavailable'}
            </div>
          </div>

          <div className="network-wifi-details">
            <div>
              <span>Frequency</span>
              <strong>{formatFrequency(wifi.frequency_mhz)}</strong>
            </div>

            <div>
              <span>TX Bitrate</span>
              <strong>
                {wifi.tx_bitrate_mbps !== null
                  ? `${wifi.tx_bitrate_mbps} Mbps`
                  : 'Unavailable'}
              </strong>
            </div>
          </div>
        </>
      ) : (
        <div className="network-wifi-empty">
          <WifiOff size={22} />
          <p>Wi-Fi is not currently connected.</p>
        </div>
      )}
    </div>
  )
}

function InterfaceCard({
  networkInterface,
}: {
  networkInterface: NetworkInterface
}) {
  const traffic = networkInterface.traffic

  return (
    <div className="network-interface-card">
      <div className="network-interface-header">
        <div className="network-interface-identity">
          <div className="network-interface-icon">
            {getInterfaceIcon(networkInterface.type)}
          </div>

          <div>
            <h3>{networkInterface.name}</h3>
            <p>{getInterfaceLabel(networkInterface.type)}</p>
          </div>
        </div>

        <span
          className={`network-interface-status ${
            networkInterface.is_up ? 'network-status-up' : 'network-status-down'
          }`}
        >
          {networkInterface.is_up ? 'Up' : 'Down'}
        </span>
      </div>

      <div className="network-interface-details">
        <div>
          <span>IPv4 Address</span>
          <strong>
            {networkInterface.ipv4_addresses.length > 0
              ? networkInterface.ipv4_addresses.join(', ')
              : 'Not assigned'}
          </strong>
        </div>

        <div>
          <span>IPv6 Address</span>
          <strong>
            {networkInterface.ipv6_addresses.length > 0
              ? networkInterface.ipv6_addresses.join(', ')
              : 'Not assigned'}
          </strong>
        </div>

        <div>
          <span>MAC Address</span>
          <strong>{networkInterface.mac_address || 'Unavailable'}</strong>
        </div>

        <div>
          <span>Speed</span>
          <strong>
            {networkInterface.speed_mbps !== null
              ? `${networkInterface.speed_mbps} Mbps`
              : 'Unavailable'}
          </strong>
        </div>

        <div>
          <span>MTU</span>
          <strong>{networkInterface.mtu ?? 'Unavailable'}</strong>
        </div>

        <div>
          <span>NetworkManager</span>
          <strong>{networkInterface.manager_state || 'Not managed'}</strong>
        </div>
      </div>

      {networkInterface.connection && (
        <div className="network-interface-connection">
          <Globe2 size={14} />
          <span>{networkInterface.connection}</span>
        </div>
      )}

      {traffic && (
        <div className="network-interface-traffic">
          <div>
            <ArrowDownToLine size={15} />
            <span>Received</span>
            <strong>{formatBytes(traffic.bytes_received)}</strong>
          </div>

          <div>
            <ArrowUpFromLine size={15} />
            <span>Sent</span>
            <strong>{formatBytes(traffic.bytes_sent)}</strong>
          </div>
        </div>
      )}
    </div>
  )
}

function Network({ refreshKey = 0 }: NetworkProps) {
  const [data, setData] = useState<NetworkSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    try {
      setError(null)

      const result = await fetchNetwork()
      setData(result)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load network information.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData, refreshKey])

  if (loading && !data) {
    return (
      <div className="network-state">
        <Activity size={25} className="network-spin" />
        <p>Loading network information...</p>
      </div>
    )
  }

  if (error && !data) {
    return (
      <div className="network-state network-error-state">
        <AlertCircle size={26} />
        <h3>Unable to load network information</h3>
        <p>{error}</p>
        <button onClick={loadData}>Try Again</button>
      </div>
    )
  }

  if (!data) return null

  const summary = data.summary

  const wifiInterfaces = data.interfaces.filter(
    (networkInterface) => networkInterface.type === 'wifi',
  )

  const wifiDetails = wifiInterfaces
    .map((networkInterface) => networkInterface.wifi)
    .filter((wifi): wifi is WifiInfo => wifi !== null)

  const connectedWifi = wifiDetails.find((wifi) => wifi.connected)

  const nonLoopbackInterfaces = data.interfaces.filter(
    (networkInterface) => networkInterface.type !== 'loopback',
  )

  const totalReceived = nonLoopbackInterfaces.reduce(
    (total, item) => total + (item.traffic?.bytes_received ?? 0),
    0,
  )

  const totalSent = nonLoopbackInterfaces.reduce(
    (total, item) => total + (item.traffic?.bytes_sent ?? 0),
    0,
  )

  return (
    <div className="network-page">

      {/* Network Overview */}
      <section className="network-stats-grid">
        <StatCard
          title="Connection Status"
          value={
            summary.connection_status === 'connected'
              ? 'Connected'
              : 'Disconnected'
          }
          description="Default gateway status"
          icon={
            summary.connection_status === 'connected'
              ? <CheckCircle2 size={20} />
              : <WifiOff size={20} />
          }
        />

        <StatCard
          title="Active Interface"
          value={summary.active_interface || 'None'}
          description="Primary detected interface"
          icon={<NetworkIcon size={20} />}
        />

        <StatCard
          title="IP Address"
          value={summary.ipv4_address || 'Unavailable'}
          description="Primary IPv4 address"
          icon={<Globe size={20} />}
        />

        <StatCard
          title="Wi-Fi Network"
          value={summary.wifi_ssid || 'Not connected'}
          description={
            summary.wifi_connected
              ? 'Wireless connection active'
              : 'No active Wi-Fi connection'
          }
          icon={<Wifi size={20} />}
        />
      </section>

      {/* Connection Details */}
      <section className="network-panel">
        <div className="network-section-heading">
          <div>
            <h2>Connection Overview</h2>
            <p>Current network connection details</p>
          </div>

          <span
            className={`network-connection-badge ${
              summary.connection_status === 'connected'
                ? 'network-connected'
                : 'network-disconnected'
            }`}
          >
            {summary.connection_status === 'connected'
              ? 'Online'
              : 'Offline'}
          </span>
        </div>

        <div className="network-overview-grid">
          <div>
            <span>Active Interface</span>
            <strong>{summary.active_interface || 'Unavailable'}</strong>
          </div>

          <div>
            <span>IPv4 Address</span>
            <strong>{summary.ipv4_address || 'Unavailable'}</strong>
          </div>

          <div>
            <span>Default Gateway</span>
            <strong>{summary.default_gateway || 'Unavailable'}</strong>
          </div>

          <div>
            <span>Gateway Interface</span>
            <strong>{data.gateway?.interface || 'Unavailable'}</strong>
          </div>
        </div>
      </section>

      {/* Wi-Fi Information */}
      <section className="network-section">
        <div className="network-section-heading">
          <div>
            <h2>Wi-Fi Information</h2>
            <p>Wireless interfaces and connection details</p>
          </div>

          <Wifi size={20} className="network-heading-icon" />
        </div>

        {wifiDetails.length > 0 ? (
          <div className="network-wifi-grid">
            {wifiDetails.map((wifi, index) => (
              <WifiCard key={`${wifi.ssid || 'wifi'}-${index}`} wifi={wifi} />
            ))}
          </div>
        ) : (
          <div className="network-empty">
            <WifiOff size={25} />
            <p>No Wi-Fi interfaces detected.</p>
          </div>
        )}
      </section>

      {/* Network Interfaces */}
      <section className="network-section">
        <div className="network-section-heading">
          <div>
            <h2>Network Interfaces</h2>
            <p>Hardware interfaces and their network configuration</p>
          </div>

          <span className="network-count-badge">
            {data.interfaces.length} Interfaces
          </span>
        </div>

        {data.interfaces.length > 0 ? (
          <div className="network-interfaces-grid">
            {data.interfaces.map((networkInterface) => (
              <InterfaceCard
                key={networkInterface.name}
                networkInterface={networkInterface}
              />
            ))}
          </div>
        ) : (
          <div className="network-empty">
            <NetworkIcon size={25} />
            <p>No network interfaces detected.</p>
          </div>
        )}
      </section>

      {/* Traffic Statistics */}
      <section className="network-panel">
        <div className="network-section-heading">
          <div>
            <h2>Network Traffic</h2>
            <p>Cumulative traffic statistics since boot</p>
          </div>

          <Activity size={20} className="network-heading-icon" />
        </div>

        <div className="network-traffic-grid">
          <div className="network-traffic-card">
            <div className="network-traffic-icon">
              <ArrowDownToLine size={19} />
            </div>

            <div>
              <span>Total Received</span>
              <strong>{formatBytes(totalReceived)}</strong>
            </div>
          </div>

          <div className="network-traffic-card">
            <div className="network-traffic-icon">
              <ArrowUpFromLine size={19} />
            </div>

            <div>
              <span>Total Sent</span>
              <strong>{formatBytes(totalSent)}</strong>
            </div>
          </div>
        </div>

        <div className="network-table-wrapper">
          <table className="network-table">
            <thead>
              <tr>
                <th>Interface</th>
                <th>Received</th>
                <th>Sent</th>
                <th>RX Packets</th>
                <th>TX Packets</th>
                <th>Errors</th>
                <th>Dropped</th>
              </tr>
            </thead>

            <tbody>
              {nonLoopbackInterfaces.map((item) => {
                const traffic = item.traffic

                return (
                  <tr key={item.name}>
                    <td className="network-table-device">{item.name}</td>
                    <td>{formatBytes(traffic?.bytes_received ?? 0)}</td>
                    <td>{formatBytes(traffic?.bytes_sent ?? 0)}</td>
                    <td>
                      {(traffic?.packets_received ?? 0).toLocaleString()}
                    </td>
                    <td>
                      {(traffic?.packets_sent ?? 0).toLocaleString()}
                    </td>
                    <td>
                      {(
                        (traffic?.errors_in ?? 0) +
                        (traffic?.errors_out ?? 0)
                      ).toLocaleString()}
                    </td>
                    <td>
                      {(
                        (traffic?.dropped_in ?? 0) +
                        (traffic?.dropped_out ?? 0)
                      ).toLocaleString()}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Active Connections */}
      <section className="network-panel">
        <div className="network-section-heading">
          <div>
            <h2>Active Connections</h2>
            <p>Connections managed by NetworkManager</p>
          </div>

          <span className="network-count-badge">
            {data.connections.length} Connections
          </span>
        </div>

        {data.connections.length > 0 ? (
          <div className="network-connections-list">
            {data.connections.map((connection, index) => (
              <div
                className="network-connection-item"
                key={`${connection.name}-${connection.device}-${index}`}
              >
                <div className="network-connection-item-icon">
                  {connection.type.toLowerCase().includes('wireless')
                    ? <Wifi size={19} />
                    : connection.type.toLowerCase().includes('ethernet')
                      ? <Cable size={19} />
                      : <Router size={19} />}
                </div>

                <div className="network-connection-item-info">
                  <strong>{connection.name}</strong>
                  <span>{connection.type}</span>
                </div>

                <div className="network-connection-device">
                  <span>Device</span>
                  <strong>{connection.device}</strong>
                </div>

                <CheckCircle2
                  size={17}
                  className="network-connection-check"
                />
              </div>
            ))}
          </div>
        ) : (
          <div className="network-empty">
            <Router size={25} />
            <p>No active NetworkManager connections found.</p>
          </div>
        )}
      </section>

      {/* Footer */}
      <div className="network-footer">
        <span>Last updated: {formatTime(data.timestamp)}</span>

        {error && (
          <span className="network-refresh-warning">
            <AlertCircle size={14} />
            Refresh failed: showing previous data
          </span>
        )}
      </div>

    </div>
  )
}

export default Network
