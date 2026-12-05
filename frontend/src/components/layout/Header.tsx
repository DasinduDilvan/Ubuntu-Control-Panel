
import { Monitor, RefreshCw } from 'lucide-react'
import './Header.css'

type HeaderProps = {
  title: string
  subtitle: string
  onRefresh: () => void
}

function Header({ title, subtitle, onRefresh }: HeaderProps) {
  return (
    <header className="top-header">
      <div className="header-heading">
        <h2>{title}</h2>
        <p>{subtitle}</p>
      </div>

      <div className="header-actions">
        <button
          type="button"
          className="refresh-button"
          onClick={onRefresh}
          title="Refresh data"
          aria-label="Refresh data"
        >
          <RefreshCw size={17} />
          <span>Refresh</span>
        </button>

        <div className="header-device">
          <div className="device-icon">
            <Monitor size={19} />
          </div>

          <div className="device-info">
            <strong>Ubuntu Desktop</strong>
            <span>Local System</span>
          </div>
        </div>
      </div>
    </header>
  )
}

export default Header
