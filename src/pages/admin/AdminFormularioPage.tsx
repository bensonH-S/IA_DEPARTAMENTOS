import { useEffect, useMemo, useState, type FormEvent } from 'react'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import { useConfirm } from '../../components/ConfirmProvider'
import { api, formPublicUrl, type PerguntaAdmin } from '../../lib/api'
import { asQuestion } from '../../lib/question'
import { QUESTIONARIO_ID } from '../../data/questionnaire'
import { FORM_WELCOME } from '../../lib/inviteMessage'

const TIPOS = [
  { value: 'text', label: 'Texto curto' },
  { value: 'textarea', label: 'Texto longo' },
  { value: 'select', label: 'Seleção única' },
  { value: 'multiselect', label: 'Múltipla escolha' },
  { value: 'scale', label: 'Escala (1 a 5)' },
]

const emptyForm = {
  label: '',
  hint: '',
  tipo: 'textarea',
  obrigatorio: false,
  opcoesText: '',
  placeholder: '',
}

const fieldClass =
  'field-input mt-1 block w-full rounded-md border border-navy/10 px-2.5 py-1.5 text-sm'

export function AdminFormularioPage() {
  const { confirm } = useConfirm()
  const formUrl = useMemo(() => formPublicUrl(), [])
  const [copied, setCopied] = useState(false)

  const [perguntas, setPerguntas] = useState<PerguntaAdmin[]>([])
  const [form, setForm] = useState(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  async function load() {
    setLoading(true)
    try {
      const list = await api.perguntas()
      setPerguntas(list)
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar perguntas')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  useEffect(() => {
    if (!modalOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeModal()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [modalOpen])

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(formUrl)
      setCopied(true)
      toast.success('Link copiado')
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error('Não foi possível copiar')
    }
  }

  function openNew() {
    setEditingId(null)
    setForm(emptyForm)
    setError('')
    setModalOpen(true)
  }

  function startEdit(p: PerguntaAdmin) {
    setEditingId(p.id)
    setForm({
      label: p.label,
      hint: p.hint || '',
      tipo: p.tipo,
      obrigatorio: p.obrigatorio,
      opcoesText: (p.opcoes || []).join('\n'),
      placeholder: p.placeholder || '',
    })
    setError('')
    setModalOpen(true)
  }

  function closeModal() {
    setModalOpen(false)
    setEditingId(null)
    setForm(emptyForm)
    setError('')
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setSaving(true)
    const opcoes = form.opcoesText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)

    const body = {
      departamentoId: QUESTIONARIO_ID,
      label: form.label,
      hint: form.hint || null,
      tipo: form.tipo,
      obrigatorio: form.obrigatorio,
      opcoes: ['select', 'multiselect', 'scale'].includes(form.tipo) ? opcoes : null,
      placeholder: form.placeholder || null,
    }

    try {
      if (editingId) {
        await api.atualizarPergunta(editingId, body)
        toast.success('Pergunta atualizada')
      } else {
        await api.criarPergunta(body)
        toast.success('Pergunta criada')
      }
      closeModal()
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-navy">Questionário</h1>
        <p className="mt-1 text-sm text-muted">
          Link para o colaborador e edição das perguntas.
        </p>
      </div>

      <section className="rounded-xl border border-navy/10 bg-white p-5">
        <h2 className="text-sm font-semibold text-navy">O que o colaborador vê</h2>
        <p className="mt-3 text-lg font-semibold text-navy">{FORM_WELCOME.title}</p>
        <p className="mt-2 text-sm leading-relaxed text-muted">{FORM_WELCOME.body}</p>
        <Link
          to="/"
          target="_blank"
          rel="noreferrer"
          className="btn-primary mt-4 inline-flex rounded-lg bg-orange px-4 py-2 text-sm font-semibold text-white no-underline"
        >
          Abrir formulário
        </Link>
      </section>

      <section className="rounded-xl border border-navy/10 bg-white p-5">
        <h2 className="text-sm font-semibold text-navy">Link do formulário</h2>
        <p className="mt-3 break-all rounded-lg border border-navy/10 bg-[#f8f7fb] px-3 py-2 text-sm text-ink">
          {formUrl}
        </p>
        <button
          type="button"
          className="mt-3 rounded-lg border border-navy/15 px-3 py-2 text-sm font-semibold"
          onClick={() => void copyLink()}
        >
          {copied ? 'Copiado!' : 'Copiar link'}
        </button>
      </section>

      <section id="secao-perguntas" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-navy">Perguntas</h2>
            <p className="mt-1 text-sm text-muted">{perguntas.length} no questionário</p>
          </div>
          <button
            type="button"
            className="rounded-lg bg-orange px-3 py-2 text-sm font-semibold text-white"
            onClick={openNew}
          >
            Nova pergunta
          </button>
        </div>

        {loading ? (
          <p className="text-sm text-muted">Carregando…</p>
        ) : perguntas.length === 0 ? (
          <p className="rounded-xl border border-dashed border-navy/20 bg-white px-4 py-6 text-sm text-muted">
            Nenhuma pergunta ainda. Clique em Nova pergunta.
          </p>
        ) : (
          <ul className="space-y-2">
            {perguntas.map((p, index) => (
              <li
                key={p.id}
                className={`rounded-xl border bg-white px-4 py-3 ${
                  p.ativo ? 'border-navy/10' : 'border-dashed border-navy/20 opacity-60'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-orange text-sm font-extrabold text-white">
                      {index + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink">{asQuestion(p.label)}</p>
                      <p className="mt-1 text-xs text-muted">
                        {p.tipo}
                        {p.obrigatorio ? ' · obrigatória' : ''}
                        {!p.ativo ? ' · inativa' : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2 text-xs">
                    <button
                      type="button"
                      className="rounded-lg border border-navy/15 px-2.5 py-1.5 text-navy transition-colors hover:border-navy/30 hover:bg-navy/5"
                      onClick={() => startEdit(p)}
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      className="rounded-lg border border-navy/15 px-2.5 py-1.5 text-navy transition-colors hover:border-amber-300 hover:bg-amber-50 hover:text-amber-900"
                      onClick={async () => {
                        await api.atualizarPergunta(p.id, { ativo: !p.ativo })
                        await load()
                      }}
                    >
                      {p.ativo ? 'Desativar' : 'Ativar'}
                    </button>
                    <button
                      type="button"
                      className="rounded-lg border border-red-200 px-2.5 py-1.5 text-red-700 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-800"
                      onClick={async () => {
                        const ok = await confirm({
                          title: 'Excluir pergunta',
                          message: 'Deseja mesmo excluir esta pergunta?',
                          confirmLabel: 'Excluir',
                        })
                        if (!ok) return
                        try {
                          await api.excluirPergunta(p.id)
                          await load()
                          toast.success('Pergunta excluída')
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : 'Falha ao excluir')
                        }
                      }}
                    >
                      Excluir
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {modalOpen && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-navy/45 p-4 backdrop-blur-sm"
          role="presentation"
          onClick={closeModal}
        >
          <div
            className="w-full max-w-md rounded-xl border border-navy/10 bg-white p-4 shadow-xl sm:p-5"
            role="dialog"
            aria-modal
            aria-labelledby="pergunta-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="pergunta-modal-title" className="text-base font-semibold text-navy">
              {editingId ? 'Editar pergunta' : 'Nova pergunta'}
            </h3>

            <form onSubmit={onSubmit} className="mt-4 flex flex-col gap-3">
              <label className="block text-xs font-medium text-muted">
                Pergunta
                <input
                  className={fieldClass}
                  value={form.label}
                  onChange={(e) => setForm({ ...form, label: e.target.value })}
                  required
                  autoFocus
                  placeholder="Ex.: Qual setor você é?"
                />
              </label>

              <div className="flex items-end gap-3">
                <label className="min-w-0 flex-1 block text-xs font-medium text-muted">
                  Tipo
                  <select
                    className={fieldClass}
                    value={form.tipo}
                    onChange={(e) => setForm({ ...form, tipo: e.target.value })}
                  >
                    {TIPOS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="mb-1.5 inline-flex shrink-0 items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    className="size-4 shrink-0"
                    checked={form.obrigatorio}
                    onChange={(e) => setForm({ ...form, obrigatorio: e.target.checked })}
                  />
                  <span>Obrigatória</span>
                </label>
              </div>

              <label className="block text-xs font-medium text-muted">
                Dica
                <input
                  className={fieldClass}
                  value={form.hint}
                  onChange={(e) => setForm({ ...form, hint: e.target.value })}
                  placeholder="Ajuda abaixo da pergunta (opcional)"
                />
              </label>

              <label className="block text-xs font-medium text-muted">
                Placeholder
                <input
                  className={fieldClass}
                  value={form.placeholder}
                  onChange={(e) => setForm({ ...form, placeholder: e.target.value })}
                  placeholder="Texto dentro do campo (opcional)"
                />
              </label>

              {['select', 'multiselect', 'scale'].includes(form.tipo) && (
                <label className="block text-xs font-medium text-muted">
                  Opções (uma por linha)
                  <textarea
                    className={fieldClass}
                    rows={3}
                    value={form.opcoesText}
                    onChange={(e) => setForm({ ...form, opcoesText: e.target.value })}
                    placeholder={'Opção 1\nOpção 2\nOpção 3'}
                  />
                </label>
              )}

              {error && <p className="text-sm text-red-700">{error}</p>}

              <div className="mt-1 flex justify-end gap-2">
                <button
                  type="button"
                  className="rounded-lg border border-navy/15 px-3 py-1.5 text-sm"
                  onClick={closeModal}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-orange px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {saving ? 'Salvando…' : editingId ? 'Salvar' : 'Criar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
