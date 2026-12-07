// SDR Kit · conexão do WhatsApp pela Evolution API (QR ou código de pareamento).
// Estado vem de `whatsapp_instancias` (realtime + a linha que a função devolve em `instancia`).
// Ações passam pela função `evolution-conectar` com { acao }; ela responde sempre 200 com
// { ok, erro?, instancia?, servidor_ok?, instancias_no_servidor?, conectada?, codigo_pareamento? }.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  KeyRound,
  Loader2,
  PlugZap,
  QrCode,
  RefreshCw,
  ServerCog,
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
import { Pill } from "@/components/ui-kit/Pill";
import { Superficie } from "@/components/ui-kit/Superficie";
import { PainelIntegracoes } from "@/components/integracoes/PainelIntegracoes";
import { db, formatarHora, formatarTelefone, lerErroFuncao } from "@/lib/plataforma";
import { cn } from "@/lib/utils";
import type {
  AcaoConectar,
  Instancia,
  InstanciaStatus,
  IntegracaoStatus,
  RespostaConectar,
} from "@/types/sdr";
import { ROTULO_STATUS_INSTANCIA } from "@/types/sdr";

const INTERVALO_QR_MS = 20_000;
const INTERVALO_STATUS_MS = 5_000;
const TELEFONE_MINIMO = 12;

const COR_STATUS: Record<InstanciaStatus, string> = {
  desconectado: "bg-accent text-muted-foreground ring-border",
  aguardando_leitura: "bg-morno/15 text-morno ring-morno/25",
  conectando: "bg-frio/15 text-frio ring-frio/25",
  conectado: "bg-primary/15 text-primary ring-primary/25",
};

const TOM_STATUS: Record<InstanciaStatus, "neutro" | "morno" | "frio" | "primario"> = {
  desconectado: "neutro",
  aguardando_leitura: "morno",
  conectando: "frio",
  conectado: "primario",
};

const ICONE_STATUS: Record<InstanciaStatus, typeof Wifi> = {
  desconectado: WifiOff,
  aguardando_leitura: QrCode,
  conectando: Loader2,
  conectado: Wifi,
};

/** Só os quatro estados conhecidos; qualquer outra coisa vinda do banco vira "desconectado". */
function statusValido(valor: unknown): InstanciaStatus {
  return valor === "aguardando_leitura" || valor === "conectando" || valor === "conectado"
    ? valor
    : "desconectado";
}

export function ConexaoWhatsApp() {
  const [cofreOk, setCofreOk] = useState<boolean | null>(null);
  const [mostrarCofre, setMostrarCofre] = useState(false);
  const [instancia, setInstancia] = useState<Instancia | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState<AcaoConectar | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [codigo, setCodigo] = useState<string | null>(null);
  const [dialogoPareamento, setDialogoPareamento] = useState(false);
  const [numeroPareamento, setNumeroPareamento] = useState("");
  const [dialogoDesconectar, setDialogoDesconectar] = useState(false);
  const montado = useRef(true);

  // --- cofre: evolution.url e evolution.chave precisam existir ---------------
  const verificarCofre = useCallback(async () => {
    const { data, error } = await db.rpc("integracoes_status");
    if (!montado.current) return;
    if (error) {
      toast.error("Não foi possível ler o cofre de integrações.");
      setCofreOk(false);
      return;
    }
    const linhas = (Array.isArray(data) ? data : []) as IntegracaoStatus[];
    const temUrl = linhas.some(
      (l) => l.provedor === "evolution" && l.campo === "url" && l.configurada,
    );
    const temChave = linhas.some(
      (l) => l.provedor === "evolution" && l.campo === "chave" && l.configurada,
    );
    setCofreOk(temUrl && temChave);
  }, []);

  // --- instância: uma fonte só para tela, realtime e resposta da função ------------
  const aplicarInstancia = useCallback((inst: Instancia | null) => {
    setInstancia(inst);
    const status = statusValido(inst?.status);
    if (!inst || status === "conectado" || status === "desconectado") {
      setQr(null);
      setCodigo(null);
      return;
    }
    if (inst.qr_base64) setQr(inst.qr_base64);
    if (inst.codigo_pareamento) setCodigo(inst.codigo_pareamento);
  }, []);

  const carregarInstancia = useCallback(async () => {
    // A função trabalha com a instância mais recente: a tela lê a mesma.
    const { data, error } = await db
      .from("whatsapp_instancias")
      .select("*")
      .order("criado_em", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!montado.current) return;
    if (error) {
      toast.error("Não foi possível ler o estado do WhatsApp.");
    } else {
      aplicarInstancia((data ?? null) as Instancia | null);
    }
    setCarregando(false);
  }, [aplicarInstancia]);

  useEffect(() => {
    montado.current = true;
    void verificarCofre();
    void carregarInstancia();
    const canal = db
      .channel("sdr-whatsapp-instancias")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "whatsapp_instancias" },
        (payload) => {
          if (!montado.current) return;
          if (payload.eventType === "DELETE") {
            aplicarInstancia(null);
            return;
          }
          aplicarInstancia((payload.new ?? null) as Instancia | null);
        },
      )
      .subscribe();
    return () => {
      montado.current = false;
      void db.removeChannel(canal);
    };
  }, [verificarCofre, carregarInstancia, aplicarInstancia]);

  // --- chamada à função ----------------------------------------------------------
  const chamar = useCallback(
    async (
      acao: AcaoConectar,
      extra: Record<string, unknown> = {},
    ): Promise<RespostaConectar | null> => {
      const { data, error } = await db.functions.invoke("evolution-conectar", {
        body: { acao, ...extra },
      });
      if (!montado.current) return null;
      const resposta = (data ?? null) as RespostaConectar | null;
      // A função devolve a linha da instância mesmo quando a ação falha.
      if (resposta && resposta.instancia !== undefined)
        aplicarInstancia(resposta.instancia ?? null);
      if (error || !resposta || resposta.ok === false) {
        toast.error(await lerErroFuncao(error, resposta));
        return null;
      }
      if (resposta.codigo_pareamento) setCodigo(resposta.codigo_pareamento);
      return resposta;
    },
    [aplicarInstancia],
  );

  const executar = async (acao: AcaoConectar, extra?: Record<string, unknown>) => {
    setOcupado(acao);
    const r = await chamar(acao, extra);
    await carregarInstancia();
    if (montado.current) setOcupado(null);
    return r;
  };

  // --- polling enquanto aguarda leitura -------------------------------------------
  const aguardando = statusValido(instancia?.status) === "aguardando_leitura";
  useEffect(() => {
    if (!aguardando) return undefined;
    const tQr = window.setInterval(() => void chamar("qr"), INTERVALO_QR_MS);
    const tStatus = window.setInterval(() => void chamar("status"), INTERVALO_STATUS_MS);
    return () => {
      window.clearInterval(tQr);
      window.clearInterval(tStatus);
    };
  }, [aguardando, chamar]);

  // --- ações ------------------------------------------------------------------------
  const testar = async () => {
    const r = await executar("testar");
    if (r) {
      const n =
        typeof r.instancias_no_servidor === "number"
          ? ` ${r.instancias_no_servidor} conexão(ões) no servidor.`
          : "";
      toast.success(`Servidor e chave funcionando.${n}`);
    }
  };

  const conectar = async () => {
    setCodigo(null);
    const r = await executar("criar");
    if (r?.conectada) toast.success("Número já estava conectado no servidor. Pronto.");
    else if (r) toast.success("Pronto. Leia o QR com o celular.");
  };

  const parear = async () => {
    const numero = numeroPareamento.replace(/\D/g, "");
    if (numero.length < TELEFONE_MINIMO - 2) {
      toast.error("Digite o número com DDD, ex.: 48 99999 0000.");
      return;
    }
    const r = await executar("pareamento", {
      numero: numero.startsWith("55") && numero.length >= TELEFONE_MINIMO ? numero : `55${numero}`,
    });
    if (r) toast.success("Código gerado. Digite no celular.");
  };

  const desconectar = async () => {
    setDialogoDesconectar(false);
    const r = await executar("desconectar");
    if (r) {
      setQr(null);
      setCodigo(null);
      toast.success("WhatsApp desconectado.");
    }
  };

  // --- render ------------------------------------------------------------------------
  if (cofreOk === null || carregando) {
    return (
      <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Verificando a conexão…
      </div>
    );
  }

  if (!cofreOk) {
    return (
      <div className="space-y-5">
        <Superficie className="border-morno/30 bg-morno/8 text-sm">
          <p className="font-medium">Antes de conectar o número, informe o servidor do WhatsApp.</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground marker:text-morno">
            <li>
              Tenha um servidor Evolution API no ar. Você precisa do endereço dele e da chave
              global.
            </li>
            <li>Cole os dois abaixo. Ficam guardados no cofre e ninguém vê depois de salvos.</li>
            <li>
              Volte aqui, toque em <strong className="text-foreground">Testar servidor</strong> e
              depois em <strong className="text-foreground">Conectar número</strong>.
            </li>
          </ol>
        </Superficie>
        <PainelIntegracoes provedores={["evolution"]} aoSalvar={() => void verificarCofre()} />
      </div>
    );
  }

  const status = statusValido(instancia?.status);
  const Icone = ICONE_STATUS[status];
  const conectado = status === "conectado";

  return (
    <div className="space-y-5">
      {/* Estado */}
      <Superficie
        variante={conectado ? "destaque" : "padrao"}
        className="flex flex-wrap items-center justify-between gap-4"
      >
        <div className="flex items-center gap-3">
          <span
            className={cn(
              "inline-flex h-11 w-11 items-center justify-center rounded-full ring-1 ring-inset",
              COR_STATUS[status],
            )}
          >
            <Icone
              className={`h-5 w-5 ${status === "conectando" ? "animate-spin" : ""}`}
              aria-hidden
            />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <p className="titulo-bloco">{ROTULO_STATUS_INSTANCIA[status]}</p>
              <Pill tom={TOM_STATUS[status]} tamanho="sm" ponto>
                WhatsApp
              </Pill>
            </div>
            <p className="text-sm text-muted-foreground">
              {conectado && instancia?.numero ? (
                <>
                  <span className="num font-mono">{formatarTelefone(instancia.numero)}</span>
                  {instancia.nome_perfil ? ` · ${instancia.nome_perfil}` : ""}
                </>
              ) : status === "desconectado" ? (
                "Nenhum número conectado ainda."
              ) : status === "aguardando_leitura" ? (
                "Leia o QR abaixo com o celular."
              ) : (
                "Aguarde alguns segundos."
              )}
            </p>
            {conectado && instancia?.historico_importado && (
              <p className="text-xs text-muted-foreground">
                <span className="num font-mono">{instancia.historico_conversas ?? 0}</span>{" "}
                conversa(s) importada(s) do histórico.
              </p>
            )}
            {conectado && instancia?.conectado_em && (
              <p className="text-xs text-muted-foreground">
                Conectado às{" "}
                <span className="num font-mono">{formatarHora(instancia.conectado_em)}</span>.
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={!!ocupado} onClick={() => void testar()}>
            {ocupado === "testar" ? <Loader2 className="animate-spin" /> : <ServerCog />}
            Testar servidor
          </Button>
          {!conectado && (
            <>
              <Button size="sm" disabled={!!ocupado} onClick={() => void conectar()}>
                {ocupado === "criar" ? <Loader2 className="animate-spin" /> : <QrCode />}
                Conectar número
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!!ocupado}
                onClick={() => setDialogoPareamento(true)}
              >
                <KeyRound />
                Conectar por código
              </Button>
            </>
          )}
          {instancia && (
            <Button
              variant="outline"
              size="sm"
              disabled={!!ocupado}
              onClick={() => void executar("reconectar")}
            >
              {ocupado === "reconectar" ? <Loader2 className="animate-spin" /> : <RefreshCw />}
              Reconectar
            </Button>
          )}
          {instancia && status !== "desconectado" && (
            <Button
              variant="ghost"
              size="sm"
              className="text-erro hover:text-erro"
              disabled={!!ocupado}
              onClick={() => setDialogoDesconectar(true)}
            >
              <Unplug />
              Desconectar
            </Button>
          )}
        </div>
      </Superficie>

      {/* QR */}
      {!conectado && qr && (
        <Superficie className="flex flex-col items-center gap-4 text-center">
          <img
            src={qr.startsWith("data:") ? qr : `data:image/png;base64,${qr}`}
            alt="QR para conectar o WhatsApp"
            width={288}
            height={288}
            className="h-72 w-72 rounded-md bg-foreground p-2 shadow-suave"
          />
          <div className="max-w-md space-y-1">
            <p className="font-medium">
              Abra o WhatsApp no celular, toque em{" "}
              <strong className="text-primary">Dispositivos conectados</strong> e em{" "}
              <strong className="text-primary">Conectar dispositivo</strong>.
            </p>
            <p className="text-sm text-muted-foreground">
              O QR se renova sozinho a cada 20 segundos. Assim que o celular ler, esta tela muda
              para Conectado.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={!!ocupado}
            onClick={() => void executar("qr")}
          >
            {ocupado === "qr" ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            Gerar novo QR
          </Button>
        </Superficie>
      )}

      {/* Código de pareamento */}
      {!conectado && codigo && (
        <Superficie className="flex flex-col items-center gap-3 text-center">
          <Smartphone className="h-6 w-6 text-muted-foreground" aria-hidden />
          <p className="num font-display text-4xl font-bold tracking-[0.3em] text-primary">
            {codigo}
          </p>
          <p className="max-w-md text-sm text-muted-foreground">
            No celular: WhatsApp › Dispositivos conectados › Conectar dispositivo ›{" "}
            <strong className="text-foreground">Conectar com número de telefone</strong>. Digite
            este código.
          </p>
        </Superficie>
      )}

      {/* Sem instância ainda, ou instância desconectada sem QR na tela */}
      {!conectado && !qr && !codigo && (
        <div className="flex items-start gap-3 rounded-lg border border-dashed border-border-forte bg-input/60 p-4 text-sm text-muted-foreground">
          <PlugZap className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
          <p>
            Toque em <strong className="text-foreground">Conectar número</strong> para gerar o QR.
            Se preferir digitar um código no celular, use{" "}
            <strong className="text-foreground">Conectar por código</strong>.
          </p>
        </div>
      )}

      {/* Trocar servidor */}
      <div className="border-t border-border pt-4">
        <button
          type="button"
          className="cursor-pointer text-sm text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
          onClick={() => setMostrarCofre((v) => !v)}
        >
          {mostrarCofre ? "Ocultar dados do servidor" : "Trocar endereço ou chave do servidor"}
        </button>
        {mostrarCofre && (
          <div className="mt-4">
            <PainelIntegracoes
              provedores={["evolution"]}
              compacto
              aoSalvar={() => void verificarCofre()}
            />
          </div>
        )}
      </div>

      {/* Diálogo: pareamento */}
      <Dialog open={dialogoPareamento} onOpenChange={setDialogoPareamento}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Conectar por código</DialogTitle>
            <DialogDescription>
              Informe o número do WhatsApp que vai atender a loja, com DDD. Vamos gerar um código
              para digitar no celular.
            </DialogDescription>
          </DialogHeader>
          <Input
            inputMode="tel"
            placeholder="48 99999 0000"
            value={numeroPareamento}
            onChange={(e) => setNumeroPareamento(e.target.value)}
            className="font-mono"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                setDialogoPareamento(false);
                void parear();
              }
            }}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogoPareamento(false)}>
              Cancelar
            </Button>
            <Button
              disabled={!!ocupado}
              onClick={() => {
                setDialogoPareamento(false);
                void parear();
              }}
            >
              Gerar código
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Diálogo: desconectar */}
      <Dialog open={dialogoDesconectar} onOpenChange={setDialogoDesconectar}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Desconectar o WhatsApp?</DialogTitle>
            <DialogDescription>
              A atendente para de receber e responder mensagens até você conectar de novo. As
              conversas ficam guardadas.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogoDesconectar(false)}>
              Manter conectado
            </Button>
            <Button variant="destructive" onClick={() => void desconectar()}>
              Desconectar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default ConexaoWhatsApp;
