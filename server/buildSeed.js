import { writeFileSync } from 'fs'

const QUESTIONARIO_ID = 'geral'

const SETORES = [
  'Recursos Humanos',
  'Financeiro',
  'Auditoria',
  'Diretoria',
  'CEO',
  'Coordenação de Regionais',
  'Supervisor de Delivery',
  'Supervisor de Qualidade',
  'Marketing',
  'Manutenção',
  'Gestores',
  'Outro',
]

const fields = [
  {
    campoId: 'nome',
    label: 'Qual é o seu nome?',
    hint: null,
    tipo: 'text',
    obrigatorio: true,
    opcoes: null,
    placeholder: 'Nome completo',
  },
  {
    campoId: 'whatsapp',
    label: 'Qual o seu WhatsApp?',
    hint: 'WhatsApp ou e-mail: preencha pelo menos um.',
    tipo: 'text',
    obrigatorio: false,
    opcoes: null,
    placeholder: 'DDD + número',
  },
  {
    campoId: 'email',
    label: 'Qual o seu e-mail?',
    hint: 'Se já informou o WhatsApp, pode pular. Caso contrário, o e-mail é obrigatório.',
    tipo: 'text',
    obrigatorio: false,
    opcoes: null,
    placeholder: 'nome@empresa.com',
  },
  {
    campoId: 'setor',
    label: 'Qual setor você é?',
    hint: null,
    tipo: 'select',
    obrigatorio: true,
    opcoes: SETORES,
    placeholder: null,
  },
  {
    campoId: 'unidade',
    label: 'Qual unidade ou área você atua?',
    hint: null,
    tipo: 'text',
    obrigatorio: true,
    opcoes: null,
    placeholder: 'Ex.: Regional Sul, Matriz, Loja X',
  },
  {
    campoId: 'cargo',
    label: 'Qual é o seu cargo?',
    hint: null,
    tipo: 'text',
    obrigatorio: true,
    opcoes: null,
    placeholder: 'Ex.: analista, supervisor, gestor',
  },
  {
    campoId: 'consome_tempo',
    label: 'Qual tarefa mais consome o seu tempo?',
    hint: 'Diga o que você faz, em qual sistema (Excel, F360, WhatsApp, e-mail, outro) e com que frequência (todo dia / toda semana / todo mês). Evite respostas genéricas como “reuniões” ou “organizar coisas”.',
    tipo: 'textarea',
    obrigatorio: true,
    opcoes: null,
    placeholder: 'O que você faz, em qual sistema e com que frequência',
  },
  {
    campoId: 'origem_dados',
    label: 'De onde vêm os dados dessa tarefa?',
    hint: 'Pode marcar mais de uma. Sem fonte de dado, o agente vira só um chatbot.',
    tipo: 'multiselect',
    obrigatorio: true,
    opcoes: [
      'Planilha',
      'Sistema interno',
      'E-mail',
      'WhatsApp',
      'Papel / foto',
      'Outra pessoa',
      'Não sei',
    ],
    placeholder: null,
  },
  {
    campoId: 'entrega',
    label: 'O que você entrega no final?',
    hint: 'Isso define o que o agente deve produzir.',
    tipo: 'textarea',
    obrigatorio: true,
    opcoes: null,
    placeholder: 'Ex.: DRE, fechamento de caixa, relatório para a diretoria, escala, checklist',
  },
  {
    campoId: 'impacto_atraso',
    label: 'Se essa tarefa falhar ou atrasar, o que acontece?',
    hint: 'Serve para priorizar o que entra primeiro.',
    tipo: 'select',
    obrigatorio: true,
    opcoes: [
      'Incomoda',
      'Gera retrabalho',
      'Atrasa outro setor',
      'Impacto financeiro',
      'Risco de auditoria',
    ],
    placeholder: null,
  },
  {
    campoId: 'urgencia',
    label: 'Quão urgente é melhorar isso?',
    hint: '1 = pode esperar o trimestre · 3 = este mês · 5 = esta semana',
    tipo: 'scale',
    obrigatorio: true,
    opcoes: ['1', '2', '3', '4', '5'],
    placeholder: null,
  },
  {
    campoId: 'exemplo',
    label: 'Tem um exemplo real para me mostrar?',
    hint: 'Opcional, mas um exemplo vale mais que três parágrafos. Pode colar texto ou descrever o anexo.',
    tipo: 'textarea',
    obrigatorio: false,
    opcoes: null,
    placeholder: 'Cole um trecho, descreva um print, uma mensagem ou um relatório',
  },
  {
    campoId: 'quem_usa',
    label: 'Quem mais usa o mesmo processo?',
    hint: 'Define se o apoio é pessoal ou de setor.',
    tipo: 'select',
    obrigatorio: true,
    opcoes: ['Só eu', 'Meu time', 'Várias unidades'],
    placeholder: null,
  },
  {
    campoId: 'o_que_tentaram',
    label: 'O que já tentaram para resolver isso?',
    hint: null,
    tipo: 'select',
    obrigatorio: true,
    opcoes: ['Nada', 'Planilha', 'Pessoa extra', 'Sistema'],
    placeholder: null,
  },
  {
    campoId: 'autonomia_agente',
    label: 'O agente pode só sugerir ou pode executar?',
    hint: 'Isso muda o desenho do agente por completo.',
    tipo: 'select',
    obrigatorio: true,
    opcoes: ['Consultar', 'Rascunhar', 'Lançar com aprovação', 'Lançar sozinho'],
    placeholder: null,
  },
]

const seed = [
  {
    id: QUESTIONARIO_ID,
    fields: fields.map((f, i) => ({ ...f, ordem: i + 1 })),
  },
]

writeFileSync('server/perguntasSeed.json', JSON.stringify(seed, null, 2))
console.log('OK', fields.length, 'perguntas')
