import type { LeadCrm } from "@/lib/crm-visual";

// Dados de exemplo para a prévia. O CRM real lê do banco.
export const LEADS_EXEMPLO: LeadCrm[] = [
  {
    "id": "1",
    "nome": "Dra. Marina Alves",
    "empresa": "Clínica Vitta",
    "cargo": "Sócia",
    "canal": "instagram",
    "origem": "frio",
    "contato": "@alves.clínica",
    "etapa": "novo",
    "temperatura": "frio",
    "ultima": "há 5 min",
    "proximaAcao": "Enviar 1ª mensagem",
    "resumo": "Perfil de clínica que posta sobre captação. Ainda sem contato.",
    "historico": [
      {
        "quando": "há 5 min",
        "texto": "Perfil de clínica que posta sobre captação. Ainda sem contato."
      },
      {
        "quando": "há alguns dias",
        "texto": "Clara encontrou o perfil e fez a 1ª abordagem"
      }
    ]
  },
  {
    "id": "2",
    "nome": "Rafael Moura",
    "empresa": "Moura Imóveis",
    "cargo": "Diretor",
    "canal": "linkedin",
    "origem": "frio",
    "contato": "linkedin.com/in/moura",
    "etapa": "novo",
    "temperatura": "frio",
    "ultima": "há 20 min",
    "proximaAcao": "Enviar convite com nota",
    "resumo": "Comentou post sobre vendas. Perfil bate com o cliente ideal.",
    "historico": [
      {
        "quando": "há 20 min",
        "texto": "Comentou post sobre vendas. Perfil bate com o cliente ideal."
      },
      {
        "quando": "há alguns dias",
        "texto": "Clara encontrou o perfil e fez a 1ª abordagem"
      }
    ]
  },
  {
    "id": "3",
    "nome": "Camila Torres",
    "empresa": "Studio CT",
    "cargo": "Fundadora",
    "canal": "instagram",
    "origem": "frio",
    "contato": "@torres.studio",
    "etapa": "contatado",
    "temperatura": "frio",
    "ultima": "há 1 h",
    "proximaAcao": "Aguardar resposta (2 dias)",
    "resumo": "Recebeu a 1ª mensagem hoje cedo.",
    "historico": [
      {
        "quando": "há 1 h",
        "texto": "Recebeu a 1ª mensagem hoje cedo."
      },
      {
        "quando": "há alguns dias",
        "texto": "Clara encontrou o perfil e fez a 1ª abordagem"
      }
    ]
  },
  {
    "id": "4",
    "nome": "Eduardo Lima",
    "empresa": "Lima & Filhos",
    "cargo": "CEO",
    "canal": "linkedin",
    "origem": "frio",
    "contato": "linkedin.com/in/lima",
    "etapa": "contatado",
    "temperatura": "morno",
    "ultima": "ontem",
    "proximaAcao": "Follow-up no LinkedIn",
    "resumo": "Aceitou o convite, ainda não respondeu.",
    "historico": [
      {
        "quando": "ontem",
        "texto": "Aceitou o convite, ainda não respondeu."
      },
      {
        "quando": "há alguns dias",
        "texto": "Clara encontrou o perfil e fez a 1ª abordagem"
      }
    ]
  },
  {
    "id": "5",
    "nome": "Patrícia Souza",
    "empresa": "PS Odontologia",
    "cargo": "Dona",
    "canal": "whatsapp",
    "origem": "entrada",
    "contato": "+55 65 98548-1844",
    "etapa": "conversa",
    "temperatura": "morno",
    "ultima": "há 12 min",
    "proximaAcao": "Enviar caso de estudo",
    "resumo": "Chegou pelo anúncio e perguntou como funciona.",
    "historico": [
      {
        "quando": "há 12 min",
        "texto": "Chegou pelo anúncio e perguntou como funciona."
      },
      {
        "quando": "há alguns dias",
        "texto": "Lead entrou pelo whatsapp"
      }
    ]
  },
  {
    "id": "6",
    "nome": "Bruno Carvalho",
    "empresa": "BC Fitness",
    "cargo": "Sócio",
    "canal": "instagram",
    "origem": "entrada",
    "contato": "@carvalho.bc",
    "etapa": "conversa",
    "temperatura": "quente",
    "ultima": "há 3 min",
    "proximaAcao": "Responder dúvida sobre preço",
    "resumo": "Mandou DM pedindo valores e prazo.",
    "historico": [
      {
        "quando": "há 3 min",
        "texto": "Mandou DM pedindo valores e prazo."
      },
      {
        "quando": "há alguns dias",
        "texto": "Lead entrou pelo instagram"
      }
    ]
  },
  {
    "id": "7",
    "nome": "Fernanda Rocha",
    "empresa": "Rocha Advocacia",
    "cargo": "Sócia",
    "canal": "linkedin",
    "origem": "frio",
    "contato": "linkedin.com/in/rocha",
    "etapa": "conversa",
    "temperatura": "frio",
    "ultima": "há 2 dias",
    "proximaAcao": "Reativar com pergunta",
    "resumo": "Respondeu 'depois vejo'.",
    "historico": [
      {
        "quando": "há 2 dias",
        "texto": "Respondeu 'depois vejo'."
      },
      {
        "quando": "há alguns dias",
        "texto": "Clara encontrou o perfil e fez a 1ª abordagem"
      }
    ]
  },
  {
    "id": "8",
    "nome": "Gustavo Prado",
    "empresa": "Prado Motors",
    "cargo": "Gerente",
    "canal": "whatsapp",
    "origem": "entrada",
    "contato": "+55 65 98959-2477",
    "etapa": "qualificado",
    "temperatura": "quente",
    "ultima": "há 40 min",
    "proximaAcao": "Propor horário de reunião",
    "resumo": "Tem equipe de 8 vendedores e quer organizar o funil.",
    "historico": [
      {
        "quando": "há 40 min",
        "texto": "Tem equipe de 8 vendedores e quer organizar o funil."
      },
      {
        "quando": "há alguns dias",
        "texto": "Lead entrou pelo whatsapp"
      }
    ]
  },
  {
    "id": "9",
    "nome": "Larissa Mendes",
    "empresa": "LM Estética",
    "cargo": "Fundadora",
    "canal": "instagram",
    "origem": "entrada",
    "contato": "@mendes.lm",
    "etapa": "qualificado",
    "temperatura": "morno",
    "ultima": "há 3 h",
    "proximaAcao": "Confirmar orçamento",
    "resumo": "Interesse claro, falta decidir o prazo.",
    "historico": [
      {
        "quando": "há 3 h",
        "texto": "Interesse claro, falta decidir o prazo."
      },
      {
        "quando": "há alguns dias",
        "texto": "Lead entrou pelo instagram"
      }
    ]
  },
  {
    "id": "10",
    "nome": "Thiago Barros",
    "empresa": "Barros Energia",
    "cargo": "Diretor",
    "canal": "linkedin",
    "origem": "frio",
    "contato": "linkedin.com/in/barros",
    "etapa": "reuniao",
    "temperatura": "quente",
    "ultima": "hoje 15h",
    "proximaAcao": "Reunião de apresentação",
    "resumo": "Reunião confirmada para hoje às 15h.",
    "historico": [
      {
        "quando": "hoje 15h",
        "texto": "Reunião confirmada para hoje às 15h."
      },
      {
        "quando": "há alguns dias",
        "texto": "Clara encontrou o perfil e fez a 1ª abordagem"
      }
    ]
  },
  {
    "id": "11",
    "nome": "Juliana Freitas",
    "empresa": "JF Contabilidade",
    "cargo": "Sócia",
    "canal": "whatsapp",
    "origem": "entrada",
    "contato": "+55 65 99370-3110",
    "etapa": "reuniao",
    "temperatura": "morno",
    "ultima": "amanhã 10h",
    "proximaAcao": "Enviar lembrete",
    "resumo": "Marcou reunião pelo WhatsApp.",
    "historico": [
      {
        "quando": "amanhã 10h",
        "texto": "Marcou reunião pelo WhatsApp."
      },
      {
        "quando": "há alguns dias",
        "texto": "Lead entrou pelo whatsapp"
      }
    ]
  },
  {
    "id": "12",
    "nome": "André Nogueira",
    "empresa": "AN Construtora",
    "cargo": "Dono",
    "canal": "whatsapp",
    "origem": "entrada",
    "contato": "+55 65 99507-3321",
    "etapa": "time",
    "temperatura": "quente",
    "ultima": "ontem",
    "proximaAcao": "Acompanhar com o comercial",
    "resumo": "Passado ao time com briefing completo.",
    "historico": [
      {
        "quando": "ontem",
        "texto": "Passado ao time com briefing completo."
      },
      {
        "quando": "há alguns dias",
        "texto": "Lead entrou pelo whatsapp"
      }
    ]
  },
  {
    "id": "13",
    "nome": "Renata Dias",
    "empresa": "Dias Cosméticos",
    "cargo": "CEO",
    "canal": "instagram",
    "origem": "frio",
    "contato": "@dias.dias",
    "etapa": "time",
    "temperatura": "morno",
    "ultima": "há 2 dias",
    "proximaAcao": "Proposta enviada pelo time",
    "resumo": "Chegou a frio e virou reunião.",
    "historico": [
      {
        "quando": "há 2 dias",
        "texto": "Chegou a frio e virou reunião."
      },
      {
        "quando": "há alguns dias",
        "texto": "Clara encontrou o perfil e fez a 1ª abordagem"
      }
    ]
  }
];
