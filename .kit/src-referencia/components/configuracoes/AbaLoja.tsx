// SDR Kit · Configurações › Loja: a linha única de `configuracoes`.
import { useEffect, useState, type ReactNode } from "react";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Superficie } from "@/components/ui-kit/Superficie";
import { db } from "@/lib/plataforma";
import type { CanalAtivo, Configuracoes } from "@/types/sdr";
import { OPCOES_MODELO_IA } from "@/types/sdr";

type Formulario = Pick<
  Configuracoes,
  | "nome_loja"
  | "cidade"
  | "horario_inicio"
  | "horario_fim"
  | "tempo_agrupamento_segundos"
  | "horas_sem_resposta_para_regua"
  | "agente_ativo"
  | "modo_teste"
  | "telefone_teste"
  | "modelo_ia"
  | "canal_ativo"
>;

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
    <div className="grid gap-2 border-b border-border py-4 first:pt-0 last:border-b-0 last:pb-0 sm:grid-cols-[260px_1fr] sm:items-start">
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

const hora = (v: string | null | undefined) => (v ?? "").slice(0, 5);
const inteiro = (v: string, padrao: number) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 ? n : padrao;
};

export function AbaLoja() {
  const [form, setForm] = useState<Formulario | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    void (async () => {
      const { data, error } = await db.from("configuracoes").select("*").eq("id", 1).maybeSingle();
      if (error || !data) {
        toast.error("Não foi possível carregar as configurações da loja.");
        return;
      }
      const c = data as Partial<Configuracoes>;
      setForm({
        nome_loja: c.nome_loja ?? "",
        cidade: c.cidade ?? null,
        horario_inicio: hora(c.horario_inicio) || "08:00",
        horario_fim: hora(c.horario_fim) || "20:00",
        tempo_agrupamento_segundos: c.tempo_agrupamento_segundos ?? 8,
        horas_sem_resposta_para_regua: c.horas_sem_resposta_para_regua ?? 6,
        agente_ativo: c.agente_ativo ?? true,
        modo_teste: c.modo_teste ?? true,
        telefone_teste: c.telefone_teste ?? null,
        modelo_ia: c.modelo_ia ?? "google/gemini-2.5-flash",
        canal_ativo: c.canal_ativo ?? "evolution",
      });
    })();
  }, []);

  const mudar = <K extends keyof Formulario>(campo: K, valor: Formulario[K]) =>
    setForm((f) => (f ? { ...f, [campo]: valor } : f));

  const salvar = async () => {
    if (!form) return;
    if (!form.nome_loja.trim()) {
      toast.error("Dê um nome para a loja.");
      return;
    }
    if (form.modo_teste && !(form.telefone_teste ?? "").replace(/\D/g, "")) {
      toast.error("Com o modo de teste ligado, informe o telefone de teste.");
      return;
    }
    setSalvando(true);
    const { error } = await db
      .from("configuracoes")
      .update({
        ...form,
        nome_loja: form.nome_loja.trim(),
        cidade: (form.cidade ?? "").trim() || null,
        telefone_teste: (form.telefone_teste ?? "").replace(/\D/g, "") || null,
      })
      .eq("id", 1);
    setSalvando(false);
    if (error) {
      toast.error(`Não foi possível salvar: ${error.message}`);
      return;
    }
    toast.success("Configurações da loja salvas.");
  };

  if (!form) {
    return (
      <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando…
      </div>
    );
  }

  return (
    <Superficie>
      <Campo
        rotulo="Nome da loja"
        dica="Como a Lia se apresenta para o cliente."
        htmlFor="nome_loja"
      >
        <Input
          id="nome_loja"
          value={form.nome_loja}
          onChange={(e) => mudar("nome_loja", e.target.value)}
        />
      </Campo>

      <Campo rotulo="Cidade da loja" dica="Usada no frete e na retirada na loja." htmlFor="cidade">
        <Input
          id="cidade"
          value={form.cidade ?? ""}
          onChange={(e) => mudar("cidade", e.target.value)}
          placeholder="Ex.: Florianópolis"
        />
      </Campo>

      <Campo
        rotulo="Atendente ligada"
        dica="Desligue para a Lia parar de responder em todas as conversas."
      >
        <div className="flex items-center gap-3">
          <Switch
            checked={form.agente_ativo}
            onCheckedChange={(v) => mudar("agente_ativo", v)}
            aria-label="Atendente ligada"
          />
          <span className="text-sm text-muted-foreground">
            {form.agente_ativo ? "Ligada" : "Desligada"}
          </span>
        </div>
      </Campo>

      <Campo
        rotulo="Horário de atendimento"
        dica="Fora desse horário a Lia responde, mas a régua de acompanhamento espera."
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
        rotulo="Espera antes de responder (s)"
        dica="Se o cliente manda três mensagens seguidas, a Lia espera esse tempo e responde tudo de uma vez."
        htmlFor="tempo_agrupamento_segundos"
      >
        <Input
          id="tempo_agrupamento_segundos"
          type="number"
          min={0}
          max={120}
          value={form.tempo_agrupamento_segundos}
          onChange={(e) => mudar("tempo_agrupamento_segundos", inteiro(e.target.value, 8))}
          className="w-32 font-mono"
        />
      </Campo>

      <Campo
        rotulo="Horas sem resposta para a régua"
        dica="Depois desse tempo sem o cliente responder, entra a régua de acompanhamento."
        htmlFor="horas_sem_resposta_para_regua"
      >
        <Input
          id="horas_sem_resposta_para_regua"
          type="number"
          min={1}
          max={720}
          value={form.horas_sem_resposta_para_regua}
          onChange={(e) => mudar("horas_sem_resposta_para_regua", inteiro(e.target.value, 6))}
          className="w-32 font-mono"
        />
      </Campo>

      <Campo
        rotulo="Modo de teste"
        dica="Ligado: só o telefone de teste conversa com a Lia. Desligue quando for abrir para os clientes."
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

      <Campo
        rotulo="Telefone de teste"
        dica="Seu celular, com DDI e DDD. Ex.: 5548999990000."
        htmlFor="telefone_teste"
      >
        <Input
          id="telefone_teste"
          inputMode="tel"
          placeholder="5548999990000"
          value={form.telefone_teste ?? ""}
          onChange={(e) => mudar("telefone_teste", e.target.value)}
          className="font-mono"
        />
      </Campo>

      <Campo rotulo="Inteligência" dica="Qual modelo escreve as respostas.">
        <Select value={form.modelo_ia} onValueChange={(v) => mudar("modelo_ia", v)}>
          <SelectTrigger aria-label="Modelo de inteligência">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {OPCOES_MODELO_IA.map((o) => (
              <SelectItem key={o.valor} value={o.valor}>
                {o.rotulo} · {o.dica}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Campo>

      <Campo
        rotulo="Canal do WhatsApp"
        dica="Por onde as mensagens entram e saem. Troque só se tiver configurado o outro canal."
      >
        <Select
          value={form.canal_ativo}
          onValueChange={(v) => mudar("canal_ativo", v as CanalAtivo)}
        >
          <SelectTrigger aria-label="Canal do WhatsApp">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="evolution">WhatsApp por QR (Evolution)</SelectItem>
            <SelectItem value="zernio">WhatsApp oficial (Zernio)</SelectItem>
          </SelectContent>
        </Select>
      </Campo>

      <div className="flex justify-end border-t border-border pt-5">
        <Button onClick={() => void salvar()} disabled={salvando}>
          {salvando ? <Loader2 className="animate-spin" /> : <Save />}
          Salvar
        </Button>
      </div>
    </Superficie>
  );
}

export default AbaLoja;
