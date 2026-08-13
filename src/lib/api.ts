import type { FormThanksMessage } from './inviteMessage'
import { apiBase } from './basePath'

/**
 * Em grupoalvim.com.br o /api da raiz é FreeControl.
 * Usamos /formulario/api ou PUBLIC_API_ORIGIN (ex.: sytes) injetado em runtime.
 */
export function apiUrl(path: string) {
  const p = path.startsWith('/') ? path : `/${path}`
  const base = apiBase()
  if (!base) return p
  if (base.startsWith('http://') || base.startsWith('https://')) {
    return `${base}${p}`
  }
  if (p.startsWith(`${base}/`) || p === base) return p
  return `${base}${p}`
}

async function request<T>(path: string, options: RequestInit = {}, _admin = false): Promise<T> {
  const method = (options.method || 'GET').toUpperCase()
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  }
  // Não enviar Content-Type em GET — alguns proxies/Express ficam à espera de body
  if (options.body !== undefined && options.body !== null) {
    headers['Content-Type'] = 'application/json'
  }

  const url = apiUrl(path)

  let res: Response
  try {
    res = await fetch(url, {
      ...options,
      method,
      headers,
      cache: 'no-store',
    })
  } catch {
    throw new Error('API indisponível. Confira se o container ia-departamentos está no ar.')
  }

  const raw = await res.text()
  let data: unknown = null
  if (raw) {
    try {
      data = JSON.parse(raw)
    } catch {
      if (raw.trimStart().startsWith('<!DOCTYPE') || raw.trimStart().startsWith('<html')) {
        throw new Error(
          'A API não respondeu em JSON (provável servidor parado ou porta errada). Rode npm run dev ou docker compose up -d --build',
        )
      }
      throw new Error(res.ok ? 'Resposta inválida da API' : `Erro ${res.status}`)
    }
  }

  if (!res.ok) {
    const obj = data && typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : null
    const errMsg = String(
      obj?.error || obj?.message || `Erro ${res.status}`,
    )
        // Outro app no mesmo domínio (FreeControl em /api)
        if (/UNAUTHENTICATED/i.test(errMsg)) {
          throw new Error(
            'A API foi para o FreeControl (/api na raiz). Faça deploy deste projeto e configure /formulario/api no nginx.',
          )
        }
    throw new Error(errMsg)
  }

  return data as T
}

export type Departamento = {
  id: string
  nome: string
  shortName: string
  blurb: string
}

export type PerguntaAdmin = {
  id: string
  departamentoId: string
  departamentoNome: string
  campoId: string
  label: string
  hint: string | null
  tipo: string
  obrigatorio: boolean
  opcoes: string[] | null
  placeholder: string | null
  ordem: number
  ativo: boolean
}

export type RespostaAdmin = {
  id: string
  departamentoId: string
  departamentoNome: string
  nome: string | null
  contato: string | null
  unidade: string | null
  respostas: Record<string, string | string[]>
  criadoEm: string
}

export type ContatoVision = {
  id: number
  nome: string
  email: string | null
  cargo: string | null
  ativo: boolean
  telefone: string | null
  notificaWhatsapp: boolean
  lojaId: number | null
}

/** @deprecated alias — use ContatoVision */
export type ContatoAdmin = ContatoVision

export type FormFieldApi = {
  id: string
  dbId: string
  label: string
  hint?: string
  type: 'text' | 'textarea' | 'select' | 'multiselect' | 'scale'
  required?: boolean
  options?: string[]
  placeholder?: string
  ordem: number
}

export type WppStatus = {
  enabled: boolean
  connected: boolean
  status: string
  message?: string
  session?: string
  baseUrl?: string
  publicAppUrl?: string
  qrcode?: string
}

export const api = {
  departamentos: () => request<Departamento[]>('/api/departamentos'),

  logs: (lines = 200) =>
    request<{ text: string; file: string }>(`/api/admin/logs?lines=${lines}`, {}, true),

  clearLogs: () =>
    request<{ ok: boolean }>('/api/admin/logs', { method: 'DELETE' }, true),

  perguntasPublicas: (_departamentoId?: string) =>
    request<FormFieldApi[]>(`/api/perguntas`),

  perguntas: async (_departamento?: string) => {
    const list = await request<PerguntaAdmin[]>(`/api/admin/perguntas`, {}, true)
    if (!Array.isArray(list)) {
      throw new Error('Resposta inválida ao listar perguntas. Reinicie npm run dev.')
    }
    return list
  },

  criarPergunta: (body: Record<string, unknown>) =>
    request<{ id: string }>('/api/admin/perguntas', {
      method: 'POST',
      body: JSON.stringify(body),
    }, true),

  atualizarPergunta: (id: string, body: Record<string, unknown>) =>
    request<{ ok: boolean }>(`/api/admin/perguntas/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }, true),

  excluirPergunta: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/perguntas/${id}`, { method: 'DELETE' }, true),

  getInviteMessage: () =>
    request<{ message: string | null }>('/api/admin/whatsapp/mensagem', {}, true),

  saveInviteMessage: (message: string) =>
    request<{ ok: boolean }>('/api/admin/whatsapp/mensagem', {
      method: 'PUT',
      body: JSON.stringify({ message }),
    }, true),

  getThanksMessage: () =>
    request<{ message: FormThanksMessage }>('/api/admin/whatsapp/mensagem-final', {}, true),

  saveThanksMessage: (message: FormThanksMessage) =>
    request<{ ok: boolean; message: FormThanksMessage }>('/api/admin/whatsapp/mensagem-final', {
      method: 'PUT',
      body: JSON.stringify({ message }),
    }, true),

  thanksMessagePublica: () =>
    request<{ message: FormThanksMessage }>('/api/formulario/mensagem-final'),

  respostas: (departamento?: string) =>
    request<RespostaAdmin[]>(
      `/api/admin/respostas${departamento ? `?departamento=${departamento}` : ''}`,
      {},
      true,
    ),

  excluirResposta: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/respostas/${id}`, { method: 'DELETE' }, true),

  wppStatus: () => request<WppStatus>('/api/admin/whatsapp/status', {}, true),

  wppStart: (force = false) =>
    request<{
      ok: boolean
      connected?: boolean
      alreadyConnected?: boolean
      qrcode?: string | null
      message?: string
    }>('/api/admin/whatsapp/start', {
      method: 'POST',
      body: JSON.stringify({ force }),
    }, true),

  wppQr: () => request<Record<string, unknown>>('/api/admin/whatsapp/qr', {}, true),

  contatos: (opts?: { q?: string; elegiveis?: boolean }) => {
    const params = new URLSearchParams()
    if (opts?.q) params.set('q', opts.q)
    if (opts?.elegiveis) params.set('elegiveis', '1')
    const qs = params.toString()
    return request<ContatoVision[]>(`/api/admin/contatos${qs ? `?${qs}` : ''}`, {}, true)
  },

  enviarFormularioContato: (id: number, message?: string) =>
    request<{
      ok: boolean
      jobId?: string
      nome?: string
      telefone?: string
      error?: string
    }>(
      `/api/admin/contatos/${id}/enviar`,
      {
        method: 'POST',
        body: JSON.stringify({ message }),
      },
      true,
    ),

  statusEnvio: (jobId: string) =>
    request<{ status: 'pending' | 'ok' | 'error'; nome?: string; error?: string | null }>(
      `/api/admin/contatos/envio/${jobId}`,
      {},
      true,
    ),

  enviarFormularioLote: (ids: number[], message?: string) =>
    request<{
      ok: boolean
      jobIds: string[]
      total: number
    }>(
      '/api/admin/contatos/enviar-lote',
      {
        method: 'POST',
        body: JSON.stringify({ ids, message }),
      },
      true,
    ),
}

export function formPublicUrl(_departamentoId?: string) {
  const fromEnv = String(
    import.meta.env.PUBLIC_FORM_URL || import.meta.env.VITE_PUBLIC_FORM_URL || '',
  ).trim()
  if (fromEnv) {
    return fromEnv.replace(/\/$/, '')
  }
  const base = String(import.meta.env.BASE_URL || '/formulario/').replace(/\/+$/, '') || '/formulario'
  return `${window.location.origin}${base}`
}
