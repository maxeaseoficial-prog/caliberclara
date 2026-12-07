// SDR Kit · leitura tolerante de texto vindo de CSV e de campos editáveis

/** Minúsculo, sem acento, espaços e hífens viram "_". Usado para casar cabeçalhos. */
export function semAcento(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[\s-]+/g, "_");
}

/**
 * Aceita "1.234,56", "1234.56", "189,90", "R$ 49,90", "12". Devolve null quando não é número.
 * Regra: com vírgula e ponto, o último dos dois é o decimal; só vírgula é decimal;
 * só ponto é decimal (mais de um ponto = separador de milhar).
 */
export function numeroDeTexto(texto: string | number | null | undefined): number | null {
  if (typeof texto === "number") return Number.isFinite(texto) ? texto : null;
  if (texto == null) return null;
  let limpo = texto.replace(/[^\d,.-]/g, "");
  if (limpo === "" || limpo === "-") return null;
  const temVirgula = limpo.includes(",");
  const temPonto = limpo.includes(".");
  if (temVirgula && temPonto) {
    const decimalEhVirgula = limpo.lastIndexOf(",") > limpo.lastIndexOf(".");
    limpo = decimalEhVirgula ? limpo.replace(/\./g, "").replace(",", ".") : limpo.replace(/,/g, "");
  } else if (temVirgula) {
    limpo = limpo.replace(",", ".");
  } else if (temPonto && limpo.indexOf(".") !== limpo.lastIndexOf(".")) {
    limpo = limpo.replace(/\./g, "");
  }
  const n = Number(limpo);
  return Number.isFinite(n) ? n : null;
}

const VERDADEIROS = new Set([
  "sim",
  "s",
  "true",
  "1",
  "verdadeiro",
  "ativo",
  "x",
  "yes",
  "y",
  "ativa",
]);
const FALSOS = new Set(["nao", "n", "false", "0", "falso", "inativo", "no", "inativa", ""]);

/** "sim", "1", "true", "ativo" → true; "não", "0", "false", "inativo" → false; outro → null. */
export function booleanoDeTexto(texto: string | boolean | null | undefined): boolean | null {
  if (typeof texto === "boolean") return texto;
  if (texto == null) return null;
  const t = semAcento(texto);
  if (VERDADEIROS.has(t)) return true;
  if (FALSOS.has(t)) return false;
  return null;
}
