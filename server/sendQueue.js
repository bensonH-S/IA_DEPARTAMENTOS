import { randomUUID } from 'node:crypto'
import { logger } from './logger.js'
import { sleep } from './wpp.js'

/** @type {Map<string, { status: 'pending'|'ok'|'error', nome?: string, error?: string, createdAt: number }>} */
const jobs = new Map()

const queue = []
let draining = false

function pruneJobs() {
  const cutoff = Date.now() - 30 * 60 * 1000
  for (const [id, job] of jobs) {
    if (job.createdAt < cutoff) jobs.delete(id)
  }
}

export function getEnvioJob(jobId) {
  return jobs.get(jobId) || null
}

/**
 * Enfileira envio e devolve jobId na hora.
 * O resultado (ok/error) fica disponível via getEnvioJob.
 */
export function enqueueEnvio(label, jobFn) {
  pruneJobs()
  const jobId = randomUUID()
  jobs.set(jobId, {
    status: 'pending',
    nome: label,
    createdAt: Date.now(),
  })

  queue.push({
    jobId,
    label,
    job: async () => {
      try {
        const result = await jobFn()
        if (result?.ok) {
          jobs.set(jobId, {
            status: 'ok',
            nome: result.nome || label,
            telefone: result.telefone,
            createdAt: Date.now(),
          })
          logger.info('fila', `OK: ${label}`)
        } else {
          jobs.set(jobId, {
            status: 'error',
            nome: result?.nome || label,
            error: result?.error || 'Falha ao enviar',
            createdAt: Date.now(),
          })
          logger.warn('fila', `Falhou: ${label}`, result?.error || '')
        }
        return result
      } catch (error) {
        jobs.set(jobId, {
          status: 'error',
          nome: label,
          error: error.message || 'Falha ao enviar',
          createdAt: Date.now(),
        })
        logger.error('fila', `Erro: ${label}`, error.message)
        throw error
      }
    },
  })

  logger.info('fila', `Na fila: ${label}`)
  void drain()
  return { jobId, queued: true }
}

async function drain() {
  if (draining) return
  draining = true
  while (queue.length) {
    const item = queue.shift()
    try {
      await item.job()
    } catch {
      /* já registado no job */
    }
    if (queue.length) await sleep(800)
  }
  draining = false
}
