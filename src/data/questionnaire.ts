import type { FormField } from './departments'



/** ID fixo do questionário único (não é um setor). */

export const QUESTIONARIO_ID = 'geral'



/** Setores usados na pergunta "Qual setor você é?". */

export const SETORES = [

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

] as const



/**

 * 10 perguntas úteis + 3 extras (gestor / financeiro / auditoria).

 * WhatsApp e e-mail são dois campos; um dos dois é obrigatório no formulário.

 */

export const questionnaireFields: FormField[] = [

  {

    id: 'nome',

    label: 'Qual é o seu nome?',

    type: 'text',

    required: true,

    placeholder: 'Nome completo',

  },

  {

    id: 'whatsapp',

    label: 'Qual o seu WhatsApp?',

    type: 'text',

    placeholder: '(61) 9109-4654',

    hint: 'Opcional se informar o e-mail na próxima etapa.',

  },

  {

    id: 'email',

    label: 'Qual o seu e-mail?',

    type: 'text',

    placeholder: 'nome@empresa.com',

    hint: 'Se já informou o WhatsApp, pode pular. Caso contrário, o e-mail é obrigatório.',

  },

  {

    id: 'setor',

    label: 'Qual setor você é?',

    type: 'select',

    required: true,

    options: [...SETORES],

  },

  {

    id: 'unidade',

    label: 'Qual unidade ou área você atua?',

    type: 'text',

    required: true,

    placeholder: 'Ex.: Regional Sul, Matriz, Loja X',

  },

  {

    id: 'cargo',

    label: 'Qual é o seu cargo?',

    type: 'text',

    required: true,

    placeholder: 'Ex.: analista, supervisor, gestor',

  },

  {

    id: 'consome_tempo',

    label: 'Qual tarefa mais consome o seu tempo?',

    type: 'textarea',

    required: true,

    placeholder: 'O que você faz, em qual sistema e com que frequência',

    hint: 'Diga o que você faz, em qual sistema (Excel, F360, WhatsApp, e-mail, outro) e com que frequência (todo dia / toda semana / todo mês). Evite respostas genéricas como “reuniões” ou “organizar coisas”.',

  },

  {

    id: 'origem_dados',

    label: 'De onde vêm os dados dessa tarefa?',

    type: 'multiselect',

    required: true,

    options: [

      'Planilha',

      'Sistema interno',

      'E-mail',

      'WhatsApp',

      'Papel / foto',

      'Outra pessoa',

      'Não sei',

    ],

    hint: 'Pode marcar mais de uma. Sem fonte de dado, o agente vira só um chatbot.',

  },

  {

    id: 'entrega',

    label: 'O que você entrega no final?',

    type: 'textarea',

    required: true,

    placeholder: 'Ex.: DRE, fechamento de caixa, relatório para a diretoria, escala, checklist',

    hint: 'Isso define o que o agente deve produzir.',

  },

  {

    id: 'impacto_atraso',

    label: 'Se essa tarefa falhar ou atrasar, o que acontece?',

    type: 'select',

    required: true,

    options: [

      'Incomoda',

      'Gera retrabalho',

      'Atrasa outro setor',

      'Impacto financeiro',

      'Risco de auditoria',

    ],

    hint: 'Serve para priorizar o que entra primeiro.',

  },

  {

    id: 'urgencia',

    label: 'Quão urgente é melhorar isso?',

    type: 'scale',

    required: true,

    options: ['1', '2', '3', '4', '5'],

    hint: '1 = pode esperar o trimestre · 3 = este mês · 5 = esta semana',

  },

  {

    id: 'exemplo',

    label: 'Tem um exemplo real para me mostrar?',

    type: 'textarea',

    placeholder: 'Cole um trecho, descreva um print, uma mensagem ou um relatório',

    hint: 'Opcional, mas um exemplo vale mais que três parágrafos. Pode colar texto ou descrever o anexo.',

  },

  {

    id: 'quem_usa',

    label: 'Quem mais usa o mesmo processo?',

    type: 'select',

    required: true,

    options: ['Só eu', 'Meu time', 'Várias unidades'],

    hint: 'Define se o apoio é pessoal ou de setor.',

  },

  {

    id: 'o_que_tentaram',

    label: 'O que já tentaram para resolver isso?',

    type: 'select',

    required: true,

    options: ['Nada', 'Planilha', 'Pessoa extra', 'Sistema'],

  },

  {

    id: 'autonomia_agente',

    label: 'O agente pode só sugerir ou pode executar?',

    type: 'select',

    required: true,

    options: [

      'Consultar',

      'Rascunhar',

      'Lançar com aprovação',

      'Lançar sozinho',

    ],

    hint: 'Isso muda o desenho do agente por completo.',

  },

]

