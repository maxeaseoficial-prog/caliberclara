// SDR Kit · coluna esquerda da tela Conversas: leads por última mensagem,
// busca por nome/telefone, hora em mono, temperatura em pílula e sinal de atendimento humano.
import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { BellOff, Loader2, Search, UserRound } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui-kit/EmptyState";
import { Pill } from "@/components/ui-kit/Pill";
import { formatarQuando, iniciais, nomeDoLead, textoSemMarcador } from "@/lib/plataforma";
import { cn } from "@/lib/utils";
import type { LeadComUltimaMensagem, Temperatura, TipoMensagem, UltimaMensagem } from "@/types/sdr";
import { ROTULO_AUTOR, ROTULO_TEMPERATURA } from "@/types/sdr";

interface ListaLeadsProps {
  leads: LeadComUltimaMensagem[];
  selecionado: string | null;
  aoSelecionar: (id: string) => void;
  carregando: boolean;
  erro?: string | null;
}

const ROTULO_TIPO: Partial<Record<TipoMensagem, string>> = {
  audio: "Áudio",
  imagem: "Imagem",
  figurinha: "Figurinha",
  documento: "Documento",
  video: "Vídeo",
  localizacao: "Localização",
  contato: "Contato",
};

function tomDaTemperatura(t: Temperatura | string | null | undefined): Temperatura {
  return t === "quente" || t === "morno" ? t : "frio";
}

function previa(m: UltimaMensagem | null): string {
  if (!m) return "Sem mensagens ainda";
  const prefixo = m.direcao === "saida" ? `${ROTULO_AUTOR[m.autor] ?? "Loja"}: ` : "";
  if (m.tipo === "texto") return prefixo + m.conteudo;
  const rotulo = ROTULO_TIPO[m.tipo] ?? "Mídia";
  const texto = textoSemMarcador(m.conteudo);
  return prefixo + (texto ? `${rotulo}: ${texto}` : rotulo);
}

export function ListaLeads({
  leads,
  selecionado,
  aoSelecionar,
  carregando,
  erro,
}: ListaLeadsProps) {
  const [busca, setBusca] = useState("");

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return leads;
    const digitos = q.replace(/\D/g, "");
    return leads.filter((l) => {
      const nome = `${l.nome ?? ""} ${l.nome_whatsapp ?? ""}`.toLowerCase();
      return nome.includes(q) || (digitos.length > 0 && (l.telefone ?? "").includes(digitos));
    });
  }, [leads, busca]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por nome ou telefone"
            className="h-9 pl-9"
            aria-label="Buscar conversa"
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {carregando ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando conversas…
          </div>
        ) : erro ? (
          <p className="p-4 text-sm text-erro">Não foi possível carregar as conversas: {erro}</p>
        ) : filtrados.length === 0 ? (
          <div className="p-4">
            {leads.length === 0 ? (
              <EmptyState
                compacto
                titulo="Nenhuma conversa ainda"
                descricao="Conecte o WhatsApp e mande um oi do seu celular para ver a primeira aqui."
                acao={
                  <Link
                    to="/configuracoes"
                    search={{ aba: "whatsapp" }}
                    className="text-sm text-primary underline-offset-4 hover:underline"
                  >
                    Abrir Configurações › WhatsApp
                  </Link>
                }
              />
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Nenhuma conversa combina com “{busca}”.
              </p>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {filtrados.map((lead) => {
              const ativo = lead.id === selecionado;
              const nome = nomeDoLead(lead);
              const tom = tomDaTemperatura(lead.temperatura);
              const quando = formatarQuando(
                lead.ultima_mensagem_em ?? lead.ultima_mensagem?.criado_em,
              );
              return (
                <li key={lead.id}>
                  <button
                    type="button"
                    onClick={() => aoSelecionar(lead.id)}
                    aria-current={ativo ? "true" : undefined}
                    className={cn(
                      "relative flex w-full cursor-pointer items-start gap-3 px-3 py-3 text-left transition-colors duration-150 hover:bg-accent/60 focus-visible:outline-none focus-visible:bg-accent/60",
                      ativo && "bg-primary/10",
                    )}
                  >
                    {ativo && (
                      <span
                        aria-hidden
                        className="absolute bottom-2 left-0 top-2 w-[3px] rounded-r-full bg-primary shadow-filete"
                      />
                    )}
                    <Avatar className="h-10 w-10 shrink-0">
                      {lead.avatar_url && <AvatarImage src={lead.avatar_url} alt="" />}
                      <AvatarFallback>{iniciais(nome)}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium">{nome}</span>
                        {lead.atendimento_humano && (
                          <UserRound
                            className="h-3.5 w-3.5 shrink-0 text-humano"
                            aria-label="Você está atendendo"
                          />
                        )}
                        {lead.nao_contatar && (
                          <BellOff
                            className="h-3.5 w-3.5 shrink-0 text-erro"
                            aria-label="Pediu para não receber mensagens"
                          />
                        )}
                        <span className="num ml-auto shrink-0 font-mono text-[11px] text-muted-foreground">
                          {quando}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {previa(lead.ultima_mensagem)}
                      </p>
                      <div className="mt-1.5">
                        <Pill tom={tom} tamanho="sm" ponto>
                          {ROTULO_TEMPERATURA[lead.temperatura] ?? lead.temperatura}
                        </Pill>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

export default ListaLeads;
