// Small helper for talking to the API (see server/routes.js).
// In development Vite forwards /api to http://localhost:3001 (see vite.config.js).

export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

async function request(method, path, body) {
  let res
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Is "npm run dev:server" running?')
  }
  if (res.status === 204) return null

  let data = null
  try {
    data = await res.json()
  } catch {
    // the body was empty or not JSON
  }
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/login') && path !== '/auth/me') {
      window.dispatchEvent(new CustomEvent('auth-expired'))
    }
    if (data === null && res.status >= 500) throw new ApiError(res.status, 'Cannot reach the API server. Is "npm run dev:server" running?')
    throw new ApiError(res.status, data?.error ?? `Request failed (${res.status})`)
  }
  return data
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body),
  put: (path, body) => request('PUT', path, body),
  delete: (path) => request('DELETE', path),
}

// Doctors and courses are addressed by their code, which can hold spaces or symbols.
export const enc = encodeURIComponent
