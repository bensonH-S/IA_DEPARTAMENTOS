import { useEffect, useMemo, useRef, useState } from 'react'
import type { Department, FormField } from '../data/departments'
import { asQuestion } from '../lib/question'

type Props = {
  department: Department
  knownNome?: string
  submitting?: boolean
  introTitle?: string
  introBody?: string
  onSubmit: (answers: Record<string, string | string[]>) => void
}

function isFilled(field: FormField, value: string | string[]) {
  if (field.type === 'multiselect') {
    return Array.isArray(value) && value.length > 0
  }
  return String(value ?? '').trim().length > 0
}

function isPhoneField(id: string) {
  return id === 'whatsapp' || id === 'contato'
}

function isEmailField(id: string) {
  return id === 'email'
}

function maskPhone(raw: string): string {
  // Strip everything except digits
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 11)
  const len = digits.length

  if (len === 0) return ''
  if (len <= 2) return `(${digits}`
  if (len <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`
  // Mobile: 11 digits → (XX) XXXXX-XXXX
  // Landline: 10 digits → (XX) XXXX-XXXX
  if (len <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
}

function isValidPhone(raw: string) {
  const digits = String(raw || '').replace(/\D/g, '')
  return digits.length >= 10 && digits.length <= 15
}

function isValidEmail(raw: string) {
  const v = String(raw || '').trim()
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)
}

function CustomSelectControl({
  options = [],
  value,
  onChange,
}: {
  options?: string[]
  value: string
  onChange: (val: string) => void
}) {
  const selectedValue = value ?? ''

  return (
    <div className="ck-form__checks" role="radiogroup">
      {options.map((opt) => {
        const selected = selectedValue === opt
        return (
          <button
            key={opt}
            type="button"
            className={`ck-form__check${selected ? ' is-on' : ''}`}
            onClick={() => onChange(opt)}
            role="radio"
            aria-checked={selected}
          >
            <span className={`ck-form__radio-icon${selected ? ' is-on' : ''}`} />
            <span>{opt}</span>
          </button>
        )
      })}
    </div>
  )
}

function FieldControl({
  field,
  value,
  onChange,
}: {
  field: FormField
  value: string | string[]
  onChange: (next: string | string[]) => void
}) {
  if (field.type === 'textarea') {
    return (
      <textarea
        id={field.id}
        className="ck-form__textarea"
        rows={3}
        value={(value as string) ?? ''}
        onChange={(e) => onChange(e.target.value)}
        placeholder={field.placeholder}
        autoFocus
      />
    )
  }

  if (field.type === 'select') {
    return (
      <CustomSelectControl
        options={field.options}
        value={(value as string) ?? ''}
        onChange={(next) => onChange(next)}
      />
    )
  }

  if (field.type === 'scale') {
    const current = (value as string) ?? ''
    return (
      <div>
        <div className="ck-form__scale" role="radiogroup">
          {field.options?.map((opt) => {
            const selected = current === opt
            return (
              <button
                key={opt}
                type="button"
                onClick={() => onChange(opt)}
                className={`ck-form__scale-btn${selected ? ' is-on' : ''}`}
                aria-pressed={selected}
              >
                {opt}
              </button>
            )
          })}
        </div>
        {field.hint ? <p className="ck-form__hint">{field.hint}</p> : null}
      </div>
    )
  }

  if (field.type === 'multiselect') {
    const selected = Array.isArray(value) ? value : []
    return (
      <div className="ck-form__checks">
        {field.options?.map((opt) => {
          const checked = selected.includes(opt)
          return (
            <label key={opt} className={`ck-form__check${checked ? ' is-on' : ''}`}>
              <input
                type="checkbox"
                checked={checked}
                onChange={() => {
                  onChange(
                    checked ? selected.filter((s) => s !== opt) : [...selected, opt],
                  )
                }}
              />
              <span>{opt}</span>
            </label>
          )
        })}
      </div>
    )
  }

  if (isPhoneField(field.id)) {
    return (
      <input
        id={field.id}
        type="tel"
        inputMode="numeric"
        autoComplete="tel"
        className="ck-form__input"
        value={(value as string) ?? ''}
        onChange={(e) => onChange(maskPhone(e.target.value))}
        placeholder={field.placeholder || '(61) 99109-4654'}
        maxLength={15}
        autoFocus
      />
    )
  }

  if (isEmailField(field.id)) {
    return (
      <input
        id={field.id}
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className="ck-form__input"
        value={(value as string) ?? ''}
        onChange={(e) => onChange(e.target.value.replace(/\s/g, '').toLowerCase())}
        placeholder={field.placeholder}
        autoFocus
      />
    )
  }

  return (
    <input
      id={field.id}
      type="text"
      className="ck-form__input"
      value={(value as string) ?? ''}
      onChange={(e) => onChange(e.target.value)}
      placeholder={field.placeholder}
      autoFocus
    />
  )
}

export function RequirementForm({
  department,
  knownNome,
  submitting,
  introTitle,
  introBody,
  onSubmit,
}: Props) {
  const fields = department.fields
  const initial = useMemo(() => {
    const map: Record<string, string | string[]> = {}
    for (const f of fields) {
      map[f.id] = f.type === 'multiselect' ? [] : ''
    }
    return map
  }, [fields])

  const [answers, setAnswers] = useState(initial)
  const [step, setStep] = useState(0)
  const [error, setError] = useState('')
  const fieldAreaRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fieldAreaRef.current?.scrollTo({ top: 0 })
  }, [step])

  const field = fields[step]
  const total = fields.length
  const isLast = step >= total - 1
  const progress = total ? ((step + 1) / total) * 100 : 0

  function goNext() {
    if (!field) return
    setError('')
    if (field.required && !isFilled(field, answers[field.id])) {
      setError('Responda para continuar')
      return
    }
    if (isPhoneField(field.id)) {
      const phone = String(answers[field.id] || '').trim()
      if (phone && !isValidPhone(phone)) {
        setError('Digite um número válido (só dígitos, com DDD)')
        return
      }
    }
    if (isEmailField(field.id)) {
      const em = String(answers.email || '').trim()
      if (em && !isValidEmail(em)) {
        setError('Digite um e-mail válido (ex.: nome@empresa.com)')
        return
      }
      const wa = String(answers.whatsapp || '').trim()
      if (!wa && !em) {
        setError('Informe WhatsApp ou e-mail para continuar')
        return
      }
      if (wa && !isValidPhone(wa) && !em) {
        setError('Informe um WhatsApp válido ou um e-mail')
        return
      }
    }
    if (isLast) {
      onSubmit(answers)
      return
    }
    setStep((s) => s + 1)
  }

  if (!field) {
    return <p className="ck-form__empty">Sem perguntas.</p>
  }

  return (
    <>
      {step === 0 && introBody ? (
        <>
          {introTitle ? <p className="ck-visitas__section">{introTitle}</p> : null}
          <p className="ck-form__intro">{introBody}</p>
        </>
      ) : null}

      {knownNome ? (
        <p className="ck-form__hint" style={{ marginBottom: 12 }}>
          Olá, <strong>{knownNome}</strong>
        </p>
      ) : null}

      <div className="ck-form__progress">
        <span>
          Pergunta {step + 1} de {total}
        </span>
        <span>{Math.round(progress)}%</span>
      </div>
      <div className="ck-form__bar" aria-hidden>
        <span style={{ width: `${progress}%` }} />
      </div>

      <div key={field.id} className="ck-form__card">
        <div className="ck-form__card-head">
          <span className="ck-form__num" aria-hidden>
            {step + 1}
          </span>
          <div className="ck-form__card-copy">
            <p className="ck-form__q">
              {asQuestion(field.label)}
              {field.required ? <span className="ck-form__req">*</span> : null}
            </p>
            {field.hint && field.type !== 'scale' ? (
              <p className="ck-form__hint">{field.hint}</p>
            ) : null}
          </div>
        </div>
        <div className="ck-form__field" ref={fieldAreaRef}>
          <FieldControl
            field={field}
            value={answers[field.id]}
            onChange={(next) => setAnswers((prev) => ({ ...prev, [field.id]: next }))}
          />
        </div>

        {error ? <p className="ck-form__error">{error}</p> : null}

        <div className="ck-form__actions">
          {step > 0 ? (
            <button
              type="button"
              className="ck-form__btn ck-form__btn--ghost"
              onClick={() => {
                setError('')
                setStep((s) => s - 1)
              }}
            >
              Voltar
            </button>
          ) : null}
          <button
            type="button"
            disabled={submitting}
            onClick={goNext}
            className="ck-form__btn ck-form__btn--primary"
          >
            {submitting ? 'Enviando…' : isLast ? 'Enviar respostas' : 'Próxima'}
          </button>
        </div>
      </div>
    </>
  )
}
