import { createStartupApplication, updateStartupApplication, removeStartupApplication } from '../services/applications'
import { changeService } from '../services/services'
import { usePanelRefresh } from '../usePanelRefresh'

import { useCallback, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  AppWindow,
  Clock3,
  Cpu,
  HardDrive,
  History,
  Info,
  LoaderCircle,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  Terminal,
} from "lucide-react";

import {
  getStartupBootSnapshot,
  getStartupApplications,
  getServiceStartup,
  getSlowBootServices,
  getFailedBootServices,
  getBootHistory,
  getShutdownHistory,
  getKernelInfo,
  getBootLogs,
} from "../services/startupBoot";

import type {
  StartupBootSnapshot,
  StartupApplication,
  ServiceStartupEntry,
  BootServiceTiming,
  FailedBootService,
  BootHistoryEntry,
  ShutdownHistoryEntry,
  KernelInfo,
  BootLogsResponse,
} from "../services/startupBoot";

import "./StartupBoot.css";

type TabId =
  | "overview"
  | "applications"
  | "services"
  | "analysis"
  | "history"
  | "kernel"
  | "logs";

interface StartupBootProps {
  refreshKey?: number;
}

const tabs: { id: TabId; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "applications", label: "Startup Applications" },
  { id: "services", label: "Service Startup" },
  { id: "analysis", label: "Boot Analysis" },
  { id: "history", label: "Boot History" },
  { id: "kernel", label: "Kernel & GRUB" },
  { id: "logs", label: "Boot Logs" },
];

const formatDate = (value: string | null | undefined) => {
  if (!value) return "Unavailable";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleString();
};


const StartupBoot = ({ refreshKey = 0 }: StartupBootProps) => {
  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [snapshot, setSnapshot] = useState<StartupBootSnapshot | null>(null);

  const [applications, setApplications] = useState<StartupApplication[]>([]);
  const [services, setServices] = useState<ServiceStartupEntry[]>([]);
  const [slowServices, setSlowServices] = useState<BootServiceTiming[]>([]);
  const [failedServices, setFailedServices] = useState<FailedBootService[]>([]);
  const [bootHistory, setBootHistory] = useState<BootHistoryEntry[]>([]);
  const [shutdownHistory, setShutdownHistory] = useState<ShutdownHistoryEntry[]>([]);
  const [kernelInfo, setKernelInfo] = useState<KernelInfo | null>(null);
  const [bootLogs, setBootLogs] = useState<BootLogsResponse | null>(null);

  const [logBoot, setLogBoot] = useState<"current" | "previous">("current");
  const [search, setSearch] = useState("");
  const [serviceFilter, setServiceFilter] = useState("all");
  const [applicationFilter, setApplicationFilter] = useState("all");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sectionLoading, setSectionLoading] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const result = await getStartupBootSnapshot();
      setSnapshot(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load Startup & Boot information.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const loadApplications = useCallback(async () => {
    const result = await getStartupApplications();
    setApplications(result.applications);
  }, []);

  const loadServices = useCallback(async () => {
    const result = await getServiceStartup();
    setServices(result.services);
  }, []);

  const loadAnalysis = useCallback(async () => {
    const [slow, failed] = await Promise.all([
      getSlowBootServices(30),
      getFailedBootServices(),
    ]);

    setSlowServices(slow.services);
    setFailedServices(failed.services);
  }, []);

  const loadHistory = useCallback(async () => {
    const [boots, shutdowns] = await Promise.all([
      getBootHistory(30),
      getShutdownHistory(30),
    ]);

    setBootHistory(boots.boots);
    setShutdownHistory(shutdowns.events);
  }, []);

  const loadKernel = useCallback(async () => {
    const result = await getKernelInfo();
    setKernelInfo(result);
  }, []);

  const loadLogs = useCallback(async (boot: "current" | "previous") => {
    const result = await getBootLogs(boot, 150);
    setBootLogs(result);
  }, []);

  const loadActiveSection = useCallback(async () => {
    setSectionLoading(true);
    setError("");

    try {
      switch (activeTab) {
        case "applications":
          await loadApplications();
          break;
        case "services":
          await loadServices();
          break;
        case "analysis":
          await loadAnalysis();
          break;
        case "history":
          await loadHistory();
          break;
        case "kernel":
          await loadKernel();
          break;
        case "logs":
          await loadLogs(logBoot);
          break;
        default:
          break;
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load this Startup & Boot section.",
      );
    } finally {
      setSectionLoading(false);
    }
  }, [
    activeTab,
    logBoot,
    loadApplications,
    loadServices,
    loadAnalysis,
    loadHistory,
    loadKernel,
    loadLogs,
  ]);

  usePanelRefresh(loadDashboard, refreshKey)
  usePanelRefresh(activeTab === "overview" ? null : loadActiveSection, refreshKey)

  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  async function manage(label: string, action: () => Promise<unknown>) {
    if (!window.confirm(label + "?")) return;
    setPending(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(label + " — completed.");
      await loadDashboard();
      await loadActiveSection();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setPending(false);
    }
  }

  const filteredApplications = useMemo(() => {
    return applications.filter((application) => {
      const matchesSearch =
        application.name.toLowerCase().includes(search.toLowerCase()) ||
        (application.command ?? "").toLowerCase().includes(search.toLowerCase());

      const matchesFilter =
        applicationFilter === "all" ||
        (applicationFilter === "enabled" && application.enabled) ||
        (applicationFilter === "disabled" && !application.enabled) ||
        (applicationFilter === "user" && application.source === "user") ||
        (applicationFilter === "system" && application.source === "system");

      return matchesSearch && matchesFilter;
    });
  }, [applications, search, applicationFilter]);

  const filteredServices = useMemo(() => {
    return services.filter((service) => {
      const matchesSearch =
        service.name.toLowerCase().includes(search.toLowerCase()) ||
        (service.description ?? "").toLowerCase().includes(search.toLowerCase());

      const matchesFilter =
        serviceFilter === "all" ||
        service.state === serviceFilter;

      return matchesSearch && matchesFilter;
    });
  }, [services, search, serviceFilter]);

  const renderOverview = () => {
    if (!snapshot) {
      return <div className="sb-empty">Boot overview is unavailable.</div>;
    }

    const overview = snapshot.overview;

    return (
      <>
        <div className="sb-stat-grid">
          <div className="sb-stat-card">
            <div className="sb-stat-icon blue"><Clock3 /></div>
            <div>
              <span>System Uptime</span>
              <strong>{overview.uptime_human}</strong>
            </div>
          </div>

          <div className="sb-stat-card">
            <div className="sb-stat-icon green"><AppWindow /></div>
            <div>
              <span>Startup Applications</span>
              <strong>{snapshot.startup_applications}</strong>
            </div>
          </div>

          <div className="sb-stat-card">
            <div className="sb-stat-icon purple"><Server /></div>
            <div>
              <span>Enabled Services</span>
              <strong>{snapshot.enabled_services}</strong>
            </div>
          </div>

          <div className="sb-stat-card">
            <div className="sb-stat-icon orange"><ShieldAlert /></div>
            <div>
              <span>Failed Services</span>
              <strong>{snapshot.failed_services}</strong>
            </div>
          </div>
        </div>

        <div className="sb-card">
          <div className="sb-card-heading">
            <div>
              <h3>Boot Information</h3>
              <p>Current system boot and operating system details.</p>
            </div>
            <Activity size={20} />
          </div>

          <div className="sb-info-grid">
            <div>
              <span>Hostname</span>
              <strong>{overview.hostname}</strong>
            </div>
            <div>
              <span>Kernel Version</span>
              <strong>{overview.kernel}</strong>
            </div>
            <div>
              <span>Architecture</span>
              <strong>{overview.architecture}</strong>
            </div>
            <div>
              <span>Last Boot</span>
              <strong>{formatDate(overview.boot_time)}</strong>
            </div>
            <div>
              <span>Boot Duration</span>
              <strong>{overview.total_boot_time ?? "Unavailable"}</strong>
            </div>
            <div>
              <span>Last Checked</span>
              <strong>{formatDate(overview.checked_at)}</strong>
            </div>
          </div>
        </div>

        <div className="sb-card">
          <div className="sb-card-heading">
            <div>
              <h3>Boot Performance</h3>
              <p>Timing information reported by systemd-analyze.</p>
            </div>
            <HardDrive size={20} />
          </div>

          <div className="sb-boot-timing-grid">
            {[
              ["Firmware", overview.firmware_time],
              ["Boot Loader", overview.loader_time],
              ["Kernel", overview.kernel_time],
              ["Userspace", overview.userspace_time],
            ].map(([label, value]) => (
              <div key={label}>
                <span>{label}</span>
                <strong>{value ?? "Unavailable"}</strong>
              </div>
            ))}
          </div>

          {overview.boot_analysis && (
            <pre className="sb-command-output">{overview.boot_analysis}</pre>
          )}
        </div>

        <div className="sb-card">
          <div className="sb-card-heading">
            <div>
              <h3>Slow Starting Services</h3>
              <p>Services taking the longest time during boot.</p>
            </div>
            <Clock3 size={20} />
          </div>

          {snapshot.slow_services.length === 0 ? (
            <div className="sb-empty">No boot timing information available.</div>
          ) : (
            <div className="sb-list">
              {snapshot.slow_services.map((service) => (
                <div className="sb-list-row" key={service.service}>
                  <strong>{service.service}</strong>
                  <span>{service.duration}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </>
    );
  };

  const renderApplications = () => (
    <div className="sb-card">
      <div className="sb-card-heading">
        <div>
          <h3>Startup Applications</h3>
          <p>Applications configured to launch during desktop login.</p>
        </div>
        <AppWindow size={20} />
      </div>

      <details className="sb-create">
        <summary>Add startup application</summary>
        <form className="manage-actions" onSubmit={event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const name = String(form.get("name")).trim();
          const command = String(form.get("command")).trim();
          void manage(`Run ${command} at login`, () => createStartupApplication({name, command, enabled: true}));
        }}>
          <input name="name" aria-label="Name" placeholder="Application name" required maxLength={100} />
          <input name="command" aria-label="Command" placeholder="Command or executable path" required maxLength={500} />
          <button disabled={pending}>Add application</button>
        </form>
      </details>
      <div className="sb-filter-bar">
        <div className="sb-search">
          <Search size={17} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search applications..."
          />
        </div>

        <select
          value={applicationFilter}
          onChange={(event) => setApplicationFilter(event.target.value)}
        >
          <option value="all">All applications</option>
          <option value="enabled">Enabled</option>
          <option value="disabled">Disabled</option>
          <option value="user">User entries</option>
          <option value="system">System entries</option>
        </select>
      </div>

      <div className="sb-table-wrapper">
        <table className="sb-table">
          <thead>
            <tr>
              <th>Application</th>
              <th>Command</th>
              <th>Source</th>
              <th>Status</th><th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredApplications.map((application) => (
              <tr key={`${application.source}-${application.id}`}>
                <td>
                  <strong>{application.name}</strong>
                  {application.comment && (
                    <small>{application.comment}</small>
                  )}
                </td>
                <td className="sb-command-cell">
                  {application.command || "Not specified"}
                </td>
                <td>
                  <span className="sb-source">
                    {application.source}
                  </span>
                </td>
                <td>
                  <span className={`sb-status ${application.enabled ? "success" : "muted"}`}>
                    {application.enabled ? "Enabled" : "Disabled"}
                  </span>
                </td>
                <td><div className="manage-actions">
                  <button disabled={pending} onClick={() => void manage(
                    (application.enabled ? "Disable " : "Enable ") + application.name,
                    () => updateStartupApplication(application.id, !application.enabled))}>
                    {application.enabled ? "Disable" : "Enable"}
                  </button>
                  {application.user_managed && <button disabled={pending} onClick={() => void manage(
                    "Remove " + application.name + " and restore any system default",
                    () => removeStartupApplication(application.id))}>Remove</button>}
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {filteredApplications.length === 0 && (
        <div className="sb-empty">No matching startup applications found.</div>
      )}

      <p className="sb-note">
        Changes apply to your account at the next login. Removing a user override restores the system default.
      </p>
    </div>
  );

  const renderServices = () => (
    <div className="sb-card">
      <div className="sb-card-heading">
        <div>
          <h3>Service Startup Configuration</h3>
          <p>Systemd service enablement settings.</p>
        </div>
        <Server size={20} />
      </div>

      <div className="sb-filter-bar">
        <div className="sb-search">
          <Search size={17} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search services..."
          />
        </div>

        <select
          value={serviceFilter}
          onChange={(event) => setServiceFilter(event.target.value)}
        >
          <option value="all">All states</option>
          <option value="enabled">Enabled</option>
          <option value="disabled">Disabled</option>
          <option value="masked">Masked</option>
          <option value="static">Static</option>
        </select>
      </div>

      <div className="sb-table-wrapper">
        <table className="sb-table">
          <thead>
            <tr>
              <th>Service</th>
              <th>Startup State</th>
              <th>Preset</th><th>At boot</th>
            </tr>
          </thead>
          <tbody>
            {filteredServices.map((service) => (
              <tr key={service.name}>
                <td>
                  <strong>{service.name}</strong>
                </td>
                <td>
                  <span
                    className={`sb-status ${
                      service.state === "enabled"
                        ? "success"
                        : service.state === "masked"
                          ? "danger"
                          : "muted"
                    }`}
                  >
                    {service.state}
                  </span>
                </td>
                <td>{service.preset ?? "—"}</td>
                <td className="manage-actions">{["enabled","disabled"].includes(service.state) && service.manageable ?
                  <button disabled={pending} onClick={() => void manage(
                    (service.enabled ? "Disable " : "Enable ") + service.name + " at boot",
                    () => changeService(service.name, service.enabled ? "disable" : "enable"))}>
                    {service.enabled ? "Disable" : "Enable"}</button> : "Managed by systemd"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {filteredServices.length === 0 && (
        <div className="sb-empty">No matching services found.</div>
      )}

      <p className="sb-note">
        Enabled means systemd is configured to start the service automatically.
        Static services may still start as dependencies.
      </p>
    </div>
  );

  const renderAnalysis = () => (
    <>
      <div className="sb-card">
        <div className="sb-card-heading">
          <div>
            <h3>Slow Boot Services</h3>
            <p>Services ranked by their reported startup duration.</p>
          </div>
          <Clock3 size={20} />
        </div>

        {slowServices.length === 0 ? (
          <div className="sb-empty">No boot timing data available.</div>
        ) : (
          <div className="sb-table-wrapper">
            <table className="sb-table">
              <thead>
                <tr>
                  <th>Service</th>
                  <th>Duration</th>
                </tr>
              </thead>
              <tbody>
                {slowServices.map((service) => (
                  <tr key={service.service}>
                    <td><strong>{service.service}</strong></td>
                    <td>{service.duration}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="sb-card">
        <div className="sb-card-heading">
          <div>
            <h3>Failed Services</h3>
            <p>Services currently reported as failed by systemd.</p>
          </div>
          <AlertCircle size={20} />
        </div>

        {failedServices.length === 0 ? (
          <div className="sb-empty sb-empty-success">
            <Info size={18} />
            No failed services were reported.
          </div>
        ) : (
          <div className="sb-table-wrapper">
            <table className="sb-table">
              <thead>
                <tr>
                  <th>Service</th>
                  <th>Load</th>
                  <th>Active</th>
                  <th>Sub-state</th><th>Action</th>
                </tr>
              </thead>
              <tbody>
                {failedServices.map((service) => (
                  <tr key={service.name}>
                    <td>
                      <strong>{service.name}</strong>
                      {service.description && <small>{service.description}</small>}
                    </td>
                    <td>{service.load_state}</td>
                    <td><span className="sb-status danger">{service.active_state}</span></td>
                    <td>{service.sub_state}</td>
                    <td className="manage-actions"><button disabled={pending} onClick={() => void manage(
                      "Restart " + service.name, () => changeService(service.name, "restart"))}>Restart</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );

  const renderHistory = () => (
    <>
      <div className="sb-card">
        <div className="sb-card-heading">
          <div>
            <h3>Boot History</h3>
            <p>Boot sessions retained by the system journal.</p>
          </div>
          <History size={20} />
        </div>

        {bootHistory.length === 0 ? (
          <div className="sb-empty">No boot history available.</div>
        ) : (
          <div className="sb-table-wrapper">
            <table className="sb-table">
              <thead>
                <tr>
                  <th>Boot Offset</th>
                  <th>Boot ID</th>
                  <th>Period</th>
                </tr>
              </thead>
              <tbody>
                {bootHistory.map((boot) => (
                  <tr key={boot.boot_id}>
                    <td>{boot.boot_offset}</td>
                    <td className="sb-mono">{boot.boot_id}</td>
                    <td>{boot.period}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="sb-card">
        <div className="sb-card-heading">
          <div>
            <h3>Shutdown & Restart History</h3>
            <p>Recorded reboot and shutdown events.</p>
          </div>
          <RefreshCw size={20} />
        </div>

        {shutdownHistory.length === 0 ? (
          <div className="sb-empty">No shutdown history available.</div>
        ) : (
          <div className="sb-list">
            {shutdownHistory.map((event, index) => (
              <div className="sb-list-row" key={`${event.event}-${index}`}>
                <span className={`sb-status ${event.event === "reboot" ? "info" : "muted"}`}>
                  {event.event}
                </span>
                <span className="sb-history-details">{event.details}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );

  const renderKernel = () => (
    <div className="sb-card">
      <div className="sb-card-heading">
        <div>
          <h3>Kernel & GRUB Configuration</h3>
          <p>Current kernel and selected bootloader settings.</p>
        </div>
        <Cpu size={20} />
      </div>

      {!kernelInfo ? (
        <div className="sb-empty">Kernel information is unavailable.</div>
      ) : (
        <>
          <div className="sb-info-grid">
            <div>
              <span>Running Kernel</span>
              <strong>{kernelInfo.kernel}</strong>
            </div>
            <div>
              <span>Architecture</span>
              <strong>{kernelInfo.architecture}</strong>
            </div>
            <div className="sb-full-width">
              <span>GRUB Configuration File</span>
              <strong className="sb-mono">{kernelInfo.grub_config_path}</strong>
            </div>
          </div>

          <h4 className="sb-subheading">GRUB Settings</h4>

          {Object.keys(kernelInfo.grub_settings).length === 0 ? (
            <div className="sb-empty">No readable GRUB settings found.</div>
          ) : (
            <div className="sb-settings-list">
              {Object.entries(kernelInfo.grub_settings).map(([key, value]) => (
                <div key={key}>
                  <strong>{key}</strong>
                  <span>{value}</span>
                </div>
              ))}
            </div>
          )}

          <h4 className="sb-subheading">Current Kernel Command Line</h4>
          <pre className="sb-command-output">
            {kernelInfo.command_line || "Unavailable"}
          </pre>

          <p className="sb-note">
            This page only displays GRUB settings. It does not modify bootloader
            configuration.
          </p>
        </>
      )}
    </div>
  );

  const renderLogs = () => (
    <div className="sb-card">
      <div className="sb-card-heading">
        <div>
          <h3>Boot Error Logs</h3>
          <p>Journal entries with error priority for a selected boot.</p>
        </div>
        <Terminal size={20} />
      </div>

      <div className="sb-filter-bar">
        <label className="sb-select-label">
          Boot session
          <select
            value={logBoot}
            onChange={(event) =>
              setLogBoot(event.target.value as "current" | "previous")
            }
          >
            <option value="current">Current boot</option>
            <option value="previous">Previous boot</option>
          </select>
        </label>
      </div>

      {bootLogs?.message && (
        <div className="sb-message">
          <Info size={17} />
          {bootLogs.message}
        </div>
      )}

      {bootLogs && bootLogs.logs.length > 0 ? (
        <div className="sb-log-list">
          {bootLogs.logs.map((log, index) => (
            <pre key={`${index}-${log.message}`} className="sb-log-entry">
              {log.message}
            </pre>
          ))}
        </div>
      ) : (
        <div className="sb-empty">
          No error log entries were returned for this boot.
        </div>
      )}
    </div>
  );

  const renderActiveSection = () => {
    switch (activeTab) {
      case "overview":
        return renderOverview();
      case "applications":
        return renderApplications();
      case "services":
        return renderServices();
      case "analysis":
        return renderAnalysis();
      case "history":
        return renderHistory();
      case "kernel":
        return renderKernel();
      case "logs":
        return renderLogs();
      default:
        return null;
    }
  };

  return (
    <div className="startup-boot-page">
      <div className="sb-page-header">
        <div>
          <h1>Startup & Boot</h1>
          <p>Monitor startup applications, boot performance and system services.</p>
        </div>
      </div>

      <div className="sb-tabs">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={activeTab === tab.id ? "active" : ""}
            onClick={() => {
              setNotice("");
              setActiveTab(tab.id);
              setSearch("");
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {notice && <p role="status">{notice}</p>}
      {error && (
        <div className="sb-error-message">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {loading && !snapshot ? (
        <div className="sb-loading">
          <LoaderCircle className="sb-spinner" size={25} />
          <span>Loading Startup & Boot information...</span>
        </div>
      ) : (
        <div className="sb-content">
          {sectionLoading ? (
            <div className="sb-loading">
              <LoaderCircle className="sb-spinner" size={24} />
              <span>Loading section...</span>
            </div>
          ) : (
            renderActiveSection()
          )}
        </div>
      )}
    </div>
  );
};

export default StartupBoot;
