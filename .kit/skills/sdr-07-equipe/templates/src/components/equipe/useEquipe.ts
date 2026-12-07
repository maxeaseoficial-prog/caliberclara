// SDR Kit · hooks da etapa 7: estado da etapa (publicada ou não), vendedores, gatilhos,
// instâncias de WhatsApp dos vendedores e assinatura realtime condicionada.
// As leituras vivem em `lib/equipe.ts`; aqui só o cache do React Query e o realtime.
import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  lerGatilhos,
  lerInstanciasDeVendedores,
  lerTransferenciasAbertas,
  lerVendedores,
  sondarEquipe,
  type Leitura,
} from "@/lib/equipe";
import { db } from "@/lib/plataforma";

export const CHAVE_ESTADO = ["equipe", "estado"] as const;
export const CHAVE_VENDEDORES = ["equipe", "vendedores"] as const;
export const CHAVE_GATILHOS = ["equipe", "gatilhos"] as const;
export const CHAVE_INSTANCIAS = ["equipe", "instancias-vendedores"] as const;
export const CHAVE_TRANSFERENCIAS_ABERTAS = ["equipe", "transferencias-abertas"] as const;

const CINCO_MINUTOS_MS = 5 * 60_000;
const ATRASO_REALTIME_MS = 400;

/** A etapa 7 já está no banco? (`configuracoes.url_app` existe.) */
export function useEstadoEquipe() {
  return useQuery({
    queryKey: CHAVE_ESTADO,
    queryFn: () => sondarEquipe(),
    staleTime: CINCO_MINUTOS_MS,
  });
}

export function useVendedores() {
  return useQuery({ queryKey: CHAVE_VENDEDORES, queryFn: lerVendedores });
}

export function useGatilhos() {
  return useQuery({ queryKey: CHAVE_GATILHOS, queryFn: lerGatilhos });
}

export function useInstanciasDeVendedores(ligado: boolean) {
  return useQuery({
    queryKey: CHAVE_INSTANCIAS,
    queryFn: lerInstanciasDeVendedores,
    enabled: ligado,
  });
}

export function useTransferenciasAbertas(intervaloMs?: number) {
  return useQuery({
    queryKey: CHAVE_TRANSFERENCIAS_ABERTAS,
    queryFn: lerTransferenciasAbertas,
    ...(intervaloMs ? { refetchInterval: intervaloMs } : {}),
  });
}

/** Erro de leitura que não é "ainda não existe" vira toast, uma vez por mudança. */
export function useToastDeLeitura(leitura: Leitura<unknown> | undefined, contexto: string) {
  const ultimo = useRef<string | null>(null);
  useEffect(() => {
    if (!leitura || leitura.ok || leitura.ausente) {
      ultimo.current = null;
      return;
    }
    if (ultimo.current === leitura.erro) return;
    ultimo.current = leitura.erro;
    toast.error(`${contexto}: ${leitura.erro}`);
  }, [leitura, contexto]);
}

/**
 * Assina mudanças de uma tabela e chama `aoMudar` (com atraso curto, para agrupar rajadas).
 * `ligado` false não abre canal: assinar tabela que ainda não existe gera erro de canal.
 */
export function useRealtime(
  tabela: string,
  ligado: boolean,
  aoMudar: () => void,
  filtro?: string | undefined,
) {
  const callback = useRef(aoMudar);
  useEffect(() => {
    callback.current = aoMudar;
  });

  useEffect(() => {
    if (!ligado) return undefined;
    let timer: number | null = null;
    const agendar = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => callback.current(), ATRASO_REALTIME_MS);
    };
    const sufixo = Math.random().toString(36).slice(2, 8);
    const canal = db
      .channel(`sdr-equipe-${tabela}-${sufixo}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: tabela,
          ...(filtro ? { filter: filtro } : {}),
        },
        agendar,
      )
      .subscribe();
    return () => {
      if (timer) window.clearTimeout(timer);
      void db.removeChannel(canal);
    };
  }, [tabela, ligado, filtro]);
}

/** Invalida as consultas da etapa 7 (depois de gravar algo). */
export function useInvalidarEquipe() {
  const qc = useQueryClient();
  return {
    vendedores: () => qc.invalidateQueries({ queryKey: CHAVE_VENDEDORES }),
    gatilhos: () => qc.invalidateQueries({ queryKey: CHAVE_GATILHOS }),
    instancias: () => qc.invalidateQueries({ queryKey: CHAVE_INSTANCIAS }),
    transferencias: () => qc.invalidateQueries({ queryKey: CHAVE_TRANSFERENCIAS_ABERTAS }),
  };
}
