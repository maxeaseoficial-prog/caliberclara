// SDR Kit · Onboarding › passo 1, Sua loja: nome, cidade, horário, telefone de teste e modo de teste.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { mensagemDeErro } from "@/lib/banco";
import type { PropsPasso } from "@/lib/onboarding";
import { db } from "@/lib/plataforma";
import type { Configuracoes } from "@/types/sdr";

interface Formulario {
  nome_loja: string;
  cidade: string;
  horario_inicio: string;
  horario_fim: string;
  telefone_teste: string;
  modo_teste: boolean;
}

const HORARIO_INICIO_PADRAO = "08:00";
const HORARIO_FIM_PADRAO = "20:00";
const TELEFONE_MINIMO = 12; // DDI (2) + DDD (2) + número (8 ou 9)

const FORM_PADRAO: Formulario = {
  nome_loja: "",
  cidade: "",
  horario_inicio: HORARIO_INICIO_PADRAO,
  horario_fim: HORARIO_FIM_PADRAO,
  telefone_teste: "",
  modo_teste: true,
};

const hora = (v: string | null | undefined, padrao: string) => (v ?? "").slice(0, 5) || padrao;

function Campo({
  rotulo,
  dica,
  htmlFor,
  children,
}: {
  rotulo: string;
  dica?: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-2 border-b border-border py-4 last:border-b-0 sm:grid-cols-[220px_1fr] sm:items-start">
      <div>
        <label htmlFor={htmlFor} className="eyebrow">
          {rotulo}
        </label>
        {dica && <p className="mt-1 text-xs text-muted-foreground">{dica}</p>}
      </div>
      <div className="max-w-md">{children}</div>
    </div>
  );
}

export function PassoLoja({ registrarSalvar }: PropsPasso) {
  const qc = useQueryClient();
  const [form, setForm] = useState<Formulario | null>(null);

  useEffect(() => {
    let ativo = true;
    void (async () => {
      const { data, error } = await db.from("configuracoes").select("*").eq("id", 1).maybeSingle();
      if (!ativo) return;
      if (error) {
        toast.error(`Não foi possível carregar a loja: ${mensagemDeErro(error)}`);
        setForm(FORM_PADRAO);
        return;
      }
      const c = (data ?? null) as Partial<Configuracoes> | null;
      setForm({
        nome_loja: c?.nome_loja ?? "",
        cidade: c?.cidade ?? "",
        horario_inicio: hora(c?.horario_inicio, HORARIO_INICIO_PADRAO),
        horario_fim: hora(c?.horario_fim, HORARIO_FIM_PADRAO),
        telefone_teste: c?.telefone_teste ?? "",
        modo_teste: c?.modo_teste ?? true,
      });
    })();
    return () => {
      ativo = false;
    };
  }, []);

  const mudar = <K extends keyof Formulario>(campo: K, valor: Formulario[K]) =>
    setForm((f) => (f ? { ...f, [campo]: valor } : f));

  const salvar = useCallback(async (): Promise<boolean> => {
    if (!form) return false;
    const nome = form.nome_loja.trim();
    if (!nome) {
      toast.error("Dê um nome para a loja.");
      return false;
    }
    const telefone = form.telefone_teste.replace(/\D/g, "");
    if (form.modo_teste && !telefone) {
      toast.error("Informe seu WhatsApp para testar, ou desligue o modo de teste.");
      return false;
    }
    if (telefone && telefone.length < TELEFONE_MINIMO) {
      toast.error("O telefone precisa ter DDI e DDD. Ex.: 5548999990000.");
      return false;
    }
    const { error } = await db
      .from("configuracoes")
      .update({
        nome_loja: nome,
        cidade: form.cidade.trim() || null,
        horario_inicio: form.horario_inicio || HORARIO_INICIO_PADRAO,
        horario_fim: form.horario_fim || HORARIO_FIM_PADRAO,
        telefone_teste: telefone || null,
        modo_teste: form.modo_teste,
      })
      .eq("id", 1);
    if (error) {
      toast.error(`Não foi possível salvar: ${mensagemDeErro(error)}`);
      return false;
    }
    await qc.invalidateQueries({ queryKey: ["configuracoes", "nome_loja"] });
    return true;
  }, [form, qc]);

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

  return (
    <div>
      <Campo
        rotulo="Nome da loja"
        dica="Como a atendente se apresenta para o cliente."
        htmlFor="ob-nome_loja"
      >
        <Input
          id="ob-nome_loja"
          value={form.nome_loja}
          onChange={(e) => mudar("nome_loja", e.target.value)}
          placeholder="Ex.: Aurora Tech"
        />
      </Campo>

      <Campo rotulo="Cidade" dica="Usada no frete e na retirada na loja." htmlFor="ob-cidade">
        <Input
          id="ob-cidade"
          value={form.cidade}
          onChange={(e) => mudar("cidade", e.target.value)}
          placeholder="Ex.: Florianópolis"
        />
      </Campo>

      <Campo
        rotulo="Horário de atendimento"
        dica="Fora desse horário a atendente responde, mas a régua de acompanhamento espera."
      >
        <div className="flex items-center gap-2">
          <Input
            type="time"
            value={form.horario_inicio}
            onChange={(e) => mudar("horario_inicio", e.target.value)}
            className="w-32 font-mono"
            aria-label="Início"
          />
          <span className="text-sm text-muted-foreground">até</span>
          <Input
            type="time"
            value={form.horario_fim}
            onChange={(e) => mudar("horario_fim", e.target.value)}
            className="w-32 font-mono"
            aria-label="Fim"
          />
        </div>
      </Campo>

      <Campo
        rotulo="Seu WhatsApp para testar"
        dica="Com DDI e DDD, ex.: 5548999990000. Enquanto o modo de teste estiver ligado, só este número recebe resposta da atendente."
        htmlFor="ob-telefone_teste"
      >
        <Input
          id="ob-telefone_teste"
          inputMode="tel"
          placeholder="5548999990000"
          value={form.telefone_teste}
          onChange={(e) => mudar("telefone_teste", e.target.value)}
          className="font-mono"
        />
      </Campo>

      <Campo
        rotulo="Modo de teste"
        dica="Ligado: só o seu número conversa com a atendente. Desligue quando for abrir para os clientes."
      >
        <div className="flex items-center gap-3">
          <Switch
            checked={form.modo_teste}
            onCheckedChange={(v) => mudar("modo_teste", v)}
            aria-label="Modo de teste"
          />
          <span className="text-sm text-muted-foreground">
            {form.modo_teste ? "Ligado" : "Desligado"}
          </span>
        </div>
      </Campo>
    </div>
  );
}

export default PassoLoja;
