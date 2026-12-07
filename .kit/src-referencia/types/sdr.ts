// SDR Kit · tipos locais das telas. Espelham as migrations 0001_fundacao.sql e
// 0002_canal.sql campo a campo. Não dependem do types.ts gerado pelo Lovable.

export type Etapa =
  | "novo"
  | "em_qualificacao"
  | "qualificado"
  | "link_enviado"
  | "pago"
  | "enviado"
  | "perdido"
  | "em_nutricao";

export type Temperatura = "frio" | "morno" | "quente";
export type Sentimento = "positivo" | "neutro" | "negativo" | "frustrado";
export type Objecao = "preco" | "prazo" | "confianca" | "indecisao" | "nenhuma";

export interface Lead {
  id: string;
  nome: string | null;
  nome_whatsapp: string | null;
  telefone: string;
  avatar_url: string | null;
  avatar_atualizado_em: string | null;
  origem: string;
  cidade: string | null;
  etapa: Etapa;
  temperatura: Temperatura;
  score: number;
  sentimento: Sentimento | null;
  objecao: Objecao | null;
  resumo_ia: string | null;
  proxima_acao: string | null;
  produto_interesse: string | null;
  valor_potencial: number | null;
  atendimento_humano: boolean;
  nao_contatar: boolean;
  ultima_mensagem_em: string | null;
  ultima_resposta_agente_em: string | null;
  criado_em: string;
  atualizado_em: string;
}

export type DirecaoMensagem = "entrada" | "saida";
export type TipoMensagem =
  "texto" | "audio" | "imagem" | "figurinha" | "documento" | "video" | "localizacao" | "contato";
export type AutorMensagem = "cliente" | "agente" | "humano" | "regua" | "sistema";
export type OrigemMensagem = "whatsapp" | "simulador" | "historico" | "zernio";

export interface Mensagem {
  id: string;
  lead_id: string;
  direcao: DirecaoMensagem;
  conteudo: string;
  tipo: TipoMensagem;
  midia_url: string | null;
  midia_mime: string | null;
  whatsapp_id: string | null;
  autor: AutorMensagem;
  origem: OrigemMensagem;
  processada: boolean;
  criado_em: string;
}

/** Resumo da última mensagem, embutido na lista de leads. */
export type UltimaMensagem = Pick<
  Mensagem,
  "conteudo" | "tipo" | "direcao" | "autor" | "criado_em"
>;

export interface LeadComUltimaMensagem extends Lead {
  ultima_mensagem: UltimaMensagem | null;
}

export interface LeadEvento {
  id: string;
  lead_id: string | null;
  tipo: string;
  descricao: string | null;
  dados: Record<string, unknown>;
  criado_em: string;
}

export type InstanciaStatus = "desconectado" | "aguardando_leitura" | "conectando" | "conectado";

export interface Instancia {
  id: string;
  nome: string;
  status: InstanciaStatus;
  numero: string | null;
  nome_perfil: string | null;
  qr_base64: string | null;
  codigo_pareamento: string | null;
  qr_atualizado_em: string | null;
  conectado_em: string | null;
  ultimo_evento_em: string | null;
  historico_importado: boolean;
  historico_conversas: number;
  ultimo_envio_em: string | null;
  criado_em: string;
  atualizado_em: string;
}

export type ModeloIa =
  "google/gemini-2.5-flash" | "google/gemini-2.5-pro" | "openai/gpt-5-mini" | "openai/gpt-5";

export type CanalAtivo = "evolution" | "zernio";

export interface Configuracoes {
  id: number;
  nome_loja: string;
  persona_agente: string | null;
  horario_inicio: string;
  horario_fim: string;
  fuso: string;
  tempo_agrupamento_segundos: number;
  horas_sem_resposta_para_regua: number;
  agente_ativo: boolean;
  modo_teste: boolean;
  telefone_teste: string | null;
  modelo_ia: ModeloIa | string;
  canal_ativo: CanalAtivo;
  /** Cidade da loja: usada no frete e na retirada. */
  cidade: string | null;
  /** Onboarding de primeiro cadastro (tela /onboarding). */
  onboarding_concluido: boolean;
  onboarding_passo: number;
  atualizado_em: string;
}

export interface CampoIntegracao {
  campo: string;
  rotulo: string;
}

export interface Integracao {
  provedor: string;
  nome: string;
  descricao: string | null;
  url_obter: string | null;
  onde_obter: string | null;
  obrigatoria: boolean;
  ordem: number;
  campos: CampoIntegracao[];
}

/** Linha devolvida por rpc('integracoes_status'). */
export interface IntegracaoStatus {
  provedor: string;
  campo: string;
  configurada: boolean;
}

// ---------------------------------------------------------------------------
// Contratos das funções chamadas pelas telas
// ---------------------------------------------------------------------------

// Os contratos abaixo espelham supabase/functions/*/index.ts. Todo campo é opcional na leitura:
// a tela trata ausência como "não veio", nunca quebra.

export interface FerramentaChamada {
  nome: string;
  args: Record<string, unknown>;
  /** false quando a ferramenta falhou (o `resultado` traz o erro). */
  ok?: boolean;
  resultado: unknown;
}

/**
 * Resposta de functions.invoke('agente-sdr', { simulador: true }):
 * `{ ok: true, respondeu: true, resposta, ferramentas, rodadas }`,
 * `{ ok: true, respondeu: false, motivo }` (a atendente não respondeu de propósito) ou
 * `{ ok: false, erro }` com status 500.
 */
export interface RespostaAgente {
  ok?: boolean;
  erro?: string;
  respondeu?: boolean;
  motivo?: string;
  resposta?: string;
  ferramentas?: FerramentaChamada[];
  rodadas?: number;
}

/** Por que a atendente não respondeu (`RespostaAgente.motivo`), em português para a tela. */
export const ROTULO_MOTIVO_AGENTE: Record<string, string> = {
  agente_desligado: "A atendente está desligada. Ligue em Configurações › Loja para ela responder.",
  atendimento_humano:
    "Este lead está com uma pessoa. Devolva a conversa para a IA para ela responder.",
  modo_teste: "Modo de teste ligado: só o telefone de teste recebe resposta.",
  sem_mensagens_novas: "Nenhuma mensagem nova para responder.",
};

/**
 * Resposta de functions.invoke('whatsapp-envio'): `{ enviado: true, mensagem_id }` ou
 * `{ enviado: false, motivo }` (bloqueio esperado) ou `{ enviado: false, erro }`.
 */
export interface RespostaEnvio {
  enviado?: boolean;
  motivo?: string;
  erro?: string;
  mensagem_id?: string;
  whatsapp_id?: string | null;
  canal?: string;
}

/** Bloqueios esperados do envio (`RespostaEnvio.motivo`): aviso, não erro. */
export const ROTULO_MOTIVO_ENVIO: Record<string, string> = {
  modo_teste:
    "Modo de teste ligado: a mensagem não saiu porque este número não é o telefone de teste. Desligue o modo de teste em Configurações › Loja para falar com clientes.",
  nao_contatar: "Este contato pediu para não receber mensagens. Nada foi enviado.",
};

export type AcaoConectar =
  "testar" | "criar" | "pareamento" | "qr" | "status" | "reconectar" | "desconectar";

/**
 * Resposta de functions.invoke('evolution-conectar'): sempre status 200 com `ok` e, quando existe,
 * a linha atual de `whatsapp_instancias` em `instancia`. Cada ação acrescenta o que tem.
 */
export interface RespostaConectar {
  ok?: boolean;
  erro?: string;
  instancia?: Instancia | null;
  servidor_ok?: boolean;
  instancias_no_servidor?: number;
  reaproveitada?: boolean;
  conectada?: boolean;
  qr_renovado?: boolean;
  codigo_pareamento?: string | null;
  estado?: string;
}

// ---------------------------------------------------------------------------
// Rótulos para a tela (nunca mostrar o valor cru do banco)
// ---------------------------------------------------------------------------

export const ROTULO_ETAPA: Record<Etapa, string> = {
  novo: "Novo",
  em_qualificacao: "Em qualificação",
  qualificado: "Qualificado",
  link_enviado: "Link enviado",
  pago: "Pago",
  enviado: "Enviado",
  perdido: "Perdido",
  em_nutricao: "Em nutrição",
};

export const ROTULO_TEMPERATURA: Record<Temperatura, string> = {
  frio: "Frio",
  morno: "Morno",
  quente: "Quente",
};

export const ROTULO_AUTOR: Record<AutorMensagem, string> = {
  cliente: "Cliente",
  agente: "Lia",
  humano: "Atendente",
  regua: "Régua",
  sistema: "Sistema",
};

export const ROTULO_STATUS_INSTANCIA: Record<InstanciaStatus, string> = {
  desconectado: "Desconectado",
  aguardando_leitura: "Aguardando leitura do QR",
  conectando: "Conectando",
  conectado: "Conectado",
};

export const OPCOES_MODELO_IA: Array<{ valor: ModeloIa; rotulo: string; dica: string }> = [
  {
    valor: "google/gemini-2.5-flash",
    rotulo: "Gemini 2.5 Flash",
    dica: "Rápido e barato. Padrão.",
  },
  { valor: "google/gemini-2.5-pro", rotulo: "Gemini 2.5 Pro", dica: "Mais cuidadoso, mais lento." },
  { valor: "openai/gpt-5-mini", rotulo: "GPT-5 mini", dica: "Equilíbrio entre custo e qualidade." },
  { valor: "openai/gpt-5", rotulo: "GPT-5", dica: "Melhor raciocínio, custo mais alto." },
];
