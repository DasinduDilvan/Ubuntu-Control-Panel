import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Cloud,
  Folder,
  HardDrive,
  Loader2,
  LockKeyhole,
  Play,
  Plus,
  Power,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Wifi,
  X,
} from 'lucide-react'
import './BackupCloud.css'
import {
  checkDriveRemote,
  createDriveRemote,
  deleteDriveRemote,
  fetchBackupCloud,
  fetchBackupJob,
  reconnectDriveRemote,
  saveBackupFolders,
  saveBackupRestrictions,
  startBackup,
  type BackupFolder,
  type BackupJob,
  type BackupRestrictions,
  type BackupSnapshot,
} from '../services/backupCloud'

type BackupCloudProps = {
  refreshKey?: number
}

type Notice = { type: 'success' | 'error'; message: string } | null

const emptyRestrictions: BackupRestrictions = {
  wifi_restriction_enabled: false,
  allowed_ssids: [],
  ac_power_only: false,
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.'
}

function formatDate(value?: string): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

function BackupCloud({ refreshKey = 0 }: BackupCloudProps) {
  const [data, setData] = useState<BackupSnapshot | null>(null)
  const [folders, setFolders] = useState<BackupFolder[]>([])
  const [restrictions, setRestrictions] = useState<BackupRestrictions>(emptyRestrictions)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice>(null)
  const [remoteName, setRemoteName] = useState('gdrive')
  const [ssidDraft, setSsidDraft] = useState('')
  const [editingFolders, setEditingFolders] = useState(false)
  const [activeJob, setActiveJob] = useState<BackupJob | null>(null)
  const [checkingRemote, setCheckingRemote] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    try {
      const snapshot = await fetchBackupCloud()
      setData(snapshot)
      setFolders(snapshot.folders || [])
      setRestrictions({ ...emptyRestrictions, ...snapshot.restrictions })
    } catch (error) {
      setNotice({ type: 'error', message: errorMessage(error) })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData, refreshKey])

  useEffect(() => {
    if (!activeJob?.job_id || activeJob.status !== 'running') return
    let cancelled = false
    const poll = async () => {
      try {
        const job = await fetchBackupJob(activeJob.job_id)
        if (!cancelled) {
          setActiveJob(job)
          if (job.status !== 'running') {
            setNotice({
              type: job.status === 'success' ? 'success' : 'error',
              message: job.status === 'success' ? 'Backup completed successfully.' : `Backup ${job.status}. Check the activity log for details.`,
            })
            void loadData()
          }
        }
      } catch (error) {
        if (!cancelled) setNotice({ type: 'error', message: errorMessage(error) })
      }
    }
    const timer = window.setInterval(() => void poll(), 2000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [activeJob, loadData])

  const enabledFolderCount = useMemo(() => folders.filter(folder => folder.enabled).length, [folders])

  const runAction = async (action: () => Promise<unknown>, successMessage?: string) => {
    setBusy(true)
    setNotice(null)
    try {
      await action()
      if (successMessage) setNotice({ type: 'success', message: successMessage })
      await loadData()
    } catch (error) {
      setNotice({ type: 'error', message: errorMessage(error) })
    } finally {
      setBusy(false)
    }
  }

  const handleCreateRemote = async () => {
    const name = remoteName.trim()
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(name)) {
      setNotice({ type: 'error', message: 'Use 1–40 letters, numbers, underscores or hyphens for the remote name.' })
      return
    }
    await runAction(() => createDriveRemote(name), `Google Drive remote “${name}” was created. Complete authorization using Connect.`)
  }

  const handleReconnect = async (name: string) => {
    setBusy(true)
    setNotice({ type: 'success', message: 'Starting rclone authorization. Follow any browser or terminal instructions that appear.' })
    try {
      const result = await reconnectDriveRemote(name)
      setNotice({ type: 'success', message: result.message || 'Authorization command completed. Check the account connection.' })
      await loadData()
    } catch (error) {
      setNotice({ type: 'error', message: errorMessage(error) })
    } finally {
      setBusy(false)
    }
  }

  const handleCheckRemote = async (name: string) => {
    setCheckingRemote(name)
    try {
      const result = await checkDriveRemote(name)
      setNotice({ type: result.connected ? 'success' : 'error', message: result.message })
    } catch (error) {
      setNotice({ type: 'error', message: errorMessage(error) })
    } finally {
      setCheckingRemote(null)
    }
  }

  const handleDeleteRemote = async (name: string) => {
    if (!window.confirm(`Remove the rclone remote “${name}”? This does not delete files from Google Drive.`)) return
    await runAction(() => deleteDriveRemote(name), `Remote “${name}” was removed.`)
  }

  const addFolder = () => {
    if (!data?.remotes.length) {
      setNotice({ type: 'error', message: 'Add a cloud account before creating a backup folder.' })
      return
    }
    setFolders(current => [...current, {
      source: '',
      remote: data.remotes[0].name,
      destination: 'Ubuntu-Backups',
      enabled: true,
      exclude_patterns: [],
    }])
    setEditingFolders(true)
  }

  const updateFolder = (index: number, changes: Partial<BackupFolder>) => {
    setFolders(current => current.map((folder, i) => i === index ? { ...folder, ...changes } : folder))
  }

  const saveFolders = async () => {
    const invalid = folders.find(folder => !folder.source.trim() || !folder.remote.trim())
    if (invalid) {
      setNotice({ type: 'error', message: 'Each backup rule needs an absolute source folder and a cloud account.' })
      return
    }
    await runAction(async () => {
      const result = await saveBackupFolders(folders.map(folder => ({
        ...folder,
        source: folder.source.trim(),
        destination: folder.destination.trim(),
        exclude_patterns: folder.exclude_patterns.map(item => item.trim()).filter(Boolean),
      })))
      setFolders(result.folders)
      setEditingFolders(false)
    }, 'Backup folder settings saved.')
  }

  const saveRestrictions = async () => {
    await runAction(async () => {
      const result = await saveBackupRestrictions(restrictions)
      setRestrictions(result.restrictions)
    }, 'Backup restrictions saved.')
  }

  const handleStartBackup = async (folder: BackupFolder) => {
    if (!folder.id) {
      setNotice({ type: 'error', message: 'Save this backup folder before starting a backup.' })
      return
    }
    setBusy(true)
    setNotice(null)
    try {
      const job = await startBackup(folder.id)
      setActiveJob(job)
      setNotice({ type: 'success', message: 'Backup started. Progress will update while the job is running.' })
    } catch (error) {
      setNotice({ type: 'error', message: errorMessage(error) })
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <div className="backup-cloud-page"><div className="bc-loading"><Loader2 size={18} className="bc-spin" /> Loading Backup &amp; Cloud…</div></div>

  return (
    <div className="backup-cloud-page">
      {notice && (
        <div className={`bc-alert ${notice.type}`} role="status">
          {notice.type === 'success' ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
          <span>{notice.message}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notification"><X size={15} /></button>
        </div>
      )}

      <section className="bc-stat-grid">
        <article className="bc-stat-card"><div className="bc-stat-icon"><Cloud size={19} /></div><div><p>Cloud accounts</p><strong>{data?.remotes.length ?? 0}</strong><small>Configured rclone remotes</small></div></article>
        <article className="bc-stat-card"><div className="bc-stat-icon"><Folder size={19} /></div><div><p>Backup folders</p><strong>{enabledFolderCount}</strong><small>Enabled backup rules</small></div></article>
        <article className="bc-stat-card"><div className="bc-stat-icon"><Wifi size={19} /></div><div><p>Current Wi-Fi</p><strong className="bc-stat-text">{data?.wifi.ssid || 'Not connected'}</strong><small>{data?.wifi.available ? 'NetworkManager detected' : 'nmcli unavailable'}</small></div></article>
        <article className="bc-stat-card"><div className="bc-stat-icon"><HardDrive size={19} /></div><div><p>rclone</p><strong className="bc-stat-text">{data?.rclone.installed ? 'Installed' : 'Not installed'}</strong><small>{data?.rclone.version || 'Required for cloud backups'}</small></div></article>
      </section>

      <section className="bc-panel">
        <div className="bc-panel-heading"><div><h2>Cloud Accounts</h2><p>Manage Google Drive accounts configured in rclone.</p></div><Cloud size={20} /></div>
        <div className={`bc-install-status ${data?.rclone.installed ? 'available' : 'missing'}`}>
          {data?.rclone.installed ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{data?.rclone.installed ? 'rclone is installed and ready.' : 'rclone is not installed. Install it with: sudo apt install rclone'}</span>
          {data?.rclone.path && <code>{data.rclone.path}</code>}
        </div>
        {data?.remotes.length ? data.remotes.map(remote => (
          <div className="bc-account-row" key={remote.name}>
            <div className="bc-account-icon"><Cloud size={18} /></div>
            <div className="bc-account-info"><strong>{remote.name}</strong><small>{remote.provider === 'drive' ? 'Google Drive' : remote.provider}</small></div>
            <button type="button" className="bc-button secondary small" onClick={() => void handleCheckRemote(remote.name)} disabled={busy || checkingRemote === remote.name}>{checkingRemote === remote.name ? <Loader2 size={14} className="bc-spin" /> : <ShieldCheck size={14} />} Check</button>
            <button type="button" className="bc-button secondary small" onClick={() => void handleReconnect(remote.name)} disabled={busy}><LockKeyhole size={14} /> Connect</button>
            <button type="button" className="bc-icon-button" onClick={() => void handleDeleteRemote(remote.name)} disabled={busy} aria-label={`Remove ${remote.name}`}><Trash2 size={15} /></button>
          </div>
        )) : <div className="bc-empty">No cloud accounts configured yet.</div>}
        <div className="bc-add-account">
          <div><strong>Add Google Drive</strong><p>Create an rclone remote, then complete Google authorization.</p></div>
          <div className="bc-inline-form"><input value={remoteName} onChange={event => setRemoteName(event.target.value)} placeholder="Remote name" aria-label="New remote name" maxLength={40} /><button type="button" className="bc-button primary" onClick={() => void handleCreateRemote()} disabled={busy || !data?.rclone.installed}><Plus size={15} /> Add account</button></div>
        </div>
        <p className="bc-note">Connect runs rclone authorization. Depending on your system, rclone may open a browser or display instructions in the backend terminal.</p>
      </section>

      <section className="bc-panel">
        <div className="bc-panel-heading"><div><h2>Backup Folders</h2><p>Choose local folders and their cloud destinations.</p></div><button type="button" className="bc-button secondary" onClick={addFolder} disabled={!data?.rclone.installed}><Plus size={15} /> Add folder</button></div>
        {!folders.length ? <div className="bc-empty"><Folder size={22} /> No backup folders configured. Add a folder to get started.</div> : folders.map((folder, index) => (
          <div className="bc-folder-card" key={folder.id || `new-${index}`}>
            <div className="bc-folder-card-heading"><div className="bc-folder-icon"><Folder size={17} /></div><div className="bc-folder-info"><strong>{folder.source || 'New backup folder'}</strong><small>{folder.remote}:{folder.destination}</small></div>
              <label className="bc-switch" title={folder.enabled ? 'Enabled' : 'Disabled'}><input type="checkbox" checked={folder.enabled} onChange={event => updateFolder(index, { enabled: event.target.checked })} /><span /></label>
              <button type="button" className="bc-icon-button" aria-label="Remove folder rule" onClick={() => setFolders(current => current.filter((_, i) => i !== index))}><Trash2 size={15} /></button>
              <button type="button" className="bc-button secondary small" onClick={() => void handleStartBackup(folder)} disabled={busy || !folder.enabled || !folder.id}><Play size={13} /> Back up</button>
            </div>
            <div className="bc-form-grid">
              <div className="bc-field"><label htmlFor={`bc-source-${index}`}>Local source folder</label><input id={`bc-source-${index}`} value={folder.source} onChange={event => updateFolder(index, { source: event.target.value })} placeholder="/home/username/Documents" /></div>
              <div className="bc-field"><label htmlFor={`bc-remote-${index}`}>Cloud account</label><select id={`bc-remote-${index}`} value={folder.remote} onChange={event => updateFolder(index, { remote: event.target.value })}>{data?.remotes.map(remote => <option key={remote.name} value={remote.name}>{remote.name}</option>)}</select></div>
              <div className="bc-field"><label htmlFor={`bc-destination-${index}`}>Cloud destination folder</label><input id={`bc-destination-${index}`} value={folder.destination} onChange={event => updateFolder(index, { destination: event.target.value })} placeholder="Ubuntu-Backups/Documents" /></div>
              <div className="bc-field"><label htmlFor={`bc-excludes-${index}`}>Exclude patterns (one per line)</label><textarea id={`bc-excludes-${index}`} rows={2} value={folder.exclude_patterns.join('\n')} onChange={event => updateFolder(index, { exclude_patterns: event.target.value.split('\n') })} placeholder="*.tmp&#10;node_modules/**" /></div>
            </div>
          </div>
        ))}
        {folders.length > 0 && <div className="bc-panel-actions"><button type="button" className="bc-button primary" onClick={() => void saveFolders()} disabled={busy}><Check size={15} /> Save folder settings</button></div>}
        {editingFolders && <p className="bc-note">Enter an absolute local path, for example /home/username/Documents. The folder must already exist.</p>}
      </section>

      <section className="bc-panel">
        <div className="bc-panel-heading"><div><h2>Backup Restrictions</h2><p>Control when a manual backup is allowed to run.</p></div><ShieldCheck size={20} /></div>
        <label className="bc-check-row"><input type="checkbox" checked={restrictions.wifi_restriction_enabled} onChange={event => setRestrictions(current => ({ ...current, wifi_restriction_enabled: event.target.checked }))} /><span><strong>Only back up on selected Wi-Fi networks</strong><small>Backups are blocked unless the current SSID matches an allowed network.</small></span></label>
        {restrictions.wifi_restriction_enabled && <div className="bc-ssid-editor"><div className="bc-inline-form"><input value={ssidDraft} onChange={event => setSsidDraft(event.target.value)} placeholder="Wi-Fi name (e.g. FOT_Wifi)" onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); const value = ssidDraft.trim(); if (value && !restrictions.allowed_ssids.includes(value)) setRestrictions(current => ({ ...current, allowed_ssids: [...current.allowed_ssids, value] })); setSsidDraft('') } }} /><button type="button" className="bc-button secondary" onClick={() => { const value = ssidDraft.trim(); if (value && !restrictions.allowed_ssids.includes(value)) setRestrictions(current => ({ ...current, allowed_ssids: [...current.allowed_ssids, value] })); setSsidDraft('') }}><Plus size={14} /> Add SSID</button></div>
          <div className="bc-chip-list">{restrictions.allowed_ssids.map(ssid => <span className="bc-chip" key={ssid}>{ssid}<button type="button" onClick={() => setRestrictions(current => ({ ...current, allowed_ssids: current.allowed_ssids.filter(item => item !== ssid) }))} aria-label={`Remove ${ssid}`}><X size={13} /></button></span>)}</div>
          {!restrictions.allowed_ssids.length && <small className="bc-inline-warning">Add at least one Wi-Fi network before saving this restriction.</small>}
        </div>}
        <label className="bc-check-row"><input type="checkbox" checked={restrictions.ac_power_only} onChange={event => setRestrictions(current => ({ ...current, ac_power_only: event.target.checked }))} /><span><strong>Only back up when connected to external power</strong><small>Prevent backups while running on battery power.</small></span></label>
        <div className="bc-panel-actions"><button type="button" className="bc-button primary" onClick={() => void saveRestrictions()} disabled={busy}><Check size={15} /> Save restrictions</button></div>
      </section>

      <section className="bc-panel">
        <div className="bc-panel-heading"><div><h2>Automation</h2><p>Automatic scheduling is not implemented in this API version.</p></div><Power size={20} /></div>
        <div className="bc-scheduler-status"><AlertCircle size={17} /><div><strong>Scheduling not available yet</strong><small>{data?.scheduler.message || 'The backend currently detects an optional systemd timer but does not create or configure schedules.'}</small><small>Manual backups and Wi-Fi / power restrictions are available.</small></div></div>
      </section>

      {activeJob && <section className="bc-job-banner"><RefreshCw size={17} className={activeJob.status === 'running' ? 'bc-spin' : ''} /><div><strong>Backup {activeJob.status}</strong><small>Job {activeJob.job_id.slice(0, 8)}{activeJob.started_at ? ` · Started ${formatDate(activeJob.started_at)}` : ''}</small></div></section>}

      <section className="bc-panel">
        <div className="bc-panel-heading"><div><h2>Backup Activity</h2><p>Recent output from rclone backup logs.</p></div><HardDrive size={20} /></div>
        {!data?.logs?.length ? <div className="bc-empty">No backup activity recorded yet.</div> : data.logs.map(log => <div className="bc-log-entry" key={log.job_id}><div className="bc-log-meta"><strong>{log.job_id.slice(0, 8)}</strong><span>{formatDate(log.updated_at)}</span></div><pre>{log.tail.slice(-12).join('\n') || 'Waiting for log output…'}</pre></div>)}
      </section>
    </div>
  )
}

export default BackupCloud