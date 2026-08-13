/** Mensagem genérica com link do formulário (servidor). */
export function buildInviteMessage(formUrl, nome) {
  const saudacao = nome ? `Olá, ${nome}!` : 'Olá!'
  return [
    saudacao,
    '',
    'Quero conhecer a sua rotina: o que consome tempo, onde as coisas travam e onde posso ajudar de verdade.',
    '',
    'Leva só alguns minutos — é só responder neste link:',
    '',
    formUrl,
    '',
    'Obrigado por partilhar.',
  ].join('\n')
}

export function publicFormUrl() {
  const raw = String(process.env.PUBLIC_FORM_URL || process.env.PUBLIC_APP_URL || '').trim()
  if (!raw) return 'https://grupoalvim.com.br/formulario'
  const base = raw.replace(/\/$/, '')
  if (/\/formulario$/i.test(base)) return base
  return `${base}/formulario`
}

export function publicBasePath() {
  const raw = String(process.env.PUBLIC_BASE_PATH || '/formulario').trim() || '/formulario'
  const withSlash = raw.startsWith('/') ? raw : `/${raw}`
  return withSlash.replace(/\/+$/, '') || '/formulario'
}

export const DEFAULT_FORM_THANKS = {
  sub: 'Já guardei o que me contou',
  title: 'Recebi as suas respostas',
  body: 'Cada detalhe que você compartilhou me ajuda a entender a sua rotina e a preparar apoio mais útil no dia a dia do seu departamento.',
  stepsTitle: 'O que faço a seguir',
  steps: [
    'Organizo o que você descreveu — tarefas, dores e o que mais consome tempo.',
    'Uso isso para afinar como posso ajudar na sua rotina, sem inventar o que não pediu.',
    'Quando estiver pronto, o apoio chega alinhado ao que você realmente precisa.',
  ],
  footer: 'Pode fechar esta página — eu já fiquei com o registo.',
}

export function normalizeFormThanks(raw) {
  const base = DEFAULT_FORM_THANKS
  if (!raw || typeof raw !== 'object') return { ...base, steps: [...base.steps] }
  const steps = Array.isArray(raw.steps)
    ? raw.steps.map((s) => String(s || '').trim()).filter(Boolean)
    : base.steps
  return {
    sub: String(raw.sub ?? base.sub).trim() || base.sub,
    title: String(raw.title ?? base.title).trim() || base.title,
    body: String(raw.body ?? base.body).trim() || base.body,
    stepsTitle: String(raw.stepsTitle ?? base.stepsTitle).trim() || base.stepsTitle,
    steps: steps.length ? steps : [...base.steps],
    footer: String(raw.footer ?? base.footer).trim() || base.footer,
  }
}
