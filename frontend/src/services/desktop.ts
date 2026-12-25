import { panelFetch } from '../session'
export type Settings = {
  disk_warning: number
  log_limit: number
  show_services: boolean
  dismissed: string[]
}

export type Schedule = { interval: string; available: boolean; message: string }
export type Report = {
  rows: { title: string; detail: string; group: string; time?: number; id?: string; volume?: string; operation?: string }[]
  warning: string
}

export async function panel<T>(path: string, data?: object, signal?: AbortSignal): Promise<T> {
  const response = await panelFetch('/api/' + path, {
    signal,
    ...(data && {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  })
  const result = await response.json()
  if (!response.ok) {
    throw new Error(typeof result.detail === 'string' ? result.detail : 'Request failed. Check the values and try again.')
  }
  return result
}

export async function runTool(path: string) {
  const response = await panelFetch('/api/' + path, { method: 'POST' })
  const result = await response.json()
  if (!response.ok) throw new Error(result.detail || 'Operation failed.')
  return result.message as string
}
