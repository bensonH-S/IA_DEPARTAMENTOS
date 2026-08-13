import { useParams } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { FormMobileShell } from '../components/mobile/FormMobileShell'
import { RequirementForm } from '../components/RequirementForm'
import { api, apiUrl, type FormFieldApi } from '../lib/api'
import type { Department, FormField } from '../data/departments'
import { QUESTIONARIO_ID } from '../data/questionnaire'
import {
  DEFAULT_FORM_THANKS,
  FORM_WELCOME,
  normalizeFormThanks,
  type FormThanksMessage,
} from '../lib/inviteMessage'

export function FormPage() {
  const { id } = useParams<{ id?: string }>()
  const [done, setDone] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [department, setDepartment] = useState<Department | null>(null)
  const [submittedNome, setSubmittedNome] = useState('')
  const [thanks, setThanks] = useState<FormThanksMessage>(DEFAULT_FORM_THANKS)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setLoadError('')
      try {
        const [fields, thanksRes] = await Promise.all([
          api.perguntasPublicas(),
          api.thanksMessagePublica().catch(() => ({ message: DEFAULT_FORM_THANKS })),
        ])
        const mapped: FormField[] = fields.map((f: FormFieldApi) => ({
          id: f.id,
          label: f.label,
          hint: f.hint,
          type: f.type,
          required: f.required,
          options: f.options,
          placeholder: f.placeholder,
        }))
        if (!cancelled) {
          setThanks(normalizeFormThanks(thanksRes.message))
          setDepartment({
            id: QUESTIONARIO_ID,
            name: 'Informática',
            short: 'Informática',
            blurb: FORM_WELCOME.body,
            accent: '#E8520A',
            fields: mapped,
          })
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Erro ao carregar formulário')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [id])

  if (loading) {
    return (
      <FormMobileShell
        titleLine1="Informática"
        titleLine2="Formulário"
        sub="A carregar o questionário"
      >
        <div className="ck-form__wizard">
          <p className="ck-form__loading">Carregando formulário…</p>
        </div>
      </FormMobileShell>
    )
  }

  if (loadError) {
    return (
      <FormMobileShell
        titleLine1="Informática"
        titleLine2="Formulário"
        sub="Não foi possível abrir"
      >
        <div className="ck-form__wizard">
          <p className="ck-form__banner">{loadError}</p>
        </div>
      </FormMobileShell>
    )
  }

  if (!department) {
    return (
      <FormMobileShell titleLine1="Informática" titleLine2="Formulário" sub="Indisponível agora">
        <div className="ck-form__wizard">
          <p className="ck-form__empty">Formulário indisponível.</p>
        </div>
      </FormMobileShell>
    )
  }

  if (done) {
    return (
      <FormMobileShell
        titleLine1="Obrigado"
        titleLine2={submittedNome ? submittedNome.split(' ')[0] : undefined}
        sub={thanks.sub}
      >
        <div className="ck-form__wizard">
          <div className="ck-form__done">
            <div className="ck-form__done-mark" aria-hidden>
              ✓
            </div>
            <h2>{thanks.title}</h2>
            <p>{thanks.body}</p>
            <div className="ck-form__steps">
              <strong>{thanks.stepsTitle}</strong>
              <ol>
                {thanks.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>
            <p style={{ marginTop: 16 }}>{thanks.footer}</p>
          </div>
        </div>
      </FormMobileShell>
    )
  }

  const total = department.fields.length

  return (
    <FormMobileShell
      titleLine1="Informática"
      titleLine2="Formulário"
      sub="Agentes de IA nos departamentos"
      metrics={[
        { value: total, label: 'perguntas' },
        { value: 'IA', label: 'agentes', accent: true },
      ]}
    >
      <div className="ck-form__wizard">
        {submitError ? <p className="ck-form__banner">{submitError}</p> : null}

        {department.fields.length === 0 ? (
          <p className="ck-form__empty">Ainda não há perguntas configuradas.</p>
        ) : (
          <RequirementForm
            department={department}
            submitting={submitting}
            introTitle="Para começar"
            introBody={FORM_WELCOME.body}
            onSubmit={async (answers) => {
              setSubmitting(true)
              setSubmitError('')
              try {
                const nome = String(answers.nome || '')
                const contato = [answers.whatsapp, answers.email, answers.contato]
                  .map((v) => String(v || '').trim())
                  .filter(Boolean)
                  .join(' · ')
                const res = await fetch(apiUrl('/api/respostas'), {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    departamentoId: QUESTIONARIO_ID,
                    nome,
                    contato,
                    unidade: String(answers.unidade || ''),
                    respostas: answers,
                  }),
                })
                if (!res.ok) {
                  const data = await res.json().catch(() => null)
                  throw new Error(data?.error || 'Falha ao enviar')
                }
                setSubmittedNome(nome)
                setDone(true)
              } catch (err) {
                setSubmitError(err instanceof Error ? err.message : 'Falha ao enviar')
              } finally {
                setSubmitting(false)
              }
            }}
          />
        )}
      </div>
    </FormMobileShell>
  )
}
