import { useEffect } from 'react'

// Cancel pending loads on navigation and keep slow polling requests from overlapping.
export function usePanelRefresh(load: (() => Promise<void>) | null, refreshKey: number, pollMs = 0) {
  useEffect(() => {
    if (!load) return
    let stopped = false
    const run = async () => {
      try {
        await load()
      } finally {
        if (!stopped && pollMs) timer = window.setTimeout(run, pollMs)
      }
    }
    let timer = window.setTimeout(run, 0)
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [load, refreshKey, pollMs])
}
