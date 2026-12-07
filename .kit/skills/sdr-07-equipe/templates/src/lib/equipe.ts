// SDR Kit · etapa 7 (Equipe): acesso às tabelas de vendedores, gatilhos e transferências,
// chamada à função `transferencia-acao` e registro do endereço do app em `configuracoes.url_app`.
//
// Sonda: a linha única de `configuracoes` (`select *`, sempre 200) diz se a migration da etapa 7
// já está no banco: a coluna `url_app` só existe depois dela. Enquanto não existir, as telas
// mostram o estado vazio "chega na etapa 7" sem tocar nas tabelas ausentes (nada de 404 no
// console). Segunda camada: erro de tabela ou função ausente (`PGRST205`, `PGRST202`) cai no
// mesmo estado vazio.
import { db, lerErroFuncao } from "@/lib/plataforma";
import {
  normalizarGatilho,
  normalizarTransferencia,
  normalizarTransferenciasAbertas,
  normalizarVendedor,
  type CorpoTransferencia,
  type Gatilho,
  type InstanciaVendedor,
  type RespostaTransferencia,
  type Transferencia,
  type TransferenciaAberta,
  type Vendedor,
} from "@/types/equipe";

export const AVISO_ETAPA_7 =
  "Esta parte chega na etapa 7. Quando o backend de equipe for publicado, vendedores, gatilhos e transferências aparecem aqui.";

const CHAVE_SESSAO_URL_APP = "sdr:url_app_registrada";
const ID_CONFIGURACOES = 1;
const LIMITE_INSTANCIAS = 100;

// ---------------------------------------------------------------------------
// Sonda: a etapa 7 já está no banco?
// ---------------------------------------------------------------------------

export interface EstadoEquipe {
  /** true quando `configuracoes.url_app` existe (a migration da etapa 7 foi aplicada). */
  publicado: boolean;
  url_app: string | null;
  /** Preenchido quando nem a linha de configurações pôde ser lida. */
  erro: string | null;
}

let sonda: Promise<EstadoEquipe> | null = null;

export function sondarEquipe(forcar = false): Promise<EstadoEquipe> {
  if (!sonda || forcar) {
    sonda = (async (): Promise<EstadoEquipe> => {
      const { data, error } = await db
        .from("configuracoes")
        .select("*")
        .eq("id", ID_CONFIGURACOES)
        .maybeSingle();
      if (error) return { publicado: false, url_app: null, erro: error.message };
      const linha = (data ?? null) as Record<string, unknown> | null;
      const publicado = !!linha && Object.prototype.hasOwnProperty.call(linha, "url_app");
      const url = linha?.["url_app"];
      return { publicado, url_app: typeof url === "string" && url ? url : null, erro: null };
    })();
    // Falha de rede não fica em cache: o próximo acesso tenta de novo.
    void sonda.then((estado) => {
      if (estado.erro) sonda = null;
    });
  }
  return sonda;
}

/** Erro do PostgREST que significa "isto ainda não existe no banco" (tabela, função ou coluna). */
export function ehAusente(erro: unknown): boolean {
  const e = erro as { code?: unknown; message?: unknown } | null | undefined;
  const codigo = typeof e?.code === "string" ? e.code : "";
  const mensagem = typeof e?.message === "string" ? e.message : "";
  return (
    codigo === "PGRST205" ||
    codigo === "PGRST202" ||
    codigo === "42P01" ||
    codigo === "42703" ||
    /schema cache/i.test(mensagem)
  );
}

// ---------------------------------------------------------------------------
// Endereço do app (link do briefing para o vendedor abrir a conversa)
// ---------------------------------------------------------------------------

/**
 * Grava `window.location.origin` em `configuracoes.url_app` uma vez por sessão do navegador,
 * no mesmo espírito de `registrarAmbiente()`. Só grava depois da etapa 7 publicada; falha em
 * silêncio (aviso no console) e tenta de novo no próximo acesso.
 */
export async function registrarUrlApp(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    const url = window.location.origin;
    if (window.sessionStorage.getItem(CHAVE_SESSAO_URL_APP) === url) return;
    const estado = await sondarEquipe();
    if (!estado.publicado) return;
    if (estado.url_app === url) {
      window.sessionStorage.setItem(CHAVE_SESSAO_URL_APP, url);
      return;
    }
    const { error } = await db
      .from("configuracoes")
      .update({ url_app: url })
      .eq("id", ID_CONFIGURACOES);
    if (error) {
      console.warn("registrar url_app:", error.message);
      return;
    }
    window.sessionStorage.setItem(CHAVE_SESSAO_URL_APP, url);
  } catch (e) {
    console.warn("registrar url_app:", e);
  }
}

// ---------------------------------------------------------------------------
// Leituras
// ---------------------------------------------------------------------------

/** Por que uma leitura não deu certo: ausente = "chega na etapa 7"; erro = toast. */
export type FalhaLeitura =
  { ok: false; ausente: true; erro: null } | { ok: false; ausente: false; erro: string };

/** Resultado de leitura de lista. */
export type Leitura<T> = { ok: true; itens: T[] } | FalhaLeitura;

const AUSENTE: FalhaLeitura = { ok: false, ausente: true, erro: null };

function falha(erro: unknown): FalhaLeitura {
  if (ehAusente(erro)) return AUSENTE;
  const mensagem = (erro as { message?: unknown } | null)?.message;
  return {
    ok: false,
    ausente: false,
    erro: typeof mensagem === "string" && mensagem ? mensagem : "Não foi possível ler os dados.",
  };
}

export async function lerVendedores(): Promise<Leitura<Vendedor>> {
  const estado = await sondarEquipe();
  if (!estado.publicado) return AUSENTE;
  const { data, error } = await db
    .from("vendedores")
    .select("*")
    .order("ordem", { ascending: true })
    .order("criado_em", { ascending: true });
  if (error) return falha(error);
  const lista = Array.isArray(data) ? data : [];
  return { ok: true, itens: lista.map(normalizarVendedor).filter((v) => v.id !== "") };
}

export async function lerGatilhos(): Promise<Leitura<Gatilho>> {
  const estado = await sondarEquipe();
  if (!estado.publicado) return AUSENTE;
  const { data, error } = await db
    .from("gatilhos_transferencia")
    .select("*")
    .order("ordem", { ascending: true });
  if (error) return falha(error);
  const lista = Array.isArray(data) ? data : [];
  return { ok: true, itens: lista.map(normalizarGatilho).filter((g) => g.id !== "") };
}

/**
 * Instâncias de WhatsApp dos vendedores. Lê `select *` sem filtrar por `vendedor_id` (a coluna
 * pode não existir antes da etapa 7) e separa no cliente: a da loja tem `vendedor_id` null.
 */
export async function lerInstanciasDeVendedores(): Promise<Leitura<InstanciaVendedor>> {
  const { data, error } = await db
    .from("whatsapp_instancias")
    .select("*")
    .order("criado_em", { ascending: false })
    .limit(LIMITE_INSTANCIAS);
  if (error) return falha(error);
  const lista = (Array.isArray(data) ? data : []) as Array<Record<string, unknown>>;
  const itens = lista
    .filter((l) => typeof l["vendedor_id"] === "string" && l["vendedor_id"] !== "")
    .map((l) => l as unknown as InstanciaVendedor);
  return { ok: true, itens };
}

export async function lerTransferenciasAbertas(): Promise<Leitura<TransferenciaAberta>> {
  const estado = await sondarEquipe();
  if (!estado.publicado) return AUSENTE;
  const { data, error } = await db.rpc("transferencias_abertas");
  if (error) return falha(error);
  return { ok: true, itens: normalizarTransferenciasAbertas(data) };
}

/** A transferência em andamento (aberta ou assumida) de um lead, ou null. */
export async function lerTransferenciaDoLead(
  leadId: string,
): Promise<{ ok: true; transferencia: Transferencia | null } | FalhaLeitura> {
  const estado = await sondarEquipe();
  if (!estado.publicado) return AUSENTE;
  const { data, error } = await db
    .from("transferencias")
    .select("*")
    .eq("lead_id", leadId)
    .in("status", ["aberta", "assumida"])
    .order("criado_em", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return falha(error);
  return { ok: true, transferencia: data ? normalizarTransferencia(data) : null };
}

// ---------------------------------------------------------------------------
// Função `transferencia-acao`
// ---------------------------------------------------------------------------

const FUNCAO_TRANSFERENCIA = "transferencia-acao";

export type ResultadoTransferencia =
  { ok: true; transferencia: Transferencia | null } | { ok: false; erro: string };

/** Chama a função e devolve a transferência, ou a mensagem de erro pronta para o toast. */
export async function chamarTransferencia(
  corpo: CorpoTransferencia,
): Promise<ResultadoTransferencia> {
  const { data, error } = await db.functions.invoke(FUNCAO_TRANSFERENCIA, { body: corpo });
  const resposta = (data ?? null) as RespostaTransferencia | null;
  if (error || !resposta || resposta.ok === false) {
    const mensagem = await lerErroFuncao(error, resposta);
    return { ok: false, erro: traduzirErroDaFuncao(mensagem) };
  }
  return {
    ok: true,
    transferencia: resposta.transferencia ? normalizarTransferencia(resposta.transferencia) : null,
  };
}

/** A hospedagem responde em inglês quando a função não existe; a tela fala em português. */
function traduzirErroDaFuncao(mensagem: string): string {
  if (/requested function was not found|not found/i.test(mensagem)) {
    return "A função de transferência ainda não foi publicada. Esta parte chega na etapa 7.";
  }
  if (/failed to (send a request|fetch)/i.test(mensagem)) {
    return "Sem resposta do servidor. Confira a conexão e tente de novo.";
  }
  return mensagem;
}

// ---------------------------------------------------------------------------
// Telefone do vendedor
// ---------------------------------------------------------------------------

const DIGITOS_BR_SEM_DDI_MIN = 10;
const DIGITOS_BR_SEM_DDI_MAX = 11;
const DIGITOS_E164_MIN = 12;
const DIGITOS_E164_MAX = 15;

/**
 * "48 99999 0000" → "5548999990000"; "+55 (48) 99999-0000" → "5548999990000";
 * "+351 912 345 678" → "351912345678". Devolve null quando não dá para reconhecer um número.
 */
export function telefoneParaE164(texto: string): string | null {
  const bruto = texto.trim();
  const digitos = bruto.replace(/\D/g, "");
  if (!digitos) return null;
  const comDdi = bruto.startsWith("+") || bruto.startsWith("00");
  const semZeros = comDdi && bruto.startsWith("00") ? digitos.replace(/^00/, "") : digitos;
  if (comDdi) {
    return semZeros.length >= DIGITOS_E164_MIN && semZeros.length <= DIGITOS_E164_MAX
      ? semZeros
      : null;
  }
  if (digitos.length >= DIGITOS_BR_SEM_DDI_MIN && digitos.length <= DIGITOS_BR_SEM_DDI_MAX) {
    return `55${digitos}`;
  }
  if (digitos.length >= DIGITOS_E164_MIN && digitos.length <= DIGITOS_E164_MAX) return digitos;
  return null;
}
