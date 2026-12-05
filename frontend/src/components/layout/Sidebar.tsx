
import { Activity, AppWindow, Bell, Blocks, Cpu, Database, HardDrive, LayoutDashboard, Network, Power, Settings, ShieldCheck, Terminal, Usb, Workflow, Wrench, Zap, RefreshCw, } from 'lucide-react'
import './Sidebar.css'

type SidebarProps = {
  activePage: string
  onNavigate: (page: string) => void
}

const navigationGroups = [
  {
    label: 'MAIN',
    items: [
      { name: 'Overview', icon: LayoutDashboard },
      { name: 'Monitoring', icon: Activity },
      { name: 'Device Health', icon: Cpu },
      { name: 'Power & Battery', icon: Zap },
      { name: 'Storage', icon: HardDrive },
      { name: 'Network', icon: Network },
      { name: 'Backup & Cloud', icon: Database },
    ],
  },
  {
    label: 'MANAGEMENT',
    items: [
      { name: 'Applications', icon: AppWindow },
      { name: 'Services', icon: Blocks },
      { name: 'Updates', icon: RefreshCw },
      { name: 'Security', icon: ShieldCheck },
      { name: 'Startup & Boot', icon: Power },
      { name: 'Logs & Diagnostics', icon: Terminal },
      { name: 'Devices', icon: Usb },
      { name: 'Automation', icon: Workflow },
    ],
  },
]

function Sidebar({ activePage, onNavigate }: SidebarProps) {
  return (
    <aside className="sidebar">
      {/* Fixed brand area */}
      <div className="sidebar-brand">
          <img src="/logo.png" alt="Ubuntu Control Panel Logo" className="sidebar-logo" />
          <div className="sidebar-brand-text">
              <h2>Ubuntu Control</h2>
              <span>System Dashboard</span>
          </div>
      </div>

      {/* Independently scrollable navigation */}
      <nav className="sidebar-navigation">
        {navigationGroups.map((group) => (
          <div className="nav-group" key={group.label}>
            <p className="nav-group-label">{group.label}</p>

            {group.items.map((item) => {
              const Icon = item.icon
              const isActive = activePage === item.name

              return (
                <button
                  key={item.name}
                  type="button"
                  className={`nav-item ${isActive ? 'active' : ''}`}
                  onClick={() => onNavigate(item.name)}
                  title={item.name}
                >
                  <Icon size={18} strokeWidth={1.9} />
                  <span>{item.name}</span>
                </button>
              )
            })}
          </div>
        ))}
      </nav>

      {/* Fixed bottom navigation */}
      <div className="sidebar-bottom">
        <button
          type="button"
          className={`nav-item ${activePage === 'Notifications' ? 'active' : ''}`}
          onClick={() => onNavigate('Notifications')}
        >
          <Bell size={18} />
          <span>Notifications</span>
        </button>

        <button
          type="button"
          className={`nav-item ${activePage === 'Settings' ? 'active' : ''}`}
          onClick={() => onNavigate('Settings')}
        >
          <Settings size={18} />
          <span>Settings</span>
        </button>

        <div className="sidebar-footer">
          <span className="footer-status-dot" />
          <span>Local Control Panel</span>
        </div>
      </div>
    </aside>
  )
}

export default Sidebar
