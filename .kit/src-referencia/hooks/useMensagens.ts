// SDR Kit · mensagens de um lead, em ordem cronológica, com realtime
// (INSERT para novas; UPDATE para quando a transcrição/descrição da mídia chega).
import { useCallback, useEffect, useState } from "react";
import { db } from "@/lib/plataforma";
import type { Mensagem } from "@/types/sdr";

const LIMITE_MENSAGENS = 500;

export function useMensagens(leadId: string | null) {
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [carregando, setCarregando] = useState(false);

  const recarregar = useCallback(async () => {
    if (!leadId) {
      setMensagens([]);
      return;
    }
    const { data, error } = await db
      .from("mensagens")
      .select("*")
      .eq("lead_id", leadId)
      .order("criado_em", { ascending: false })
      .limit(LIMITE_MENSAGENS);
    if (!error) setMensagens(((data ?? []) as Mensagem[]).slice().reverse());
  }, [leadId]);

  useEffect(() => {
    if (!leadId) {
      setMensagens([]);
      return undefined;
    }
    setCarregando(true);
    void recarregar().finally(() => setCarregando(false));

    const filtro = { schema: "public", table: "mensagens", filter: `lead_id=eq.${leadId}` };
    const canal = db
      .channel(`sdr-mensagens-${leadId}`)
      .on("postgres_changes", { event: "INSERT", ...filtro }, (payload) => {
        const nova = payload.new as Mensagem;
        setMensagens((prev) => (prev.some((m) => m.id === nova.id) ? prev : [...prev, nova]));
      })
      .on("postgres_changes", { event: "UPDATE", ...filtro }, (payload) => {
        const alterada = payload.new as Mensagem;
        setMensagens((prev) => prev.map((m) => (m.id === alterada.id ? alterada : m)));
      })
      .subscribe();
    return () => {
      void db.removeChannel(canal);
    };
  }, [leadId, recarregar]);

  return { mensagens, carregando, recarregar };
}
