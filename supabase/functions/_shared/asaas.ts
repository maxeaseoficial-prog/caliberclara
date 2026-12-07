// SDR Kit · cliente do Asaas v3 (cobrança com link de pagamento: PIX, boleto e cartão na mesma página).
// Chave (`asaas:chave`) e ambiente (`asaas:ambiente` = "sandbox" | "producao") vêm do cofre.
// Cobrar é opcional no kit: nada aqui roda se a pessoa não ligou um gateway.
// Referência: https://docs.asaas.com (header `access_token`; erros em `errors[].description`).
import type { Db } from "./db.ts";
import { chave, chaveObrigatoria } from "./cofre.ts";

export type AmbienteAsaas = "sandbox" | "producao";

const BASES: Record<AmbienteAsaas, string> = {
  sandbox: "https://api-sandbox.asaas.com/v3",
  producao: "https://api.asaas.com/v3",
};

/** Dias até o vencimento da cobrança. Depois disso o link continua abrindo, mas o Asaas marca como vencida. */
export const DIAS_VENCIMENTO = 3;

export interface ClienteAsaas {
  id: string;
  name?: string;
  mobilePhone?: string;
  cpfCnpj?: string;
  externalReference?: string;
}

export interface CobrancaAsaas {
  id: string;
  status?: string;
  value?: number;
  dueDate?: string;
  invoiceUrl?: string;
  bankSlipUrl?: string;
  billingType?: string;
  externalReference?: string;
  customer?: string;
}

export interface ResultadoCobranca { id: string; link: string; vence_em: string; bruto: CobrancaAsaas }

/** Texto do erro do Asaas (errors[].description), sem chave nem stack. */
export function erroDoAsaas(dados: unknown, status: number): string {
  const d = (dados ?? {}) as Record<string, unknown>;
  const erros = Array.isArray(d.errors) ? (d.errors as Array<Record<string, unknown>>) : [];
  if (erros.length > 0) {
    return erros.map((e) => [e.code, e.description].filter(Boolean).join(": ")).join(" | ").slice(0, 600);
  }
  return `Asaas respondeu HTTP ${status}.`;
}

/** Telefone no formato que o Asaas espera em mobilePhone: DDD + número, sem o 55. */
export function telefoneParaAsaas(telefone: string): string {
  const d = telefone.replace(/\D/g, "");
  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) return d.slice(2);
  return d;
}

/** Data de vencimento (AAAA-MM-DD) a N dias de hoje. */
export function dataVencimento(dias = DIAS_VENCIMENTO, agora = new Date()): string {
  return new Date(agora.getTime() + dias * 86_400_000).toISOString().slice(0, 10);
}

/** O Asaas exige CPF/CNPJ do cliente para emitir cobrança; este teste reconhece o erro para o agente pedir o documento. */
export function erroPedeDocumento(mensagem: string): boolean {
  return /cpf|cnpj/i.test(mensagem);
}

export class Asaas {
  constructor(private chaveApi: string, public readonly ambiente: AmbienteAsaas = "sandbox") {}

  /** O ambiente escrito no cofre manda. Sem ele, a PRÓPRIA CHAVE decide: o Asaas marca `_prod_` nas
   *  de produção e `_hmlg_` nas de homologação. Só quando nem isso existe é que caímos em sandbox,
   *  que é o lado seguro de errar (a chamada falha na autenticação em vez de cobrar de verdade).
   *
   *  Isto existe porque a conta de testes deixou de ser o caminho ensinado: quem liga o pagamento
   *  hoje costuma trazer a chave de produção, e um ambiente errado aqui só aparece na hora de gerar
   *  o primeiro link, com o cliente esperando do outro lado. */
  static async doCofre(db: Db): Promise<Asaas> {
    const k = await chaveObrigatoria(db, "asaas", "chave");
    const escrito = ((await chave(db, "asaas", "ambiente")) ?? "").trim().toLowerCase();
    if (escrito) {
      const producao = escrito === "producao" || escrito === "produção" || escrito === "production" || escrito === "prod";
      return new Asaas(k, producao ? "producao" : "sandbox");
    }
    if (k.includes("_prod_")) return new Asaas(k, "producao");
    return new Asaas(k, "sandbox");
  }

  get base(): string { return BASES[this.ambiente]; }

  private async req<T = Record<string, unknown>>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
    const r = await fetch(this.base + caminho, {
      method: metodo,
      headers: { accept: "application/json", "content-type": "application/json", access_token: this.chaveApi, "User-Agent": "sdr-kit/1.0" },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    const txt = await r.text();
    let j: unknown = null;
    try { j = txt ? JSON.parse(txt) : null; } catch { j = null; }
    if (!r.ok) throw new Error(`Asaas ${metodo} ${caminho} → ${r.status}: ${erroDoAsaas(j, r.status)}`);
    return (j ?? {}) as T;
  }

  /** Prova de vida da chave e do ambiente (lista 1 cliente). */
  async ping(): Promise<{ ok: true; ambiente: AmbienteAsaas; clientes: number }> {
    const r = await this.req<{ totalCount?: number; data?: unknown[] }>("GET", "/customers?limit=1");
    return { ok: true, ambiente: this.ambiente, clientes: Number(r.totalCount ?? r.data?.length ?? 0) };
  }

  private async primeiroCliente(query: string): Promise<ClienteAsaas | null> {
    const r = await this.req<{ data?: ClienteAsaas[] }>("GET", `/customers?limit=1&${query}`);
    const c = r.data?.[0];
    return c?.id ? c : null;
  }

  /**
   * Encontra ou cria o cliente. Ordem: externalReference (id do lead, nunca duplica), depois celular, depois cria.
   * Se veio CPF e o cliente existente não tem documento, completa o cadastro.
   */
  async garantirCliente(p: { nome: string; telefone: string; cpf?: string | null; referencia: string }): Promise<ClienteAsaas> {
    const celular = telefoneParaAsaas(p.telefone);
    const cpf = (p.cpf ?? "").replace(/\D/g, "");
    let cliente = await this.primeiroCliente(`externalReference=${encodeURIComponent(p.referencia)}`);
    if (!cliente && celular.length >= 10) cliente = await this.primeiroCliente(`mobilePhone=${encodeURIComponent(celular)}`);
    if (cliente) {
      if (cpf && !cliente.cpfCnpj) {
        cliente = await this.req<ClienteAsaas>("PUT", `/customers/${encodeURIComponent(cliente.id)}`, { cpfCnpj: cpf });
      }
      return cliente;
    }
    const corpo: Record<string, unknown> = {
      name: p.nome.trim().slice(0, 120) || `Cliente ${celular}`,
      externalReference: p.referencia,
      notificationDisabled: true, // quem avisa o cliente é o agente pelo WhatsApp, não o e-mail do Asaas
    };
    if (celular.length >= 10) corpo.mobilePhone = celular;
    if (cpf) corpo.cpfCnpj = cpf;
    return await this.req<ClienteAsaas>("POST", "/customers", corpo);
  }

  /** Cria a cobrança com forma de pagamento em aberto (o cliente escolhe PIX, boleto ou cartão na página do link). */
  async criarCobranca(p: { clienteId: string; valor: number; descricao: string; referencia: string; vencimento?: string }): Promise<ResultadoCobranca> {
    const vence = p.vencimento ?? dataVencimento();
    const bruto = await this.req<CobrancaAsaas>("POST", "/payments", {
      customer: p.clienteId,
      billingType: "UNDEFINED",
      value: Math.round((Number(p.valor) + Number.EPSILON) * 100) / 100,
      dueDate: vence,
      description: p.descricao.slice(0, 500),
      externalReference: p.referencia,
    });
    const link = bruto.invoiceUrl ?? bruto.bankSlipUrl ?? "";
    if (!bruto.id || !link) throw new Error("Asaas criou a cobrança sem devolver o link (invoiceUrl).");
    return { id: bruto.id, link, vence_em: bruto.dueDate ?? vence, bruto };
  }

  consultarCobranca(id: string): Promise<CobrancaAsaas> {
    return this.req<CobrancaAsaas>("GET", `/payments/${encodeURIComponent(id)}`);
  }
}
