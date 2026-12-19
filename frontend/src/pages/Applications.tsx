
import {useCallback, useEffect, useMemo, useState, type FormEvent,} from 'react'

import {
  Activity,
  AppWindow,
  ArrowDownToLine,
  Check,
  CheckCircle2,
  CircleAlert,
  Clock,
  Download,
  Layers,
  LoaderCircle,
  Package,
  Play,
  Plus,
  Power,
  RefreshCw,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react'

import {
  getApplicationsSnapshot,
  getRunningProcesses,
  terminateProcess,
  getInstalledApplications,
  launchApplication,
  uninstallApplication,
  getStartupApplications,
  createStartupApplication,
  updateStartupApplication,
  removeStartupApplication,
  getApplicationUpdates,
  checkApplicationUpdates,
  installApplicationUpdates,
} from '../services/applications'

import './Applications.css'

type ApplicationsProps = {
  refreshKey?: number
}

type TabId = 'running' | 'installed' | 'startup' | 'updates'

type ApplicationData = {
  running: any[]
  installed: any[]
  startup: any[]
  updates: any[]
  snapshot: any | null
}

const EMPTY_DATA: ApplicationData = {
  running: [],
  installed: [],
  startup: [],
  updates: [],
  snapshot: null,
}

const TABS: { id: TabId; label: string; icon: typeof Activity }[] = [
  { id: 'running', label: 'Running Applications', icon: Activity },
  { id: 'installed', label: 'Installed Applications', icon: AppWindow },
  { id: 'startup', label: 'Startup Applications', icon: Clock },
  { id: 'updates', label: 'Application Updates', icon: Download },
]

function formatDate(value?: string) {
  if (!value) return 'Not available'

  const date = new Date(value)

  return Number.isNaN(date.getTime())
    ? 'Not available'
    : date.toLocaleString()
}

function formatMemory(value?: number) {
  if (value === undefined || value === null) return 'N/A'
  return `${value.toFixed(1)} MB`
}

function Applications({ refreshKey = 0 }: ApplicationsProps) {
  const [activeTab, setActiveTab] = useState<TabId>('running')
  const [data, setData] = useState<ApplicationData>(EMPTY_DATA)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [notice, setNotice] = useState<string | null>(null)

  const [startupName, setStartupName] = useState('')
  const [startupCommand, setStartupCommand] = useState('')
  const [startupComment, setStartupComment] = useState('')
  const [showStartupForm, setShowStartupForm] = useState(false)

  const [selectedUpdates, setSelectedUpdates] = useState<string[]>([])
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)

    try {
      const results = await Promise.allSettled([
        getApplicationsSnapshot(),
        getRunningProcesses(),
        getInstalledApplications(),
        getStartupApplications(),
        getApplicationUpdates(),
      ])

      const [snapshotResult, runningResult, installedResult, startupResult, updatesResult] = results

      const failures = results.filter(
        (result) => result.status === 'rejected',
      )

      setData({
        snapshot:
          snapshotResult.status === 'fulfilled'
            ? snapshotResult.value
            : null,
        running:
          runningResult.status === 'fulfilled'
            ? runningResult.value.processes ?? []
            : [],
        installed:
          installedResult.status === 'fulfilled'
            ? installedResult.value.applications ?? []
            : [],
        startup:
          startupResult.status === 'fulfilled'
            ? startupResult.value.applications ?? []
            : [],
        updates:
          updatesResult.status === 'fulfilled'
            ? updatesResult.value.updates ?? []
            : [],
      })

      if (failures.length === results.length) {
        throw new Error('Unable to load Applications information from the backend.')
      }

      if (failures.length > 0) {
        setError('Some application information could not be loaded. Check the backend API and try again.')
      }

      setLastUpdated(new Date())
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load Applications information.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  // The navbar refresh button updates refreshKey.
  useEffect(() => {
    loadData()
  }, [loadData, refreshKey])

  const filteredRunning = useMemo(() => {
    const query = search.toLowerCase().trim()

    return data.running.filter((item) =>
      `${item.name} ${item.pid} ${item.username ?? ''}`
        .toLowerCase()
        .includes(query),
    )
  }, [data.running, search])

  const filteredInstalled = useMemo(() => {
    const query = search.toLowerCase().trim()

    return data.installed.filter((item) =>
      `${item.name} ${item.comment ?? ''} ${item.category ?? ''} ${item.source ?? ''}`
        .toLowerCase()
        .includes(query),
    )
  }, [data.installed, search])

  const filteredStartup = useMemo(() => {
    const query = search.toLowerCase().trim()

    return data.startup.filter((item) =>
      `${item.name} ${item.command} ${item.comment ?? ''}`
        .toLowerCase()
        .includes(query),
    )
  }, [data.startup, search])

  const filteredUpdates = useMemo(() => {
    const query = search.toLowerCase().trim()

    return data.updates.filter((item) =>
      `${item.name} ${item.source}`
        .toLowerCase()
        .includes(query),
    )
  }, [data.updates, search])

  const runAction = async (
    actionId: string,
    action: () => Promise<unknown>,
    successMessage: string,
  ) => {
    try {
      setActionLoading(actionId)
      setNotice(null)

      await action()

      setNotice(successMessage)
      await loadData()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'The requested action failed.',
      )
    } finally {
      setActionLoading(null)
    }
  }

  const handleTerminate = (pid: number, name: string) => {
    if (!window.confirm(`Terminate process "${name}" (PID ${pid})?\n\nThis may cause unsaved work to be lost.`)) {
      return
    }

    void runAction(
      `process-${pid}`,
      () => terminateProcess(pid),
      `Process "${name}" was terminated.`,
    )
  }

  const handleLaunch = (id: string, name: string) => {
    void runAction(
      `launch-${id}`,
      () => launchApplication(id),
      `${name} launch request completed.`,
    )
  }

  const handleUninstall = (id: string, name: string) => {
    if (!window.confirm(`Uninstall "${name}"?\n\nThis action may remove the application from your system.`)) {
      return
    }

    void runAction(
      `uninstall-${id}`,
      () => uninstallApplication(id),
      `${name} uninstall request completed.`,
    )
  }

  const handleStartupToggle = (id: string, enabled: boolean) => {
    void runAction(
      `startup-${id}`,
      () => updateStartupApplication(id, { enabled }),
      `Startup application ${enabled ? 'enabled' : 'disabled'}.`,
    )
  }

  const handleStartupRemove = (id: string, name: string) => {
    if (!window.confirm(`Remove "${name}" from startup applications?`)) {
      return
    }

    void runAction(
      `remove-startup-${id}`,
      () => removeStartupApplication(id),
      `${name} was removed from startup.`,
    )
  }

  const handleStartupCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!startupName.trim() || !startupCommand.trim()) return

    await runAction(
      'create-startup',
      () =>
        createStartupApplication({
          name: startupName.trim(),
          command: startupCommand.trim(),
          comment: startupComment.trim() || undefined,
          enabled: true,
        }),
      'Startup application added.',
    )

    setStartupName('')
    setStartupCommand('')
    setStartupComment('')
    setShowStartupForm(false)
  }

  const handleCheckUpdates = async () => {
    await runAction(
      'check-updates',
      () => checkApplicationUpdates(),
      'Application update check completed.',
    )
  }

  const toggleUpdateSelection = (name: string, source: string) => {
    const key = `${source}:${name}`

    setSelectedUpdates((current) =>
      current.includes(key)
        ? current.filter((item) => item !== key)
        : [...current, key],
    )
  }

  const handleInstallUpdates = async () => {
    if (selectedUpdates.length === 0) return

    if (!window.confirm(`Install ${selectedUpdates.length} selected update(s)?`)) {
      return
    }

    const grouped: Record<string, string[]> = {}

    selectedUpdates.forEach((key) => {
      const separator = key.indexOf(':')
      const source = key.slice(0, separator)
      const name = key.slice(separator + 1)

      if (!grouped[source]) grouped[source] = []
      grouped[source].push(name)
    })

    await runAction(
      'install-updates',
      async () => {
        for (const [source, packages] of Object.entries(grouped)) {
          await installApplicationUpdates({
            source: source as 'apt' | 'snap' | 'flatpak',
            packages,
          })
        }
      },
      'Selected application updates were processed.',
    )

    setSelectedUpdates([])
  }

  const currentCount = {
    running: data.snapshot?.running_count ?? data.running.length,
    installed: data.snapshot?.installed_count ?? data.installed.length,
    startup: data.snapshot?.startup_count ?? data.startup.length,
    updates: data.snapshot?.available_updates ?? data.updates.length,
  }

  const currentSearchPlaceholder = {
    running: 'Search processes...',
    installed: 'Search installed applications...',
    startup: 'Search startup applications...',
    updates: 'Search available updates...',
  }[activeTab]

  if (loading && !data.snapshot && data.running.length === 0 && data.installed.length === 0) {
    return (
      <div className="applications-loading">
        <LoaderCircle size={27} className="applications-spin" />
        <p>Loading Applications information...</p>
      </div>
    )
  }

  return (
    <div className="applications-page">
      <div className="applications-page-status">
        <div className="applications-live-status">
          <span className="applications-live-dot" />
          Application management
        </div>

        <span>
          Last updated: {lastUpdated?.toLocaleTimeString() ?? 'N/A'}
        </span>
      </div>

      {error && (
        <div className="applications-alert applications-alert-warning">
          <CircleAlert size={16} />
          <span>{error}</span>
          <button type="button" onClick={() => void loadData()}>
            Retry
          </button>
        </div>
      )}

      {notice && (
        <div className="applications-alert applications-alert-success">
          <CheckCircle2 size={16} />
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notification">
            <X size={15} />
          </button>
        </div>
      )}

      <section className="applications-overview">
        <div className="applications-overview-card">
          <div className="applications-overview-icon blue">
            <Activity size={21} />
          </div>
          <div>
            <span>Running Processes</span>
            <strong>{currentCount.running}</strong>
            <small>Currently active</small>
          </div>
        </div>

        <div className="applications-overview-card">
          <div className="applications-overview-icon purple">
            <Package size={21} />
          </div>
          <div>
            <span>Installed Applications</span>
            <strong>{currentCount.installed}</strong>
            <small>Detected applications</small>
          </div>
        </div>

        <div className="applications-overview-card">
          <div className="applications-overview-icon green">
            <Power size={21} />
          </div>
          <div>
            <span>Startup Applications</span>
            <strong>{currentCount.startup}</strong>
            <small>Startup entries</small>
          </div>
        </div>

        <div className="applications-overview-card">
          <div className="applications-overview-icon orange">
            <ArrowDownToLine size={21} />
          </div>
          <div>
            <span>Available Updates</span>
            <strong>{currentCount.updates}</strong>
            <small>Pending updates</small>
          </div>
        </div>
      </section>

      <section className="applications-section">
        <div className="applications-tabs">
          {TABS.map((tab) => {
            const Icon = tab.icon

            return (
              <button
                key={tab.id}
                type="button"
                className={`applications-tab ${activeTab === tab.id ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab(tab.id)
                  setSearch('')
                }}
              >
                <Icon size={17} />
                <span>{tab.label}</span>
                <span className="applications-tab-count">
                  {currentCount[tab.id]}
                </span>
              </button>
            )
          })}
        </div>

        <div className="applications-content">
          <div className="applications-toolbar">
            <div className="applications-search">
              <Search size={16} />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={currentSearchPlaceholder}
              />
            </div>

            {activeTab === 'startup' && (
              <button
                type="button"
                className="applications-primary-button"
                onClick={() => setShowStartupForm((value) => !value)}
              >
                <Plus size={16} />
                Add Startup App
              </button>
            )}

            {activeTab === 'updates' && (
              <div className="applications-toolbar-actions">
                <button
                  type="button"
                  className="applications-secondary-button"
                  onClick={handleCheckUpdates}
                  disabled={actionLoading !== null}
                >
                  {actionLoading === 'check-updates' ? (
                    <LoaderCircle size={15} className="applications-spin" />
                  ) : (
                    <RefreshCw size={15} />
                  )}
                  Check Updates
                </button>

                <button
                  type="button"
                  className="applications-primary-button"
                  onClick={handleInstallUpdates}
                  disabled={selectedUpdates.length === 0 || actionLoading !== null}
                >
                  <Download size={15} />
                  Install Selected ({selectedUpdates.length})
                </button>
              </div>
            )}
          </div>

          {showStartupForm && activeTab === 'startup' && (
            <form className="applications-startup-form" onSubmit={handleStartupCreate}>
              <div className="applications-form-heading">
                <div>
                  <strong>Add Startup Application</strong>
                  <p>Enter the application name and launch command.</p>
                </div>
                <button type="button" onClick={() => setShowStartupForm(false)} aria-label="Close form">
                  <X size={17} />
                </button>
              </div>

              <div className="applications-form-grid">
                <label>
                  Application Name
                  <input
                    value={startupName}
                    onChange={(event) => setStartupName(event.target.value)}
                    placeholder="Example: Firefox"
                    maxLength={100}
                    required
                  />
                </label>

                <label>
                  Launch Command
                  <input
                    value={startupCommand}
                    onChange={(event) => setStartupCommand(event.target.value)}
                    placeholder="Example: firefox"
                    maxLength={500}
                    required
                  />
                </label>

                <label className="applications-form-full">
                  Description (Optional)
                  <input
                    value={startupComment}
                    onChange={(event) => setStartupComment(event.target.value)}
                    placeholder="Short description"
                    maxLength={250}
                  />
                </label>
              </div>

              <div className="applications-form-actions">
                <button
                  type="button"
                  className="applications-secondary-button"
                  onClick={() => setShowStartupForm(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="applications-primary-button"
                  disabled={actionLoading === 'create-startup'}
                >
                  {actionLoading === 'create-startup' ? (
                    <LoaderCircle size={15} className="applications-spin" />
                  ) : (
                    <Plus size={15} />
                  )}
                  Add Application
                </button>
              </div>
            </form>
          )}

          {activeTab === 'running' && (
            <div className="applications-table-wrap">
              <table className="applications-table">
                <thead>
                  <tr>
                    <th>Process</th>
                    <th>PID</th>
                    <th>User</th>
                    <th>CPU</th>
                    <th>Memory</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRunning.map((process) => (
                    <tr key={process.pid}>
                      <td>
                        <strong className="applications-primary-text">{process.name}</strong>
                        <small className="applications-table-subtext">
                          {process.command || 'No command information'}
                        </small>
                      </td>
                      <td>{process.pid}</td>
                      <td>{process.username || 'N/A'}</td>
                      <td>{Number(process.cpu_percent ?? 0).toFixed(1)}%</td>
                      <td>{formatMemory(process.memory_mb)}</td>
                      <td>
                        <span className="applications-status neutral">
                          {process.status || 'Unknown'}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="applications-icon-button danger"
                          title="Terminate process"
                          disabled={actionLoading !== null}
                          onClick={() => handleTerminate(process.pid, process.name)}
                        >
                          {actionLoading === `process-${process.pid}` ? (
                            <LoaderCircle size={16} className="applications-spin" />
                          ) : (
                            <X size={16} />
                          )}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredRunning.length === 0 && (
                <EmptyState message="No matching running processes were found." />
              )}
            </div>
          )}

          {activeTab === 'installed' && (
            <div className="applications-installed-grid">
              {filteredInstalled.map((app) => (
                <article className="applications-installed-card" key={app.id}>
                  <div className="applications-installed-icon">
                    <AppWindow size={22} />
                  </div>

                  <div className="applications-installed-info">
                    <strong>{app.name}</strong>
                    <p>{app.comment || 'No description available.'}</p>
                    <div className="applications-app-meta">
                      <span>{app.source}</span>
                      {app.version && <span>Version {app.version}</span>}
                      {app.category && <span>{app.category}</span>}
                    </div>
                  </div>

                  <div className="applications-app-actions">
                    {app.can_launch && (
                      <button
                        type="button"
                        className="applications-secondary-button"
                        disabled={actionLoading !== null}
                        onClick={() => handleLaunch(app.id, app.name)}
                      >
                        {actionLoading === `launch-${app.id}` ? (
                          <LoaderCircle size={14} className="applications-spin" />
                        ) : (
                          <Play size={14} />
                        )}
                        Launch
                      </button>
                    )}

                    <button
                      type="button"
                      className="applications-icon-button danger"
                      title="Uninstall application"
                      disabled={actionLoading !== null}
                      onClick={() => handleUninstall(app.id, app.name)}
                    >
                      {actionLoading === `uninstall-${app.id}` ? (
                        <LoaderCircle size={15} className="applications-spin" />
                      ) : (
                        <Trash2 size={15} />
                      )}
                    </button>
                  </div>
                </article>
              ))}

              {filteredInstalled.length === 0 && (
                <EmptyState message="No matching installed applications were found." />
              )}
            </div>
          )}

          {activeTab === 'startup' && (
            <div className="applications-table-wrap">
              <table className="applications-table">
                <thead>
                  <tr>
                    <th>Application</th>
                    <th>Command</th>
                    <th>Source</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStartup.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <strong className="applications-primary-text">{item.name}</strong>
                        <small className="applications-table-subtext">
                          {item.comment || 'Startup application'}
                        </small>
                      </td>
                      <td className="applications-command-cell">{item.command}</td>
                      <td>
                        <span className="applications-status neutral">
                          {item.source}
                        </span>
                      </td>
                      <td>
                        <span className={`applications-status ${item.enabled ? 'success' : 'neutral'}`}>
                          {item.enabled ? 'Enabled' : 'Disabled'}
                        </span>
                      </td>
                      <td>
                        <div className="applications-row-actions">
                          <button
                            type="button"
                            className={`applications-secondary-button ${item.enabled ? 'applications-disable-button' : ''}`}
                            disabled={item.source !== 'user' || actionLoading !== null}
                            onClick={() => handleStartupToggle(item.id, !item.enabled)}
                          >
                            {item.enabled ? 'Disable' : 'Enable'}
                          </button>

                          <button
                            type="button"
                            className="applications-icon-button danger"
                            title="Remove startup entry"
                            disabled={item.source !== 'user' || actionLoading !== null}
                            onClick={() => handleStartupRemove(item.id, item.name)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {filteredStartup.length === 0 && (
                <EmptyState message="No matching startup applications were found." />
              )}
            </div>
          )}

          {activeTab === 'updates' && (
            <div className="applications-table-wrap">
              <table className="applications-table">
                <thead>
                  <tr>
                    <th className="applications-checkbox-column">Select</th>
                    <th>Package</th>
                    <th>Installed Version</th>
                    <th>Available Version</th>
                    <th>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUpdates.map((update) => {
                    const key = `${update.source}:${update.name}`

                    return (
                      <tr key={key}>
                        <td>
                          <input
                            type="checkbox"
                            checked={selectedUpdates.includes(key)}
                            onChange={() => toggleUpdateSelection(update.name, update.source)}
                            aria-label={`Select update ${update.name}`}
                          />
                        </td>
                        <td>
                          <strong className="applications-primary-text">{update.name}</strong>
                        </td>
                        <td>{update.current_version || 'N/A'}</td>
                        <td>{update.available_version || 'N/A'}</td>
                        <td>
                          <span className="applications-status info">
                            {update.source}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>

              {filteredUpdates.length === 0 && (
                <EmptyState
                  message="No available updates were found. Check for updates to refresh this information."
                />
              )}
            </div>
          )}
        </div>
      </section>

      <div className="applications-footer">
        <span>
          <Settings2 size={14} />
          Application management
        </span>
        <span>
          Data refreshed: {formatDate(lastUpdated?.toISOString())}
        </span>
      </div>
    </div>
  )
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="applications-empty-state">
      <Layers size={25} />
      <strong>No information to display</strong>
      <p>{message}</p>
    </div>
  )
}

export default Applications
