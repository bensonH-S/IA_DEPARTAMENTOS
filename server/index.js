import 'dotenv/config'
import cors from 'cors'
import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pool, ensureSchema } from './db.js'
import { logger, ensureLogsWritable } from './logger.js'
import { asQuestion } from './question.js'
import { QUESTIONARIO_ID } from './questionario.js'
import {
  getWppQr,
  getWppStatus,
  logEnvio,
  sendWppMessage,
  startWppSession,
} from './wpp.js'
import {
  handleIncomingMessage,
  parseWebhookPayload,
  resolveDepartamentoId,
} from './conversation.js'
import {
  getUsuarioVision,
  listUsuariosVision,
  usuarioPodeReceberWpp,
} from './visionDb.js'
import {
  buildInviteMessage,
  normalizeFormThanks,
  publicBasePath,
  publicFormUrl,
} from './inviteMessage.js'
import { enqueueEnvio, getEnvioJob } from './sendQueue.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const distDir = path.join(__dirname, '..', 'dist')

const app = express()
const port = Number(process.env.PORT) || 5000
const basePath = publicBasePath()

// Em grupoalvim.com.br o /api da raiz é de outro sistema → usamos /formulario/api
app.use((req, _res, next) => {
  const prefix = `${basePath}/api`
  if (req.url === prefix || req.url.startsWith(`${prefix}/`) || req.url.startsWith(`${prefix}?`)) {
    req.url = req.url.slice(basePath.length) || '/'
  }
  next()
})

app.use(cors())
app.use(express.json({ limit: '2mb' }))
app.use((req, res, next) => {
  // Garante UTF-8 em todas as respostas JSON
  const originalJson = res.json.bind(res)
  res.json = (body) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    return originalJson(body)
  }
  next()
})

/** Regista acessos (formulário, API, erros) para diagnóstico na aba Logs */
app.use((req, res, next) => {
  const started = Date.now()
  res.on('finish', () => {
    const url = req.originalUrl || req.url || ''
    if (/\.(js|css|map|png|jpe?g|gif|ico|svg|woff2?|ttf)(\?|$)/i.test(url)) return
    if (url === '/api/health' || url.startsWith('/api/admin/logs')) return
    if (/\/api\/admin\/contatos\/envio\//i.test(url) && res.statusCode < 400) return
    // polls frequentes da aba WhatsApp (só loga se der erro)
    if (
      res.statusCode < 400 &&
      /\/api\/admin\/whatsapp\/(status|qr)(\?|$)/i.test(url)
    ) {
      return
    }

    const ip =
      String(req.headers['x-forwarded-for'] || '')
        .split(',')[0]
        .trim() ||
      req.socket?.remoteAddress ||
      '?'
    const ua = String(req.headers['user-agent'] || '').slice(0, 120)
    const ms = Date.now() - started
    const msg = `${req.method} ${url} → ${res.statusCode} ${ms}ms ip=${ip}`

    if (res.statusCode >= 500) logger.error('http', msg, { ua })
    else if (res.statusCode >= 400) logger.warn('http', msg, { ua })
    else if (/formulario|\/api\//i.test(url)) logger.info('http', msg, { ua })
    else logger.info('http', msg)
  })
  next()
})

/** Portal sem PIN — middleware mantido só para não quebrar as rotas */
function requireAdmin(_req, res, next) {
  next()
}

function slugify(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 40) || `campo_${Date.now()}`
}

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1')
    res.json({ ok: true, database: process.env.DB_NAME })
  } catch (error) {
    console.error(error)
    res.status(500).json({ ok: false, error: 'Falha ao conectar no banco' })
  }
})

app.post('/api/admin/login', (_req, res) => {
  res.json({ ok: true })
})

app.get('/api/departamentos', async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, nome, short_name AS "shortName", blurb
       FROM departamentos
       WHERE id <> $1
       ORDER BY ordem ASC`,
      [QUESTIONARIO_ID],
    )
    res.json(rows)
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Erro ao listar departamentos' })
  }
})

async function listPerguntasQuestionario() {
  const { rows } = await pool.query(
    `SELECT id, campo_id AS "campoId", label, hint, tipo AS type,
            obrigatorio AS required, opcoes AS options, placeholder, ordem
     FROM perguntas
     WHERE departamento_id = $1 AND ativo = true
     ORDER BY ordem ASC, criado_em ASC`,
    [QUESTIONARIO_ID],
  )
  return rows.map((r) => ({
    id: r.campoId,
    dbId: r.id,
    label: asQuestion(r.label),
    hint: r.hint || undefined,
    type: r.type,
    required: r.required,
    options: r.options || undefined,
    placeholder: r.placeholder || undefined,
    ordem: r.ordem,
  }))
}

app.get('/api/perguntas', async (_req, res) => {
  try {
    res.json(await listPerguntasQuestionario())
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Erro ao listar perguntas' })
  }
})

app.get('/api/departamentos/:id/perguntas', async (_req, res) => {
  try {
    // Sempre o questionário único (compatível com links antigos /formulario/:id)
    res.json(await listPerguntasQuestionario())
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Erro ao listar perguntas' })
  }
})

app.post('/api/respostas', async (req, res) => {
  try {
    const { departamentoId, nome, contato, unidade, respostas } = req.body ?? {}

    if (!respostas || typeof respostas !== 'object') {
      logger.warn('form', 'POST /api/respostas rejeitado — dados incompletos')
      res.status(400).json({ error: 'Dados incompletos' })
      return
    }

    const deptId = await resolveDepartamentoId(
      respostas.setor || departamentoId,
      departamentoId && departamentoId !== QUESTIONARIO_ID ? departamentoId : QUESTIONARIO_ID,
    )

    const { rows } = await pool.query(
      `INSERT INTO respostas (departamento_id, nome, contato, unidade, respostas)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       RETURNING id, criado_em AS "criadoEm"`,
      [
        deptId,
        nome ?? null,
        contato ?? null,
        unidade ?? (typeof respostas.unidade === 'string' ? respostas.unidade : null),
        JSON.stringify(respostas),
      ],
    )

    logger.info('form', `Resposta salva id=${rows[0].id}`, {
      nome: nome || respostas.nome || null,
      contato: contato || respostas.contato || null,
      setor: respostas.setor || deptId,
    })
    res.status(201).json({ ok: true, ...rows[0] })
  } catch (error) {
    logger.error('form', 'Erro ao salvar resposta', error.message)
    console.error(error)
    res.status(500).json({ error: 'Erro ao salvar resposta' })
  }
})

// ——— Admin: perguntas ———
app.get('/api/admin/perguntas', requireAdmin, async (req, res) => {
  try {
    const dept = req.query.departamento || QUESTIONARIO_ID
    const { rows } = await pool.query(
      `SELECT p.id, p.departamento_id AS "departamentoId",
              COALESCE(d.nome, 'Geral') AS "departamentoNome",
             p.campo_id AS "campoId", p.label, p.hint, p.tipo, p.obrigatorio,
             p.opcoes, p.placeholder, p.ordem, p.ativo
      FROM perguntas p
      LEFT JOIN departamentos d ON d.id = p.departamento_id
      WHERE p.departamento_id = $1
      ORDER BY p.ordem ASC, p.criado_em ASC`,
      [dept],
    )
    res.json(
      rows.map((r) => ({
        ...r,
        label: asQuestion(r.label),
      })),
    )
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Erro ao listar perguntas' })
  }
})

app.post('/api/admin/perguntas', requireAdmin, async (req, res) => {
  try {
    const {
      label,
      hint,
      tipo,
      obrigatorio,
      opcoes,
      placeholder,
      ordem,
      campoId,
    } = req.body ?? {}
    const departamentoId = QUESTIONARIO_ID

    if (!label || !tipo) {
      res.status(400).json({ error: 'label e tipo são obrigatórios' })
      return
    }

    const idCampo = campoId?.trim() || `${slugify(label)}_${Date.now().toString(36)}`
    const labelFinal = asQuestion(String(label))
    const { rows: maxOrd } = await pool.query(
      `SELECT COALESCE(MAX(ordem), 0) + 1 AS next FROM perguntas WHERE departamento_id = $1`,
      [departamentoId],
    )

    const { rows } = await pool.query(
      `INSERT INTO perguntas
        (departamento_id, campo_id, label, hint, tipo, obrigatorio, opcoes, placeholder, ordem, ativo)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, true)
       RETURNING id, campo_id AS "campoId"`,
      [
        departamentoId,
        idCampo,
        labelFinal,
        hint || null,
        tipo,
        !!obrigatorio,
        opcoes?.length ? JSON.stringify(opcoes) : null,
        placeholder || null,
        ordem ?? maxOrd[0].next,
      ],
    )
    res.status(201).json(rows[0])
  } catch (error) {
    console.error(error)
    if (error.code === '23505') {
      res.status(409).json({ error: 'Já existe uma pergunta com esse campo_id neste departamento' })
      return
    }
    res.status(500).json({ error: 'Erro ao criar pergunta' })
  }
})

app.put('/api/admin/perguntas/:id', requireAdmin, async (req, res) => {
  try {
    const { label, hint, tipo, obrigatorio, opcoes, placeholder, ordem, ativo } = req.body ?? {}
    const labelFinal = label != null ? asQuestion(String(label)) : null
    const { rows } = await pool.query(
      `UPDATE perguntas SET
         label = COALESCE($2, label),
         hint = COALESCE($3, hint),
         tipo = COALESCE($4, tipo),
         obrigatorio = COALESCE($5, obrigatorio),
         opcoes = COALESCE($6::jsonb, opcoes),
         placeholder = COALESCE($7, placeholder),
         ordem = COALESCE($8, ordem),
         ativo = COALESCE($9, ativo)
       WHERE id = $1
       RETURNING id`,
      [
        req.params.id,
        labelFinal,
        hint === undefined ? null : hint,
        tipo ?? null,
        obrigatorio === undefined ? null : !!obrigatorio,
        opcoes === undefined ? null : JSON.stringify(opcoes),
        placeholder === undefined ? null : placeholder,
        ordem ?? null,
        ativo === undefined ? null : !!ativo,
      ],
    )
    if (!rows.length) {
      res.status(404).json({ error: 'Pergunta não encontrada' })
      return
    }
    res.json({ ok: true })
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Erro ao atualizar pergunta' })
  }
})

app.delete('/api/admin/perguntas/:id', requireAdmin, async (req, res) => {
  try {
    await pool.query(`DELETE FROM perguntas WHERE id = $1`, [req.params.id])
    res.json({ ok: true })
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Erro ao excluir pergunta' })
  }
})

app.get('/api/admin/whatsapp/mensagem', requireAdmin, async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT valor FROM app_meta WHERE chave = 'wpp_mensagem_convite'`,
    )
    res.json({ message: rows[0]?.valor || null })
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Erro ao ler mensagem' })
  }
})

app.put('/api/admin/whatsapp/mensagem', requireAdmin, async (req, res) => {
  try {
    const message = String(req.body?.message ?? '').trim()
    if (!message) {
      res.status(400).json({ error: 'Mensagem vazia' })
      return
    }
    await pool.query(
      `INSERT INTO app_meta (chave, valor, atualizado_em)
       VALUES ('wpp_mensagem_convite', $1, NOW())
       ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = NOW()`,
      [message],
    )
    res.json({ ok: true })
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Erro ao salvar mensagem' })
  }
})

async function readFormThanksFromDb() {
  const { rows } = await pool.query(
    `SELECT valor FROM app_meta WHERE chave = 'form_mensagem_final'`,
  )
  const raw = rows[0]?.valor
  if (!raw) return normalizeFormThanks(null)
  try {
    return normalizeFormThanks(JSON.parse(raw))
  } catch {
    return normalizeFormThanks(null)
  }
}

app.get('/api/formulario/mensagem-final', async (_req, res) => {
  try {
    res.json({ message: await readFormThanksFromDb() })
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Erro ao ler mensagem final' })
  }
})

app.get('/api/admin/whatsapp/mensagem-final', requireAdmin, async (_req, res) => {
  try {
    res.json({ message: await readFormThanksFromDb() })
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Erro ao ler mensagem final' })
  }
})

app.put('/api/admin/whatsapp/mensagem-final', requireAdmin, async (req, res) => {
  try {
    const message = normalizeFormThanks(req.body?.message ?? req.body)
    await pool.query(
      `INSERT INTO app_meta (chave, valor, atualizado_em)
       VALUES ('form_mensagem_final', $1, NOW())
       ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = NOW()`,
      [JSON.stringify(message)],
    )
    res.json({ ok: true, message })
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Erro ao salvar mensagem final' })
  }
})

// ——— Admin: respostas ———
app.get('/api/admin/respostas', requireAdmin, async (req, res) => {
  try {
    const dept = req.query.departamento
    const params = []
    let sql = `
      SELECT r.id, r.departamento_id AS "departamentoId", d.nome AS "departamentoNome",
             r.nome, r.contato, r.unidade, r.respostas, r.criado_em AS "criadoEm"
      FROM respostas r
      JOIN departamentos d ON d.id = r.departamento_id`
    if (dept) {
      params.push(dept)
      sql += ` WHERE r.departamento_id = $1`
    }
    sql += ` ORDER BY r.criado_em DESC`
    const { rows } = await pool.query(sql, params)
    res.json(rows)
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Erro ao listar respostas' })
  }
})

app.delete('/api/admin/respostas/:id', requireAdmin, async (req, res) => {
  try {
    await pool.query(`DELETE FROM respostas WHERE id = $1`, [req.params.id])
    res.json({ ok: true })
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Erro ao excluir resposta' })
  }
})

// ——— Admin: contatos (usuarios do vision_check_dev) ———
app.get('/api/admin/contatos', requireAdmin, async (req, res) => {
  try {
    const q = String(req.query.q || '')
    const soElegiveis = req.query.elegiveis === '1' || req.query.elegiveis === 'true'
    const rows = await listUsuariosVision({ q, soElegiveis })
    res.json(rows)
  } catch (error) {
    console.error(error)
    res.status(500).json({
      error: error.message || 'Erro ao listar usuários do Vision Check',
    })
  }
})

function applyInvitePlaceholders(text, nome) {
  const url = publicFormUrl()
  return String(text || '')
    .replace(/\{nome\}/gi, nome || 'Colaborador')
    .replace(/\{link\}/gi, url)
    .replace(/https?:\/\/[^\s<>"']+\/formulario\/?/gi, url)
}

async function resolveInviteText(nome, customMessage) {
  if (customMessage?.trim()) {
    return applyInvitePlaceholders(customMessage.trim(), nome)
  }
  const { rows } = await pool.query(
    `SELECT valor FROM app_meta WHERE chave = 'wpp_mensagem_convite'`,
  )
  const saved = rows[0]?.valor?.trim()
  if (saved) {
    return applyInvitePlaceholders(saved, nome)
  }
  return buildInviteMessage(publicFormUrl(), nome)
}

async function enviarFormularioParaUsuario(idUsuario, customMessage) {
  const usuario = await getUsuarioVision(idUsuario)
  const check = usuarioPodeReceberWpp(usuario)
  if (!check.ok) {
    return {
      ok: false,
      id: idUsuario,
      nome: usuario?.nome || String(idUsuario),
      error: check.reason,
    }
  }

  const mensagem = await resolveInviteText(usuario.nome, customMessage)
  try {
    const result = await sendWppMessage(usuario.telefone, mensagem)
    await logEnvio({
      usuarioId: usuario.id,
      telefone: result.phone || usuario.telefone,
      mensagem,
      status: 'enviado',
    })
    logger.info('envio', `Formulário enviado para ${usuario.nome} (${result.phone})`)
    return {
      ok: true,
      id: usuario.id,
      nome: usuario.nome,
      telefone: result.phone,
    }
  } catch (error) {
    await logEnvio({
      usuarioId: usuario.id,
      telefone: usuario.telefone,
      mensagem,
      status: 'erro',
      erro: error.message,
    })
    logger.error('envio', `Falha para ${usuario.nome}`, error.message)
    return {
      ok: false,
      id: usuario.id,
      nome: usuario.nome,
      telefone: usuario.telefone,
      error: error.message,
    }
  }
}

app.post('/api/admin/contatos/enviar-lote', requireAdmin, async (req, res) => {
  try {
    const status = await getWppStatus()
    if (!status.connected) {
      res.status(409).json({
        error: 'WhatsApp desconectado. Conecte na aba WhatsApp antes de enviar.',
      })
      return
    }

    const ids = Array.isArray(req.body?.ids)
      ? req.body.ids.map((x) => Number(x)).filter((n) => Number.isFinite(n))
      : []
    const message = req.body?.message

    let destinos = ids
    if (!destinos.length) {
      const elegiveis = await listUsuariosVision({ soElegiveis: true })
      destinos = elegiveis.map((u) => u.id)
    }

    if (!destinos.length) {
      res.status(400).json({ error: 'Nenhum destinatário elegível' })
      return
    }

    const jobIds = []
    for (const id of destinos) {
      const usuario = await getUsuarioVision(id)
      const label = usuario?.nome || String(id)
      const { jobId } = enqueueEnvio(label, () =>
        enviarFormularioParaUsuario(id, message),
      )
      jobIds.push(jobId)
    }

    res.json({ ok: true, jobIds, total: jobIds.length })
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: error.message || 'Erro no envio em lote' })
  }
})

app.get('/api/admin/contatos/envio/:jobId', requireAdmin, (req, res) => {
  const job = getEnvioJob(String(req.params.jobId))
  if (!job) {
    res.status(404).json({ error: 'Envio não encontrado' })
    return
  }
  res.json({
    status: job.status,
    nome: job.nome,
    error: job.error || null,
  })
})

app.post('/api/admin/contatos/:id/enviar', requireAdmin, async (req, res) => {
  try {
    const status = await getWppStatus()
    if (!status.connected) {
      res.status(409).json({
        error: 'WhatsApp desconectado. Conecte na aba WhatsApp antes de enviar.',
      })
      return
    }

    const id = Number(req.params.id)
    const usuario = await getUsuarioVision(id)
    const check = usuarioPodeReceberWpp(usuario)
    if (!check.ok) {
      res.status(400).json({
        ok: false,
        id,
        nome: usuario?.nome || String(id),
        error: check.reason,
      })
      return
    }

    const { jobId } = enqueueEnvio(usuario.nome || String(id), () =>
      enviarFormularioParaUsuario(id, req.body?.message),
    )

    res.json({
      ok: true,
      jobId,
      id: usuario.id,
      nome: usuario.nome,
    })
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: error.message || 'Erro ao enviar' })
  }
})

// ——— Admin: WhatsApp (wppconnect) ———
app.get('/api/admin/whatsapp/status', requireAdmin, async (_req, res) => {
  try {
    const status = await getWppStatus()
    res.json(status)
  } catch (error) {
    logger.error('wpp', 'Falha ao consultar status', error.message)
    res.status(500).json({ error: error.message || 'Erro no status WhatsApp' })
  }
})

app.post('/api/admin/whatsapp/start', requireAdmin, async (req, res) => {
  try {
    const force = req.body?.force === true
    const data = await startWppSession({ force })
    res.json({ ok: true, ...data })
  } catch (error) {
    logger.error('wpp', 'Erro ao conectar', error.message)
    res.status(500).json({ error: error.message || 'Erro ao iniciar sessão' })
  }
})

app.get('/api/admin/whatsapp/qr', requireAdmin, async (_req, res) => {
  try {
    const data = await getWppQr()
    res.json(data)
  } catch (error) {
    logger.error('wpp', 'Erro ao obter QR', error.message)
    res.status(500).json({ error: error.message || 'Erro ao obter QR' })
  }
})

app.delete('/api/admin/logs', requireAdmin, (_req, res) => {
  try {
    ensureLogsWritable()
    logger.clear()
    res.json({ ok: true })
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: error.message || 'Erro ao limpar logs' })
  }
})

app.get('/api/admin/logs', requireAdmin, (req, res) => {
  try {
    const raw = req.query.lines
    const lines = Number(Array.isArray(raw) ? raw[0] : raw) || 200
    ensureLogsWritable()
    res.json({
      text: logger.readTail(lines) || '',
      file: logger.file,
      dir: logger.dir,
    })
  } catch (error) {
    res.status(500).json({ error: error.message || 'Erro ao ler logs' })
  }
})

/** Webhook wppconnect — respostas da conversa */
app.post('/api/wpp/webhook', async (req, res) => {
  try {
    const secret = process.env.WPP_WEBHOOK_SECRET
    if (secret) {
      const header =
        req.headers['x-webhook-secret'] ||
        req.headers['x-wpp-secret'] ||
        req.query.secret
      // aceita sem header se o gateway não enviar; valida só quando vier
      if (header && header !== secret) {
        res.status(401).json({ error: 'webhook secret inválido' })
        return
      }
    }

    const parsed = parseWebhookPayload(req.body)
    if (!parsed.telefone || !parsed.texto) {
      res.json({ ok: true, ignored: true })
      return
    }

    const result = await handleIncomingMessage(parsed)
    res.json({ ok: true, ...result })
  } catch (error) {
    logger.error('conversa', 'Erro no webhook', error.message)
    res.status(500).json({ error: error.message || 'Erro no webhook' })
  }
})

// Assets e SPA sob /formulario/… (Vite base)
app.use(basePath, express.static(distDir, { index: false }))

function sendSpa(_req, res) {
  const indexHtml = path.join(distDir, 'index.html')
  if (!fs.existsSync(indexHtml)) {
    res
      .status(503)
      .type('html')
      .send(
        '<!doctype html><meta charset="utf-8"><title>App</title><p>Frontend ausente. Rebuild: <code>docker compose up -d --build</code></p>',
      )
    return
  }
  try {
    let html = fs.readFileSync(indexHtml, 'utf8')
    // Origin completo (ex. sytes) OU path /formulario → pedidos vão para /formulario/api
    const apiBase =
      String(process.env.PUBLIC_API_ORIGIN || '').trim().replace(/\/$/, '') || basePath
    const safe = JSON.stringify(apiBase)
    if (html.includes('__IA_API_BASE__')) {
      html = html.replace(
        /window\.__IA_API_BASE__\s*=\s*[^<;]+;?/,
        `window.__IA_API_BASE__=${safe};`,
      )
    } else {
      html = html.replace(
        /<\/head>/i,
        `<script>window.__IA_API_BASE__=${safe};</script></head>`,
      )
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0')
    res.setHeader('Pragma', 'no-cache')
    res.setHeader('Expires', '0')
    res.send(html)
  } catch (err) {
    console.error(err)
    res.sendFile(indexHtml)
  }
}

// URLs antigas na raiz → /formulario/…
const legacyAdmin = ['whatsapp', 'contatos', 'respostas', 'logs']
for (const slug of legacyAdmin) {
  app.get(`/${slug}`, (_req, res) => {
    res.redirect(302, `${basePath}/${slug}`)
  })
}
app.get('/formulario-admin', (_req, res) => {
  res.redirect(302, `${basePath}/admin`)
})
app.get('/portal', (_req, res) => {
  res.redirect(302, `${basePath}/admin`)
})
app.get('/perguntas', (_req, res) => {
  res.redirect(302, `${basePath}/admin`)
})


function isApiRequest(req) {
  const u = String(req.originalUrl || req.url || '')
  return u.includes('/api/') || /\/api(\?|$)/.test(u)
}

app.get([basePath, `${basePath}/`, `${basePath}{*path}`], (req, res, next) => {
  if (isApiRequest(req)) return next()
  return sendSpa(req, res)
})

app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next()
  if (isApiRequest(req)) return next()
  if (req.path === basePath || req.path.startsWith(`${basePath}/`)) {
    return sendSpa(req, res)
  }
  next()
})

app.use((err, _req, res, _next) => {
  logger.error('http', 'Erro não tratado', err?.message || String(err))
  if (!res.headersSent) {
    res.status(500).json({ error: err?.message || 'Erro interno' })
  }
})

async function start() {
  await ensureSchema()
  logger.info('boot', `API na porta ${port}`)
  app.listen(port, '0.0.0.0', () => {
    console.log(`API ia_departament em http://0.0.0.0:${port}`)
  })
}

start().catch((error) => {
  logger.error('boot', 'Falha ao iniciar API', error.message)
  console.error('Falha ao iniciar API:', error)
  process.exit(1)
})
