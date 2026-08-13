import pg from 'pg'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'
import { asQuestion } from './question.js'
import { QUESTIONARIO_ID } from './questionario.js'

const { Pool } = pg
const __dirname = dirname(fileURLToPath(import.meta.url))

export const pool = new Pool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
  database: process.env.DB_NAME,
  port: Number(process.env.PORT_DB || process.env.DB_PORT) || 5432,
  ssl: false,
  connectionTimeoutMillis: 10000,
  options: '-c client_encoding=UTF8',
})

const DEPARTAMENTOS = [
  [
    QUESTIONARIO_ID,
    'Questionário geral',
    'Geral',
    'Perguntas genéricas para Agentes de IA nos departamentos.',
    0,
  ],
  ['rh', 'Recursos Humanos', 'RH', 'Pessoas, processos, recrutamento e clima.', 1],
  ['financeiro', 'Financeiro', 'Financeiro', 'Caixa, custos, aprovações e previsibilidade.', 2],
  ['auditoria', 'Auditoria', 'Auditoria', 'Controles, conformidade e rastreabilidade.', 3],
  ['diretoria', 'Diretoria', 'Diretoria', 'Visão consolidada e decisões estratégicas.', 4],
  ['ceo', 'CEO', 'CEO', 'Prioridade, visão e resultado do negócio.', 5],
  [
    'coordenacao-regionais',
    'Coordenação de Regionais',
    'Regionais',
    'Alinhamento entre unidades e performance local.',
    6,
  ],
  [
    'supervisor-delivery',
    'Supervisor de Delivery',
    'Delivery',
    'Prazo, rota, capacidade e falhas de entrega.',
    7,
  ],
  [
    'supervisor-qualidade',
    'Supervisor de Qualidade',
    'Qualidade',
    'Padrões, não conformidades e melhoria contínua.',
    8,
  ],
  ['marketing', 'Marketing', 'Marketing', 'Campanhas, marca, leads e percepção do cliente.', 9],
  [
    'chefe-manutencao',
    'Chefe de Manutenção',
    'Manutenção',
    'Ativos, prevenção, urgências e disponibilidade.',
    10,
  ],
  ['gestores', 'Gestores', 'Gestores', 'Equipe, metas do dia e execução local.', 11],
]

async function seedPerguntasFromSeed(replace = false) {
  const seed = JSON.parse(readFileSync(join(__dirname, 'perguntasSeed.json'), 'utf8'))
  for (const dept of seed) {
    if (replace) {
      await pool.query(`DELETE FROM perguntas WHERE departamento_id = $1`, [dept.id])
    }
    for (const field of dept.fields) {
      await pool.query(
        `INSERT INTO perguntas
          (departamento_id, campo_id, label, hint, tipo, obrigatorio, opcoes, placeholder, ordem, ativo)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, true)
         ON CONFLICT (departamento_id, campo_id) DO UPDATE SET
           label = EXCLUDED.label,
           hint = EXCLUDED.hint,
           tipo = EXCLUDED.tipo,
           obrigatorio = EXCLUDED.obrigatorio,
           opcoes = EXCLUDED.opcoes,
           placeholder = EXCLUDED.placeholder,
           ordem = EXCLUDED.ordem,
           ativo = true`,
        [
          dept.id,
          field.campoId,
          asQuestion(field.label),
          field.hint,
          field.tipo,
          field.obrigatorio,
          field.opcoes ? JSON.stringify(field.opcoes) : null,
          field.placeholder,
          field.ordem,
        ],
      )
    }
  }
}

/** Apaga todas as perguntas e recoloca só o questionário padrão. */
export async function resetPerguntasPadrao() {
  await pool.query(`DELETE FROM perguntas`)
  await seedPerguntasFromSeed(false)
  const { rows } = await pool.query(`SELECT COUNT(*)::int AS total FROM perguntas`)
  return rows[0].total
}

async function seedPerguntasIfEmpty() {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS total FROM perguntas')
  if (rows[0].total > 0) return
  await seedPerguntasFromSeed(false)
  console.log('Perguntas iniciais carregadas no banco')
}

/** Corrige textos com acentuação a partir do seed UTF-8 */
async function repairUtf8Texts() {
  const seed = JSON.parse(readFileSync(join(__dirname, 'perguntasSeed.json'), 'utf8'))
  for (const dept of seed) {
    for (const field of dept.fields) {
      await pool.query(
        `UPDATE perguntas SET
           label = $3,
           hint = $4,
           placeholder = $5,
           opcoes = $6::jsonb
         WHERE departamento_id = $1 AND campo_id = $2`,
        [
          dept.id,
          field.campoId,
          asQuestion(field.label),
          field.hint,
          field.placeholder,
          field.opcoes ? JSON.stringify(field.opcoes) : null,
        ],
      )
    }
  }
}

export async function ensureSchema() {
  await pool.query(`CREATE EXTENSION IF NOT EXISTS pgcrypto`)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS departamentos (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      short_name TEXT NOT NULL,
      blurb TEXT NOT NULL DEFAULT '',
      ordem INTEGER NOT NULL DEFAULT 0
    )
  `)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS respostas (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      departamento_id TEXT NOT NULL REFERENCES departamentos(id),
      nome TEXT,
      contato TEXT,
      unidade TEXT,
      respostas JSONB NOT NULL,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS perguntas (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      departamento_id TEXT NOT NULL REFERENCES departamentos(id) ON DELETE CASCADE,
      campo_id TEXT NOT NULL,
      label TEXT NOT NULL,
      hint TEXT,
      tipo TEXT NOT NULL CHECK (tipo IN ('text','textarea','select','multiselect','scale')),
      obrigatorio BOOLEAN NOT NULL DEFAULT false,
      opcoes JSONB,
      placeholder TEXT,
      ordem INTEGER NOT NULL DEFAULT 0,
      ativo BOOLEAN NOT NULL DEFAULT true,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (departamento_id, campo_id)
    )
  `)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS wpp_sessao (
      session_name TEXT PRIMARY KEY,
      token TEXT NOT NULL,
      atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS wpp_conversas (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      contato_id UUID,
      departamento_id TEXT REFERENCES departamentos(id) ON DELETE SET NULL,
      telefone TEXT NOT NULL,
      nome TEXT,
      departamento_nome TEXT,
      perguntas JSONB NOT NULL DEFAULT '[]'::jsonb,
      passo INTEGER NOT NULL DEFAULT 0,
      respostas JSONB NOT NULL DEFAULT '{}'::jsonb,
      status TEXT NOT NULL DEFAULT 'ativa',
      criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `)

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_wpp_conversas_telefone_status
    ON wpp_conversas (telefone, status)
  `)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS wpp_envios (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      contato_id UUID,
      departamento_id TEXT REFERENCES departamentos(id) ON DELETE SET NULL,
      telefone TEXT NOT NULL,
      mensagem TEXT NOT NULL,
      status TEXT NOT NULL,
      erro TEXT,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `)

  await pool.query(`
    ALTER TABLE wpp_envios
    ADD COLUMN IF NOT EXISTS usuario_id INTEGER
  `)

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_respostas_departamento
    ON respostas (departamento_id)
  `)
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_respostas_criado_em
    ON respostas (criado_em DESC)
  `)
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_perguntas_departamento
    ON perguntas (departamento_id, ordem)
  `)

  for (const row of DEPARTAMENTOS) {
    await pool.query(
      `INSERT INTO departamentos (id, nome, short_name, blurb, ordem)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO UPDATE SET
         nome = EXCLUDED.nome,
         short_name = EXCLUDED.short_name,
         blurb = EXCLUDED.blurb,
         ordem = EXCLUDED.ordem`,
      row,
    )
  }

  await seedPerguntasIfEmpty()
  await repairUtf8Texts()

  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_meta (
      chave TEXT PRIMARY KEY,
      valor TEXT NOT NULL,
      atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `)

  // Uma vez: desfaz o limite fixo de 6 e deixa o portal mandar na quantidade
  const { rows: meta } = await pool.query(
    `SELECT valor FROM app_meta WHERE chave = 'perguntas_sem_limite_6'`,
  )
  if (!meta.length) {
    await pool.query(`UPDATE perguntas SET ativo = true`)
    await pool.query(
      `INSERT INTO app_meta (chave, valor) VALUES ('perguntas_sem_limite_6', '1')
       ON CONFLICT (chave) DO NOTHING`,
    )
    console.log('Perguntas reativadas (sem limite fixo)')
  }

  // Uma vez: questionário único genérico (não por setor)
  const { rows: metaG } = await pool.query(
    `SELECT valor FROM app_meta WHERE chave = 'questionario_generico_v1'`,
  )
  if (!metaG.length) {
    await pool.query(`UPDATE perguntas SET ativo = false WHERE departamento_id <> $1`, [
      QUESTIONARIO_ID,
    ])
    await seedPerguntasFromSeed(true)
    await pool.query(
      `INSERT INTO app_meta (chave, valor) VALUES ('questionario_generico_v1', '1')
       ON CONFLICT (chave) DO NOTHING`,
    )
    console.log('Questionário genérico ativado (perguntas por setor desativadas)')
  }

  // Força o questionário enxuto atual (remove duplicadas/antigas)
  const { rows: metaG4 } = await pool.query(
    `SELECT valor FROM app_meta WHERE chave = 'questionario_limpo_v4'`,
  )
  if (!metaG4.length) {
    await pool.query(`DELETE FROM perguntas`)
    await seedPerguntasFromSeed(false)
    await pool.query(
      `INSERT INTO app_meta (chave, valor) VALUES ('questionario_limpo_v4', '1')
       ON CONFLICT (chave) DO NOTHING`,
    )
    console.log('Questionário limpo v4: só perguntas atuais')
  }

  // Limpa perguntas antigas/duplicadas e deixa só o questionário atual
  const { rows: metaG3 } = await pool.query(
    `SELECT valor FROM app_meta WHERE chave = 'questionario_limpo_v3'`,
  )
  if (!metaG3.length) {
    await pool.query(`DELETE FROM perguntas WHERE departamento_id <> $1`, [QUESTIONARIO_ID])
    await seedPerguntasFromSeed(true)
    await pool.query(
      `INSERT INTO app_meta (chave, valor) VALUES ('questionario_limpo_v3', '1')
       ON CONFLICT (chave) DO NOTHING`,
    )
    console.log('Perguntas antigas removidas; questionário atual aplicado')
  }

  // Uma vez: copy “Agentes de IA nos departamentos” (sem citar “sistema”)
  const { rows: metaAgentes } = await pool.query(
    `SELECT valor FROM app_meta WHERE chave = 'questionario_agentes_v1'`,
  )
  if (!metaAgentes.length) {
    await pool.query(
      `UPDATE perguntas
       SET label = $1, placeholder = $2
       WHERE campo_id = 'precisa_sistema'`,
      [
        'Como um agente de IA poderia ajudar no seu departamento?',
        'O que o agente poderia facilitar no dia a dia',
      ],
    )
    await pool.query(
      `UPDATE departamentos
       SET blurb = $2
       WHERE id = $1`,
      [QUESTIONARIO_ID, 'Perguntas genéricas para Agentes de IA nos departamentos.'],
    )
    // Força nova mensagem padrão do WhatsApp (sem “sistema”)
    await pool.query(`DELETE FROM app_meta WHERE chave = 'wpp_mensagem_convite'`)
    await pool.query(
      `INSERT INTO app_meta (chave, valor) VALUES ('questionario_agentes_v1', '1')
       ON CONFLICT (chave) DO NOTHING`,
    )
    console.log('Copy atualizado: Agentes de IA nos departamentos')
  }

  // Uma vez: novo tom da mensagem de convite (1.ª pessoa, sem “Colaborador/Informática”)
  const { rows: metaConviteTom } = await pool.query(
    `SELECT valor FROM app_meta WHERE chave = 'wpp_convite_tom_v2'`,
  )
  if (!metaConviteTom.length) {
    await pool.query(`DELETE FROM app_meta WHERE chave = 'wpp_mensagem_convite'`)
    await pool.query(
      `INSERT INTO app_meta (chave, valor) VALUES ('wpp_convite_tom_v2', '1')
       ON CONFLICT (chave) DO NOTHING`,
    )
    console.log('Mensagem de convite WhatsApp: tom atualizado')
  }

  // Uma vez: questionário 10+3 (tarefa real, fonte, entrega, impacto)
  const { rows: metaRotina } = await pool.query(
    `SELECT valor FROM app_meta WHERE chave = 'questionario_rotina_v1'`,
  )
  if (!metaRotina.length) {
    await pool.query(`DELETE FROM perguntas WHERE departamento_id = $1`, [QUESTIONARIO_ID])
    await seedPerguntasFromSeed(false)
    await pool.query(
      `INSERT INTO app_meta (chave, valor) VALUES ('questionario_rotina_v1', '1')
       ON CONFLICT (chave) DO NOTHING`,
    )
    console.log('Questionário rotina v1: 10 + 3 extras')
  }

  // Remove tabela Contatos (fluxo passa a ser link + formulário)
  const { rows: metaC } = await pool.query(
    `SELECT valor FROM app_meta WHERE chave = 'drop_contatos_v1'`,
  )
  if (!metaC.length) {
    await pool.query(`
      DO $$ BEGIN
        ALTER TABLE wpp_conversas DROP CONSTRAINT IF EXISTS wpp_conversas_contato_id_fkey;
      EXCEPTION WHEN undefined_table THEN NULL;
      END $$;
    `)
    await pool.query(`
      DO $$ BEGIN
        ALTER TABLE wpp_envios DROP CONSTRAINT IF EXISTS wpp_envios_contato_id_fkey;
      EXCEPTION WHEN undefined_table THEN NULL;
      END $$;
    `)
    await pool.query(`DROP TABLE IF EXISTS contatos CASCADE`)
    await pool.query(
      `INSERT INTO app_meta (chave, valor) VALUES ('drop_contatos_v1', '1')
       ON CONFLICT (chave) DO NOTHING`,
    )
    console.log('Tabela contatos removida')
  }

  // Sempre garante "?" nos enunciados ativos
  await pool.query(`
    UPDATE perguntas
    SET label = regexp_replace(trim(label), '[.!…]+$', '') || '?'
    WHERE trim(label) <> ''
      AND label !~ '[?？]$'
  `)

  console.log(`Schema pronto no banco ${process.env.DB_NAME}`)
}
