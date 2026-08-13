import { pool } from './db.js'
import { logger } from './logger.js'

function envBool(name, fallback = false) {
  const v = process.env[name]
  if (v === undefined || v === '') return fallback
  return ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase())
}

export function wppConfig() {
  const enabled = envBool('WPP_ENABLED', false)
  const host = (process.env.WPP_HOST || 'http://localhost').replace(/\/$/, '')
  const port = process.env.WPP_PORT || '21465'
  const baseUrl = /:\d+$/.test(host) ? host : `${host}:${port}`

  return {
    enabled,
    baseUrl,
    secretKey: process.env.WPP_SECRET_KEY || '',
    session: process.env.WPP_SESSION || 'ia_departamentos',
    publicAppUrl: (process.env.PUBLIC_APP_URL || 'http://localhost:5173').replace(/\/$/, ''),
    tokenEnv: process.env.WPP_TOKEN || '',
    webhookSecret: process.env.WPP_WEBHOOK_SECRET || '',
    webhookUrl: process.env.WPP_WEBHOOK_URL || '',
  }
}

/**
 * Normaliza telefone para envio no wppconnect (só dígitos, com DDI).
 * - BR local (10/11 dígitos) → prefixa 55
 * - Já com DDI (12+ dígitos, ex. 55…, 351…) → mantém, sem forçar 55
 */
export function normalizePhoneBR(raw) {
  let digits = String(raw || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('00')) digits = digits.slice(2)

  // Já internacional (Brasil ou outro país) — não mexer
  if (digits.length >= 12) return digits

  // Celular/fixo BR sem DDI: DDD + número
  if (digits.length === 10 || digits.length === 11) return `55${digits}`

  return digits
}

export function buildFormMessage({ nome, departamentoNome, total }) {
  const saudacao = nome ? `Olá, ${nome}! 👋` : 'Olá! 👋'
  const qtd = Number(total) || 0
  const palavra = qtd === 1 ? 'pergunta' : 'perguntas'
  return [
    saudacao,
    '',
    `Sou a *Informática* do Grupo Alvim.`,
    `Vamos realizar *${qtd} ${palavra}* de forma a ajudar a definir Agentes de IA nos departamentos.`,
    '',
    'Responda cada pergunta e envie a resposta aqui no chat.',
  ].join('\n')
}

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

function normalizarQr(qr) {
  if (!qr) return null
  if (String(qr).startsWith('data:')) return String(qr)
  return `data:image/png;base64,${String(qr).replace(/^base64,/, '')}`
}

async function getStoredToken(session) {
  const { rows } = await pool.query(
    `SELECT token FROM wpp_sessao WHERE session_name = $1 LIMIT 1`,
    [session],
  )
  return rows[0]?.token || ''
}

async function saveToken(session, token) {
  await pool.query(
    `INSERT INTO wpp_sessao (session_name, token, atualizado_em)
     VALUES ($1, $2, NOW())
     ON CONFLICT (session_name) DO UPDATE SET
       token = EXCLUDED.token,
       atualizado_em = NOW()`,
    [session, token],
  )
}

function friendlyWppError(error, baseUrl) {
  const cause = error?.cause
  const code = cause?.code || error?.code || ''
  const raw = String(error?.message || error || '')
  if (error?.name === 'AbortError' || /aborted|timeout/i.test(raw)) {
    return `Timeout ao falar com o gateway WhatsApp (${baseUrl}). Tente de novo.`
  }
  if (
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'EHOSTUNREACH' ||
    /fetch failed|Failed to fetch|ECONNREFUSED|ENOTFOUND|indisponível/i.test(raw)
  ) {
    return `Gateway WhatsApp inacessível em ${baseUrl}. Confirme se vision-check-wpp está na mesma rede Docker.`
  }
  return raw || 'Erro ao falar com o WhatsApp'
}

async function wppFetch(path, { method = 'GET', token, body, timeoutMs = 20000, quiet = false } = {}) {
  const cfg = wppConfig()
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  const url = `${cfg.baseUrl}${path}`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  let res
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })
  } catch (error) {
    const err = new Error(friendlyWppError(error, cfg.baseUrl))
    err.cause = error
    if (!quiet) logger.error('wpp', `${method} ${shortPath(path)} falhou`, err.message)
    throw err
  } finally {
    clearTimeout(timer)
  }

  const contentType = res.headers.get('content-type') || ''
  let data = null
  if (contentType.includes('image/')) {
    const buf = Buffer.from(await res.arrayBuffer())
    data = { _binary: buf.toString('base64'), _contentType: contentType }
  } else {
    const text = await res.text()
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = { raw: text }
    }
  }

  if (!res.ok) {
    const msg = data?.message || data?.error || data?.raw || `HTTP ${res.status}`
    const err = new Error(typeof msg === 'string' ? msg : JSON.stringify(msg))
    err.status = res.status
    err.data = data
    const expectedReset =
      quiet ||
      (/logout-session|close-session/i.test(path) && (res.status === 404 || res.status === 500))
    if (
      !expectedReset &&
      (method !== 'GET' || /send-message|start-session/i.test(path))
    ) {
      logger.error('wpp', `${method} ${shortPath(path)} → ${res.status}`, msg)
    }
    throw err
  }
  return data
}

function shortPath(path) {
  return String(path || '').replace(/\/api\/[^/]+/, '/api/…')
}

export async function ensureWppToken({ force = false } = {}) {
  const cfg = wppConfig()
  if (!cfg.enabled) throw new Error('WhatsApp desabilitado (WPP_ENABLED=false)')
  if (!cfg.secretKey) throw new Error('WPP_SECRET_KEY não configurada')

  if (!force) {
    if (cfg.tokenEnv) return cfg.tokenEnv
    const stored = await getStoredToken(cfg.session)
    if (stored) return stored
  }

  const data = await wppFetch(`/api/${cfg.session}/${cfg.secretKey}/generate-token`, {
    method: 'POST',
    timeoutMs: 15000,
  })

  const token = data?.token || data?.full || data?.data?.token
  if (!token) throw new Error('Falha ao gerar token do WPP')
  await saveToken(cfg.session, token)
  return token
}

async function withTokenRetry(fn) {
  let token = await ensureWppToken()
  try {
    return await fn(token)
  } catch (error) {
    if (error?.status === 401 || error?.status === 403) {
      token = await ensureWppToken({ force: true })
      return fn(token)
    }
    throw error
  }
}

function isConnectedPayload(data) {
  if (!data || typeof data !== 'object') return false
  // boolean explícito tem prioridade
  if (data.status === false || data.connected === false) return false
  if (data.status === true || data.connected === true) return true

  const msg = String(data.message || data.status || data.state || '')
    .toLowerCase()
    .trim()

  // "Disconnected" contém "connected" — não usar includes('connected')
  if (
    !msg ||
    msg.includes('disconnect') ||
    msg.includes('closed') ||
    msg.includes('notlogged') ||
    msg.includes('browserclose') ||
    msg === 'qrcode' ||
    msg === 'desconnected'
  ) {
    return false
  }

  return (
    msg === 'connected' ||
    msg === 'islogged' ||
    msg === 'logged' ||
    msg === 'main' ||
    msg === 'success' ||
    msg === 'inchat'
  )
}

let lastWppConnected = null

export async function getWppStatus() {
  const cfg = wppConfig()
  if (!cfg.enabled) {
    return { enabled: false, connected: false, status: 'disabled', message: 'WPP_ENABLED=false' }
  }

  try {
    const data = await withTokenRetry(async (token) => {
      let check = null
      try {
        check = await wppFetch(`/api/${cfg.session}/check-connection-session`, {
          token,
          timeoutMs: 12000,
        })
        if (isConnectedPayload(check)) {
          return {
            connected: true,
            status: 'CONNECTED',
            qrcode: null,
            raw: check,
            message: 'Sessão ativa. Copie a mensagem na aba WhatsApp.',
          }
        }
      } catch {
        /* cai no status-session */
      }

      const statusData = await wppFetch(`/api/${cfg.session}/status-session`, {
        token,
        timeoutMs: 12000,
      })
      const status = String(statusData?.status || statusData?.state || statusData?.message || 'unknown')
      const upper = status.toUpperCase()
      const connected =
        isConnectedPayload(statusData) ||
        (upper === 'CONNECTED' ||
          upper === 'ISLOGGED' ||
          upper === 'MAIN' ||
          upper === 'SUCCESS' ||
          upper === 'INCHAT')

      return {
        connected,
        status,
        qrcode: connected ? null : normalizarQr(statusData?.qrcode || statusData?.urlcode),
        raw: { check, status: statusData },
        message: connected
          ? 'Sessão ativa. Copie a mensagem na aba WhatsApp.'
          : 'Sessão desconectada. Clique em Conectar / QR.',
      }
    })

    if (lastWppConnected !== data.connected) {
      lastWppConnected = data.connected
      logger.info(
        'wpp',
        data.connected ? 'WhatsApp CONECTADO' : 'WhatsApp DESCONECTADO',
        { status: data.status },
      )
    }

    return {
      enabled: true,
      connected: data.connected,
      status: data.status,
      qrcode: data.qrcode || undefined,
      message: data.message,
      session: cfg.session,
      baseUrl: cfg.baseUrl,
      publicAppUrl: cfg.publicAppUrl,
      raw: data.raw,
    }
  } catch (error) {
    logger.error('wpp', 'Falha ao consultar status', error.message)
    return {
      enabled: true,
      connected: false,
      status: 'error',
      message: error.message,
      session: cfg.session,
      baseUrl: cfg.baseUrl,
      publicAppUrl: cfg.publicAppUrl,
    }
  }
}

async function resetWppSession(token, session) {
  for (const path of [
    `/api/${session}/logout-session`,
    `/api/${session}/close-session`,
  ]) {
    try {
      await wppFetch(path, { method: 'POST', token, timeoutMs: 20000, quiet: true })
    } catch {
      /* sessão já fechada — esperado */
    }
  }
  await sleep(1500)
}

/** Fecha sessão CLOSED e inicia de novo para obter QR. */
export async function startWppSession({ force = false } = {}) {
  const cfg = wppConfig()

  return withTokenRetry(async (token) => {
    logger.info('wpp', force ? 'A reiniciar sessão (force)…' : 'A conectar sessão…')

    const check = await wppFetch(`/api/${cfg.session}/check-connection-session`, {
      token,
      timeoutMs: 15000,
    }).catch(() => null)

    if (!force && isConnectedPayload(check)) {
      logger.info('wpp', 'WhatsApp CONECTADO')
      lastWppConnected = true
      return {
        alreadyConnected: true,
        connected: true,
        qrcode: null,
        message: 'Já conectado.',
      }
    }

    const estado = await wppFetch(`/api/${cfg.session}/status-session`, {
      token,
      timeoutMs: 15000,
    }).catch(() => null)

    const status = String(estado?.status || 'UNKNOWN').toUpperCase()

    if (
      !force &&
      (isConnectedPayload(estado) ||
        status === 'CONNECTED' ||
        status === 'ISLOGGED' ||
        status === 'INCHAT')
    ) {
      logger.info('wpp', 'WhatsApp CONECTADO')
      lastWppConnected = true
      return {
        alreadyConnected: true,
        connected: true,
        qrcode: null,
        message: 'Já conectado.',
      }
    }

    const qrExistente = normalizarQr(estado?.qrcode || estado?.urlcode)
    if (qrExistente && !force && (status === 'QRCODE' || status === 'QR')) {
      return {
        connected: false,
        qrcode: qrExistente,
        status,
        message: 'Escaneie o QR agora (expira em ~40s). Se falhar, use Reiniciar sessão.',
      }
    }

    // CLOSED / stale: logout + close limpa o Chromium e evita "check your connection"
    await resetWppSession(token, cfg.session)

    try {
      const started = await wppFetch(`/api/${cfg.session}/start-session`, {
        method: 'POST',
        token,
        body: { waitQrCode: true },
        timeoutMs: 90000,
      })
      const qrStart = normalizarQr(started?.qrcode || started?.urlcode)
      if (isConnectedPayload(started)) {
        lastWppConnected = true
        logger.info('wpp', 'WhatsApp CONECTADO')
        return { connected: true, qrcode: null, message: 'Conectado com sucesso.', raw: started }
      }
      if (qrStart) {
        logger.info('wpp', 'QR gerado — escaneie agora')
        return {
          connected: false,
          qrcode: qrStart,
          message: 'Escaneie o QR agora. Se o telemóvel disser "check your connection", clique em Reiniciar sessão e escaneie o QR novo.',
          raw: started,
        }
      }
    } catch (error) {
      logger.error('wpp', 'Falha ao iniciar sessão', error.message)
    }

    for (let i = 0; i < 30; i += 1) {
      await sleep(2000)

      const again = await wppFetch(`/api/${cfg.session}/check-connection-session`, {
        token,
        timeoutMs: 10000,
      }).catch(() => null)
      if (isConnectedPayload(again)) {
        lastWppConnected = true
        logger.info('wpp', 'WhatsApp CONECTADO')
        return { connected: true, qrcode: null, message: 'Conectado com sucesso.' }
      }

      try {
        const st = await wppFetch(`/api/${cfg.session}/status-session`, {
          token,
          timeoutMs: 12000,
        })
        const qr = normalizarQr(st?.qrcode || st?.urlcode)
        if (qr) {
          if (i === 0 || i % 5 === 0) logger.info('wpp', 'QR disponível — escaneie agora')
          return {
            connected: false,
            qrcode: qr,
            message: 'Escaneie o QR agora. Se falhar no telemóvel, use Reiniciar sessão.',
            raw: st,
          }
        }

        const q = await wppFetch(`/api/${cfg.session}/qrcode-session`, {
          token,
          timeoutMs: 15000,
        }).catch(() => null)

        if (q?._binary) {
          logger.info('wpp', 'QR disponível — escaneie agora')
          return {
            connected: false,
            qrcode: `data:${q._contentType || 'image/png'};base64,${q._binary}`,
            message: 'Escaneie o QR agora.',
          }
        }
        const qr2 = normalizarQr(q?.qrcode || q?.urlcode || q?.base64Qrcode)
        if (qr2) {
          logger.info('wpp', 'QR disponível — escaneie agora')
          return { connected: false, qrcode: qr2, message: 'Escaneie o QR agora.' }
        }
      } catch {
        /* próxima tentativa */
      }
    }

    logger.error('wpp', 'Não foi possível obter QR')
    return {
      connected: false,
      qrcode: null,
      message:
        'Não foi possível obter o QR. Confirme se vision-check-wpp está no ar e clique em Reiniciar sessão.',
    }
  })
}


export async function getWppQr() {
  const cfg = wppConfig()
  return withTokenRetry(async (token) => {
    // 1) status pode já trazer QR
    try {
      const statusData = await wppFetch(`/api/${cfg.session}/status-session`, {
        token,
        timeoutMs: 12000,
      })
      const fromStatus = normalizarQr(statusData?.qrcode || statusData?.urlcode)
      if (fromStatus) return { qrcode: fromStatus, status: statusData?.status, ...statusData }
    } catch {
      /* continua */
    }

    // 2) endpoint dedicado (pode ser imagem binária)
    for (let i = 0; i < 8; i += 1) {
      try {
        const data = await wppFetch(`/api/${cfg.session}/qrcode-session`, {
          token,
          timeoutMs: 15000,
        })
        if (data?._binary) {
          return {
            qrcode: `data:${data._contentType};base64,${data._binary}`,
            status: 'QRCODE',
          }
        }
        const qr = normalizarQr(data?.qrcode || data?.urlcode || data?.base64Qrcode)
        if (qr) return { ...data, qrcode: qr }
      } catch {
        /* próxima tentativa */
      }
      if (i < 7) await sleep(2000)
    }
    return { qrcode: null, message: 'QR ainda não disponível — clique em Conectar / QR' }
  })
}

async function checkNumberStatus(token, phone) {
  const cfg = wppConfig()
  try {
    const data = await wppFetch(`/api/${cfg.session}/check-number-status/${phone}`, {
      token,
      timeoutMs: 10000,
      quiet: true,
    })
    if (data?.response?.numberExists === false) return phone
    const resolved = data?.response?.id || data?.id
    const serialized =
      typeof resolved === 'object' && resolved?._serialized
        ? resolved._serialized
        : typeof resolved === 'string'
          ? resolved
          : null
    if (serialized && (serialized.endsWith('@c.us') || serialized.endsWith('@g.us'))) {
      return serialized
    }
  } catch {
    /* segue com o número original */
  }
  return phone
}

/**
 * Envio no padrão FreeControl: com WPP_SKIP_NUMBER_CHECK=true
 * só dígitos (sem check-number / LID) — evita timeout em números PT etc.
 */
export async function sendWppMessage(phone, message) {
  const cfg = wppConfig()
  if (!cfg.enabled) throw new Error('WhatsApp desabilitado (WPP_ENABLED=false)')

  const skipCheck = !['0', 'false', 'no'].includes(
    String(process.env.WPP_SKIP_NUMBER_CHECK ?? 'true').toLowerCase(),
  )

  let normalized = normalizePhoneBR(phone)
  if (!normalized || normalized.length < 10) {
    throw new Error(`Telefone inválido: ${phone}`)
  }

  logger.info('envio', `A enviar para ${normalized}${skipCheck ? ' (skip check)' : ''}…`)

  try {
    const data = await withTokenRetry(async (token) => {
      let to = normalized
      if (!skipCheck) {
        to = await checkNumberStatus(token, normalized)
      }
      return wppFetch(`/api/${cfg.session}/send-message`, {
        method: 'POST',
        token,
        body: {
          phone: to,
          message,
          isGroup: false,
          // evita esperar ACK do WhatsApp (demora / timeout no gateway)
          options: { waitForAck: false, delay: 0 },
        },
        timeoutMs: 25000,
      })
    })
    logger.info('envio', `Enviado para ${normalized}`)
    return { ok: true, phone: normalized, data }
  } catch (error) {
    logger.error('envio', `Falha ao enviar para ${normalized}`, error.message)
    if (/não está ativa|not active|session/i.test(String(error.message))) {
      throw new Error(
        'Sessão WhatsApp desconectada. Em WhatsApp → Conectar / QR, escaneie e tente de novo.',
      )
    }
    throw error
  }
}

export async function logEnvio({
  contatoId,
  usuarioId,
  departamentoId,
  telefone,
  mensagem,
  status,
  erro,
}) {
  await pool.query(
    `INSERT INTO wpp_envios
      (contato_id, usuario_id, departamento_id, telefone, mensagem, status, erro)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      contatoId || null,
      usuarioId || null,
      departamentoId || null,
      telefone,
      mensagem,
      status,
      erro || null,
    ],
  )
}
