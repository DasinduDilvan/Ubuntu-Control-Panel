
import { useCallback, useEffect, useState } from "react";
import type { ElementType } from "react";
import {
  Activity,
  Cpu,
  MemoryStick,
  HardDrive,
  Network,
  ArrowDownToLine,
  ArrowUpFromLine,
  AlertCircle,
} from "lucide-react";

import {
  getMonitoringSnapshot,
  type MonitoringSnapshot,
} from "../services/monitoring";

import "./Monitoring.css";

interface MonitoringProps {
  refreshKey?: number;
}

interface MetricCardProps {
  title: string;
  value: string;
  subtitle: string;
  icon: ElementType;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";

  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.floor(Math.log(bytes) / Math.log(1024));

  return `${(bytes / Math.pow(1024, index)).toFixed(2)} ${units[index]}`;
}

function formatFrequency(mhz: number): string {
  if (!mhz) return "N/A";
  return `${(mhz / 1000).toFixed(2)} GHz`;
}

function formatTime(timestamp: string): string {
  return new Date(timestamp).toLocaleTimeString();
}

function MetricCard({ title, value, subtitle, icon: Icon }: MetricCardProps) {
  return (
    <div className="monitor-metric-card">
      <div className="monitor-metric-top">
        <span>{title}</span>
        <div className="monitor-metric-icon">
          <Icon size={19} />
        </div>
      </div>

      <div className="monitor-metric-value">{value}</div>
      <div className="monitor-metric-subtitle">{subtitle}</div>
    </div>
  );
}

function ProgressItem({
  label,
  used,
  total,
  percentage,
}: {
  label: string;
  used: number;
  total: number;
  percentage: number;
}) {
  return (
    <div className="monitor-progress-item">
      <div className="monitor-progress-heading">
        <span>{label}</span>
        <strong>{percentage.toFixed(1)}%</strong>
      </div>

      <div className="monitor-progress-track">
        <div
          className="monitor-progress-fill"
          style={{ width: `${Math.min(100, Math.max(0, percentage))}%` }}
        />
      </div>

      <div className="monitor-progress-details">
        <span>Used: {formatBytes(used)}</span>
        <span>Total: {formatBytes(total)}</span>
      </div>
    </div>
  );
}

export default function Monitoring({ refreshKey = 0 }: MonitoringProps) {
  const [data, setData] = useState<MonitoringSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchData = useCallback(async () => {
    try {
      const snapshot = await getMonitoringSnapshot();
      setData(snapshot);
      setError("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load monitoring data."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();

    const interval = window.setInterval(fetchData, 5000);

    return () => window.clearInterval(interval);
  }, [fetchData]);

  useEffect(() => {
    if (refreshKey > 0) {
      fetchData();
    }
  }, [refreshKey, fetchData]);

  if (loading && !data) {
    return (
      <div className="monitor-loading">
        <Activity size={22} />
        <span>Loading system monitoring data...</span>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="monitor-error">
        <AlertCircle size={20} />
        <div>
          <strong>Monitoring unavailable</strong>
          <p>{error}</p>
          <span>Check whether the FastAPI backend is running.</span>
        </div>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="monitoring-page">
      <div className="monitoring-heading">
        <div className="monitoring-title-row">
          <div>
            <h2>System Monitoring</h2>
            <p>Real-time resource usage and system performance</p>
          </div>

          <div className="monitor-live-indicator">
            <span className="monitor-live-dot" />
            Live Monitoring
          </div>
        </div>
      </div>

      {error && (
        <div className="monitor-inline-error">
          <AlertCircle size={15} />
          {error} — showing the last available snapshot.
        </div>
      )}

      <section className="monitor-section">
        <div className="monitor-section-heading">
          <h3>Resource Overview</h3>
          <span className="monitor-updated">
            Updated: {formatTime(data.timestamp)}
          </span>
        </div>

        <div className="monitor-metrics-grid">
          <MetricCard
            title="CPU Usage"
            value={`${data.cpu.usage_percent.toFixed(1)}%`}
            subtitle={`${data.cpu.logical_cores} logical cores`}
            icon={Cpu}
          />

          <MetricCard
            title="Memory Usage"
            value={`${data.memory.usage_percent.toFixed(1)}%`}
            subtitle={`${formatBytes(data.memory.used_bytes)} used`}
            icon={MemoryStick}
          />

          <MetricCard
            title="Disk Usage"
            value={`${data.disk.usage_percent.toFixed(1)}%`}
            subtitle={`${formatBytes(data.disk.free_bytes)} free`}
            icon={HardDrive}
          />

          <MetricCard
            title="Network Interfaces"
            value={`${data.network.filter((item) => item.is_up).length}`}
            subtitle={`${data.network.length} detected interfaces`}
            icon={Network}
          />
        </div>
      </section>

      <section className="monitor-section">
        <h3 className="monitor-section-heading">CPU Monitoring</h3>

        <div className="monitor-panel">
          <div className="monitor-panel-heading">
            <div className="monitor-panel-title">
              <Cpu size={18} />
              Processor Information
            </div>
            <strong className="monitor-panel-value">
              {data.cpu.usage_percent.toFixed(1)}%
            </strong>
          </div>

          <div className="monitor-cpu-info">
            <div>
              <span>Logical Cores</span>
              <strong>{data.cpu.logical_cores}</strong>
            </div>
            <div>
              <span>Physical Cores</span>
              <strong>{data.cpu.physical_cores}</strong>
            </div>
            <div>
              <span>Current Frequency</span>
              <strong>{formatFrequency(data.cpu.frequency_current_mhz)}</strong>
            </div>
            <div>
              <span>Maximum Frequency</span>
              <strong>{formatFrequency(data.cpu.frequency_max_mhz)}</strong>
            </div>
          </div>

          <div className="monitor-subsection">
            <h3>Per-Core Usage</h3>

            <div className="monitor-core-grid">
              {data.cpu.per_core_usage.map((usage, index) => (
                <div className="monitor-core-card" key={index}>
                  <div className="monitor-core-heading">
                    <span>Core {index + 1}</span>
                    <strong>{usage.toFixed(1)}%</strong>
                  </div>

                  <div className="monitor-core-track">
                    <div
                      className="monitor-core-fill"
                      style={{ width: `${usage}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <div className="monitor-two-column">
        <section className="monitor-section">
          <h3 className="monitor-section-heading">Memory Monitoring</h3>

          <div className="monitor-panel">
            <div className="monitor-panel-heading">
              <div className="monitor-panel-title">
                <MemoryStick size={18} />
                RAM Usage
              </div>
              <strong className="monitor-panel-value">
                {data.memory.usage_percent.toFixed(1)}%
              </strong>
            </div>

            <ProgressItem
              label="Physical Memory"
              used={data.memory.used_bytes}
              total={data.memory.total_bytes}
              percentage={data.memory.usage_percent}
            />

            <div className="monitor-detail-list">
              <div>
                <span>Available Memory</span>
                <strong>{formatBytes(data.memory.available_bytes)}</strong>
              </div>
              <div>
                <span>Used Memory</span>
                <strong>{formatBytes(data.memory.used_bytes)}</strong>
              </div>
              <div>
                <span>Total Memory</span>
                <strong>{formatBytes(data.memory.total_bytes)}</strong>
              </div>
            </div>

            <div className="monitor-subsection">
              <h3>Swap Memory</h3>

              <ProgressItem
                label="Swap Usage"
                used={data.memory.swap_used_bytes}
                total={data.memory.swap_total_bytes}
                percentage={data.memory.swap_percent}
              />
            </div>
          </div>
        </section>

        <section className="monitor-section">
          <h3 className="monitor-section-heading">Disk Monitoring</h3>

          <div className="monitor-panel">
            <div className="monitor-panel-heading">
              <div className="monitor-panel-title">
                <HardDrive size={18} />
                Root Filesystem (/)
              </div>
              <strong className="monitor-panel-value">
                {data.disk.usage_percent.toFixed(1)}%
              </strong>
            </div>

            <ProgressItem
              label="Disk Usage"
              used={data.disk.used_bytes}
              total={data.disk.total_bytes}
              percentage={data.disk.usage_percent}
            />

            <div className="monitor-detail-list">
              <div>
                <span>Used Space</span>
                <strong>{formatBytes(data.disk.used_bytes)}</strong>
              </div>
              <div>
                <span>Free Space</span>
                <strong>{formatBytes(data.disk.free_bytes)}</strong>
              </div>
              <div>
                <span>Total Space</span>
                <strong>{formatBytes(data.disk.total_bytes)}</strong>
              </div>
            </div>

            <div className="monitor-subsection">
              <h3>Disk I/O Counters</h3>

              <div className="monitor-io-grid">
                <div>
                  <ArrowDownToLine size={17} />
                  <span>Data Read</span>
                  <strong>{formatBytes(data.disk.read_bytes)}</strong>
                </div>

                <div>
                  <ArrowUpFromLine size={17} />
                  <span>Data Written</span>
                  <strong>{formatBytes(data.disk.write_bytes)}</strong>
                </div>

                <div>
                  <ArrowDownToLine size={17} />
                  <span>Read Operations</span>
                  <strong>{data.disk.read_count.toLocaleString()}</strong>
                </div>

                <div>
                  <ArrowUpFromLine size={17} />
                  <span>Write Operations</span>
                  <strong>{data.disk.write_count.toLocaleString()}</strong>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      <section className="monitor-section">
        <h3 className="monitor-section-heading">Network Monitoring</h3>

        <div className="monitor-network-grid">
          {data.network.map((item) => (
            <div className="monitor-network-card" key={item.name}>
              <div className="monitor-network-top">
                <div className="monitor-panel-title">
                  <Network size={18} />
                  {item.name}
                </div>

                <span
                  className={
                    item.is_up
                      ? "monitor-interface-up"
                      : "monitor-interface-down"
                  }
                >
                  {item.is_up ? "UP" : "DOWN"}
                </span>
              </div>

              <div className="monitor-network-stats">
                <div>
                  <span>Received</span>
                  <strong>{formatBytes(item.bytes_received)}</strong>
                </div>
                <div>
                  <span>Sent</span>
                  <strong>{formatBytes(item.bytes_sent)}</strong>
                </div>
                <div>
                  <span>Packets Received</span>
                  <strong>{item.packets_received.toLocaleString()}</strong>
                </div>
                <div>
                  <span>Packets Sent</span>
                  <strong>{item.packets_sent.toLocaleString()}</strong>
                </div>
                <div>
                  <span>Interface Speed</span>
                  <strong>{item.speed_mbps || "N/A"} {item.speed_mbps ? "Mbps" : ""}</strong>
                </div>
                <div>
                  <span>Errors (In / Out)</span>
                  <strong>{item.errors_in} / {item.errors_out}</strong>
                </div>
              </div>
            </div>
          ))}

          {data.network.length === 0 && (
            <div className="monitor-panel">
              No network interfaces detected.
            </div>
          )}
        </div>

        <p className="monitor-network-note">
          Network and disk I/O values are cumulative counters since system
          startup, not real-time transfer speeds.
        </p>
      </section>
    </div>
  );
}
