import { usePanelRefresh } from '../usePanelRefresh'

import { useCallback, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  LoaderCircle,
  RefreshCw,
  Search,
  Server,
  X,
  XCircle,
} from "lucide-react";

import {
  getServices,
  changeService,
  getServiceDetails,
  getServiceLogs,
  type ServiceInfo,
  type ServiceDetail,
  type ServiceLogsResponse,
  type ServicesSnapshot,
} from "../services/services";

import "./Services.css";

type ServicesProps = {
  initialQuery?: string;
  refreshKey?: number;
};

type ServiceFilter = "all" | "running" | "stopped" | "failed";

function formatDate(value: string | null | undefined): string {
  if (!value) return "Not available";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleString();
}

function formatMemory(bytes: number | null): string {
  if (bytes === null || bytes === undefined) return "Not available";

  if (bytes === 0) return "0 MB";

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getStatusClass(status: string): string {
  switch (status.toLowerCase()) {
    case "active":
      return "services-status-running";
    case "failed":
      return "services-status-failed";
    case "inactive":
      return "services-status-stopped";
    default:
      return "services-status-other";
  }
}

function getStartupLabel(enabled: boolean | null): string {
  if (enabled === true) return "Enabled";
  if (enabled === false) return "Disabled";
  return "Static / Unknown";
}

function Services({ refreshKey = 0, initialQuery = "" }: ServicesProps) {
  const [services, setServices] = useState<ServiceInfo[]>([]);
  const [snapshot, setSnapshot] = useState<ServicesSnapshot | null>(null);

  const [search, setSearch] = useState(initialQuery);
  const [filter, setFilter] = useState<ServiceFilter>("all");

  const [selectedService, setSelectedService] =
    useState<ServiceDetail | null>(null);

  const [serviceLogs, setServiceLogs] =
    useState<ServiceLogsResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detailsError, setDetailsError] = useState<string | null>(null);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError(null);

    try {
      const listData = await getServices();
      setServices(listData.services);
      setSnapshot(listData);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load system services.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  usePanelRefresh(loadData, refreshKey)

  const filteredServices = useMemo(() => {
    const query = search.trim().toLowerCase();

    return services.filter((service) => {
      const matchesSearch =
        !query ||
        service.name.toLowerCase().includes(query) ||
        service.id.toLowerCase().includes(query) ||
        (service.description ?? "").toLowerCase().includes(query);

      const matchesFilter =
        filter === "all" ||
        (filter === "running" && service.active_state === "active") ||
        (filter === "failed" && service.active_state === "failed") ||
        (filter === "stopped" &&
          service.active_state !== "active" &&
          service.active_state !== "failed");

      return matchesSearch && matchesFilter;
    });
  }, [services, search, filter]);

  const openServiceDetails = async (serviceId: string) => {
    setSelectedService(null);
    setServiceLogs(null);
    setDetailsError(null);
    setDetailsLoading(true);

    try {
      const [details, logs] = await Promise.all([
        getServiceDetails(serviceId),
        getServiceLogs(serviceId, 100).catch(() => null),
      ]);

      setSelectedService(details);
      setServiceLogs(logs);
    } catch (err) {
      setDetailsError(
        err instanceof Error
          ? err.message
          : "Unable to retrieve service details.",
      );
    } finally {
      setDetailsLoading(false);
    }
  };

  const [changing, setChanging] = useState(false);
  const runAction = async (id: string, action: string) => {
    if (!window.confirm(`Apply “${action}” to ${id}? This can disrupt running applications or change startup behavior.`)) return;
    setChanging(true);
    try {
      await changeService(id, action);
      await Promise.all([loadData(true), openServiceDetails(id)]);
    } catch (err) {
      setDetailsError(err instanceof Error ? err.message : "Service action failed.");
    } finally {
      setChanging(false);
    }
  };

  const closeDetails = () => {
    if (changing) return;
    setSelectedService(null);
    setServiceLogs(null);
    setDetailsError(null);
  };

  const counts = snapshot ?? {
    total: services.length,
    running: services.filter((s) => s.active_state === "active").length,
    stopped: services.filter((s) => s.active_state === "inactive").length,
    failed: services.filter((s) => s.active_state === "failed").length,
    updated_at: "",
  };

  return (
    <div className="services-page">
      <div className="services-page-header">
        <div>
          <h2>System Services</h2>
          <p>
            Monitor systemd services and inspect their status, configuration,
            and logs.
          </p>
        </div>

        <div className="services-page-status">
          <span className="services-live-indicator">
            <span className="services-live-dot" />
            Systemd
          </span>
          <span className="services-last-updated">
            {counts.updated_at
              ? `Updated ${formatDate(counts.updated_at)}`
              : "Waiting for data"}
          </span>
        </div>
      </div>

      {error && (
        <div className="services-alert services-alert-error">
          <AlertCircle size={18} />
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadData(true)}
            aria-label="Retry loading services"
          >
            Retry
          </button>
        </div>
      )}

      <div className="services-stats-grid">
        <div className="services-stat-card">
          <div className="services-stat-icon services-icon-blue">
            <Server size={21} />
          </div>
          <div>
            <span className="services-stat-label">Total Services</span>
            <strong>{counts.total}</strong>
          </div>
        </div>

        <div className="services-stat-card">
          <div className="services-stat-icon services-icon-green">
            <CheckCircle2 size={21} />
          </div>
          <div>
            <span className="services-stat-label">Running</span>
            <strong>{counts.running}</strong>
          </div>
        </div>

        <div className="services-stat-card">
          <div className="services-stat-icon services-icon-orange">
            <Clock size={21} />
          </div>
          <div>
            <span className="services-stat-label">Stopped</span>
            <strong>{counts.stopped}</strong>
          </div>
        </div>

        <div className="services-stat-card">
          <div className="services-stat-icon services-icon-red">
            <XCircle size={21} />
          </div>
          <div>
            <span className="services-stat-label">Failed</span>
            <strong>{counts.failed}</strong>
          </div>
        </div>
      </div>

      <section className="services-section">
        <div className="services-section-header">
          <div>
            <h3>Service Management</h3>
            <p>System services available on this device.</p>
          </div>

          <button
            type="button"
            className="services-refresh-button"
            onClick={() => void loadData(true)}
            disabled={loading || refreshing}
          >
            <RefreshCw
              size={16}
              className={refreshing ? "services-spin" : ""}
            />
            Refresh
          </button>
        </div>

        <div className="services-toolbar">
          <div className="services-search">
            <Search size={17} />
            <input
              type="text"
              placeholder="Search services..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <div className="services-filter-tabs">
            {(
              [
                ["all", "All"],
                ["running", "Running"],
                ["stopped", "Stopped"],
                ["failed", "Failed"],
              ] as [ServiceFilter, string][]
            ).map(([value, label]) => (
              <button
                type="button"
                key={value}
                className={filter === value ? "active" : ""}
                onClick={() => setFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="services-loading">
            <LoaderCircle className="services-spin" size={25} />
            <span>Loading system services...</span>
          </div>
        ) : (
          <div className="services-table-wrapper">
            <table className="services-table">
              <thead>
                <tr>
                  <th>Service</th>
                  <th>Status</th>
                  <th>Startup</th>
                  <th>Load State</th>
                  <th>Action</th>
                </tr>
              </thead>

              <tbody>
                {filteredServices.map((service) => (
                  <tr key={service.id}>
                    <td>
                      <div className="services-name-cell">
                        <div className="services-row-icon">
                          <Activity size={17} />
                        </div>
                        <div>
                          <strong>{service.name}</strong>
                          <span>{service.description || service.id}</span>
                        </div>
                      </div>
                    </td>

                    <td>
                      <span
                        className={`services-status ${getStatusClass(
                          service.active_state,
                        )}`}
                      >
                        {service.active_state}
                      </span>
                    </td>

                    <td>
                      <span className="services-startup-state">
                        {getStartupLabel(service.startup_enabled)}
                      </span>
                    </td>

                    <td>
                      <span className="services-load-state">
                        {service.load_state}
                      </span>
                    </td>

                    <td>
                      <button
                        type="button"
                        className="services-view-button"
                        onClick={() => void openServiceDetails(service.id)}
                      >
                        Manage
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {filteredServices.length === 0 && (
              <div className="services-empty-state">
                <Server size={30} />
                <strong>No services found</strong>
                <span>Try changing your search or filter.</span>
              </div>
            )}
          </div>
        )}

        <div className="services-table-footer">
          Showing {filteredServices.length} of {services.length} services
        </div>
      </section>

      {(detailsLoading || selectedService || detailsError) && (
        <div
          className="services-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeDetails();
          }}
        >
          <section
            className="services-details-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="services-details-title"
          >
            <div className="services-modal-header">
              <div>
                <span>Service information</span>
                <h3 id="services-details-title">
                  {selectedService?.name ?? "Service details"}
                </h3>
              </div>

              <button
                type="button"
                onClick={closeDetails}
                aria-label="Close service details"
              >
                <X size={19} />
              </button>
            </div>

            {detailsLoading ? (
              <div className="services-loading">
                <LoaderCircle className="services-spin" size={25} />
                <span>Loading service details and logs...</span>
              </div>
            ) : detailsError ? (
              <div className="services-alert services-alert-error">
                <AlertCircle size={18} />
                {detailsError}
              </div>
            ) : selectedService ? (
              <div className="services-modal-content">
                <div className="services-detail-status">
                  <span
                    className={`services-status ${getStatusClass(
                      selectedService.active_state,
                    )}`}
                  >
                    {selectedService.active_state}
                  </span>
                  <span className="services-detail-unit">
                    {selectedService.id}
                  </span>
                </div>

                <div className="services-unit-actions">
                  {!selectedService.actions.length && <span>Protected service. Changes are restricted.</span>}
                  {selectedService.actions.map(action =>
                    <button key={action} className="services-view-button" disabled={changing}
                      onClick={() => void runAction(selectedService.id, action)}>{action}</button>)}
                </div>
                <div className="services-detail-grid">
                  <div>
                    <span>Description</span>
                    <strong>
                      {selectedService.description || "Not available"}
                    </strong>
                  </div>

                  <div>
                    <span>Sub State</span>
                    <strong>{selectedService.sub_state}</strong>
                  </div>

                  <div>
                    <span>Startup</span>
                    <strong>
                      {getStartupLabel(selectedService.startup_enabled)}
                    </strong>
                  </div>

                  <div>
                    <span>Main PID</span>
                    <strong>
                      {selectedService.main_pid ?? "Not available"}
                    </strong>
                  </div>

                  <div>
                    <span>Memory Usage</span>
                    <strong>
                      {formatMemory(selectedService.memory_bytes)}
                    </strong>
                  </div>

                  <div>
                    <span>Running Since</span>
                    <strong>
                      {formatDate(selectedService.active_enter_timestamp)}
                    </strong>
                  </div>

                  <div className="services-detail-full">
                    <span>Unit File</span>
                    <strong>
                      {selectedService.fragment_path || "Not available"}
                    </strong>
                  </div>

                  <div>
                    <span>User</span>
                    <strong>{selectedService.user || "Not available"}</strong>
                  </div>
                </div>

                <div className="services-logs-section">
                  <div className="services-logs-heading">
                    <div>
                      <FileText size={18} />
                      <strong>Recent Logs</strong>
                    </div>
                    <span>{serviceLogs?.total ?? 0} entries</span>
                  </div>

                  <div className="services-logs-list">
                    {serviceLogs?.logs.length ? (
                      serviceLogs.logs.map((log, index) => (
                        <div className="services-log-entry" key={index}>
                          <span>{log.timestamp ?? "—"}</span>
                          <p>{log.message || "(No message)"}</p>
                        </div>
                      ))
                    ) : (
                      <div className="services-logs-empty">
                        {serviceLogs ? "No recent logs for this service." : "Journal unavailable. Check journal access."}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}

export default Services;
