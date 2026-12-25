import DesktopTools from './pages/DesktopTools'

import { useState } from 'react'

import Sidebar from './components/layout/Sidebar'
import Header from './components/layout/Header'

import Overview from './pages/Overview'
import Monitoring from './pages/Monitoring'
import DeviceHealth from './pages/DeviceHealth'
import PowerBattery from './pages/PowerBattery'
import Storage from './pages/Storage'
import Network from './pages/Network'
import BackupCloud from './pages/BackupCloud'

import Applications from './pages/Applications'
import Services from './pages/Services'
import Updates from './pages/Updates'
import Security from './pages/Security'
import StartupBoot from './pages/StartupBoot'

import './App.css'

const pages: Record<string, { title: string; subtitle: string }> = {
  Overview: {
    title: 'Overview',
    subtitle: 'Monitor and manage your Ubuntu system',
  },
  Monitoring: {
    title: 'Monitoring',
    subtitle: 'Real-time system performance',
  },
  'Device Health': {
    title: 'Device Health',
    subtitle: 'Hardware health and status',
  },
  'Power & Battery': {
    title: 'Power & Battery',
    subtitle: 'Power usage and battery information',
  },
  Storage: {
    title: 'Storage',
    subtitle: 'Disk and storage management',
  },
  Network: {
    title: 'Network',
    subtitle: 'Network connections and activity',
  },
  'Backup & Cloud': {
    title: 'Backup & Cloud',
    subtitle: 'Backup and cloud services',
  },
  Applications: {
    title: 'Applications',
    subtitle: 'Installed application management',
  },
  Services: {
    title: 'Services',
    subtitle: 'System service management',
  },
  Updates: {
    title: 'Updates',
    subtitle: 'System and package updates',
  },
  Security: {
    title: 'Security',
    subtitle: 'System security information',
  },
  'Startup & Boot': {
    title: 'Startup & Boot',
    subtitle: 'Startup applications and boot information',
  },
  'Logs & Diagnostics': {
    title: 'Logs & Diagnostics',
    subtitle: 'System logs and diagnostics',
  },
  Devices: {
    title: 'Devices',
    subtitle: 'Connected hardware devices',
  },
  Automation: {
    title: 'Automation',
    subtitle: 'Automated tasks',
  },
  Notifications: {
    title: 'Notifications',
    subtitle: 'System notifications',
  },
  Settings: {
    title: 'Settings',
    subtitle: 'Application settings',
  },
}

function App() {
  const [activePage, setActivePage] = useState('Overview')
  const [serviceQuery, setServiceQuery] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const currentPage = pages[activePage] ?? {
    title: activePage,
    subtitle: 'Ubuntu system management',
  }

  return (
    <div className="app-shell">
      <Sidebar
        activePage={activePage}
        onNavigate={page => { setServiceQuery(''); setActivePage(page) }}
      />

      <div className="main-area">
        <Header
          title={currentPage.title}
          subtitle={currentPage.subtitle}
          onRefresh={() => setRefreshKey((previous) => previous + 1)}
        />


        <main className="main-content" key={activePage}>
          {activePage === 'Overview' ? (
            <Overview refreshKey={refreshKey} />
          ) : activePage === 'Monitoring' ? (
            <Monitoring refreshKey={refreshKey} />
          ) : activePage === 'Device Health' ? (
            <DeviceHealth refreshKey={refreshKey} />
          ) : activePage === 'Power & Battery' ? (
            <PowerBattery refreshKey={refreshKey} />
          ) : activePage === 'Storage' ? (
            <Storage refreshKey={refreshKey} />
          ) : activePage === 'Network' ? (
            <Network refreshKey={refreshKey} />
          ) : activePage === 'Backup & Cloud' ? (
            <BackupCloud refreshKey={refreshKey} />
          ) : activePage === 'Applications' ? (
            <Applications refreshKey={refreshKey} />
          ) : activePage === "Services" ? (
            <Services refreshKey={refreshKey} initialQuery={serviceQuery} />
          ) : activePage === "Updates" ? (
            <Updates refreshKey={refreshKey} />
          ) : activePage === "Security" ? (
            <Security refreshKey={refreshKey} />
          ) : activePage === "Startup & Boot" ? (
            <StartupBoot refreshKey={refreshKey} />
          ) : (
            <DesktopTools key={activePage + refreshKey} page={activePage}
              onService={unit => { setServiceQuery(unit); setActivePage('Services') }} />
          )}
        </main>

      </div>
    </div>
  )
}

export default App
