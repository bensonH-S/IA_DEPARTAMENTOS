import { pool } from './db.js'
import { normalizePhoneBR, sendWppMessage, sleep } from './wpp.js'
import { logger } from './logger.js'
import { asQuestion } from './question.js'
import { QUESTIONARIO_ID } from './questionario.js'

export async function loadPerguntasQuestionario() {
  const { rows } = await pool.query(
    `SELECT campo_id AS "campoId", label, hint, tipo, obrigatorio, opcoes, placeholder, ordem
     FROM perguntas
     WHERE departamento_id = $1 AND ativo = true
     ORDER BY ordem ASC, criado_em ASC`,
    [QUESTIONARIO_ID],
  )
  return rows.map((r) => ({
    id: r.campoId,
    label: r.label,
    hint: r.hint,
    type: r.tipo,
    required: r.obrigatorio,
    options: r.opcoes || [],
    placeholder: r.placeholder,
  }))
}

/** @deprecated use loadPerguntasQuestionario */
export async function loadPerguntasDepartamento(_departamentoId) {
  return loadPerguntasQuestionario()
}

export async function resolveDepartamentoId(setor, fallback = QUESTIONARIO_ID) {
  const valor = String(setor || '').trim()
  if (!valor) return fallback
  const { rows } = await pool.query(
    `SELECT id FROM departamentos
     WHERE id <> $2
       AND (nome ILIKE $1 OR short_name ILIKE $1 OR id = lower($1))
     LIMIT 1`,
    [valor, QUESTIONARIO_ID],
  )
  return rows[0]?.id || fallback
}

export function formatQuestionMessage(pergunta, index, total) {
  const n = index + 1
  const lines = [`*${n}/${total}* ${asQuestion(pergunta.label)}`]

  if (pergunta.type === 'scale') {
    const opts = pergunta.options?.length ? pergunta.options : ['1', '2', '3', '4', '5']
    lines.push('')
    lines.push(`Responda com um número: ${opts.join(' · ')}`)
    if (pergunta.hint) lines.push(`_(${pergunta.hint})_`)
  } else if (pergunta.type === 'multiselect' || pergunta.type === 'select') {
    const opts = pergunta.options || []
    lines.push('')
    opts.forEach((o, i) => lines.push(`${i + 1}) ${o}`))
    lines.push('')
    if (pergunta.type === 'multiselect') {
      lines.push('_Responda com os números separados por vírgula (ex: 1, 3)_')
    } else {
      lines.push('_Responda com o número da opção_')
    }
  } else {
    lines.push('')
    lines.push('_Responda e envie a mensagem_')
  }

  return lines.join('\n')
}

export function formatIntroMessage(nome, _departamentoNome, total) {
  const saudacao = nome ? `Olá, ${nome}! 👋` : 'Olá! 👋'
  const qtd = Number(total) || 0
  const palavra = qtd === 1 ? 'pergunta' : 'perguntas'
  return [
    saudacao,
    '',
    `Sou a *Informática* do Grupo Alvim.`,
    `Vamos realizar *${qtd} ${palavra}* para entender como Agentes de IA podem ajudar no seu departamento.`,
    '',
    'Responda cada pergunta e envie a resposta aqui no chat.',
  ].join('\n')
}

export function formatThanksMessage(nome, _departamentoNome) {
  const quem = nome || 'você'
  return [
    `Pronto, ${quem}! ✅`,
    '',
    'Recebi as suas respostas. Já guardei tudo para entender melhor a sua rotina e preparar um apoio mais útil no dia a dia.',
    'Pode ficar tranquilo — eu fiquei com o registo.',
  ].join('\n')
}

function parseAnswer(pergunta, text) {
  const raw = String(text || '').trim()
  if (!raw) return { ok: false, error: 'Não entendi. Pode responder de novo?' }

  if (pergunta.type === 'scale') {
    const opts = pergunta.options?.length ? pergunta.options : ['1', '2', '3', '4', '5']
    const match = opts.find((o) => o === raw || o.startsWith(raw) || raw.startsWith(String(o).charAt(0)))
    const num = raw.match(/\d+/)?.[0]
    if (match) return { ok: true, value: match }
    if (num && opts.some((o) => String(o).includes(num))) {
      return { ok: true, value: opts.find((o) => String(o).includes(num)) || num }
    }
    return { ok: false, error: `Responda com um destes: ${opts.join(', ')}` }
  }

  if (pergunta.type === 'select') {
    const opts = pergunta.options || []
    const num = Number(raw)
    if (Number.isInteger(num) && num >= 1 && num <= opts.length) {
      return { ok: true, value: opts[num - 1] }
    }
    const found = opts.find((o) => o.toLowerCase() === raw.toLowerCase())
    if (found) return { ok: true, value: found }
    return { ok: false, error: `Responda com o número (1 a ${opts.length}) ou o texto da opção.` }
  }

  if (pergunta.type === 'multiselect') {
    const opts = pergunta.options || []
    const nums = raw.split(/[,;\s]+/).map((x) => Number(x.trim())).filter((n) => Number.isInteger(n) && n >= 1 && n <= opts.length)
    if (nums.length) {
      return { ok: true, value: [...new Set(nums)].map((n) => opts[n - 1]) }
    }
    const selected = opts.filter((o) => raw.toLowerCase().includes(o.toLowerCase()))
    if (selected.length) return { ok: true, value: selected }
    return { ok: false, error: 'Responda com os números das opções, separados por vírgula (ex: 1, 3).' }
  }

  return { ok: true, value: raw }
}

export async function startConversation(contato) {
  const perguntas = await loadPerguntasQuestionario()
  if (!perguntas.length) {
    throw new Error('Não há perguntas ativas no questionário')
  }

  const phone = normalizePhoneBR(contato.telefone)
  if (!phone) throw new Error('Telefone inválido')

  // Encerra conversas ativas anteriores deste número
  await pool.query(
    `UPDATE wpp_conversas SET status = 'cancelada', atualizado_em = NOW()
     WHERE telefone = $1 AND status = 'ativa'`,
    [phone],
  )

  const { rows } = await pool.query(
    `INSERT INTO wpp_conversas
      (contato_id, departamento_id, telefone, nome, departamento_nome, perguntas, passo, respostas, status)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, 0, '{}'::jsonb, 'ativa')
     RETURNING id`,
    [
      contato.id,
      contato.departamentoId || QUESTIONARIO_ID,
      phone,
      contato.nome,
      contato.departamentoNome || 'Geral',
      JSON.stringify(perguntas),
    ],
  )

  const conversaId = rows[0].id
  const intro = formatIntroMessage(contato.nome, contato.departamentoNome, perguntas.length)
  const first = formatQuestionMessage(perguntas[0], 0, perguntas.length)

  await sendWppMessage(phone, intro)
  await sleep(800)
  await sendWppMessage(phone, first)

  logger.info(
    'conversa',
    `Iniciada com ${contato.nome || phone} — ${perguntas.length} perguntas (questionário geral)`,
  )

  return { conversaId, phone, total: perguntas.length }
}

export async function handleIncomingMessage({ telefone, texto, fromMe }) {
  if (fromMe) return { ignored: true, reason: 'fromMe' }

  const phone = normalizePhoneBR(telefone)
  if (!phone || !texto?.trim()) return { ignored: true, reason: 'empty' }

  const { rows } = await pool.query(
    `SELECT * FROM wpp_conversas
     WHERE telefone = $1 AND status = 'ativa'
     ORDER BY atualizado_em DESC
     LIMIT 1`,
    [phone],
  )
  const conversa = rows[0]
  if (!conversa) return { ignored: true, reason: 'no_active_conversation' }

  const perguntas = conversa.perguntas || []
  const passo = Number(conversa.passo) || 0
  const pergunta = perguntas[passo]
  if (!pergunta) return { ignored: true, reason: 'no_question' }

  const textoLimpo = String(texto || '').trim()
  let parsed
  if (!textoLimpo && !pergunta.required) {
    if (pergunta.id === 'email') {
      const wa = String((conversa.respostas || {}).whatsapp || '').trim()
      if (!wa) {
        await sendWppMessage(phone, 'Informe WhatsApp ou e-mail para continuar.')
        return { ok: false, error: 'contato_obrigatorio' }
      }
    }
    parsed = { ok: true, value: '' }
  } else {
    parsed = parseAnswer(pergunta, texto)
  }
  if (!parsed.ok) {
    logger.info('conversa', `${conversa.nome || phone} resposta inválida na pergunta ${passo + 1}`)
    await sendWppMessage(phone, parsed.error)
    return { ok: false, error: parsed.error }
  }

  logger.info(
    'conversa',
    `${conversa.nome || phone} respondeu ${passo + 1}/${perguntas.length}: ${pergunta.label}`,
  )

  const respostas = { ...(conversa.respostas || {}), [pergunta.id]: parsed.value }
  const next = passo + 1

  if (next >= perguntas.length) {
    await pool.query(
      `UPDATE wpp_conversas
       SET respostas = $2::jsonb, passo = $3, status = 'concluida', atualizado_em = NOW()
       WHERE id = $1`,
      [conversa.id, JSON.stringify(respostas), next],
    )

    const deptId = await resolveDepartamentoId(
      respostas.setor,
      conversa.departamento_id || QUESTIONARIO_ID,
    )
    const unidade =
      typeof respostas.unidade === 'string' && respostas.unidade.trim()
        ? respostas.unidade.trim()
        : conversa.departamento_nome

    await pool.query(
      `INSERT INTO respostas (departamento_id, nome, contato, unidade, respostas)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [
        deptId,
        conversa.nome,
        conversa.telefone,
        unidade,
        JSON.stringify({
          ...respostas,
          nome: conversa.nome,
          contato: conversa.telefone,
          departamento: conversa.departamento_nome,
          origem: 'whatsapp',
        }),
      ],
    )

    await sleep(500)
    await sendWppMessage(
      phone,
      formatThanksMessage(conversa.nome, conversa.departamento_nome),
    )

    logger.info('conversa', `${conversa.nome || phone} concluiu o formulário (${conversa.departamento_nome})`)
    return { ok: true, done: true }
  }

  await pool.query(
    `UPDATE wpp_conversas
     SET respostas = $2::jsonb, passo = $3, atualizado_em = NOW()
     WHERE id = $1`,
    [conversa.id, JSON.stringify(respostas), next],
  )

  await sleep(500)
  await sendWppMessage(phone, '✓ Anotado!')
  await sleep(600)
  await sendWppMessage(
    phone,
    formatQuestionMessage(perguntas[next], next, perguntas.length),
  )

  return { ok: true, done: false, passo: next }
}

/** Extrai telefone e texto de payloads comuns do wppconnect */
export function parseWebhookPayload(body) {
  const data = body?.data || body?.payload || body || {}
  const event = String(body?.event || data?.event || '').toLowerCase()

  // Ignora eventos que não são mensagem
  if (event && !['onmessage', 'message', 'on-message'].includes(event) && body?.event) {
    // ainda tenta se tiver body/from
  }

  const fromMe = Boolean(
    data.fromMe ?? data.from_me ?? body.fromMe ?? data?.key?.fromMe,
  )

  let from =
    data.from ||
    data.author ||
    data.sender ||
    data.chatId ||
    body.from ||
    data?.key?.remoteJid ||
    ''

  from = String(from).replace(/@.*/, '').replace(/\D/g, '')

  const texto =
    data.body ||
    data.content ||
    data.message ||
    data.text ||
    body.body ||
    data?.message?.conversation ||
    data?.message?.extendedTextMessage?.text ||
    ''

  return {
    telefone: from,
    texto: String(texto || '').trim(),
    fromMe,
    event,
  }
}
