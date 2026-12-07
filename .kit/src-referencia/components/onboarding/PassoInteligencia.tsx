// SDR Kit · Onboarding › passo 4, Inteligência: modelo que escreve as respostas, chave da OpenAI
// (opcional, só para transcrever áudio) e a persona da atendente.
import { useCallback, useEffect, useState } from "react";
import { Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { PainelIntegracoes } from "@/components/integracoes/PainelIntegracoes";
import { mensagemDeErro } from "@/lib/banco";
import type { PropsPasso } from "@/lib/onboarding";
import { PERSONA_PADRAO } from "@/lib/persona-padrao";
import { db } from "@/lib/plataforma";
import { OPCOES_MODELO_IA, type Configuracoes } from "@/types/sdr";

const MODELO_PADRAO = OPCOES_MODELO_IA[0]?.valor ?? "google/gemini-2.5-flash";

interface Formulario {
  modelo_ia: string;
  persona: string;
}

export function PassoInteligencia({ registrarSalvar }: PropsPasso) {
  const [form, setForm] = useState<Formulario | null>(null);

  useEffect(() => {
    let ativo = true;
    void (async () => {
      const { data, error } = await db
        .from("configuracoes")
        .select("modelo_ia, persona_agente")
        .eq("id", 1)
        .maybeSingle();
      if (!ativo) return;
      if (error) {
        toast.error(`Não foi possível carregar a inteligência: ${mensagemDeErro(error)}`);
        setForm({ modelo_ia: MODELO_PADRAO, persona: PERSONA_PADRAO });
        return;
      }
      const c = (data ?? null) as Partial<Configuracoes> | null;
      setForm({
        modelo_ia: c?.modelo_ia ?? MODELO_PADRAO,
        persona: (c?.persona_agente ?? "").trim() || PERSONA_PADRAO,
      });
    })();
    return () => {
      ativo = false;
    };
  }, []);

  const salvar = useCallback(async (): Promise<boolean> => {
    if (!form) return false;
    const { error } = await db
      .from("configuracoes")
      .update({
        modelo_ia: form.modelo_ia || MODELO_PADRAO,
        persona_agente: form.persona.trim() || null,
      })
      .eq("id", 1);
    if (error) {
      toast.error(`Não foi possível salvar: ${mensagemDeErro(error)}`);
      return false;
    }
    return true;
  }, [form]);

  useEffect(() => {
    registrarSalvar(salvar);
  }, [registrarSalvar, salvar]);

  if (!form) {
    return (
      <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando…
      </div>
    );
  }

  const modeloConhecido = OPCOES_MODELO_IA.some((o) => o.valor === form.modelo_ia);

  return (
    <div className="space-y-8">
      <section className="space-y-2">
        <p className="eyebrow">Modelo</p>
        <h3 className="titulo-bloco">Quem escreve as respostas</h3>
        <p className="text-sm text-muted-foreground">
          O padrão é rápido e barato; troque se quiser respostas mais cuidadosas.
        </p>
        <Select value={form.modelo_ia} onValueChange={(v) => setForm({ ...form, modelo_ia: v })}>
          <SelectTrigger className="max-w-md" aria-label="Modelo de inteligência">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {OPCOES_MODELO_IA.map((o) => (
              <SelectItem key={o.valor} value={o.valor}>
                {o.rotulo} · {o.dica}
              </SelectItem>
            ))}
            {!modeloConhecido && form.modelo_ia && (
              <SelectItem value={form.modelo_ia}>{form.modelo_ia}</SelectItem>
            )}
          </SelectContent>
        </Select>
      </section>

      <section className="space-y-2">
        <p className="eyebrow">Áudio</p>
        <h3 className="titulo-bloco">Chave da OpenAI (opcional)</h3>
        <p className="text-sm text-muted-foreground">
          Só para transcrever os áudios que os clientes mandam. Sem ela, o áudio chega como "áudio
          recebido" e a atendente pede para o cliente escrever.
        </p>
        <PainelIntegracoes provedores={["openai"]} compacto />
      </section>

      <section className="space-y-2">
        <p className="eyebrow">Persona</p>
        <h3 className="titulo-bloco">Quem é a atendente</h3>
        <p className="text-sm text-muted-foreground">
          Este texto diz à atendente quem ela é, como vende e o que não faz. Ajuste o nome dela, o
          nome da loja e o que você vende. Escreva como se explicasse para uma vendedora nova.
        </p>
        <Textarea
          value={form.persona}
          onChange={(e) => setForm({ ...form, persona: e.target.value })}
          rows={16}
          className="font-mono text-[13px] leading-relaxed"
          aria-label="Persona da atendente"
        />
        <div className="flex items-center justify-between gap-3">
          <span className="num font-mono text-xs text-muted-foreground">
            {form.persona.length.toLocaleString("pt-BR")} caracteres
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setForm({ ...form, persona: PERSONA_PADRAO });
              toast.message("Padrão carregado. Continue para aplicar.");
            }}
          >
            <RotateCcw aria-hidden />
            Restaurar padrão
          </Button>
        </div>
      </section>
    </div>
  );
}

export default PassoInteligencia;
