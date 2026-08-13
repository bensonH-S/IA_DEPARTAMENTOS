import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { useConfirm } from '../../components/ConfirmProvider'
import { api } from '../../lib/api'

export function AdminLogsPage() {
  const { confirm } = useConfirm()
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async (manual = false) => {
    setError('')
    try {
      const data = await api.logs(1000)
      const body = data.text?.trim() ? data.text : '(sem registos ainda)'
      setText(body)
      if (manual) toast.success('Logs atualizados')
      return data
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao ler logs'
      setError(msg)
      if (manual) toast.error(msg)
      throw err
    } finally {
      setLoading(false)
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    void load(false).catch(() => {})
    const id = window.setInterval(() => {
      void load(false).catch(() => {})
    }, 5000)
    return () => window.clearInterval(id)
  }, [load])

  async function limpar() {
    const ok = await confirm({
      title: 'Limpar logs',
      message: 'Apagar todo o conteúdo do arquivo de log?',
      confirmLabel: 'Limpar',
      danger: true,
    })
    if (!ok) return

    setBusy(true)
    try {
      await api.clearLogs()
      toast.success('Logs limpos')
      await load(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao limpar')
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-navy">Logs</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            className="rounded-lg border border-navy/15 px-3 py-2 text-sm disabled:opacity-50"
            onClick={() => {
              setBusy(true)
              void load(true).catch(() => {
                setBusy(false)
              })
            }}
          >
            {busy ? 'Aguarde…' : 'Atualizar'}
          </button>
          <button
            type="button"
            disabled={busy}
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800 disabled:opacity-50"
            onClick={() => void limpar()}
          >
            Limpar logs
          </button>
        </div>
      </div>

      {error && <p className="text-sm text-red-700">{error}</p>}
      {loading && !text ? (
        <p className="text-sm text-muted">Carregando…</p>
      ) : (
        <pre className="max-h-[70vh] overflow-auto rounded-2xl border border-navy/10 bg-[#16163a] p-4 text-xs leading-relaxed text-emerald-100 whitespace-pre-wrap">
          {text}
        </pre>
      )}
    </div>
  )
}
