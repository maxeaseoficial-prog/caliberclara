// Cáliber Clara · cores e rótulos do CRM (etapa, temperatura, canal). Único lugar com essas cores.
export type TemperaturaLead = "frio" | "morno" | "quente";
export type CanalLead = "instagram" | "whatsapp" | "linkedin";
export type EtapaLead = "novo" | "contatado" | "conversa" | "qualificado" | "reuniao" | "time";

export interface LeadCrm {
  id: string;
  nome: string;
  empresa: string;
  cargo: string;
  canal: CanalLead;
  origem: "entrada" | "frio";
  contato: string;
  etapa: EtapaLead;
  temperatura: TemperaturaLead;
  ultima: string;
  proximaAcao: string;
  resumo: string;
  historico: { quando: string; texto: string }[];
}

export const ETAPAS_CRM: { id: EtapaLead; rotulo: string; cor: string; ajuda: string }[] = [
  { id: "novo", rotulo: "Novo", cor: "#8b8576", ajuda: "Acabou de entrar" },
  { id: "contatado", rotulo: "Contatado", cor: "#3f74c4", ajuda: "Clara enviou a 1ª mensagem" },
  { id: "conversa", rotulo: "Em conversa", cor: "#8a5cc0", ajuda: "Respondeu e está falando" },
  { id: "qualificado", rotulo: "Qualificado", cor: "#d99a1c", ajuda: "Tem perfil e interesse" },
  { id: "reuniao", rotulo: "Reunião marcada", cor: "#2f8f5b", ajuda: "Agenda confirmada" },
  { id: "time", rotulo: "Passado ao time", cor: "#0e0e0e", ajuda: "Com uma pessoa da Cáliber" },
];

// Borda do cartão = temperatura do lead.
export const TEMPERATURAS_CRM: Record<
  TemperaturaLead,
  { rotulo: string; borda: string; fundo: string; texto: string }
> = {
  frio: { rotulo: "Frio", borda: "#3f74c4", fundo: "#e8f0fb", texto: "#2c5aa0" },
  morno: { rotulo: "Morno", borda: "#e0a516", fundo: "#fdf3d6", texto: "#8a6208" },
  quente: { rotulo: "Quente", borda: "#d8372d", fundo: "#fbe4e1", texto: "#a82820" },
};

export const CANAIS_CRM: Record<CanalLead, { rotulo: string; cor: string; fundo: string }> = {
  instagram: { rotulo: "Instagram", cor: "#c13584", fundo: "#fbe6f1" },
  whatsapp: { rotulo: "WhatsApp", cor: "#1f9d55", fundo: "#e0f5e8" },
  linkedin: { rotulo: "LinkedIn", cor: "#0a66c2", fundo: "#e1eefa" },
};
