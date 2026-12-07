// SDR Kit · normalização de telefone e texto de WhatsApp

/** "5548999990000@s.whatsapp.net" | "+55 (48) 99999-0000" → "5548999990000". Ignora grupos e lids. */
export function normalizarTelefone(entrada: string): string | null {
  if (!entrada) return null;
  if (entrada.endsWith("@g.us") || entrada.endsWith("@broadcast") || entrada.endsWith("@lid") || entrada.endsWith("@newsletter")) return null;
  const digitos = entrada.split("@")[0].split(":")[0].replace(/\D/g, "");
  if (digitos.length < 10 || digitos.length > 15) return null;
  if (digitos.length <= 11) return "55" + digitos; // sem DDI: assume Brasil
  return digitos;
}

export function ehGrupo(jid: string): boolean { return jid.endsWith("@g.us"); }

/** "Loja da Ana & Cia" → "loja-da-ana-cia". Serve de nome de instância e de arquivo. */
export function slug(texto: string, maximo = 40): string {
  return (texto ?? "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maximo)
    .replace(/-+$/g, "");
}

/** Remove markdown que o WhatsApp não renderiza e limita a N linhas. */
export function limparParaWhatsApp(texto: string, maxLinhas = 4): string {
  const semMd = texto
    .replace(/^#+\s*/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "*$1*")
    .replace(/__(.+?)__/g, "_$1_")
    .replace(/`{1,3}/g, "")
    .replace(/^\s*[-•]\s+/gm, "• ")
    .trim();
  const linhas = semMd.split("\n").filter((l, i, a) => !(l.trim() === "" && (a[i - 1] ?? "").trim() === ""));
  return linhas.slice(0, Math.max(maxLinhas, 1) + 2).join("\n").trim();
}

/**
 * Pedido explícito para não receber mais mensagens. É restritivo de propósito: "não quero o azul"
 * ou "parece bom" não podem virar opt-out, porque opt-out cala o agente para sempre.
 */
export function contemOptOut(texto: string): boolean {
  const t = (texto ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return false;
  // mensagem curta que é só o comando
  if (t.length <= 24 && /^(parar?|pare|stop|sair|cancelar|remover|descadastrar?|nao quero( mais)?|me tira( da lista)?|chega)$/.test(t)) return true;
  // frases inequívocas em qualquer tamanho
  return /(para|pare|parem|parar) de (me )?(mandar|enviar)|nao (me )?(mande|mandem|envie|enviem|manda|envia)( mais)?( mensagem| msg| nada)?|nao quero (mais )?(receber|mensagem|msg|contato)|(me )?(tira|tirem|remove|removam|retira|retirem) (da|dessa|desta) lista|descadastr|cancela(r)? (minha )?(inscricao|assinatura)|nao (me )?(chame|chamem|procure|procurem|contate|contatem) mais|nunca mais (me )?(mande|manda|envie|envia)/.test(t);
}

export function truncar(s: string, n: number): string { return s.length <= n ? s : s.slice(0, n - 1) + "…"; }

/** "5548999990000" → "+55 48 99999-0000" (Brasil); outros DDIs ficam "+DDI resto". Para ler, não para discar. */
export function formatarTelefone(telefone: string | null | undefined): string {
  const d = (telefone ?? "").replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) {
    const ddd = d.slice(2, 4), resto = d.slice(4);
    return `+55 ${ddd} ${resto.slice(0, resto.length - 4)}-${resto.slice(-4)}`;
  }
  return "+" + d;
}

/** "Maria Clara da Silva" → "Maria". Só o primeiro nome, para saudação. */
export function primeiroNome(nome: string | null | undefined): string {
  return (nome ?? "").trim().split(/\s+/)[0] ?? "";
}
