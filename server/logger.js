import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const logsDir = process.env.LOGS_DIR || path.join(__dirname, '..', 'Logs')
const logFile = path.join(logsDir, 'app.log')

export function ensureLogsWritable() {
  fs.mkdirSync(logsDir, { recursive: true })
  if (!fs.existsSync(logFile)) {
    fs.writeFileSync(logFile, '', 'utf8')
  }
  fs.accessSync(logsDir, fs.constants.W_OK)
}

function ensureLogsDir() {
  try {
    ensureLogsWritable()
  } catch (err) {
    console.error('[logger] não foi possível preparar Logs:', err.message)
  }
}

function stamp() {
  return new Date().toISOString()
}

function write(level, scope, message, meta) {
  ensureLogsDir()
  const extra = meta !== undefined ? ` ${typeof meta === 'string' ? meta : JSON.stringify(meta)}` : ''
  const line = `[${stamp()}] [${level}] [${scope}] ${message}${extra}\n`
  try {
    fs.appendFileSync(logFile, line, 'utf8')
  } catch (err) {
    console.error('[logger] falha ao gravar:', err.message)
  }
  if (level === 'ERROR') console.error(`[${scope}]`, message, meta ?? '')
  else console.log(`[${scope}]`, message, meta ?? '')
}

export const logger = {
  dir: logsDir,
  file: logFile,
  info: (scope, message, meta) => write('INFO', scope, message, meta),
  warn: (scope, message, meta) => write('WARN', scope, message, meta),
  error: (scope, message, meta) => write('ERROR', scope, message, meta),
  readTail(maxLines = 200) {
    ensureLogsDir()
    try {
      if (!fs.existsSync(logFile)) return ''
      const text = fs.readFileSync(logFile, 'utf8')
      const lines = text.split(/\r?\n/).filter(Boolean)
      return lines.slice(-Math.max(1, Math.min(2000, maxLines))).join('\n')
    } catch (err) {
      return `Erro ao ler log: ${err.message}`
    }
  },
  clear() {
    ensureLogsDir()
    fs.writeFileSync(logFile, '', 'utf8')
  },
}
