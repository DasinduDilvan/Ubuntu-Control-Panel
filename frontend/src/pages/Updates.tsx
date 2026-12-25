import { usePanelRefresh } from '../usePanelRefresh'
import { installApplicationUpdates } from "../services/applications";

import { useCallback, useMemo, useState } from "react";
import {
  RefreshCw,
  Search,
  ShieldCheck,
  Package,
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  Layers,
} from "lucide-react";

import {
  getUpdates, getHistory, type UpdateHistoryEntry,
  checkForUpdates,
  type UpdateCheckResponse,
  type PackageSource,
  type PackageUpdate,
} from "../services/updates";

import "./Updates.css";

interface UpdatesProps {
  refreshKey?: number;
}

type FilterType = "all" | PackageSource | "security";

function formatDate(value: string | null | undefined): string {
  if (!value) return "Not checked yet";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Unknown";

  return date.toLocaleString();
}

function Updates({ refreshKey = 0 }: UpdatesProps) {
  const [data, setData] = useState<UpdateCheckResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterType>("all");

  const [history, setHistory] = useState<UpdateHistoryEntry[] | null>([]);
  const loadHistory = useCallback(async () => {
    try { setHistory(await getHistory()); }
    catch { setHistory(null); }
  }, []);
  usePanelRefresh(loadHistory, refreshKey)

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const response = await getUpdates();
      setData(response);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load update information.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  usePanelRefresh(loadData, refreshKey)

  const handleCheckUpdates = async (item?: PackageUpdate) => {
    if (item && !window.confirm(`Install the ${item.source} update for ${item.name}?`)) return;
    try {
      setChecking(true);
      setError(null);

      if (item) await installApplicationUpdates([item.name], item.source);
      const response = await checkForUpdates({ refresh_metadata: !item });
      setData(response);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to check for updates.",
      );
    } finally {
      if (item) void loadHistory();
      setChecking(false);
    }
  };

  const updates = useMemo(() => data?.updates ?? [], [data]);
  const managers = data?.managers ?? [];

  const aptCount = updates.filter((item) => item.source === "apt").length;
  const snapCount = updates.filter((item) => item.source === "snap").length;
  const flatpakCount = updates.filter((item) => item.source === "flatpak").length;

  const filteredUpdates = useMemo(() => {
    const query = search.trim().toLowerCase();

    return updates.filter((item) => {
      const matchesSearch =
        !query ||
        item.name.toLowerCase().includes(query) ||
        (item.current_version ?? "").toLowerCase().includes(query) ||
        (item.available_version ?? "").toLowerCase().includes(query);

      const matchesFilter =
        filter === "all" ||
        (filter === "security" && item.is_security) ||
        item.source === filter;

      return matchesSearch && matchesFilter;
    });
  }, [updates, search, filter]);

  const getManagerMessage = (source: PackageSource) => {
    const manager = managers.find((item) => item.manager === source);

    if (!manager) return "Status unavailable";
    if (!manager.installed) return "Not installed";
    if (manager.message) return manager.message;

    return "Available";
  };

  const renderSource = (source: PackageSource) => (
    <span className={`updates-source updates-source-${source}`}>
      {source.toUpperCase()}
    </span>
  );

  const renderManagerCard = (
    source: PackageSource,
    title: string,
    count: number,
  ) => {
    const manager = managers.find((item) => item.manager === source);
    const installed = manager?.installed ?? false;

    return (
      <div className="updates-manager-card" key={source}>
        <div className="updates-manager-icon">
          <Package size={19} />
        </div>

        <div className="updates-manager-info">
          <h3>{title}</h3>
          <span>{getManagerMessage(source)}</span>
        </div>

        <div className="updates-manager-count">
          <strong>{count}</strong>
          <span>updates</span>
        </div>

        <span
          className={`updates-manager-status ${
            installed ? "is-installed" : "is-missing"
          }`}
          title={installed ? "Installed" : "Not installed"}
        >
          {installed ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
        </span>
      </div>
    );
  };

  return (
    <div className="updates-page">
      {/* Page Header */}
      <div className="updates-header">
        <div>
          <h1>Software Updates</h1>
          <p>Manage and monitor available system package updates.</p>
        </div>

        <button
          className="updates-check-button"
          onClick={() => void handleCheckUpdates()}
          disabled={checking || loading}
        >
          <RefreshCw
            size={17}
            className={checking ? "updates-spin" : ""}
          />
          {checking ? "Checking..." : "Refresh APT & Check"}
        </button>
      </div>

      {error && (
        <div className="updates-error">
          <AlertCircle size={18} />
          <span>{error}</span>
          <button onClick={() => void loadData()}>Retry</button>
        </div>
      )}

      {loading && !data ? (
        <div className="updates-loading">
          <RefreshCw size={22} className="updates-spin" />
          <span>Loading update information...</span>
        </div>
      ) : (
        <>
          {/* Summary Cards */}
          <section className="updates-summary-grid">
            <div className="updates-summary-card">
              <div className="updates-summary-icon">
                <Layers size={20} />
              </div>
              <div>
                <span>Total Updates</span>
                <strong>{data?.total_updates ?? 0}</strong>
              </div>
            </div>

            <div className="updates-summary-card">
              <div className="updates-summary-icon security">
                <ShieldCheck size={20} />
              </div>
              <div>
                <span>Security Updates</span>
                <strong>{data?.security_updates ?? 0}</strong>
              </div>
            </div>

            <div className="updates-summary-card">
              <div className="updates-summary-icon apt">
                <Package size={20} />
              </div>
              <div>
                <span>APT Updates</span>
                <strong>{aptCount}</strong>
              </div>
            </div>

            <div className="updates-summary-card">
              <div className="updates-summary-icon snap">
                <Package size={20} />
              </div>
              <div>
                <span>Snap Updates</span>
                <strong>{snapCount}</strong>
              </div>
            </div>

            <div className="updates-summary-card">
              <div className="updates-summary-icon flatpak">
                <Package size={20} />
              </div>
              <div>
                <span>Flatpak Updates</span>
                <strong>{flatpakCount}</strong>
              </div>
            </div>
          </section>

          {/* Package Manager Status */}
          <section className="updates-section">
            <div className="updates-section-header">
              <div>
                <h2>Package Managers</h2>
                <p>Installed package management systems and their update status.</p>
              </div>
            </div>

            <div className="updates-manager-grid">
              {renderManagerCard("apt", "APT", aptCount)}
              {renderManagerCard("snap", "Snap", snapCount)}
              {renderManagerCard("flatpak", "Flatpak", flatpakCount)}
            </div>
          </section>

          {/* Available Updates */}
          <section className="updates-section">
            <div className="updates-section-header">
              <div>
                <h2>Available Updates</h2>
                <p>
                  {filteredUpdates.length} of {updates.length} packages displayed.
                </p>
              </div>

              <div className="updates-last-checked">
                <Clock size={15} />
                <span>Last checked: {formatDate(data?.checked_at)}</span>
              </div>
            </div>

            <div className="updates-toolbar">
              <div className="updates-search">
                <Search size={17} />
                <input
                  type="text"
                  placeholder="Search packages..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>

              <div className="updates-filters">
                {(
                  ["all", "apt", "snap", "flatpak", "security"] as FilterType[]
                ).map((item) => (
                  <button
                    key={item}
                    className={filter === item ? "active" : ""}
                    onClick={() => setFilter(item)}
                  >
                    {item === "all"
                      ? "All"
                      : item === "security"
                        ? "Security"
                        : item.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="updates-table-wrapper">
              <table className="updates-table">
                <thead>
                  <tr>
                    <th>Package</th>
                    <th>Source</th>
                    <th>Current Version</th>
                    <th>Available Version</th>
                    <th>Type</th><th>Action</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredUpdates.map((item: PackageUpdate) => (
                    <tr key={`${item.source}-${item.name}`}>
                      <td>
                        <div className="updates-package-name">
                          <Package size={16} />
                          <strong>{item.name}</strong>
                        </div>
                      </td>

                      <td>{renderSource(item.source)}</td>

                      <td className="updates-version">
                        {item.current_version || "—"}
                      </td>

                      <td className="updates-version available">
                        {item.available_version || "—"}
                      </td>

                      <td>
                        {item.is_security ? (
                          <span className="updates-security-label">
                            <ShieldCheck size={14} />
                            Security
                          </span>
                        ) : (
                          <span className="updates-normal-label">
                            Regular
                          </span>
                        )}
                      </td>
                      <td><button className="updates-check-button" disabled={checking}
                        onClick={() => void handleCheckUpdates(item)}>Install</button></td>
                    </tr>
                  ))}

                  {filteredUpdates.length === 0 && (
                    <tr>
                      <td colSpan={6}>
                        <div className="updates-empty">
                          <CheckCircle2 size={25} />
                          <strong>
                            {updates.length === 0
                              ? "No updates found"
                              : "No matching packages"}
                          </strong>
                          <span>
                            {updates.length === 0
                              ? "There are no available updates in the current package metadata."
                              : "Try changing your search or filter."}
                          </span>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Information */}
          <details className="desktop-tools">
            <summary>Recent installations from this panel</summary>
            {!history ? <p>History unavailable.</p> : history.length === 0 && <p>No installation attempts yet.</p>}
            {history?.map(entry => <article key={entry.id}>
              <span>{entry.source}</span>
              <div><strong>{entry.packages.join(", ")}</strong>
                <time>{formatDate(entry.completed_at)}</time>
                <p>{entry.success ? "Completed" : "Failed"} · {entry.message}</p>
              </div>
            </article>)}
          </details>
          <div className="updates-information">
            <Download size={18} />
            <div>
              <strong>Package permissions</strong>
              <p>Refresh requests administrator approval for APT. Install updates one at a time or select multiple packages in Applications.</p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default Updates;
