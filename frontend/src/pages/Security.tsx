import { changeService } from "../services/services";
import { runTool } from "../services/desktop";

import { useCallback, useEffect, useState } from "react";
import {
  Shield,
  ShieldCheck,
  ShieldAlert,
  RefreshCw,
  Server,
  Clock,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  HelpCircle,
  LoaderCircle,
  Activity,
  Power,
} from "lucide-react";

import {
  getSecuritySnapshot,
  getFirewallInfo,
} from "../services/security";

import type {
  SecuritySnapshot,
  SecurityCheck,
  ProtectionServiceInfo,
} from "../services/security";

import FirewallManager from "../components/FirewallManager";

import "./Security.css";


interface SecurityProps {
  refreshKey?: number;
}


function formatDate(value?: string | null): string {
  if (!value) return "Not available";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not available";
  }

  return date.toLocaleString();
}


function StatusIcon({ status }: { status: string }) {
  switch (status) {
    case "active":
      return <CheckCircle2 size={17} />;

    case "inactive":
      return <XCircle size={17} />;

    case "warning":
      return <AlertTriangle size={17} />;

    default:
      return <HelpCircle size={17} />;
  }
}


function SecurityCheckCard({
  check,
}: {
  check: SecurityCheck;
}) {
  return (
    <article className="security-check-card">
      <div className="security-check-top">
        <div className="security-check-icon">
          <Shield size={19} />
        </div>

        <span className={`security-status-badge ${check.status}`}>
          <StatusIcon status={check.status} />
          {check.status}
        </span>
      </div>

      <h3>{check.name}</h3>

      <p>{check.description}</p>

      {check.recommendation && (
        <div className="security-recommendation">
          <AlertTriangle size={14} />
          <span>{check.recommendation}</span>
        </div>
      )}
    </article>
  );
}


function ProtectionServiceCard({
  service, manage, busy,
}: {
  service: ProtectionServiceInfo;
  manage: (label: string, operation: () => Promise<unknown>) => Promise<void>;
  busy: boolean;
}) {
  const active = service.status === "active";

  return (
    <article className="security-service-card">
      <div className="security-service-icon">
        <Server size={19} />
      </div>

      <div className="security-service-content">
        <div className="security-service-heading">
          <h3>{service.name}</h3>

          <span
            className={`security-status-badge ${
              active ? "active" : service.installed ? "inactive" : "unknown"
            }`}
          >
            {service.installed ? service.status : "Not installed"}
          </span>
        </div>

        <p>{service.description}</p>
        <div className="manage-actions">
          {service.id === "fail2ban" && service.installed && [active ? "stop" : "start", service.enabled ? "disable" : "enable"].map(action =>
            <button key={action} disabled={busy} onClick={() => void manage(action + " Fail2ban", () => changeService("fail2ban.service", action))}>
              {action[0].toUpperCase() + action.slice(1)}{["enable","disable"].includes(action) ? " at boot" : ""}
            </button>)}
          {service.id === "ssh" && <button disabled={busy} onClick={() => void manage("Open Ubuntu sharing settings", () => runTool("tools/sharing"))}>Sharing settings ↗</button>}
          {service.id === "apparmor" && service.installed && <button disabled={busy} onClick={() => void manage("Reload AppArmor profiles", () => changeService("apparmor.service", "reload"))}>Reload profiles</button>}
        </div>

        {service.recommendation && (
          <span className="security-service-recommendation">
            {service.recommendation}
          </span>
        )}
      </div>
    </article>
  );
}


export default function Security({
  refreshKey = 0,
}: SecurityProps) {
  const [data, setData] = useState<SecuritySnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  const loadSecurityData = useCallback(async () => {
    setError("");

    try {
      const snapshot = await getSecuritySnapshot();

      setData(snapshot);
      setLastUpdated(snapshot.checked_at);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load security information.",
      );

      throw err;
    }
  }, []);

  const [feedback, setFeedback] = useState("");
  async function manage(label: string, action: () => Promise<unknown>) {
    if (!window.confirm(label + "?")) return;
    setScanning(true);
    setFeedback("");
    try {
      await action();
      await loadSecurityData();
      setFeedback(label + " — completed.");
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Operation failed.");
    } finally { setScanning(false); }
  }

  const refreshFirewallData = useCallback(async () => {
    const firewall = await getFirewallInfo();
    if (firewall.status === "unknown") throw new Error(firewall.message || "Cannot unlock firewall.");
    await loadSecurityData();
  }, [loadSecurityData]);

  const runSecurityCheck = async () => {
    setScanning(true);

    try {
      await loadSecurityData();
    } catch {
      // Error is displayed by the page.
    } finally {
      setScanning(false);
      setLoading(false);
    }
  };

  useEffect(() => {
    let mounted = true;

    const initialLoad = async () => {
      setLoading(true);
      setError("");

      try {
        const snapshot = await getSecuritySnapshot();

        if (mounted) {
          setData(snapshot);
          setLastUpdated(snapshot.checked_at);
        }
      } catch (err) {
        if (mounted) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load security information.",
          );
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    void initialLoad();

    return () => {
      mounted = false;
    };
  }, [refreshKey]);

  const score = data?.security_score ?? 0;

  const securityLevel = data?.security_level ?? "unknown";

  const scoreClass =
    securityLevel === "good"
      ? "good"
      : securityLevel === "moderate"
        ? "moderate"
        : "low";

  if (loading && !data) {
    return (
      <div className="security-loading">
        <LoaderCircle className="security-spin" size={30} />
        <p>Loading security information...</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="security-page">
        <div className="security-error-state">
          <ShieldAlert size={35} />

          <h2>Security information unavailable</h2>

          <p>{error || "Unable to connect to the Security API."}</p>

          <button
            type="button"
            onClick={() => void runSecurityCheck()}
            disabled={scanning}
          >
            {scanning ? "Checking..." : "Try Again"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="security-page">

      {/* Page Header */}

      <div className="security-page-header">
        <div>
          <div className="security-title">
            <ShieldCheck size={25} />
            <h1>Security</h1>
          </div>

          <p>
            Monitor system protection, firewall rules and security settings.
          </p>
        </div>

        <button
          type="button"
          className="security-check-button"
          onClick={() => void runSecurityCheck()}
          disabled={scanning}
        >
          {scanning ? (
            <LoaderCircle className="security-spin" size={17} />
          ) : (
            <RefreshCw size={17} />
          )}

          {scanning ? "Checking..." : "Run Security Check"}
        </button>
      </div>

      {error && (
        <div className="security-error-message">
          <AlertTriangle size={17} />
          {error}
        </div>
      )}

      {/* Security Overview */}

      <section className="security-overview-grid">

        <div className={`security-score-card ${scoreClass}`}>
          <div className="security-score-header">
            <div>
              <span>Security Score</span>
              <h2>{score}%</h2>
              <p>
                {securityLevel === "good"
                  ? "Good security status"
                  : securityLevel === "moderate"
                    ? "Moderate security status"
                    : "Security needs attention"}
              </p>
            </div>

            <div className="security-score-icon">
              <ShieldCheck size={30} />
            </div>
          </div>

          <div className="security-score-progress">
            <div
              className="security-score-progress-fill"
              style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
            />
          </div>
        </div>

        <div className="security-stat-card">
          <div className="security-stat-icon blue">
            <Activity size={21} />
          </div>

          <div>
            <span>Total Checks</span>
            <strong>{data.checks.length}</strong>
            <small>Security checks performed</small>
          </div>
        </div>

        <div className="security-stat-card">
          <div className="security-stat-icon green">
            <CheckCircle2 size={21} />
          </div>

          <div>
            <span>Active Checks</span>
            <strong>
              {data.checks.filter((item) => item.status === "active").length}
            </strong>
            <small>Currently passing</small>
          </div>
        </div>

        <div className="security-stat-card">
          <div className="security-stat-icon orange">
            <AlertTriangle size={21} />
          </div>

          <div>
            <span>Warnings</span>
            <strong>
              {data.checks.filter((item) =>
                ["inactive", "warning", "unknown"].includes(item.status),
              ).length}
            </strong>
            <small>Require attention or review</small>
          </div>
        </div>
      </section>

      {/* Security Checks */}

      <section className="security-section">
        <div className="security-section-heading">
          <div>
            <h2>Security Checks</h2>
            <p>Current security configuration and recommendations.</p>
          </div>
        </div>

        <div className="security-checks-grid">
          {data.checks.map((check) => (
            <SecurityCheckCard
              key={check.id}
              check={check}
            />
          ))}
        </div>
      </section>

      {/* Firewall Manager */}

      <section className="security-section">
        <FirewallManager
          firewall={data.firewall}
          onRefresh={refreshFirewallData}
        />
      </section>

      {/* Protection Services */}

      <section className="security-section">
        <div className="security-section-heading">
          <div>
            <h2>Protection Services</h2>
            <p>System-level security services and their current states.</p>
          </div>
        </div>

        <div className="security-services-grid">
          {data.protection_services.map((service) => (
            <ProtectionServiceCard
              key={service.id}
              service={service} manage={manage} busy={scanning}
            />
          ))}
        </div>
      </section>

      {feedback && <p role="status">{feedback}</p>}
      {/* Automatic Updates */}

      <section className="security-section">
        <div className="security-section-heading">
          <div>
            <h2>Automatic Security Updates</h2>
            <p>Unattended security update configuration.</p>
          </div>
        </div>

        <div className="security-updates-card">
          <div className="security-updates-icon">
            <Power size={22} />
          </div>

          <div className="security-updates-content">
            <h3>
              {data.automatic_updates.installed
                ? "Unattended Upgrades"
                : "Unattended Upgrades Not Installed"}
            </h3>

            <p>{data.automatic_updates.description}</p>

            <div className="manage-actions">
              {!data.automatic_updates.installed ?
                <button disabled={scanning} onClick={() => void manage("Install unattended upgrades", () => runTool("security/automatic/install"))}>Install unattended upgrades</button> :
                <button disabled={scanning} onClick={() => {
                  const action = data.automatic_updates.timer_active ? "disable" : "enable";
                  void manage(action + " the daily APT upgrade timer", () => runTool("security/automatic/" + action));
                }}>{data.automatic_updates.timer_active ? "Disable" : "Enable"} daily upgrade timer</button>}
            </div>
            {data.automatic_updates.recommendation && (
              <span>
                {data.automatic_updates.recommendation}
              </span>
            )}
          </div>

          <div
            className={`security-status-badge ${
              data.automatic_updates.installed &&
              data.automatic_updates.active
                ? "active"
                : "warning"
            }`}
          >
            {data.automatic_updates.installed &&
            data.automatic_updates.active
              ? "Enabled"
              : "Needs Review"}
          </div>
        </div>
      </section>

      {/* Last Checked */}

      <div className="security-last-checked">
        <Clock size={15} />

        <span>
          Last security check: {formatDate(lastUpdated)}
        </span>
      </div>
    </div>
  );
}
