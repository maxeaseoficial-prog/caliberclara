// SDR Kit · lógica pura da importação por CSV: mapear cabeçalhos, validar linhas, traduzir erros do banco
import { booleanoDeTexto, numeroDeTexto, semAcento } from "@/lib/normalizar";
import type { CampoImportacao, ErroImportacao, Mapeamento } from "@/types/catalogo";

export type LinhaCsv = Record<string, string>;

export interface Registro {
  /** Linha no arquivo (a 1 é o cabeçalho). */
  linha: number;
  dados: Record<string, unknown>;
}

/** Cada cabeçalho só pode ser usado por um campo; casa primeiro pelo nome exato, depois pelos sinônimos. */
export function mapearAutomaticamente(cabecalhos: string[], campos: CampoImportacao[]): Mapeamento {
  const usados = new Set<string>();
  const normalizados = cabecalhos.map((c) => ({ original: c, chave: semAcento(c) }));
  const resultado: Mapeamento = {};

  const escolher = (candidatos: string[]): string | null => {
    for (const candidato of candidatos) {
      const achado = normalizados.find((c) => c.chave === candidato && !usados.has(c.original));
      if (achado) {
        usados.add(achado.original);
        return achado.original;
      }
    }
    return null;
  };

  for (const campo of campos) {
    resultado[campo.chave] = escolher([campo.chave]) ?? "";
  }
  for (const campo of campos) {
    if (!resultado[campo.chave]) resultado[campo.chave] = escolher(campo.sinonimos) ?? "";
  }
  return resultado;
}

function converter(campo: CampoImportacao, bruto: string): { valor?: unknown; erro?: string } {
  switch (campo.tipo) {
    case "texto":
      return { valor: bruto };
    case "numero": {
      const n = numeroDeTexto(bruto);
      return n == null ? { erro: `“${bruto}” não é um número` } : { valor: n };
    }
    case "inteiro": {
      const n = numeroDeTexto(bruto);
      return n == null ? { erro: `“${bruto}” não é um número inteiro` } : { valor: Math.round(n) };
    }
    case "booleano": {
      const b = booleanoDeTexto(bruto);
      return b == null ? { erro: `“${bruto}” precisa ser sim ou não` } : { valor: b };
    }
    case "opcao": {
      const opcao = semAcento(bruto);
      const aceitas = campo.opcoes ?? [];
      return aceitas.includes(opcao)
        ? { valor: opcao }
        : { erro: `“${bruto}” não é uma opção válida (${aceitas.join(" ou ")})` };
    }
  }
}

/**
 * Transforma as linhas do CSV em registros prontos para o banco.
 * Célula vazia em campo opcional grava o padrão (ou nulo); para não mexer num
 * campo, a coluna deve ficar como "Ignorar" no mapeamento.
 * Chave repetida no arquivo: vale a última linha; as anteriores viram aviso.
 */
export function montarRegistros(
  linhas: LinhaCsv[],
  campos: CampoImportacao[],
  mapeamento: Mapeamento,
  chaveConflito: string,
): { registros: Registro[]; erros: ErroImportacao[]; avisos: ErroImportacao[] } {
  const erros: ErroImportacao[] = [];
  const avisos: ErroImportacao[] = [];
  const porChave = new Map<string, Registro>();
  const mapeados = campos.filter((c) => mapeamento[c.chave]);

  linhas.forEach((linhaCsv, i) => {
    const linha = i + 2;
    const dados: Record<string, unknown> = {};
    let valida = true;

    for (const campo of mapeados) {
      const coluna = mapeamento[campo.chave] ?? "";
      const bruto = (linhaCsv[coluna] ?? "").trim();
      if (bruto === "") {
        if (campo.obrigatorio) {
          erros.push({ linha, campo: campo.rotulo, motivo: "obrigatório e veio vazio" });
          valida = false;
        } else {
          dados[campo.chave] = campo.padrao ?? null;
        }
        continue;
      }
      const { valor, erro } = converter(campo, bruto);
      if (erro) {
        erros.push({ linha, campo: campo.rotulo, motivo: erro });
        valida = false;
      } else {
        dados[campo.chave] = valor;
      }
    }
    if (!valida) return;

    const chave = String(dados[chaveConflito] ?? "");
    const anterior = porChave.get(chave);
    if (anterior) {
      avisos.push({
        linha: anterior.linha,
        campo: chaveConflito,
        motivo: `repetido no arquivo; valeu a linha ${linha}`,
      });
    }
    porChave.set(chave, { linha, dados });
  });

  return { registros: Array.from(porChave.values()), erros, avisos };
}

export function dividirEmLotes<T>(itens: T[], tamanho: number): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < itens.length; i += tamanho) lotes.push(itens.slice(i, i + tamanho));
  return lotes;
}

/** Mensagem do banco em português curto. */
export function traduzirErroDoBanco(mensagem: string): string {
  const m = mensagem.toLowerCase();
  if (m.includes("violates check constraint")) return "valor fora do permitido pelo cadastro";
  if (m.includes("duplicate key")) return "já existe outro registro com esta chave";
  if (m.includes("invalid input syntax for type integer")) return "esperava um número inteiro";
  if (m.includes("invalid input syntax for type numeric")) return "esperava um número";
  if (m.includes("null value in column")) return "campo obrigatório vazio";
  if (m.includes("value too long")) return "texto longo demais";
  if (m.includes("permission denied") || m.includes("row-level security"))
    return "sem permissão para gravar (faça login de novo)";
  return mensagem;
}
