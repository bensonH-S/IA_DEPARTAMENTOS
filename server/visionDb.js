import pg from 'pg'

const { Pool } = pg

/** Banco Meridian / Vision Check — tabela usuarios (telefone_whatsapp). */
export const visionPool = new Pool({
  host: process.env.VISION_DB_HOST || process.env.DB_HOST,
  user: process.env.VISION_DB_USER || process.env.DB_USER,
  password: process.env.VISION_DB_PASS || process.env.DB_PASS,
  database: process.env.VISION_DB_NAME || 'vision_check_dev',
  port: Number(process.env.VISION_DB_PORT || process.env.DB_PORT) || 5432,
  ssl: false,
  connectionTimeoutMillis: 10000,
  options: '-c client_encoding=UTF8',
})

export async function listUsuariosVision({ q = '', soElegiveis = false } = {}) {
  const params = []
  const where = []

  if (soElegiveis) {
    where.push(`ativo = TRUE`)
    where.push(`COALESCE(notifica_whatsapp, TRUE) = TRUE`)
    where.push(`telefone_whatsapp IS NOT NULL`)
    where.push(`trim(telefone_whatsapp) <> ''`)
  }

  if (q?.trim()) {
    params.push(`%${q.trim()}%`)
    where.push(`(nome ILIKE $${params.length} OR COALESCE(cargo, '') ILIKE $${params.length} OR COALESCE(telefone_whatsapp, '') ILIKE $${params.length})`)
  }

  const sql = `
    SELECT id_usuario AS id,
           nome,
           email,
           cargo,
           ativo,
           telefone_whatsapp AS telefone,
           COALESCE(notifica_whatsapp, TRUE) AS "notificaWhatsapp",
           id_loja AS "lojaId"
    FROM usuarios
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY nome ASC
  `

  const { rows } = await visionPool.query(sql, params)
  return rows
}

export async function getUsuarioVision(idUsuario) {
  const { rows } = await visionPool.query(
    `SELECT id_usuario AS id,
            nome,
            email,
            cargo,
            ativo,
            telefone_whatsapp AS telefone,
            COALESCE(notifica_whatsapp, TRUE) AS "notificaWhatsapp",
            id_loja AS "lojaId"
     FROM usuarios
     WHERE id_usuario = $1
     LIMIT 1`,
    [idUsuario],
  )
  return rows[0] || null
}

export function usuarioPodeReceberWpp(u) {
  if (!u) return { ok: false, reason: 'Usuário não encontrado' }
  if (!u.ativo) return { ok: false, reason: 'Usuário inativo' }
  if (u.notificaWhatsapp === false) return { ok: false, reason: 'Opt-out de WhatsApp' }
  if (!u.telefone || !String(u.telefone).trim()) {
    return { ok: false, reason: 'Sem telefone_whatsapp' }
  }
  return { ok: true }
}
