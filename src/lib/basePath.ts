/** Basename da app (ex.: `/formulario`). Sem barra final. */
export function appBasename() {
  const raw = String(import.meta.env.BASE_URL || '/formulario/').trim() || '/formulario/'
  const normalized = raw.startsWith('/') ? raw : `/${raw}`
  const noTrail = normalized.replace(/\/+$/, '')
  return noTrail || '/'
}

declare global {
  interface Window {
    /** Injetado pelo Express em produção (origin ou path base da API) */
    __IA_API_BASE__?: string
  }
}

/** Base da API: runtime (produção) ou basename do Vite. */
export function apiBase() {
  if (typeof window !== 'undefined') {
    const runtime = String(window.__IA_API_BASE__ || '').trim().replace(/\/$/, '')
    if (runtime) return runtime
  }
  const fromEnv = String(import.meta.env.PUBLIC_API_ORIGIN || '').trim().replace(/\/$/, '')
  if (fromEnv) return fromEnv
  const base = appBasename()
  return !base || base === '/' ? '' : base
}
