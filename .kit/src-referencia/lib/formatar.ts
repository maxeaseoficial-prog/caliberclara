// SDR Kit · formatação para a tela (moeda, data, tempo relativo, telefone)

const FORMATO_MOEDA = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function moeda(valor: number | string | null | undefined): string {
  const n = typeof valor === "string" ? Number(valor) : valor;
  if (n == null || Number.isNaN(n)) return FORMATO_MOEDA.format(0);
  return FORMATO_MOEDA.format(n);
}

function paraData(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "07/09 14:32" */
export function dataHora(iso: string | null | undefined): string {
  const d = paraData(iso);
  if (!d) return "";
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** "07/09/2026 14:32" */
export function dataCompleta(iso: string | null | undefined): string {
  const d = paraData(iso);
  if (!d) return "";
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const MINUTO = 60_000;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;

/** "em 3 h", "há 20 min", "agora". Vazio quando a data não existe. */
export function relativo(iso: string | null | undefined, agora: Date = new Date()): string {
  const d = paraData(iso);
  if (!d) return "";
  const diff = d.getTime() - agora.getTime();
  const abs = Math.abs(diff);
  if (abs < MINUTO) return "agora";
  const futuro = diff > 0;
  let texto: string;
  if (abs < HORA) texto = `${Math.round(abs / MINUTO)} min`;
  else if (abs < 2 * DIA) texto = `${Math.round(abs / HORA)} h`;
  else texto = `${Math.round(abs / DIA)} dias`;
  return futuro ? `em ${texto}` : `há ${texto}`;
}

/** "12 s", "3 min", "1 h 20 min" */
export function duracao(segundos: number | null | undefined): string {
  if (segundos == null || Number.isNaN(segundos)) return "";
  const s = Math.max(0, Math.round(segundos));
  if (s < 60) return `${s} s`;
  const min = Math.floor(s / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const resto = min % 60;
  return resto ? `${h} h ${resto} min` : `${h} h`;
}

/** "5548999010001" → "+55 (48) 99901-0001". Devolve o original quando não reconhece. */
export function telefoneBonito(telefone: string | null | undefined): string {
  if (!telefone) return "";
  const d = telefone.replace(/\D/g, "");
  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) {
    const ddd = d.slice(2, 4);
    const numero = d.slice(4);
    const corte = numero.length - 4;
    return `+55 (${ddd}) ${numero.slice(0, corte)}-${numero.slice(corte)}`;
  }
  return telefone;
}

interface ComNome {
  nome?: string | null;
  nome_whatsapp?: string | null;
  telefone?: string | null;
}

/** Nome do lead, ou o nome do WhatsApp, ou o telefone. Nunca vazio. */
export function nomeDoLead(lead: ComNome | null | undefined): string {
  if (!lead) return "Sem nome";
  return (
    lead.nome?.trim() || lead.nome_whatsapp?.trim() || telefoneBonito(lead.telefone) || "Sem nome"
  );
}

export function primeiraLinha(texto: string | null | undefined): string {
  if (!texto) return "";
  return (
    texto
      .split(/\r?\n/)
      .find((l) => l.trim() !== "")
      ?.trim() ?? ""
  );
}

export function cortar(texto: string, maximo: number): string {
  return texto.length > maximo ? `${texto.slice(0, maximo - 1)}…` : texto;
}
