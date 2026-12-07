// SDR Kit · Configurações › Persona: o texto que define quem é a Lia.
import { useEffect, useState } from "react";
import { Loader2, RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Pill } from "@/components/ui-kit/Pill";
import { Superficie } from "@/components/ui-kit/Superficie";
import { PERSONA_PADRAO } from "@/lib/persona-padrao";
import { db } from "@/lib/plataforma";

const LIMITE_SUGERIDO = 6000;

export function AbaPersona() {
  const [texto, setTexto] = useState<string | null>(null);
  const [original, setOriginal] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    void (async () => {
      const { data, error } = await db
        .from("configuracoes")
        .select("persona_agente")
        .eq("id", 1)
        .maybeSingle();
      if (error) {
        toast.error("Não foi possível carregar a persona.");
        setTexto("");
        return;
      }
      const atual = (
        (data as { persona_agente: string | null } | null)?.persona_agente ?? ""
      ).trim();
      setTexto(atual);
      setOriginal(atual);
    })();
  }, []);

  const salvar = async () => {
    if (texto === null) return;
    setSalvando(true);
    const { error } = await db
      .from("configuracoes")
      .update({ persona_agente: texto.trim() || null })
      .eq("id", 1);
    setSalvando(false);
    if (error) {
      toast.error(`Não foi possível salvar: ${error.message}`);
      return;
    }
    setOriginal(texto.trim());
    toast.success("Persona salva. Vale a partir da próxima resposta da Lia.");
  };

  if (texto === null) {
    return (
      <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando…
      </div>
    );
  }

  const mudou = texto.trim() !== original;
  const acima = texto.length > LIMITE_SUGERIDO;

  return (
    <Superficie className="space-y-4">
      <div>
        <p className="eyebrow">Persona da atendente</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Este texto diz à Lia quem ela é, como vende e o que não faz. Escreva como se explicasse
          para uma vendedora nova. Se deixar vazio, a Lia usa o padrão.
        </p>
      </div>
      <Textarea
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        rows={22}
        placeholder={PERSONA_PADRAO.slice(0, 120) + "…"}
        className="font-mono text-[13px] leading-relaxed"
        aria-label="Persona da atendente"
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="num font-mono">{texto.length.toLocaleString("pt-BR")}</span> caracteres
          {acima && (
            <Pill tom="morno" tamanho="sm">
              texto longo deixa a resposta mais lenta e mais cara
            </Pill>
          )}
        </span>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setTexto(PERSONA_PADRAO);
              toast.message("Padrão carregado. Clique em Salvar para aplicar.");
            }}
          >
            <RotateCcw />
            Restaurar padrão
          </Button>
          <Button onClick={() => void salvar()} disabled={salvando || !mudou}>
            {salvando ? <Loader2 className="animate-spin" /> : <Save />}
            Salvar
          </Button>
        </div>
      </div>
    </Superficie>
  );
}

export default AbaPersona;
