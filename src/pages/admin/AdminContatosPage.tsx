import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { useConfirm } from '../../components/ConfirmProvider'
import { api, type ContatoVision } from '../../lib/api'

function normalize(text: string) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function matchContato(u: ContatoVision, term: string) {
  if (!term) return true
  const hay = normalize(
    [u.nome, u.cargo, u.email, u.telefone, String(u.id)].filter(Boolean).join(' '),
  )
  const digitsQ = term.replace(/\D/g, '')
  const phone = String(u.telefone || '').replace(/\D/g, '')
  if (digitsQ.length >= 3 && phone.includes(digitsQ)) return true
  return term
    .split(/\s+/)
    .filter(Boolean)
    .every((part) => hay.includes(normalize(part)))
}

export function AdminContatosPage() {
  const { confirm } = useConfirm()
  const [lista, setLista] = useState<ContatoVision[]>([])
  const [q, setQ] = useState('')
  const [soElegiveis, setSoElegiveis] = useState(true)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [sendingIds, setSendingIds] = useState<Set<number>>(new Set())
  const [sendingLote, setSendingLote] = useState(false)

  async function aguardarEnvio(jobId: string) {
    for (let i = 0; i < 60; i += 1) {
      await new Promise((r) => setTimeout(r, 1000))
      try {
        const s = await api.statusEnvio(jobId)
        if (s.status === 'ok') {
          toast.success('Mensagem enviada com sucesso')
          return
        }
        if (s.status === 'error') {
          toast.error(s.error || 'Falha ao enviar')
          return
        }
      } catch {
        /* tenta de novo */
      }
    }
    toast.error('Tempo esgotado ao enviar')
  }

  async function load() {
    setLoading(true)
    setError('')
    try {
      // Busca no servidor sem q — filtro ao digitar é local e instantâneo
      const rows = await api.contatos({ elegiveis: soElegiveis })
      setLista(rows)
      setSelected(new Set())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar contatos')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soElegiveis])

  const filtrados = useMemo(() => lista.filter((u) => matchContato(u, q)), [lista, q])

  const elegiveisCount = useMemo(
    () =>
      filtrados.filter((u) => u.ativo && u.notificaWhatsapp && u.telefone?.trim()).length,
    [filtrados],
  )

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAllElegiveis() {
    const ids = filtrados
      .filter((u) => u.ativo && u.notificaWhatsapp && u.telefone?.trim())
      .map((u) => u.id)
    setSelected((prev) => {
      if (ids.length && ids.every((id) => prev.has(id))) return new Set()
      return new Set(ids)
    })
  }

  async function enviarUm(u: ContatoVision) {
    if (!u.telefone?.trim()) {
      toast.error('Sem telefone WhatsApp')
      return
    }
    if (!u.notificaWhatsapp) {
      toast.error('Usuário com opt-out de WhatsApp')
      return
    }
    if (sendingIds.has(u.id)) return

    setSendingIds((prev) => new Set(prev).add(u.id))
    try {
      const r = await api.enviarFormularioContato(u.id)
      setSendingIds((prev) => {
        const next = new Set(prev)
        next.delete(u.id)
        return next
      })
      if (!r.jobId) {
        toast.success('Mensagem enviada com sucesso')
        return
      }
      void aguardarEnvio(r.jobId)
    } catch (err) {
      setSendingIds((prev) => {
        const next = new Set(prev)
        next.delete(u.id)
        return next
      })
      toast.error(err instanceof Error ? err.message : 'Falha ao enviar')
    }
  }

  async function enviarSelecionados() {
    const ids = [...selected]
    if (!ids.length) {
      toast.error('Selecione ao menos um contato')
      return
    }
    const ok = await confirm({
      title: 'Enviar formulário',
      message: `Enviar o link do formulário para ${ids.length} contato(s) pelo WhatsApp?`,
      confirmLabel: 'Enviar',
      danger: false,
    })
    if (!ok) return

    setSendingLote(true)
    try {
      const r = await api.enviarFormularioLote(ids)
      setSendingLote(false)
      for (const jobId of r.jobIds || []) {
        void aguardarEnvio(jobId)
      }
    } catch (err) {
      setSendingLote(false)
      toast.error(err instanceof Error ? err.message : 'Falha no lote')
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-navy">Contatos</h1>
        <p className="mt-1 text-sm text-muted">
          Colaboradores com telefone WhatsApp. Selecione e envie o formulário.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <input
            className="field-input w-full rounded-lg border border-navy/10 bg-white py-2 pl-3 pr-9 text-sm"
            placeholder="Digite para filtrar nome, cargo ou telefone…"
            value={q}
            autoComplete="off"
            onChange={(e) => setQ(e.target.value)}
          />
          {q ? (
            <button
              type="button"
              aria-label="Limpar busca"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-1.5 text-sm text-muted hover:text-ink"
              onClick={() => setQ('')}
            >
              ×
            </button>
          ) : null}
        </div>
        <button
          type="button"
          className="rounded-lg border border-navy/15 px-3 py-2 text-sm"
          onClick={() => void load()}
        >
          Atualizar
        </button>
        <label className="inline-flex items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            className="size-4"
            checked={soElegiveis}
            onChange={(e) => setSoElegiveis(e.target.checked)}
          />
          Só elegíveis
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-muted">
          {filtrados.length}
          {q.trim() ? ` de ${lista.length}` : ''} listados · {elegiveisCount} elegíveis ·{' '}
          {selected.size} selecionados
        </span>
        <button
          type="button"
          className="rounded-lg border border-navy/15 px-3 py-1.5 text-sm"
          onClick={toggleAllElegiveis}
        >
          Selecionar elegíveis
        </button>
        <button
          type="button"
          disabled={sendingLote || selected.size === 0}
          className="rounded-lg bg-orange px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
          onClick={() => void enviarSelecionados()}
        >
          {sendingLote ? 'Aguarde…' : 'Enviar formulário'}
        </button>
      </div>

      {error && <p className="text-sm text-red-700">{error}</p>}

      {loading ? (
        <p className="text-sm text-muted">Carregando…</p>
      ) : filtrados.length === 0 ? (
        <p className="rounded-xl border border-dashed border-navy/20 bg-white px-4 py-10 text-center text-sm text-muted">
          {q.trim() ? 'Nenhum contato corresponde à busca.' : 'Nenhum usuário encontrado.'}
        </p>
      ) : (
        <ul className="space-y-2">
          {filtrados.map((u) => {
            const elegivel = u.ativo && u.notificaWhatsapp && !!u.telefone?.trim()
            return (
              <li
                key={u.id}
                className={`rounded-xl border bg-white px-4 py-3 ${
                  elegivel ? 'border-navy/10' : 'border-dashed border-navy/20 opacity-75'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <input
                      type="checkbox"
                      className="mt-1 size-4"
                      checked={selected.has(u.id)}
                      disabled={!elegivel}
                      onChange={() => toggle(u.id)}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink">{u.nome}</p>
                      <p className="mt-0.5 text-xs text-muted">
                        {u.cargo || 'Sem cargo'}
                        {u.telefone ? ` · ${u.telefone}` : ' · sem telefone'}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {!u.ativo && (
                          <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700">
                            Inativo
                          </span>
                        )}
                        {!u.notificaWhatsapp && (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            Opt-out WPP
                          </span>
                        )}
                        {!u.telefone?.trim() && (
                          <span className="rounded-full bg-navy/5 px-2 py-0.5 text-[10px] font-semibold text-muted">
                            Sem telefone
                          </span>
                        )}
                        {elegivel && (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                            Elegível
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={sendingIds.has(u.id) || !elegivel}
                    className="rounded-lg border border-navy/15 px-2.5 py-1.5 text-xs font-semibold disabled:opacity-40"
                    onClick={() => void enviarUm(u)}
                  >
                    {sendingIds.has(u.id) ? '…' : 'Enviar formulário'}
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
