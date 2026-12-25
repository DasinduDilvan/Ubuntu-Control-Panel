export function panelFetch(path: string, options: RequestInit = {}) {
  if (!path.startsWith('/api/')) throw new Error('Invalid panel request.')
  const headers = new Headers(options.headers)
  headers.set('X-Panel-Request', '1')
  return fetch(path, { ...options, headers, redirect: 'error' })
}
