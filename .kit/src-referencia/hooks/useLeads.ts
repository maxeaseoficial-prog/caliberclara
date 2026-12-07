// SDR Kit · lista de leads com a última mensagem embutida, ordenada por
// `ultima_mensagem_em desc`. Recarrega (com atraso curto) a cada mudança em
// `leads` ou nova linha em `mensagens`.
import { useCallback, useEffect, useRef, useState } from "react";
import { db } from "@/lib/plataforma";
import type { Lead, LeadComUltimaMensagem, UltimaMensagem } from "@/types/sdr";

const ATRASO_RECARGA_MS = 600;
const LIMITE_LEADS = 300;

interface LinhaLead extends Lead {
  mensagens: UltimaMensagem[] | null;
}

export function useLeads() {
  const [leads, setLeads] = useState<LeadComUltimaMensagem[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  const recarregar = useCallback(async () => {
    const { data, error } = await db
      .from("leads")
      .select("*, mensagens(conteudo, tipo, direcao, autor, criado_em)")
      // leads de exemplo e do simulador ficam fora da lista, MENOS quando alguém da loja
      // está no comando deles: conversa transferida tem de aparecer aqui, venha de onde vier.
      .or('origem.not.in.("exemplo","simulador"),atendimento_humano.eq.true')
      .order("ultima_mensagem_em", { ascending: false, nullsFirst: false })
      .order("criado_em", { referencedTable: "mensagens", ascending: false })
      .limit(1, { referencedTable: "mensagens" })
      .limit(LIMITE_LEADS);
    if (error) {
      setErro(error.message);
    } else {
      setErro(null);
      const linhas = (data ?? []) as LinhaLead[];
      setLeads(
        linhas.map(({ mensagens, ...lead }) => ({
          ...lead,
          ultima_mensagem: mensagens?.[0] ?? null,
        })),
      );
    }
    setCarregando(false);
  }, []);

  useEffect(() => {
    void recarregar();
    const agendar = () => {
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void recarregar(), ATRASO_RECARGA_MS);
    };
    const canal = db
      .channel("sdr-lista-leads")
      .on("postgres_changes", { event: "*", schema: "public", table: "leads" }, agendar)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "mensagens" }, agendar)
      .subscribe();
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
      void db.removeChannel(canal);
    };
  }, [recarregar]);

  return { leads, carregando, erro, recarregar };
}
