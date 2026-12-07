// SDR Kit · WhatsApp próprio do vendedor: a mesma Evolution API da loja, numa instância separada
// (`whatsapp_instancias.vendedor_id`). Reaproveita a lógica de `components/whatsapp/ConexaoWhatsApp.tsx`:
// a função `evolution-conectar` recebe { acao, vendedor_id } (testar, criar, qr, pareamento, status,
// reconectar, desconectar) e devolve { ok, erro?, instancia?, codigo_pareamento?, conectada? }.
// Enquanto o QR espera leitura: QR renovado a cada 20 s e status a cada 5 s, só com o diálogo aberto.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  KeyRound,
  Loader2,
  QrCode,
  RefreshCw,
  Smartphone,
  Unplug,
  Wifi,
  WifiOff,
} from "lucide-react";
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
import { Pill, type TomPill } from "@/components/ui-kit";
import { db, formatarHora, formatarTelefone, lerErroFuncao } from "@/lib/plataforma";
import type { InstanciaVendedor, Vendedor } from "@/types/equipe";
import type { AcaoConectar, InstanciaStatus, RespostaConectar } from "@/types/sdr";
import { ROTULO_STATUS_INSTANCIA } from "@/types/sdr";

const INTERVALO_QR_MS = 20_000;
const INTERVALO_STATUS_MS = 5_000;
const DIGITOS_MINIMOS = 10;
const LADO_QR = 272;

/** Só os quatro estados conhecidos; qualquer outra coisa vinda do banco vira "desconectado". */
export function statusInstancia(valor: unknown): InstanciaStatus {
  return valor === "aguardando_leitura" || valor === "conectando" || valor === "conectado"
    ? valor
    : "desconectado";
}

export const TOM_STATUS_INSTANCIA: Record<InstanciaStatus, TomPill> = {
  desconectado: "neutro",
  aguardando_leitura: "morno",
  conectando: "frio",
  conectado: "primario",
};

/** Texto curto para a lista: "não conectado", "aguardando leitura", "conectado · +55 (48) …". */
export function rotuloWhatsAppVendedor(instancia: InstanciaVendedor | null): string {
  const status = statusInstancia(instancia?.status);
  if (status === "conectado") {
    const numero = instancia?.numero ? ` · ${formatarTelefone(instancia.numero)}` : "";
    return `conectado${numero}`;
  }
  if (status === "aguardando_leitura") return "aguardando leitura";
  if (status === "conectando") return "conectando";
  return "não conectado";
}

const ICONE_STATUS: Record<InstanciaStatus, typeof Wifi> = {
  desconectado: WifiOff,
  aguardando_leitura: QrCode,
  conectando: Loader2,
  conectado: Wifi,
};

function comDono(instancia: unknown, vendedorId: string): InstanciaVendedor | null {
  if (!instancia || typeof instancia !== "object") return null;
  const bruto = instancia as Partial<InstanciaVendedor>;
  return { ...(bruto as InstanciaVendedor), vendedor_id: bruto.vendedor_id ?? vendedorId };
}

interface Props {
  vendedor: Vendedor;
  /** Instância do vendedor vinda da lista (realtime); null quando ainda não existe. */
  instancia: InstanciaVendedor | null;
  aberto: boolean;
  aoMudarAberto: (aberto: boolean) => void;
  /** Depois de cada ação, para a lista recarregar sem esperar o realtime. */
  aoAtualizar?: (() => void) | undefined;
}

export function ConexaoVendedor({
  vendedor,
  instancia: instanciaDaLista,
  aberto,
  aoMudarAberto,
  aoAtualizar,
}: Props) {
  const [instancia, setInstancia] = useState<InstanciaVendedor | null>(instanciaDaLista);
  const [qr, setQr] = useState<string | null>(null);
  const [codigo, setCodigo] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<AcaoConectar | null>(null);
  const [modoCodigo, setModoCodigo] = useState(false);
  const [numeroPareamento, setNumeroPareamento] = useState(vendedor.telefone);
  const [confirmarDesconectar, setConfirmarDesconectar] = useState(false);
  const montado = useRef(true);

  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  // --- uma fonte só para tela, realtime (via prop) e resposta da função --------------
  const aplicar = useCallback((inst: InstanciaVendedor | null) => {
    setInstancia(inst);
    const status = statusInstancia(inst?.status);
    if (!inst || status === "conectado" || status === "desconectado") {
      setQr(null);
      setCodigo(null);
      return;
    }
    if (inst.qr_base64) setQr(inst.qr_base64);
    if (inst.codigo_pareamento) setCodigo(inst.codigo_pareamento);
  }, []);

  useEffect(() => {
    aplicar(instanciaDaLista);
  }, [instanciaDaLista, aplicar]);

  // --- chamada à função -------------------------------------------------------------------
  const chamar = useCallback(
    async (
      acao: AcaoConectar,
      extra: Record<string, unknown> = {},
    ): Promise<RespostaConectar | null> => {
      const { data, error } = await db.functions.invoke("evolution-conectar", {
        body: { acao, vendedor_id: vendedor.id, ...extra },
      });
      if (!montado.current) return null;
      const resposta = (data ?? null) as RespostaConectar | null;
      if (resposta && resposta.instancia !== undefined) {
        aplicar(comDono(resposta.instancia, vendedor.id));
      }
      if (error || !resposta || resposta.ok === false) {
        toast.error(await lerErroFuncao(error, resposta));
        return null;
      }
      if (resposta.codigo_pareamento) setCodigo(resposta.codigo_pareamento);
      return resposta;
    },
    [vendedor.id, aplicar],
  );

  const executar = async (acao: AcaoConectar, extra?: Record<string, unknown>) => {
    setOcupado(acao);
    const r = await chamar(acao, extra);
    if (montado.current) setOcupado(null);
    aoAtualizar?.();
    return r;
  };

  // --- polling enquanto aguarda leitura (só com o diálogo aberto) --------------------------
  const aguardando = aberto && statusInstancia(instancia?.status) === "aguardando_leitura";
  useEffect(() => {
    if (!aguardando) return undefined;
    const tQr = window.setInterval(() => void chamar("qr"), INTERVALO_QR_MS);
    const tStatus = window.setInterval(() => void chamar("status"), INTERVALO_STATUS_MS);
    return () => {
      window.clearInterval(tQr);
      window.clearInterval(tStatus);
    };
  }, [aguardando, chamar]);

  // --- ações --------------------------------------------------------------------------------
  const gerarQr = async () => {
    setCodigo(null);
    setModoCodigo(false);
    const r = await executar("criar");
    if (r?.conectada) toast.success("O número já estava conectado. Pronto.");
    else if (r) toast.success("QR pronto. Peça ao vendedor para ler com o celular dele.");
  };

  const parear = async () => {
    const digitos = numeroPareamento.replace(/\D/g, "");
    if (digitos.length < DIGITOS_MINIMOS) {
      toast.error("Digite o número do vendedor com DDD, ex.: 48 99999 0000.");
      return;
    }
    const numero = digitos.length >= DIGITOS_MINIMOS + 2 ? digitos : `55${digitos}`;
    const r = await executar("pareamento", { numero });
    if (r) toast.success("Código gerado. O vendedor digita no celular dele.");
  };

  const desconectar = async () => {
    setConfirmarDesconectar(false);
    const r = await executar("desconectar");
    if (r) {
      setQr(null);
      setCodigo(null);
      toast.success(`WhatsApp de ${vendedor.nome} desconectado.`);
    }
  };

  // --- render --------------------------------------------------------------------------------
  const status = statusInstancia(instancia?.status);
  const Icone = ICONE_STATUS[status];
  const conectado = status === "conectado";

  return (
    <Dialog open={aberto} onOpenChange={aoMudarAberto}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>WhatsApp de {vendedor.nome}</DialogTitle>
          <DialogDescription>
            Com o número dele conectado, o cliente transferido passa a falar direto com{" "}
            {vendedor.nome}, pelo número dele. O app continua registrando a conversa aqui, com
            briefing e histórico.
          </DialogDescription>
        </DialogHeader>

        {/* Estado */}
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-input/60 p-3">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-accent text-muted-foreground">
            <Icone
              className={`h-4 w-4 ${status === "conectando" ? "animate-spin" : ""}`}
              aria-hidden
            />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-medium">{ROTULO_STATUS_INSTANCIA[status]}</p>
              <Pill tom={TOM_STATUS_INSTANCIA[status]} tamanho="sm" ponto>
                {rotuloWhatsAppVendedor(instancia)}
              </Pill>
            </div>
            <p className="text-xs text-muted-foreground">
              {conectado && instancia?.conectado_em
                ? `Conectado às ${formatarHora(instancia.conectado_em)}.`
                : status === "aguardando_leitura"
                  ? "Leia o QR abaixo com o celular do vendedor."
                  : status === "conectando"
                    ? "Aguarde alguns segundos."
                    : "Nenhum número conectado para este vendedor."}
            </p>
          </div>
          {instancia && status !== "desconectado" && (
            <Button
              variant="outline"
              size="sm"
              disabled={!!ocupado}
              onClick={() => void executar("reconectar")}
            >
              {ocupado === "reconectar" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              <span className="ml-1">Reconectar</span>
            </Button>
          )}
        </div>

        {/* QR grande */}
        {!conectado && qr && (
          <div className="flex flex-col items-center gap-3 text-center">
            <img
              src={qr.startsWith("data:") ? qr : `data:image/png;base64,${qr}`}
              alt={`QR para conectar o WhatsApp de ${vendedor.nome}`}
              width={LADO_QR}
              height={LADO_QR}
              className="rounded-md border border-border bg-white p-2"
              style={{ width: LADO_QR, height: LADO_QR }}
            />
            <p className="max-w-sm text-sm text-muted-foreground">
              No celular do vendedor: WhatsApp › <strong>Dispositivos conectados</strong> ›{" "}
              <strong>Conectar dispositivo</strong>. O QR se renova sozinho a cada 20 segundos.
            </p>
            <Button
              variant="outline"
              size="sm"
              disabled={!!ocupado}
              onClick={() => void executar("qr")}
            >
              {ocupado === "qr" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              <span className="ml-1">Gerar novo QR</span>
            </Button>
          </div>
        )}

        {/* Código de pareamento */}
        {!conectado && codigo && (
          <div className="flex flex-col items-center gap-2 text-center">
            <Smartphone className="h-5 w-5 text-muted-foreground" aria-hidden />
            <p className="num font-display text-3xl font-semibold tracking-[0.3em]">{codigo}</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              No celular: Dispositivos conectados › Conectar dispositivo ›{" "}
              <strong>Conectar com número de telefone</strong>. Digite este código.
            </p>
          </div>
        )}

        {/* Pedir número para o código */}
        {!conectado && modoCodigo && !codigo && (
          <div className="space-y-2">
            <label className="text-sm font-medium" htmlFor={`pareamento-${vendedor.id}`}>
              Número do WhatsApp do vendedor
            </label>
            <div className="flex gap-2">
              <Input
                id={`pareamento-${vendedor.id}`}
                inputMode="tel"
                placeholder="48 99999 0000"
                value={numeroPareamento}
                onChange={(e) => setNumeroPareamento(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void parear();
                }}
              />
              <Button disabled={!!ocupado} onClick={() => void parear()}>
                {ocupado === "pareamento" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <KeyRound className="h-4 w-4" />
                )}
                <span className="ml-1">Gerar código</span>
              </Button>
            </div>
          </div>
        )}

        {/* Sem QR nem código ainda */}
        {!conectado && !qr && !codigo && !modoCodigo && (
          <div className="flex flex-wrap gap-2">
            <Button disabled={!!ocupado} onClick={() => void gerarQr()}>
              {ocupado === "criar" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <QrCode className="h-4 w-4" />
              )}
              <span className="ml-1">Gerar QR</span>
            </Button>
            <Button variant="outline" disabled={!!ocupado} onClick={() => setModoCodigo(true)}>
              <KeyRound className="h-4 w-4" />
              <span className="ml-1">Conectar por código</span>
            </Button>
          </div>
        )}

        <DialogFooter className="items-center gap-2 sm:justify-between">
          {instancia && status !== "desconectado" ? (
            confirmarDesconectar ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground">Desconectar este número?</span>
                <Button variant="destructive" size="sm" onClick={() => void desconectar()}>
                  Sim, desconectar
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirmarDesconectar(false)}>
                  Manter
                </Button>
              </div>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive hover:text-destructive"
                disabled={!!ocupado}
                onClick={() => setConfirmarDesconectar(true)}
              >
                <Unplug className="h-4 w-4" />
                <span className="ml-1">Desconectar</span>
              </Button>
            )
          ) : (
            <span />
          )}
          <Button variant="outline" onClick={() => aoMudarAberto(false)}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default ConexaoVendedor;
