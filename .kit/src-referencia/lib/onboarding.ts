// SDR Kit · estado do onboarding de primeiro cadastro (configuracoes.onboarding_concluido e
// onboarding_passo). Lido no beforeLoad do layout _app (portão), no menu e na tela /onboarding;
// gravado a cada avanço. Passa pelo cache do React Query para não consultar o banco a cada clique.
import type { QueryClient } from "@tanstack/react-query";
import { mensagemDeErro } from "@/lib/banco";
import { db } from "@/lib/plataforma";

export const TOTAL_PASSOS_ONBOARDING = 5;
export const CHAVE_ONBOARDING = ["configuracoes", "onboarding"] as const;
const STALE_MS = 5 * 60_000;

export interface EstadoOnboarding {
  concluido: boolean;
  /** Passo em que a pessoa parou, de 1 a TOTAL_PASSOS_ONBOARDING. */
  passo: number;
}

export interface PassoOnboarding {
  numero: number;
  titulo: string;
  descricao: string;
  /** Passo que pode ser pulado (WhatsApp e pagamento). */
  opcional: boolean;
}

export const PASSOS_ONBOARDING: PassoOnboarding[] = [
  {
    numero: 1,
    titulo: "Sua loja",
    descricao: "Nome, cidade, horário e o telefone de teste.",
    opcional: false,
  },
  { numero: 2, titulo: "Catálogo", descricao: "O que a atendente pode oferecer.", opcional: false },
  { numero: 3, titulo: "WhatsApp", descricao: "O número que vai atender.", opcional: true },
  {
    numero: 4,
    titulo: "Inteligência",
    descricao: "Modelo, áudio e a persona da atendente.",
    opcional: false,
  },
  { numero: 5, titulo: "Pagamento", descricao: "Cobrar dentro da conversa, por link do Asaas. Sem isto o pedido nasce igual e uma pessoa combina o pagamento.", opcional: true },
];

/** Cada passo registra como se salva; o assistente chama antes de avançar. false = fica no passo. */
export type SalvarPasso = () => Promise<boolean>;

export interface PropsPasso {
  registrarSalvar: (salvar: SalvarPasso) => void;
}

export function limitarPasso(valor: unknown): number {
  const n =
    typeof valor === "number" ? Math.round(valor) : Number.parseInt(String(valor ?? ""), 10);
  if (!Number.isFinite(n)) return 1;
  return Math.min(TOTAL_PASSOS_ONBOARDING, Math.max(1, n));
}

interface LinhaOnboarding {
  onboarding_concluido?: boolean | null;
  onboarding_passo?: number | null;
}

async function lerDoBanco(): Promise<EstadoOnboarding> {
  const { data, error } = await db
    .from("configuracoes")
    .select("onboarding_concluido, onboarding_passo")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const linha = (data ?? null) as LinhaOnboarding | null;
  // Sem a linha de configuração não há o que configurar: deixa entrar.
  if (!linha) return { concluido: true, passo: 1 };
  return {
    concluido: linha.onboarding_concluido === true,
    passo: limitarPasso(linha.onboarding_passo ?? 1),
  };
}

/** Mesmas opções para `useQuery` (menu, tela) e `fetchQuery` (portão do _app). */
export const opcoesOnboarding = {
  queryKey: CHAVE_ONBOARDING,
  queryFn: lerDoBanco,
  staleTime: STALE_MS,
  retry: 1,
};

/**
 * Lê o estado pelo cache (5 min). Se o banco não responder, não prende a pessoa fora do app:
 * entra como concluído e a tela /onboarding continua acessível pelo menu de Configurações.
 * O erro não fica em cache, então a próxima leitura tenta de novo.
 */
export async function lerEstadoOnboarding(qc: QueryClient): Promise<EstadoOnboarding> {
  try {
    return await qc.fetchQuery(opcoesOnboarding);
  } catch (e) {
    console.warn("onboarding:", mensagemDeErro(e));
    return { concluido: true, passo: 1 };
  }
}

export async function salvarPassoOnboarding(qc: QueryClient, passo: number): Promise<void> {
  const p = limitarPasso(passo);
  const { error } = await db.from("configuracoes").update({ onboarding_passo: p }).eq("id", 1);
  if (error) throw new Error(error.message);
  qc.setQueryData<EstadoOnboarding>(CHAVE_ONBOARDING, (atual) => ({
    concluido: atual?.concluido ?? false,
    passo: p,
  }));
}

export async function concluirOnboarding(qc: QueryClient): Promise<void> {
  const { error } = await db
    .from("configuracoes")
    .update({ onboarding_concluido: true, onboarding_passo: TOTAL_PASSOS_ONBOARDING })
    .eq("id", 1);
  if (error) throw new Error(error.message);
  qc.setQueryData<EstadoOnboarding>(CHAVE_ONBOARDING, {
    concluido: true,
    passo: TOTAL_PASSOS_ONBOARDING,
  });
}

export async function refazerOnboarding(qc: QueryClient): Promise<void> {
  const { error } = await db
    .from("configuracoes")
    .update({ onboarding_concluido: false, onboarding_passo: 1 })
    .eq("id", 1);
  if (error) throw new Error(error.message);
  qc.setQueryData<EstadoOnboarding>(CHAVE_ONBOARDING, { concluido: false, passo: 1 });
}
