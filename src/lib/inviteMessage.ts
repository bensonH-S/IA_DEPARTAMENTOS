/** Mensagem genérica enviada pelo WhatsApp com o link do formulário. */
export function buildInviteMessage(formUrl: string) {
  return [
    'Olá!',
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

export const FORM_WELCOME = {
  eyebrow: 'Informática',
  title: 'Olá, Colaborador',
  body: 'Quero conhecer a sua rotina: o que consome tempo, onde as coisas travam e onde posso ajudar de verdade. Cada resposta que você me der eu uso para aprender e melhorar o apoio ao seu dia a dia.',
}

/** Mensagem da tela final do formulário (após enviar). */
export type FormThanksMessage = {
  sub: string
  title: string
  body: string
  stepsTitle: string
  steps: string[]
  footer: string
}

export const DEFAULT_FORM_THANKS: FormThanksMessage = {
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

export function normalizeFormThanks(raw: unknown): FormThanksMessage {
  const base = DEFAULT_FORM_THANKS
  if (!raw || typeof raw !== 'object') return { ...base, steps: [...base.steps] }
  const o = raw as Record<string, unknown>
  const steps = Array.isArray(o.steps)
    ? o.steps.map((s) => String(s || '').trim()).filter(Boolean)
    : base.steps
  return {
    sub: String(o.sub ?? base.sub).trim() || base.sub,
    title: String(o.title ?? base.title).trim() || base.title,
    body: String(o.body ?? base.body).trim() || base.body,
    stepsTitle: String(o.stepsTitle ?? base.stepsTitle).trim() || base.stepsTitle,
    steps: steps.length ? steps : [...base.steps],
    footer: String(o.footer ?? base.footer).trim() || base.footer,
  }
}
