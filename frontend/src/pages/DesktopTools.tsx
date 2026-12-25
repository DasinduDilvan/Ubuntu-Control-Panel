import { useEffect, useState } from 'react'
import { Bell, CalendarClock, SlidersHorizontal, Terminal, Usb } from 'lucide-react'
import { panel, runTool, type Settings, type Schedule, type Report } from '../services/desktop'
import './DesktopTools.css'

const scheduler = 'backup-cloud/scheduler'

function DesktopTools({ page, onService }: { page: string; onService: (name: string) => void }) {
  const [settings, setSettings] = useState<Settings>()
  const [schedule, setSchedule] = useState<Schedule>()
  const [report, setReport] = useState<Report>()
  const [query, setQuery] = useState('')
  const [priority, setPriority] = useState('all')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const alerts = page === 'Notifications'
  const logs = page === 'Logs & Diagnostics'
  const Icon = alerts ? Bell : logs ? Terminal : page === 'Devices' ? Usb :
    page === 'Automation' ? CalendarClock : SlidersHorizontal

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function load() {
      if (page === 'Automation') {
        setSchedule(await panel<Schedule>(scheduler, undefined, signal))
        return
      }
      if (page === 'Settings' || alerts) {
        setSettings(await panel<Settings>('settings', undefined, signal))
        if (!alerts) return
      }
      const path = logs ? 'logs?priority=' + priority : page.toLowerCase()
      setReport(await panel<Report>(path, undefined, signal))
    }
    load().catch(err => { if (!signal.aborted) setError(err.message) })
    return () => controller.abort()
  }, [page, alerts, logs, priority])

  async function save(value: Settings | Schedule) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if ('interval' in value) {
        setSchedule(await panel<Schedule>(scheduler, { interval: value.interval }))
      } else {
        setSettings(await panel<Settings>('settings', value))
      }
      setNotice('Changes saved.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save.')
    } finally {
      setBusy(false)
    }
  }

  async function execute(path: string, confirm?: string) {
    if (confirm && !window.confirm(confirm)) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      setNotice(await runTool(path))
      if (path.startsWith('devices/')) setReport(await panel<Report>('devices'))
      if (path === scheduler + '/run') setSchedule(await panel<Schedule>(scheduler))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation failed.')
    } finally { setBusy(false) }
  }

  const rows = report?.rows.filter(row =>
    !(row.id && settings?.dismissed.includes(row.id)) &&
    [row.group, row.title, row.detail].join(' ').toLowerCase().includes(query.toLowerCase())
  )

  return <section className="desktop-tools">
    <header><Icon size={21} /><h2>{logs ? 'Current boot' : alerts ? 'System alerts' :
      page === 'Devices' ? 'Hardware inventory' : page === 'Automation' ? 'Scheduled backups' : 'Panel preferences'}</h2>
      {rows && <span>{rows.length} shown</span>}
    </header>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!error && !schedule && !report && !(settings && !alerts) && <p>Loading…</p>}
    {settings && page === 'Settings' && <form onSubmit={e => { e.preventDefault(); void save(settings) }}>
      <label>Journal entries per request
        <select value={settings.log_limit} onChange={e => setSettings({...settings, log_limit: Number(e.target.value)})}>
          {[50,100,250].map(n => <option key={n}>{n}</option>)}
        </select>
      </label>
      <label>Root disk warning at {settings.disk_warning}%
        <input type="range" min="50" max="100" value={settings.disk_warning}
          onChange={e => setSettings({...settings, disk_warning: Number(e.target.value)})} />
      </label>
      <label>Show failed system units in Notifications
        <input type="checkbox" checked={settings.show_services}
          onChange={e => setSettings({...settings, show_services: e.target.checked})} />
      </label>
      <button disabled={busy}>Save preferences</button>
    </form>}
    {schedule && <form onSubmit={e => {
      e.preventDefault()
      if (schedule.interval === 'off' || window.confirm('Automatically copy all enabled folders to their saved remotes? A missed backup may run immediately.')) void save(schedule)
    }}>
      <p>{schedule.message}</p>
      <p>Copies all enabled folders from Backup &amp; Cloud using saved network and power restrictions. The user timer runs independently of this window. Daily runs at midnight and weekly runs on Monday at midnight, local time.</p>
      <label>Frequency
        <select disabled={!schedule.available || busy} value={schedule.interval}
          onChange={e => setSchedule({...schedule, interval: e.target.value})}>
          <option value="off">Off</option><option value="hourly">Hourly</option>
          <option value="daily">Daily</option><option value="weekly">Weekly</option>
        </select>
      </label>
      <button disabled={!schedule.available || busy}>Apply schedule</button>
    </form>}
    {schedule?.available && schedule.interval !== 'off' && <div className="manage-actions">
      <button disabled={busy} onClick={() => void execute(scheduler + '/run', 'Run all saved backup rules now?')}>Run now</button>
      <button disabled={busy} onClick={() => void save({...schedule, interval: 'off'})}>Disable schedule</button>
    </div>}
    {page === 'Devices' && <>
      <p>Manage removable volumes below or open Ubuntu settings for other hardware.</p>
      <div className="manage-actions">
        {['Disks', 'Bluetooth', 'Printers', 'Sound'].map(tool =>
          <button key={tool} disabled={busy} onClick={() => void execute('tools/' + tool.toLowerCase())}>{tool} ↗</button>)}
      </div>
    </>}
    {report && <div className="tools-filter">
      <input type="search" placeholder="Search results" aria-label="Search results" value={query} onChange={e => setQuery(e.target.value)} />
      {logs && <select aria-label="Journal priority" value={priority} onChange={e => {
        setReport(undefined); setError(''); setPriority(e.target.value)
      }}>
        <option value="all">All priorities</option><option value="warning">Warning and higher</option>
        <option value="err">Error and higher</option>
      </select>}
      {logs && rows && rows.length > 0 && <button onClick={() => {
        const url = URL.createObjectURL(new Blob([JSON.stringify(rows, null, 2)], {type: 'application/json'}))
        const link = document.createElement('a')
        link.href = url
        link.download = 'ubuntu-journal.json'
        link.click()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      }}>Export results</button>}
      {alerts && settings && settings.dismissed.length > 0 &&
        <button disabled={busy} onClick={() => void save({...settings, dismissed: []})}>Restore hidden ({settings.dismissed.length})</button>}
    </div>}
    {report?.warning && <p role="alert">{report.warning}</p>}
    {rows?.length === 0 && <p>{query ? 'No matching results.' : 'No entries to display.'}</p>}
    {rows?.map((row, index) => <article key={row.id ?? index}>
      <span>{row.group}</span>
      <div><strong>{row.title}</strong>{row.time && <time>{new Date(row.time).toLocaleString()}</time>}
        <p>{row.detail}</p>
      </div>
      {(logs || alerts) && row.title.endsWith('.service') &&
        <button onClick={() => onService(row.title)}>Manage service</button>}
      {row.volume && <button disabled={busy} onClick={() => void execute(
        `devices/${encodeURIComponent(row.volume!)}/${row.operation}`, `Confirm ${row.operation} of ${row.volume}?`)}>
        {row.operation === 'mount' ? 'Mount' : 'Unmount'}</button>}
      {row.id && settings && <button disabled={busy} onClick={() => void save({
        ...settings, dismissed: [...settings.dismissed, row.id!],
      })}>Hide</button>}
    </article>)}
  </section>
}

export default DesktopTools
