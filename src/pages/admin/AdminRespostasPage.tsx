import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { useConfirm } from '../../components/ConfirmProvider'
import { api, type Departamento, type RespostaAdmin } from '../../lib/api'
import { asQuestion } from '../../lib/question'

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const LABEL_MAP: Record<string, string> = {
  nome: 'Qual é o seu nome?',
  whatsapp: 'Qual o seu WhatsApp?',
  email: 'Qual o seu e-mail?',
  contato: 'WhatsApp ou e-mail',
  cargo: 'Qual é o seu cargo?',
  setor: 'Qual setor você é?',
  unidade: 'Qual unidade ou área você atua?',
  consome_tempo: 'Qual tarefa mais consome o seu tempo?',
  origem_dados: 'De onde vêm os dados dessa tarefa?',
  entrega: 'O que você entrega no final?',
  impacto_atraso: 'Se essa tarefa falhar ou atrasar, o que acontece?',
  urgencia: 'Quão urgente é melhorar isso?',
  exemplo: 'Tem um exemplo real para me mostrar?',
  quem_usa: 'Quem mais usa o mesmo processo?',
  o_que_tentaram: 'O que já tentaram para resolver isso?',
  autonomia_agente: 'O agente pode só sugerir ou pode executar?',
  precisa_sistema: 'Como um agente de IA poderia ajudar no seu departamento?',
  prioridade: 'Quais 3 coisas você priorizaria no primeiro mês?',
  ideias_livres: 'Quer deixar alguma ideia ou exemplo?',
  departamento: 'Qual departamento?',
  origem: 'Qual a origem?',
}

const IDENTITY_KEYS = new Set([
  'nome',
  'whatsapp',
  'email',
  'contato',
  'cargo',
  'setor',
  'unidade',
  'departamento',
])

function labelForKey(key: string) {
  return asQuestion(LABEL_MAP[key] || key.replaceAll('_', ' '))
}

function AnswerValue({ value, fieldKey }: { value: string | string[]; fieldKey: string }) {
  if (Array.isArray(value)) {
    if (!value.length) return <span className="text-muted">Não informado</span>
    return (
      <div className="flex flex-wrap gap-1.5">
        {value.map((v) => (
          <span
            key={v}
            className="rounded-full bg-orange/10 px-2.5 py-0.5 text-xs font-medium text-orange"
          >
            {v}
          </span>
        ))}
      </div>
    )
  }

  const text = String(value ?? '').trim()
  if (!text) return <span className="text-muted">Não informado</span>

  if (fieldKey === 'urgencia') {
    const n = Number(text)
    return (
      <div className="flex items-center gap-2">
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((i) => (
            <span
              key={i}
              className={`size-2.5 rounded-full ${i <= n ? 'bg-orange' : 'bg-navy/15'}`}
            />
          ))}
        </div>
        <span className="text-sm font-semibold text-ink">{text} / 5</span>
      </div>
    )
  }

  return <span className="whitespace-pre-wrap text-sm leading-relaxed text-ink">{text}</span>
}

function splitAnswers(respostas: Record<string, string | string[]>) {
  const identity: Array<[string, string | string[]]> = []
  const content: Array<[string, string | string[]]> = []
  for (const [key, value] of Object.entries(respostas)) {
    if (IDENTITY_KEYS.has(key)) identity.push([key, value])
    else content.push([key, value])
  }
  const order = ['nome', 'whatsapp', 'email', 'contato', 'setor', 'cargo', 'unidade']
  identity.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
  return { identity, content }
}

export function AdminRespostasPage() {
  const { confirm } = useConfirm()
  const [departamentos, setDepartamentos] = useState<Departamento[]>([])
  const [filter, setFilter] = useState('')
  const [respostas, setRespostas] = useState<RespostaAdmin[]>([])
  const [openId, setOpenId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  async function load() {
    setLoading(true)
    setError('')
    try {
      const [deps, list] = await Promise.all([
        api.departamentos(),
        api.respostas(filter || undefined),
      ])
      setDepartamentos(deps)
      setRespostas(list)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter])

  const total = useMemo(() => respostas.length, [respostas])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-navy">Respostas</h1>
        <p className="mt-1 text-sm text-muted">
          Detalhe do que cada colaborador enviou no questionário.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <select
          className="field-input rounded-lg border border-navy/10 bg-white px-3 py-2 text-sm"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="">Todos os setores</option>
          {departamentos.map((d) => (
            <option key={d.id} value={d.id}>
              {d.nome}
            </option>
          ))}
        </select>
        <span className="rounded-full bg-navy/5 px-2.5 py-1 text-xs font-medium text-muted">
          {total} {total === 1 ? 'resposta' : 'respostas'}
        </span>
      </div>

      {error && <p className="text-sm text-red-700">{error}</p>}
      {loading ? (
        <p className="text-sm text-muted">Carregando…</p>
      ) : respostas.length === 0 ? (
        <p className="rounded-xl border border-dashed border-navy/20 bg-white px-4 py-10 text-center text-sm text-muted">
          Nenhuma resposta ainda.
        </p>
      ) : (
        <ul className="space-y-3">
          {respostas.map((r) => {
            const open = openId === r.id
            const setor =
              (typeof r.respostas.setor === 'string' && r.respostas.setor) ||
              r.departamentoNome ||
              'Sem setor'
            const { identity, content } = splitAnswers(r.respostas)

            return (
              <li
                key={r.id}
                className="overflow-hidden rounded-2xl border border-navy/10 bg-white shadow-sm"
              >
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left sm:px-5"
                  onClick={() => setOpenId(open ? null : r.id)}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-orange/10 px-2.5 py-0.5 text-[11px] font-semibold text-orange">
                        {setor}
                      </span>
                      <span className="text-xs text-muted">{formatDate(r.criadoEm)}</span>
                    </div>
                    <p className="mt-1.5 truncate text-base font-semibold text-ink">
                      {r.nome || 'Sem nome'}
                    </p>
                    <p className="mt-0.5 truncate text-sm text-muted">
                      {r.contato || 'Sem contato'}
                      {r.unidade ? ` · ${r.unidade}` : ''}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-lg border border-navy/10 px-2.5 py-1 text-xs font-medium text-navy">
                    {open ? 'Fechar' : 'Ver detalhes'}
                  </span>
                </button>

                {open && (
                  <div className="border-t border-navy/10 bg-[#faf9fc] px-4 py-5 sm:px-5">
                    <div className="grid gap-4 lg:grid-cols-2">
                      <section className="rounded-xl border border-navy/10 bg-white p-4">
                        <h3 className="text-xs font-semibold uppercase tracking-wide text-orange">
                          Dados do colaborador
                        </h3>
                        <dl className="mt-3 space-y-3">
                          {identity.length === 0 ? (
                            <p className="text-sm text-muted">Sem dados de identificação.</p>
                          ) : (
                            identity.map(([key, value]) => (
                              <div key={key} className="border-b border-navy/5 pb-2 last:border-0 last:pb-0">
                                <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">
                                  {labelForKey(key)}
                                </dt>
                                <dd className="mt-1">
                                  <AnswerValue value={value} fieldKey={key} />
                                </dd>
                              </div>
                            ))
                          )}
                        </dl>
                      </section>

                      <section className="rounded-xl border border-navy/10 bg-white p-4 lg:col-span-1">
                        <h3 className="text-xs font-semibold uppercase tracking-wide text-orange">
                          Respostas do questionário
                        </h3>
                        <dl className="mt-3 space-y-4">
                          {content.length === 0 ? (
                            <p className="text-sm text-muted">Sem respostas adicionais.</p>
                          ) : (
                            content.map(([key, value]) => (
                              <div key={key} className="rounded-lg bg-[#f8f7fb] px-3 py-2.5">
                                <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">
                                  {labelForKey(key)}
                                </dt>
                                <dd className="mt-1.5">
                                  <AnswerValue value={value} fieldKey={key} />
                                </dd>
                              </div>
                            ))
                          )}
                        </dl>
                      </section>
                    </div>

                    <div className="mt-4 flex justify-end">
                      <button
                        type="button"
                        className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700"
                        onClick={async () => {
                          const ok = await confirm({
                            title: 'Excluir resposta',
                            message:
                              'Deseja mesmo excluir esta resposta? Esta ação não pode ser desfeita.',
                            confirmLabel: 'Excluir',
                          })
                          if (!ok) return
                          try {
                            await api.excluirResposta(r.id)
                            setOpenId(null)
                            await load()
                            toast.success('Resposta excluída')
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : 'Falha ao excluir')
                          }
                        }}
                      >
                        Excluir resposta
                      </button>
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
