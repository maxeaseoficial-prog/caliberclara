// SDR Kit · diálogo de cadastro e edição de vendedor: nome, telefone (com DDI validado),
// recebe briefing e ativo. Grava direto em `vendedores`.
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { mensagemDeErro } from "@/lib/banco";
import { telefoneParaE164 } from "@/lib/equipe";
import { db, formatarTelefone } from "@/lib/plataforma";
import type { Vendedor, VendedorRascunho } from "@/types/equipe";

interface Props {
  aberto: boolean;
  aoMudarAberto: (aberto: boolean) => void;
  /** null = vendedor novo. */
  vendedor: Vendedor | null;
  /** Ordem do próximo vendedor novo (último + 1). */
  proximaOrdem: number;
  /** Chamado depois de gravar, para a lista recarregar. */
  aoSalvar: () => void;
}

const RASCUNHO_VAZIO: VendedorRascunho = {
  nome: "",
  telefone: "",
  ativo: true,
  recebe_briefing: true,
};

function rascunhoDe(vendedor: Vendedor | null): VendedorRascunho {
  if (!vendedor) return RASCUNHO_VAZIO;
  return {
    nome: vendedor.nome,
    telefone: formatarTelefone(vendedor.telefone) || vendedor.telefone,
    ativo: vendedor.ativo,
    recebe_briefing: vendedor.recebe_briefing,
  };
}

function erroLegivel(erro: unknown): string {
  const mensagem = mensagemDeErro(erro);
  if (/duplicate key|unique/i.test(mensagem)) return "Já existe um vendedor com este telefone.";
  return mensagem;
}

export function DialogoVendedor({
  aberto,
  aoMudarAberto,
  vendedor,
  proximaOrdem,
  aoSalvar,
}: Props) {
  const [rascunho, setRascunho] = useState<VendedorRascunho>(() => rascunhoDe(vendedor));
  const [salvando, setSalvando] = useState(false);

  // Cada abertura começa do vendedor recebido (ou vazio), nunca do rascunho anterior.
  useEffect(() => {
    if (aberto) setRascunho(rascunhoDe(vendedor));
  }, [aberto, vendedor]);

  const mudar = (mudanca: Partial<VendedorRascunho>) =>
    setRascunho((atual) => ({ ...atual, ...mudanca }));

  async function salvar() {
    const nome = rascunho.nome.trim();
    if (!nome) {
      toast.error("Informe o nome do vendedor.");
      return;
    }
    const telefone = telefoneParaE164(rascunho.telefone);
    if (!telefone) {
      toast.error(
        "Telefone inválido. Use DDD e número (48 99999 0000) ou comece pelo código do país (+351 …).",
      );
      return;
    }
    setSalvando(true);
    const dados = {
      nome,
      telefone,
      ativo: rascunho.ativo,
      recebe_briefing: rascunho.recebe_briefing,
    };
    const { error } = vendedor
      ? await db.from("vendedores").update(dados).eq("id", vendedor.id)
      : await db.from("vendedores").insert({ ...dados, ordem: proximaOrdem });
    setSalvando(false);
    if (error) {
      toast.error(`Não foi possível salvar: ${erroLegivel(error)}`);
      return;
    }
    toast.success(vendedor ? "Vendedor atualizado." : `${nome} entrou na equipe.`);
    aoSalvar();
    aoMudarAberto(false);
  }

  const sufixo = vendedor?.id ?? "novo";

  return (
    <Dialog open={aberto} onOpenChange={aoMudarAberto}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{vendedor ? "Editar vendedor" : "Adicionar vendedor"}</DialogTitle>
          <DialogDescription>
            Quem pode receber uma conversa quando a Lia precisa de uma pessoa. O briefing vai para o
            WhatsApp deste número.
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void salvar();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor={`nome-${sufixo}`}>Nome</Label>
            <Input
              id={`nome-${sufixo}`}
              value={rascunho.nome}
              onChange={(e) => mudar({ nome: e.target.value })}
              placeholder="Ex.: Marina"
              autoComplete="off"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`telefone-${sufixo}`}>WhatsApp</Label>
            <Input
              id={`telefone-${sufixo}`}
              inputMode="tel"
              value={rascunho.telefone}
              onChange={(e) => mudar({ telefone: e.target.value })}
              placeholder="48 99999 0000"
              autoComplete="off"
            />
            <p className="text-xs text-muted-foreground">
              Com DDD. Fora do Brasil, comece pelo código do país (+351 912 345 678).
            </p>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-md border border-border bg-input/60 px-3 py-2.5">
            <div>
              <Label htmlFor={`briefing-${sufixo}`}>Recebe o briefing no WhatsApp</Label>
              <p className="text-xs text-muted-foreground">
                Resumo da conversa e do cliente, na hora da transferência.
              </p>
            </div>
            <Switch
              id={`briefing-${sufixo}`}
              checked={rascunho.recebe_briefing}
              onCheckedChange={(v) => mudar({ recebe_briefing: v })}
            />
          </div>

          <div className="flex items-center justify-between gap-4 rounded-md border border-border bg-input/60 px-3 py-2.5">
            <div>
              <Label htmlFor={`ativo-${sufixo}`}>Ativo</Label>
              <p className="text-xs text-muted-foreground">
                Pausado não recebe transferências novas (férias, folga).
              </p>
            </div>
            <Switch
              id={`ativo-${sufixo}`}
              checked={rascunho.ativo}
              onCheckedChange={(v) => mudar({ ativo: v })}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => aoMudarAberto(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={salvando}>
              {salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              {vendedor ? "Salvar" : "Adicionar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default DialogoVendedor;
