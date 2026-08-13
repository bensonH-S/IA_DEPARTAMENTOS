import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { api, formPublicUrl, type WppStatus } from '../../lib/api'
import {
  buildInviteMessage,
  DEFAULT_FORM_THANKS,
  normalizeFormThanks,
  type FormThanksMessage,
} from '../../lib/inviteMessage'

function qrSrc(data: string | null | undefined) {
  if (!data) return ''
  if (data.startsWith('data:') || data.startsWith('http')) return data
  return `data:image/png;base64,${data.replace(/^base64,/, '')}`
}

function thanksEqual(a: FormThanksMessage, b: FormThanksMessage) {
  return JSON.stringify(a) === JSON.stringify(b)
}

export function AdminWhatsAppPage() {
  const [status, setStatus] = useState<WppStatus | null>(null)
  const [qr, setQr] = useState('')
  const [info, setInfo] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [showDemo, setShowDemo] = useState(false)
  const [editing, setEditing] = useState(false)
  const [savingMsg, setSavingMsg] = useState(false)
  const [editingThanks, setEditingThanks] = useState(false)
  const [savingThanks, setSavingThanks] = useState(false)
  const starting = useRef(false)

  const formUrl = useMemo(() => formPublicUrl(), [])
  const defaultMessage = useMemo(() => buildInviteMessage(formUrl), [formUrl])
  const [message, setMessage] = useState(defaultMessage)
  const [savedMessage, setSavedMessage] = useState(defaultMessage)
  const [thanks, setThanks] = useState<FormThanksMessage>(DEFAULT_FORM_THANKS)
  const [savedThanks, setSavedThanks] = useState<FormThanksMessage>(DEFAULT_FORM_THANKS)

  const refresh = useCallback(async () => {
    setError('')
    const s = await api.wppStatus()
    setStatus(s)
    if (s.qrcode) setQr(qrSrc(s.qrcode))
    else if (s.connected) setQr('')
    if (s.status === 'error' && s.message) setError(s.message)
    return s
  }, [])

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const [saved, thanksRes] = await Promise.all([
          api.getInviteMessage(),
          api.getThanksMessage().catch(() => ({ message: DEFAULT_FORM_THANKS })),
        ])
        if (!alive) return
        const text = saved.message?.trim() || defaultMessage
        setMessage(text)
        setSavedMessage(text)
        const t = normalizeFormThanks(thanksRes.message)
        setThanks(t)
        setSavedThanks(t)
      } catch {
        if (!alive) return
        setMessage(defaultMessage)
        setSavedMessage(defaultMessage)
      }
    })()
    return () => {
      alive = false
    }
  }, [defaultMessage])

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        await refresh()
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : 'Erro ao consultar WhatsApp')
      } finally {
        if (alive) setLoading(false)
      }
    })()

    const id = window.setInterval(() => {
      if (starting.current) return
      void refresh().catch(() => {})
    }, 5000)

    return () => {
      alive = false
      window.clearInterval(id)
    }
  }, [refresh])

  const image = qrSrc(qr)
  const dirty = message !== savedMessage
  const thanksDirty = !thanksEqual(thanks, savedThanks)

  async function conectar(force = true) {
    if (starting.current || busy) return
    starting.current = true
    setBusy(true)
    setError('')
    setQr('')
    setInfo(force ? 'A reiniciar sessão e gerar QR novo…' : 'A abrir sessão e gerar QR…')
    try {
      const r = await api.wppStart(force)
      if (r.qrcode) setQr(qrSrc(r.qrcode))
      setInfo(r.message || '')
      const s = await refresh()
      if (r.connected || r.alreadyConnected || s.connected) {
        toast.success('Conectado')
      } else if (r.qrcode) {
        toast.success('QR pronto — escaneie em até ~40s')
      } else {
        toast.error(r.message || 'Sem QR. Veja Logs')
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao conectar'
      setError(msg)
      setInfo('')
      toast.error(msg)
    } finally {
      starting.current = false
      setBusy(false)
    }
  }

  async function saveMessage() {
    setSavingMsg(true)
    try {
      await api.saveInviteMessage(message)
      setSavedMessage(message)
      setEditing(false)
      toast.success('Mensagem salva')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao salvar')
    } finally {
      setSavingMsg(false)
    }
  }

  async function saveThanks() {
    setSavingThanks(true)
    try {
      const res = await api.saveThanksMessage(normalizeFormThanks(thanks))
      const saved = normalizeFormThanks(res.message)
      setThanks(saved)
      setSavedThanks(saved)
      setEditingThanks(false)
      toast.success('Mensagem final salva')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao salvar')
    } finally {
      setSavingThanks(false)
    }
  }

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message)
      toast.success('Mensagem copiada')
    } catch {
      toast.error('Não foi possível copiar')
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-navy">WhatsApp</h1>
        <p className="mt-1 text-sm text-muted">
          Conecte a sessão, edite as mensagens do convite e da tela final do formulário.
        </p>
      </div>

      {loading ? (
        <p className="text-sm text-muted">Carregando…</p>
      ) : (
        <div className="rounded-xl border border-navy/10 bg-white p-5">
          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                status?.connected
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {status?.connected ? 'Conectado' : 'Desconectado'}
            </span>
            <span className="text-xs text-muted">{status?.status}</span>
          </div>

          {status?.connected ? (
            <p className="mt-4 text-sm text-emerald-800">
              Sessão ativa. Copie a mensagem e envie aos colaboradores.
            </p>
          ) : (
            <p className="mt-4 text-sm text-amber-900">
              Sessão fechada. Clique em <strong>Conectar / QR</strong>, escaneie em seguida.
              Se o telemóvel mostrar &quot;check your connection&quot;, use{' '}
              <strong>Reiniciar sessão</strong> e escaneie o QR novo na hora.
            </p>
          )}

          {info && <p className="mt-3 text-sm text-muted">{info}</p>}
          {error && <p className="mt-3 text-sm text-red-700">{error}</p>}

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              className="rounded-lg border border-navy/15 px-3 py-2 text-sm disabled:opacity-50"
              onClick={() => {
                void (async () => {
                  setBusy(true)
                  try {
                    const s = await refresh()
                    if (s.connected) {
                      toast.success('Conectado')
                    } else {
                      toast('Ainda desconectado', {
                        icon: '⚠️',
                        style: {
                          background: '#fff7ed',
                          color: '#9a3412',
                          border: '1px solid #fdba74',
                        },
                      })
                    }
                  } catch (err) {
                    const msg = err instanceof Error ? err.message : 'Falha'
                    setError(msg)
                    toast.error(msg)
                  } finally {
                    setBusy(false)
                  }
                })()
              }}
            >
              Atualizar
            </button>
            <button
              type="button"
              disabled={busy || !!status?.connected}
              className="rounded-lg bg-orange px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
              onClick={() => void conectar(true)}
            >
              {busy ? 'Aguarde…' : status?.connected ? 'Já conectado' : 'Conectar / QR'}
            </button>
            {!status?.connected && (
              <button
                type="button"
                disabled={busy}
                className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-950 disabled:opacity-50"
                onClick={() => void conectar(true)}
              >
                Reiniciar sessão
              </button>
            )}
          </div>

          {!status?.connected && image && (
            <div className="mt-6">
              <p className="mb-2 text-sm font-medium text-navy">
                Escaneie agora (QR expira rápido)
              </p>
              <img
                src={image}
                alt="QR Code WhatsApp"
                className="max-w-xs rounded-xl border border-navy/10 bg-white p-2"
              />
            </div>
          )}
        </div>
      )}

      <section className="rounded-xl border border-navy/10 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-navy">Mensagem com o link</h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-lg border border-navy/15 px-3 py-1.5 text-sm"
              onClick={() => setEditing((v) => !v)}
            >
              {editing ? 'Fechar edição' : 'Editar mensagem'}
            </button>
            <button
              type="button"
              className="rounded-lg border border-navy/15 px-3 py-1.5 text-sm"
              onClick={() => setShowDemo((v) => !v)}
            >
              {showDemo ? 'Ocultar demonstração' : 'Ver demonstração'}
            </button>
          </div>
        </div>

        {editing ? (
          <textarea
            className="field-input mt-3 min-h-[160px] w-full rounded-lg border border-navy/10 px-3 py-2 text-sm leading-relaxed"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        ) : (
          <pre className="mt-3 whitespace-pre-wrap rounded-lg border border-navy/10 bg-[#f8f7fb] px-3 py-3 text-sm leading-relaxed text-ink">
            {message}
          </pre>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={savingMsg || !dirty}
            className="rounded-lg bg-orange px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
            onClick={() => void saveMessage()}
          >
            {savingMsg ? 'Salvando…' : 'Salvar mensagem'}
          </button>
          <button
            type="button"
            className="rounded-lg border border-navy/15 px-3 py-2 text-sm font-semibold"
            onClick={() => void copyMessage()}
          >
            Copiar mensagem
          </button>
          <button
            type="button"
            className="rounded-lg border border-navy/15 px-3 py-2 text-sm"
            onClick={() => {
              setMessage(defaultMessage)
              toast.success('Texto padrão carregado (salve para gravar)')
            }}
          >
            Usar texto padrão
          </button>
          <button
            type="button"
            className="rounded-lg border border-navy/15 px-3 py-2 text-sm"
            onClick={() => {
              void navigator.clipboard.writeText(formUrl).then(
                () => toast.success('Link copiado'),
                () => toast.error('Não foi possível copiar'),
              )
            }}
          >
            Copiar só o link
          </button>
        </div>

        {showDemo && (
          <div className="mt-6 flex justify-center">
            <div className="w-[280px] rounded-[2rem] border-[10px] border-[#1a1a1a] bg-[#1a1a1a] p-1 shadow-xl">
              <div className="relative overflow-hidden rounded-[1.4rem] bg-[#0b141a]">
                <div className="absolute left-1/2 top-0 z-10 h-5 w-24 -translate-x-1/2 rounded-b-xl bg-[#1a1a1a]" />
                <div className="flex items-center gap-2 bg-[#1f2c34] px-3 pb-2.5 pt-6">
                  <div className="flex size-8 items-center justify-center rounded-full bg-[#00a884] text-[10px] font-bold text-white">
                    IA
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-white">Informática</p>
                    <p className="text-[10px] text-white/55">online</p>
                  </div>
                </div>
                <div
                  className="min-h-[320px] px-2.5 py-3"
                  style={{
                    backgroundImage:
                      'radial-gradient(rgba(255,255,255,0.04) 1px, transparent 1px)',
                    backgroundSize: '12px 12px',
                  }}
                >
                  <div className="max-w-[92%] rounded-lg rounded-tl-sm bg-[#005c4b] px-2.5 py-2 text-[12px] leading-relaxed text-white">
                    {message.split('\n').map((line, i) =>
                      line ? (
                        <p
                          key={i}
                          className={
                            line.startsWith('http')
                              ? 'break-all text-[#53bdeb] underline'
                              : undefined
                          }
                        >
                          {line}
                        </p>
                      ) : (
                        <br key={i} />
                      ),
                    )}
                    <p className="mt-1 text-right text-[9px] text-white/55">agora</p>
                  </div>
                </div>
                <div className="flex justify-center bg-[#0b141a] py-2">
                  <div className="h-1 w-24 rounded-full bg-white/25" />
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-navy/10 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-navy">Mensagem final do formulário</h2>
            <p className="mt-0.5 text-xs text-muted">
              Texto mostrado depois que o colaborador envia as respostas.
            </p>
          </div>
          <button
            type="button"
            className="rounded-lg border border-navy/15 px-3 py-1.5 text-sm"
            onClick={() => setEditingThanks((v) => !v)}
          >
            {editingThanks ? 'Fechar edição' : 'Editar mensagem final'}
          </button>
        </div>

        {editingThanks ? (
          <div className="mt-3 space-y-3">
            <label className="block text-xs font-semibold text-navy">
              Subtítulo
              <input
                className="field-input mt-1 w-full rounded-lg border border-navy/10 px-3 py-2 text-sm font-normal"
                value={thanks.sub}
                onChange={(e) => setThanks((t) => ({ ...t, sub: e.target.value }))}
              />
            </label>
            <label className="block text-xs font-semibold text-navy">
              Título
              <input
                className="field-input mt-1 w-full rounded-lg border border-navy/10 px-3 py-2 text-sm font-normal"
                value={thanks.title}
                onChange={(e) => setThanks((t) => ({ ...t, title: e.target.value }))}
              />
            </label>
            <label className="block text-xs font-semibold text-navy">
              Texto principal
              <textarea
                className="field-input mt-1 min-h-[88px] w-full rounded-lg border border-navy/10 px-3 py-2 text-sm font-normal leading-relaxed"
                value={thanks.body}
                onChange={(e) => setThanks((t) => ({ ...t, body: e.target.value }))}
              />
            </label>
            <label className="block text-xs font-semibold text-navy">
              Título dos próximos passos
              <input
                className="field-input mt-1 w-full rounded-lg border border-navy/10 px-3 py-2 text-sm font-normal"
                value={thanks.stepsTitle}
                onChange={(e) => setThanks((t) => ({ ...t, stepsTitle: e.target.value }))}
              />
            </label>
            <label className="block text-xs font-semibold text-navy">
              Passos (um por linha)
              <textarea
                className="field-input mt-1 min-h-[100px] w-full rounded-lg border border-navy/10 px-3 py-2 text-sm font-normal leading-relaxed"
                value={thanks.steps.join('\n')}
                onChange={(e) =>
                  setThanks((t) => ({
                    ...t,
                    steps: e.target.value.split('\n').map((s) => s.trimEnd()),
                  }))
                }
              />
            </label>
            <label className="block text-xs font-semibold text-navy">
              Rodapé
              <input
                className="field-input mt-1 w-full rounded-lg border border-navy/10 px-3 py-2 text-sm font-normal"
                value={thanks.footer}
                onChange={(e) => setThanks((t) => ({ ...t, footer: e.target.value }))}
              />
            </label>
          </div>
        ) : (
          <div className="mt-3 rounded-lg border border-navy/10 bg-[#f8f7fb] px-3 py-3 text-sm leading-relaxed text-ink">
            <p className="text-xs text-muted">{thanks.sub}</p>
            <p className="mt-2 font-semibold text-navy">{thanks.title}</p>
            <p className="mt-2">{thanks.body}</p>
            <p className="mt-3 font-semibold">{thanks.stepsTitle}</p>
            <ol className="mt-1 list-decimal space-y-1 pl-5">
              {thanks.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <p className="mt-3 text-muted">{thanks.footer}</p>
          </div>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={savingThanks || !thanksDirty}
            className="rounded-lg bg-orange px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
            onClick={() => void saveThanks()}
          >
            {savingThanks ? 'Salvando…' : 'Salvar mensagem final'}
          </button>
          <button
            type="button"
            className="rounded-lg border border-navy/15 px-3 py-2 text-sm"
            onClick={() => {
              setThanks({ ...DEFAULT_FORM_THANKS, steps: [...DEFAULT_FORM_THANKS.steps] })
              toast.success('Texto padrão carregado (salve para gravar)')
            }}
          >
            Usar texto padrão
          </button>
        </div>
      </section>
    </div>
  )
}
