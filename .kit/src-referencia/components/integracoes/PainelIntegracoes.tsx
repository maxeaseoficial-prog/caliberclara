// SDR Kit · cofre de integrações. Lê o catálogo (`integracoes`) e o estado de cada
// campo (`rpc integracoes_status`). Grava por `rpc set_integracao_chave`. Nunca
// mostra o valor guardado: o input fica vazio com "•••• configurada".
// Cada integração é uma superfície; cada campo é uma linha com estado (pílula) e o input password.
import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, CircleDashed, ExternalLink, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pill } from "@/components/ui-kit/Pill";
import { Superficie } from "@/components/ui-kit/Superficie";
import { db } from "@/lib/plataforma";
import { cn } from "@/lib/utils";
import type { CampoIntegracao, Integracao, IntegracaoStatus } from "@/types/sdr";

interface PainelIntegracoesProps {
  /** Mostra só estes provedores (ex.: ["evolution"]). Sem prop: mostra todos. */
  provedores?: string[];
  /** Chamado depois de cada gravação bem-sucedida. */
  aoSalvar?: (provedor: string, campo: string) => void;
  /** Esconde o cabeçalho e a moldura de cada provedor (útil quando a tela já explicou o contexto). */
  compacto?: boolean;
}

/** Campos que não são segredo: mostrar o que se digita ajuda a conferir. */
const CAMPOS_VISIVEIS = new Set(["url", "ambiente", "account_id"]);

function chaveCampo(provedor: string, campo: string): string {
  return `${provedor}:${campo}`;
}

export function PainelIntegracoes({
  provedores,
  aoSalvar,
  compacto = false,
}: PainelIntegracoesProps) {
  const [catalogo, setCatalogo] = useState<Integracao[]>([]);
  const [status, setStatus] = useState<Record<string, boolean>>({});
  const [valores, setValores] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(async () => {
    const [cat, st] = await Promise.all([
      db.from("integracoes").select("*").order("ordem"),
      db.rpc("integracoes_status"),
    ]);
    if (cat.error) {
      toast.error("Não foi possível carregar as integrações.");
    } else {
      setCatalogo((cat.data ?? []) as Integracao[]);
    }
    if (!st.error) {
      const mapa: Record<string, boolean> = {};
      for (const linha of (st.data ?? []) as IntegracaoStatus[]) {
        mapa[chaveCampo(linha.provedor, linha.campo)] = linha.configurada;
      }
      setStatus(mapa);
    }
    setCarregando(false);
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const visiveis = useMemo(
    () => (provedores ? catalogo.filter((i) => provedores.includes(i.provedor)) : catalogo),
    [catalogo, provedores],
  );

  const salvar = async (integracao: Integracao, campo: CampoIntegracao) => {
    const k = chaveCampo(integracao.provedor, campo.campo);
    const valor = (valores[k] ?? "").trim();
    if (!valor) {
      toast.error(`Cole ${campo.rotulo.toLowerCase()} antes de salvar.`);
      return;
    }
    setSalvando(k);
    const { error } = await db.rpc("set_integracao_chave", {
      p_provedor: integracao.provedor,
      p_campo: campo.campo,
      p_valor: valor,
    });
    setSalvando(null);
    if (error) {
      toast.error(`Não foi possível salvar: ${error.message}`);
      return;
    }
    setValores((v) => ({ ...v, [k]: "" }));
    setStatus((s) => ({ ...s, [k]: true }));
    toast.success(`${campo.rotulo} de ${integracao.nome} salva no cofre.`);
    aoSalvar?.(integracao.provedor, campo.campo);
  };

  if (carregando) {
    return (
      <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando integrações…
      </div>
    );
  }

  if (visiveis.length === 0) {
    return (
      <p className="py-8 text-sm text-muted-foreground">
        Nenhuma integração encontrada. Aplique a etapa 1 do kit (fundação) para criar o catálogo.
      </p>
    );
  }

  return (
    <div className={cn(compacto ? "space-y-6" : "space-y-4")}>
      {visiveis.map((integracao) => {
        const configuradas = integracao.campos.filter(
          (c) => status[chaveCampo(integracao.provedor, c.campo)],
        ).length;
        const completa = configuradas === integracao.campos.length;

        const linhas = (
          <ul className="divide-y divide-border">
            {integracao.campos.map((campo) => {
              const k = chaveCampo(integracao.provedor, campo.campo);
              const configurada = !!status[k];
              const ocupado = salvando === k;
              return (
                <li
                  key={k}
                  className="grid gap-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-[180px_1fr_auto] sm:items-center"
                >
                  <label htmlFor={`int-${k}`} className="flex items-center gap-2">
                    {configurada ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                    ) : (
                      <CircleDashed className="h-4 w-4 shrink-0 text-morno" aria-hidden />
                    )}
                    <span className="eyebrow text-foreground">{campo.rotulo}</span>
                  </label>
                  <Input
                    id={`int-${k}`}
                    type={CAMPOS_VISIVEIS.has(campo.campo) ? "text" : "password"}
                    autoComplete="off"
                    spellCheck={false}
                    value={valores[k] ?? ""}
                    placeholder={configurada ? "•••• configurada (cole para trocar)" : "Cole aqui"}
                    onChange={(e) => setValores((v) => ({ ...v, [k]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void salvar(integracao, campo);
                    }}
                    className="h-9 font-mono text-xs"
                  />
                  <div className="flex items-center gap-2">
                    <Pill tom={configurada ? "primario" : "morno"} ponto>
                      {configurada ? "configurada" : "faltando"}
                    </Pill>
                    <Button
                      size="sm"
                      variant={configurada ? "outline" : "default"}
                      disabled={ocupado || !(valores[k] ?? "").trim()}
                      onClick={() => void salvar(integracao, campo)}
                    >
                      {ocupado ? <Loader2 className="animate-spin" /> : <Save />}
                      Salvar
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        );

        if (compacto) return <div key={integracao.provedor}>{linhas}</div>;

        return (
          <Superficie key={integracao.provedor} className="space-y-4">
            <header className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="titulo-bloco">{integracao.nome}</h3>
                  {integracao.obrigatoria && <Pill tom="neutro">Necessária</Pill>}
                  <Pill tom={completa ? "primario" : "morno"} ponto>
                    {completa ? "Pronta" : `${configuradas} de ${integracao.campos.length}`}
                  </Pill>
                </div>
                {integracao.descricao && (
                  <p className="text-sm text-muted-foreground">{integracao.descricao}</p>
                )}
                {integracao.onde_obter && (
                  <p className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">Onde obter:</span>{" "}
                    {integracao.onde_obter}
                  </p>
                )}
              </div>
              {integracao.url_obter && (
                <Button asChild variant="outline" size="sm">
                  <a href={integracao.url_obter} target="_blank" rel="noreferrer">
                    Abrir site <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </Button>
              )}
            </header>
            <div className="border-t border-border pt-4">{linhas}</div>
          </Superficie>
        );
      })}
    </div>
  );
}

export default PainelIntegracoes;
