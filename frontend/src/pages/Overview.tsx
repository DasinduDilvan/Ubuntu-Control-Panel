
import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Cpu,
  Database,
  HardDrive,
  MemoryStick,
  Monitor,
  RefreshCw,
  Server,
  Clock3,
  CheckCircle2,
  AlertCircle,
  Gauge,
} from 'lucide-react';

import { getSystemOverview, type SystemOverview } from '../services/api';
import './Overview.css';

interface OverviewProps {
  refreshKey?: number;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return 'N/A';
  if (bytes === 0) return '0 B';

  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );

  const value = bytes / Math.pow(1024, index);

  return `${value.toFixed(index === 0 ? 0 : 2)} ${units[index]}`;
}

function formatUptime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return 'N/A';

  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  return `${days}d ${hours}h ${minutes}m`;
}

function getUsageColor(value: number): string {
  if (value >= 85) return 'danger';
  if (value >= 65) return 'warning';
  return 'success';
}

function MetricCard({
  title,
  value,
  subtitle,
  icon: Icon,
  percentage,
}: {
  title: string;
  value: string;
  subtitle: string;
  icon: typeof Cpu;
  percentage?: number;
}) {
  const usageColor =
    percentage !== undefined ? getUsageColor(percentage) : 'success';

  return (
    <div className="metric-card">
      <div className="metric-card-top">
        <div className="metric-icon">
          <Icon size={20} />
        </div>

        {percentage !== undefined && (
          <span className={`metric-status ${usageColor}`}>
            {percentage.toFixed(1)}%
          </span>
        )}
      </div>

      <div className="metric-card-content">
        <span className="metric-title">{title}</span>
        <h2>{value}</h2>
        <p>{subtitle}</p>
      </div>
    </div>
  );
}

function ResourceRow({
  title,
  used,
  total,
  percentage,
  icon: Icon,
}: {
  title: string;
  used: string;
  total: string;
  percentage: number;
  icon: typeof Cpu;
}) {
  const safePercentage = Math.max(0, Math.min(100, percentage));
  const usageColor = getUsageColor(safePercentage);

  return (
    <div className="resource-row">
      <div className="resource-heading">
        <div className="resource-label">
          <div className="resource-icon">
            <Icon size={17} />
          </div>
          <span>{title}</span>
        </div>

        <strong>{safePercentage.toFixed(1)}%</strong>
      </div>

      <div className="resource-progress">
        <div
          className={`resource-progress-fill ${usageColor}`}
          style={{ width: `${safePercentage}%` }}
        />
      </div>

      <div className="resource-details">
        <span>Used: {used}</span>
        <span>Total: {total}</span>
      </div>
    </div>
  );
}

export default function Overview({ refreshKey = 0 }: OverviewProps) {
  const [data, setData] = useState<SystemOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const fetchOverview = useCallback(async () => {
    try {
      setError(null);

      const result = await getSystemOverview();

      setData(result);
      setLastUpdated(new Date());
    } catch (err) {
      console.error('Failed to load system overview:', err);
      setError('Unable to retrieve system information. Check the backend connection.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchOverview();

    const interval = window.setInterval(() => {
      void fetchOverview();
    }, 5000);

    return () => window.clearInterval(interval);
  }, [fetchOverview, refreshKey]);

  if (loading && !data) {
    return (
      <div className="overview-loading">
        <RefreshCw size={28} className="loading-spinner" />
        <h3>Loading system overview</h3>
        <p>Collecting system information...</p>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="overview-error">
        <AlertCircle size={32} />
        <h3>Connection Error</h3>
        <p>{error}</p>
        <button className="retry-button" onClick={() => void fetchOverview()}>
          <RefreshCw size={16} />
          Try Again
        </button>
      </div>
    );
  }

  if (!data) return null;

  const cpuUsage = data.cpu.usage_percent ?? 0;
  const memoryUsage = data.memory.usage_percent ?? 0;
  const diskUsage = data.disk.usage_percent ?? 0;

  return (
    <div className="overview-page">
      {/* Welcome Banner */}
      <section className="overview-welcome">
        <div className="welcome-content">
          <div className="welcome-label">
            <Activity size={15} />
            UBUNTU SYSTEM DASHBOARD
          </div>

          <h1>Welcome back</h1>

          <p>
            Monitor your system performance and manage your Ubuntu environment
            from one place.
          </p>

          <div className="welcome-system">
            <span className="welcome-host">
              <Monitor size={15} />
              {data.system.hostname}
            </span>

            <span className="welcome-divider" />

            <span className="welcome-platform">
              {data.system.operating_system}
            </span>
          </div>
        </div>

        <div className="welcome-visual">
          <div className="welcome-visual-circle">
            <Server size={54} strokeWidth={1.2} />
          </div>
        </div>
      </section>

      {/* Section Heading */}
      <div className="overview-section-heading">
        <div>
          <h2>System Overview</h2>
          <p>Live performance and resource utilization</p>
        </div>

        <div className="overview-update">
          <span className="live-indicator" />
          <span>
            {lastUpdated
              ? `Updated ${lastUpdated.toLocaleTimeString()}`
              : 'Waiting for update'}
          </span>
        </div>
      </div>

      {error && (
        <div className="overview-inline-error">
          <AlertCircle size={16} />
          {error} Showing the last available data.
        </div>
      )}

      {/* Metric Cards */}
      <section className="metrics-grid">
        <MetricCard
          title="CPU Usage"
          value={`${cpuUsage.toFixed(1)}%`}
          subtitle={`${data.cpu.logical_cores} logical cores`}
          icon={Cpu}
          percentage={cpuUsage}
        />

        <MetricCard
          title="Memory Usage"
          value={formatBytes(data.memory.used_bytes)}
          subtitle={`Of ${formatBytes(data.memory.total_bytes)}`}
          icon={MemoryStick}
          percentage={memoryUsage}
        />

        <MetricCard
          title="Storage Usage"
          value={formatBytes(data.disk.used_bytes)}
          subtitle={`Of ${formatBytes(data.disk.total_bytes)}`}
          icon={HardDrive}
          percentage={diskUsage}
        />

        <MetricCard
          title="System Uptime"
          value={formatUptime(data.uptime_seconds)}
          subtitle="Since last boot"
          icon={Clock3}
        />
      </section>

      {/* Main Dashboard Grid */}
      <section className="overview-main-grid">
        {/* Resource Utilization */}
        <div className="overview-panel resource-panel">
          <div className="panel-heading">
            <div>
              <h3>Resource Utilization</h3>
              <p>Current system resource consumption</p>
            </div>

            <div className="panel-heading-icon">
              <Gauge size={19} />
            </div>
          </div>

          <div className="resource-list">
            <ResourceRow
              title="Processor"
              used={`${cpuUsage.toFixed(1)}%`}
              total={`${data.cpu.logical_cores} logical cores`}
              percentage={cpuUsage}
              icon={Cpu}
            />

            <ResourceRow
              title="Memory"
              used={formatBytes(data.memory.used_bytes)}
              total={formatBytes(data.memory.total_bytes)}
              percentage={memoryUsage}
              icon={MemoryStick}
            />

            <ResourceRow
              title="Storage"
              used={formatBytes(data.disk.used_bytes)}
              total={formatBytes(data.disk.total_bytes)}
              percentage={diskUsage}
              icon={HardDrive}
            />
          </div>
        </div>

        {/* System Information */}
        <div className="overview-panel system-info-panel">
          <div className="panel-heading">
            <div>
              <h3>System Information</h3>
              <p>Hardware and operating system details</p>
            </div>

            <div className="panel-heading-icon">
              <Monitor size={19} />
            </div>
          </div>

          <div className="system-info-list">
            <div className="system-info-row">
              <span>Device Name</span>
              <strong>{data.system.hostname || 'N/A'}</strong>
            </div>

            <div className="system-info-row">
              <span>Operating System</span>
              <strong>{data.system.operating_system || 'N/A'}</strong>
            </div>

            <div className="system-info-row">
              <span>Kernel Version</span>
              <strong>{data.system.kernel_version || 'N/A'}</strong>
            </div>

            <div className="system-info-row">
              <span>Architecture</span>
              <strong>{data.system.architecture || 'N/A'}</strong>
            </div>

            <div className="system-info-row">
              <span>Physical CPU Cores</span>
              <strong>{data.cpu.physical_cores ?? 'N/A'}</strong>
            </div>

            <div className="system-info-row">
              <span>Logical CPU Cores</span>
              <strong>{data.cpu.logical_cores}</strong>
            </div>
          </div>

          <div className="system-info-footer">
            <CheckCircle2 size={16} />
            <span>System information retrieved successfully</span>
          </div>
        </div>
      </section>

      {/* Additional Information */}
      <section className="overview-bottom-grid">
        <div className="overview-small-card">
          <div className="small-card-icon memory">
            <MemoryStick size={20} />
          </div>

          <div>
            <span>Available Memory</span>
            <h3>{formatBytes(data.memory.available_bytes)}</h3>
            <p>Currently available RAM</p>
          </div>
        </div>

        <div className="overview-small-card">
          <div className="small-card-icon storage">
            <Database size={20} />
          </div>

          <div>
            <span>Free Storage</span>
            <h3>{formatBytes(data.disk.free_bytes)}</h3>
            <p>Available disk space</p>
          </div>
        </div>

        <div className="overview-small-card">
          <div className="small-card-icon uptime">
            <Clock3 size={20} />
          </div>

          <div>
            <span>System Status</span>
            <h3>Running</h3>
            <p>Local Ubuntu environment</p>
          </div>
        </div>
      </section>
    </div>
  );
}
