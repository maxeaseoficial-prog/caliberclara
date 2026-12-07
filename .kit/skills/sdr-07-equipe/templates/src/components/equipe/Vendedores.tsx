// SDR Kit · seção Vendedores da tela Equipe: lista (avatar, telefone, ativo/pausado, recebe
// briefing, estado do WhatsApp próprio), cadastro/edição e conexão do WhatsApp do vendedor.
import { useMemo, useState } from "react";
import { Pencil, Plus, QrCode, Smartphone, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, Pill, Superficie } from "@/components/ui-kit";
import { AVISO_ETAPA_7 } from "@/lib/equipe";
import { formatarTelefone, iniciais } from "@/lib/plataforma";
import type { InstanciaVendedor, Vendedor } from "@/types/equipe";
import {
  ConexaoVendedor,
  rotuloWhatsAppVendedor,
  statusInstancia,
  TOM_STATUS_INSTANCIA,
} from "./ConexaoVendedor";
import { DialogoVendedor } from "./DialogoVendedor";
import {
  useEstadoEquipe,
  useInstanciasDeVendedores,
  useInvalidarEquipe,
  useRealtime,
  useToastDeLeitura,
  useVendedores,
} from "./useEquipe";

interface EstadoDialogo {
  aberto: boolean;
  vendedor: Vendedor | null;
}

function LinhaVendedor({
  vendedor,
  instancia,
  aoEditar,
  aoConectar,
}: {
  vendedor: Vendedor;
  instancia: InstanciaVendedor | null;
  aoEditar: () => void;
  aoConectar: () => void;
}) {
  const status = statusInstancia(instancia?.status);
  const conectado = status === "conectado";
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <span
        aria-hidden
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 font-display text-sm font-semibold text-primary"
      >
        {iniciais(vendedor.nome)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{vendedor.nome}</p>
        <p className="num truncate text-xs text-muted-foreground">
          {formatarTelefone(vendedor.telefone)}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Pill tom={vendedor.ativo ? "primario" : "neutro"} ponto>
          {vendedor.ativo ? "ativo" : "pausado"}
        </Pill>
        {vendedor.recebe_briefing && <Pill tom="humano">recebe briefing</Pill>}
        <Pill tom={TOM_STATUS_INSTANCIA[status]} title="WhatsApp próprio do vendedor">
          <Smartphone className="h-3 w-3" aria-hidden />
          {rotuloWhatsAppVendedor(instancia)}
        </Pill>
      </div>
      <div className="flex items-center gap-1">
        <Button variant="outline" size="sm" onClick={aoConectar}>
          <QrCode className="h-4 w-4" aria-hidden />
          <span className="ml-1">{conectado ? "Meu WhatsApp" : "Conectar meu WhatsApp"}</span>
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Editar ${vendedor.nome}`}
          onClick={aoEditar}
        >
          <Pencil className="h-4 w-4" />
        </Button>
      </div>
    </li>
  );
}

export function Vendedores() {
  const { data: estado } = useEstadoEquipe();
  const publicado = estado?.publicado ?? false;
  const vendedores = useVendedores();
  const instancias = useInstanciasDeVendedores(publicado);
  const invalidar = useInvalidarEquipe();
  useRealtime("vendedores", publicado, () => void invalidar.vendedores());
  useRealtime("whatsapp_instancias", publicado, () => void invalidar.instancias());
  useToastDeLeitura(vendedores.data, "Vendedores");
  useToastDeLeitura(instancias.data, "WhatsApp dos vendedores");

  const [dialogo, setDialogo] = useState<EstadoDialogo>({ aberto: false, vendedor: null });
  const [conexao, setConexao] = useState<Vendedor | null>(null);

  const lista = vendedores.data?.ok ? vendedores.data.itens : [];
  const ausente = vendedores.data ? !vendedores.data.ok && vendedores.data.ausente : false;
  const proximaOrdem = lista.reduce((maior, v) => Math.max(maior, v.ordem), 0) + 1;

  // A instância mais recente de cada vendedor (a lista vem ordenada por criado_em desc).
  const instanciaPorVendedor = useMemo(() => {
    const mapa = new Map<string, InstanciaVendedor>();
    const itens = instancias.data?.ok ? instancias.data.itens : [];
    for (const inst of itens) {
      if (inst.vendedor_id && !mapa.has(inst.vendedor_id)) mapa.set(inst.vendedor_id, inst);
    }
    return mapa;
  }, [instancias.data]);

  const abrirNovo = () => setDialogo({ aberto: true, vendedor: null });

  return (
    <section aria-labelledby="equipe-vendedores" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-humano" aria-hidden />
          <div>
            <h2 id="equipe-vendedores" className="titulo-secao">
              Vendedores
            </h2>
            <p className="text-sm text-muted-foreground">
              Quem pode receber uma conversa quando a Lia precisa de uma pessoa.
            </p>
          </div>
        </div>
        <Button size="sm" disabled={!publicado} onClick={abrirNovo}>
          <Plus className="h-4 w-4" aria-hidden />
          <span className="ml-1">Adicionar vendedor</span>
        </Button>
      </div>

      {vendedores.isLoading ? (
        <Skeleton className="h-24 w-full" />
      ) : ausente ? (
        <EmptyState titulo="Vendedores chegam na etapa 7" descricao={AVISO_ETAPA_7} compacto />
      ) : lista.length === 0 ? (
        <EmptyState
          compacto
          titulo="Nenhum vendedor ainda"
          descricao="Cadastre quem atende quando a Lia transfere. Cada vendedor pode conectar o próprio WhatsApp."
          acao={
            <Button size="sm" onClick={abrirNovo}>
              <Plus className="h-4 w-4" aria-hidden />
              <span className="ml-1">Adicionar vendedor</span>
            </Button>
          }
        />
      ) : (
        <Superficie semPadding>
          <ul className="divide-y divide-border">
            {lista.map((v) => (
              <LinhaVendedor
                key={v.id}
                vendedor={v}
                instancia={instanciaPorVendedor.get(v.id) ?? null}
                aoEditar={() => setDialogo({ aberto: true, vendedor: v })}
                aoConectar={() => setConexao(v)}
              />
            ))}
          </ul>
        </Superficie>
      )}

      <p className="text-xs text-muted-foreground">
        Quando o vendedor conecta o próprio número, o cliente transferido passa a falar direto com
        ele, pelo número dele. O app continua registrando a conversa aqui, com briefing e histórico.
      </p>

      <DialogoVendedor
        aberto={dialogo.aberto}
        aoMudarAberto={(aberto) => setDialogo((d) => ({ ...d, aberto }))}
        vendedor={dialogo.vendedor}
        proximaOrdem={proximaOrdem}
        aoSalvar={() => void invalidar.vendedores()}
      />

      {conexao && (
        <ConexaoVendedor
          key={conexao.id}
          vendedor={conexao}
          instancia={instanciaPorVendedor.get(conexao.id) ?? null}
          aberto
          aoMudarAberto={(aberto) => {
            if (!aberto) setConexao(null);
          }}
          aoAtualizar={() => void invalidar.instancias()}
        />
      )}
    </section>
  );
}

export default Vendedores;
