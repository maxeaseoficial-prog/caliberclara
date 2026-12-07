// SDR Kit · acesso ao banco pelo app
import { db } from "@/lib/plataforma";

/**
 * O mesmo cliente do Lovable, sem os tipos gerados. O cast único vive em
 * `lib/plataforma.ts` (`db`); aqui só muda o nome, para as telas do CRM,
 * Catálogo, Pedidos e Régua lerem como `banco`. Auth, realtime e functions
 * são os mesmos objetos.
 */
export const banco = db;

interface Pagina {
  data: unknown;
  error: { message: string } | null;
}

/**
 * Lê uma tabela inteira em páginas de 1000 (o teto por consulta do Supabase).
 * `montar` recebe o intervalo e devolve a consulta já com filtros e ordem.
 */
export async function lerTudo<T>(
  montar: (de: number, ate: number) => PromiseLike<Pagina>,
  tamanho = 1000,
): Promise<T[]> {
  const tudo: T[] = [];
  for (let de = 0; ; de += tamanho) {
    const { data, error } = await montar(de, de + tamanho - 1);
    if (error) throw new Error(error.message);
    const pagina = (data ?? []) as T[];
    tudo.push(...pagina);
    if (pagina.length < tamanho) return tudo;
  }
}

/** Mensagem legível a partir de qualquer erro (Error, PostgrestError, string). */
export function mensagemDeErro(erro: unknown, padrao = "Algo deu errado. Tente de novo."): string {
  if (!erro) return padrao;
  if (typeof erro === "string") return erro;
  if (
    typeof erro === "object" &&
    "message" in erro &&
    typeof (erro as { message: unknown }).message === "string"
  ) {
    return (erro as { message: string }).message || padrao;
  }
  return padrao;
}
