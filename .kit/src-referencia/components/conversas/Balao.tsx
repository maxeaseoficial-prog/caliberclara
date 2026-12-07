// SDR Kit · um balão da conversa. Cliente em superfície neutra, Lia em primary/12, atendente em
// humano/15, régua em regua/15, sistema em texto discreto centralizado. Mídia: áudio com player
// enxuto + transcrição, imagem/figurinha renderizada, documento como link, vídeo com player.
// Tudo por URL assinada do bucket `midias`.
import { useEffect, useRef, useState } from "react";
import { FileText, Loader2, MapPin, Pause, Play, UserRound } from "lucide-react";
import { useUrlAssinada } from "@/hooks/useUrlAssinada";
import { formatarHora, textoSemMarcador } from "@/lib/plataforma";
import { cn } from "@/lib/utils";
import type { AutorMensagem, Mensagem } from "@/types/sdr";
import { ROTULO_AUTOR } from "@/types/sdr";

interface BalaoProps {
  mensagem: Mensagem;
}

const ESTILO_AUTOR: Record<Exclude<AutorMensagem, "sistema">, string> = {
  cliente: "border-border bg-card text-foreground rounded-bl-md",
  agente: "border-primary/25 bg-primary/12 text-foreground rounded-br-md",
  humano: "border-humano/25 bg-humano/15 text-foreground rounded-br-md",
  regua: "border-regua/25 bg-regua/15 text-foreground rounded-br-md",
};

const TOM_AUTOR: Record<AutorMensagem, string> = {
  cliente: "text-muted-foreground",
  agente: "text-primary",
  humano: "text-humano",
  regua: "text-regua",
  sistema: "text-muted-foreground",
};

function nomeDoDocumento(conteudo: string | null | undefined): string {
  const m = /^\[documento:\s*(.+?)\]/.exec(conteudo ?? "");
  return m?.[1]?.trim() || "documento";
}

function mmss(segundos: number): string {
  if (!Number.isFinite(segundos) || segundos < 0) return "0:00";
  const s = Math.floor(segundos);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Player de áudio enxuto: play/pausa, barra de progresso e tempo em mono. */
function PlayerAudio({ src }: { src: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [tocando, setTocando] = useState(false);
  const [atual, setAtual] = useState(0);
  const [duracao, setDuracao] = useState(0);

  useEffect(() => {
    const el = audio.current;
    if (!el) return undefined;
    const aoTempo = () => setAtual(el.currentTime);
    const aoMeta = () => setDuracao(el.duration);
    const aoFim = () => setTocando(false);
    el.addEventListener("timeupdate", aoTempo);
    el.addEventListener("loadedmetadata", aoMeta);
    el.addEventListener("durationchange", aoMeta);
    el.addEventListener("ended", aoFim);
    el.addEventListener("pause", aoFim);
    el.addEventListener("play", () => setTocando(true));
    return () => {
      el.removeEventListener("timeupdate", aoTempo);
      el.removeEventListener("loadedmetadata", aoMeta);
      el.removeEventListener("durationchange", aoMeta);
      el.removeEventListener("ended", aoFim);
      el.removeEventListener("pause", aoFim);
    };
  }, [src]);

  const alternar = () => {
    const el = audio.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => setTocando(false));
    else el.pause();
  };

  const buscar = (e: React.ChangeEvent<HTMLInputElement>) => {
    const el = audio.current;
    if (!el || !Number.isFinite(duracao)) return;
    el.currentTime = (Number(e.target.value) / 100) * duracao;
  };

  const pct = duracao > 0 ? Math.min(100, (atual / duracao) * 100) : 0;

  return (
    <div className="flex w-64 max-w-full items-center gap-2">
      <audio ref={audio} preload="metadata" src={src} className="hidden" />
      <button
        type="button"
        onClick={alternar}
        aria-label={tocando ? "Pausar áudio" : "Tocar áudio"}
        className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground shadow-brilho transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
      >
        {tocando ? <Pause className="h-3.5 w-3.5" /> : <Play className="ml-0.5 h-3.5 w-3.5" />}
      </button>
      <input
        type="range"
        min={0}
        max={100}
        step={0.5}
        value={pct}
        onChange={buscar}
        aria-label="Posição do áudio"
        className="h-1 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-border-forte accent-primary [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-primary"
      />
      <span className="num w-[5.5ch] shrink-0 text-right font-mono text-[11px] text-muted-foreground">
        {mmss(tocando || atual > 0 ? atual : duracao)}
      </span>
    </div>
  );
}

function Midia({ mensagem }: { mensagem: Mensagem }) {
  const { url, erro, carregando } = useUrlAssinada(mensagem.midia_url);
  const texto = textoSemMarcador(mensagem.conteudo);
  const tomSecundario = "text-muted-foreground";
  // sem caminho ainda = o canal está baixando/transcrevendo; com caminho mas sem URL = falhou
  const indisponivel = (o: string) =>
    mensagem.midia_url && erro
      ? `${o} indisponível`
      : `${o} ainda sendo processad${o.endsWith("a") ? "a" : "o"}…`;

  if (carregando) {
    return (
      <span className={`inline-flex items-center gap-2 text-xs ${tomSecundario}`}>
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando…
      </span>
    );
  }

  switch (mensagem.tipo) {
    case "audio":
      return (
        <div className="space-y-2">
          {url ? (
            <PlayerAudio src={url} />
          ) : (
            <span className={`text-xs ${tomSecundario}`}>{indisponivel("Áudio")}</span>
          )}
          {texto ? (
            <p className={`text-sm italic ${tomSecundario}`}>{texto}</p>
          ) : (
            <p className={`text-xs ${tomSecundario}`}>Sem transcrição.</p>
          )}
        </div>
      );
    case "imagem":
    case "figurinha": {
      const figurinha = mensagem.tipo === "figurinha";
      return (
        <div className="space-y-1.5">
          {url ? (
            <img
              src={url}
              alt={figurinha ? "Figurinha" : texto || "Imagem enviada"}
              loading="lazy"
              className={
                figurinha
                  ? "h-32 w-32 object-contain"
                  : "max-h-72 max-w-full rounded-md object-cover"
              }
            />
          ) : (
            <span className={`text-xs ${tomSecundario}`}>
              {indisponivel(figurinha ? "Figurinha" : "Imagem")}
            </span>
          )}
          {texto && !figurinha && <p className="whitespace-pre-wrap text-sm">{texto}</p>}
        </div>
      );
    }
    case "video":
      return (
        <div className="space-y-1.5">
          {url ? (
            <video
              controls
              preload="metadata"
              src={url}
              className="max-h-72 max-w-full rounded-md"
            />
          ) : (
            <span className={`text-xs ${tomSecundario}`}>{indisponivel("Vídeo")}</span>
          )}
          {texto && <p className="whitespace-pre-wrap text-sm">{texto}</p>}
        </div>
      );
    case "documento": {
      const nome = nomeDoDocumento(mensagem.conteudo);
      return (
        <div className="space-y-1.5">
          {url ? (
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-md border border-border-forte bg-input px-3 py-2 text-sm underline-offset-4 hover:underline"
            >
              <FileText className="h-4 w-4 shrink-0" /> {nome}
            </a>
          ) : (
            <span className={`inline-flex items-center gap-2 text-sm ${tomSecundario}`}>
              <FileText className="h-4 w-4" /> {nome} (
              {mensagem.midia_url && erro ? "indisponível" : "ainda sendo processado"})
            </span>
          )}
          {texto && texto !== nome && <p className="whitespace-pre-wrap text-sm">{texto}</p>}
        </div>
      );
    }
    default:
      return <p className="whitespace-pre-wrap text-sm">{mensagem.conteudo}</p>;
  }
}

function Conteudo({ mensagem }: { mensagem: Mensagem }) {
  if (mensagem.tipo === "localizacao") {
    return (
      <p className="inline-flex items-center gap-2 text-sm">
        <MapPin className="h-4 w-4 shrink-0" />{" "}
        {textoSemMarcador(mensagem.conteudo) || "Localização"}
      </p>
    );
  }
  if (mensagem.tipo === "contato") {
    return (
      <p className="inline-flex items-center gap-2 text-sm">
        <UserRound className="h-4 w-4 shrink-0" />{" "}
        {textoSemMarcador(mensagem.conteudo) || "Contato"}
      </p>
    );
  }
  if (mensagem.tipo === "texto") {
    return (
      <p className="whitespace-pre-wrap break-words text-sm leading-[22px]">{mensagem.conteudo}</p>
    );
  }
  return <Midia mensagem={mensagem} />;
}

export function Balao({ mensagem }: BalaoProps) {
  const saida = mensagem.direcao === "saida";
  const autor = ROTULO_AUTOR[mensagem.autor] ?? mensagem.autor;

  if (mensagem.autor === "sistema") {
    return (
      <div className="flex justify-center">
        <p className="max-w-[80%] text-center text-xs text-muted-foreground">
          {mensagem.conteudo}
          <span className="num ml-2 font-mono text-[11px] text-muted-foreground/70">
            {formatarHora(mensagem.criado_em)}
          </span>
        </p>
      </div>
    );
  }

  const estilo = ESTILO_AUTOR[mensagem.autor] ?? ESTILO_AUTOR.cliente;

  return (
    <div className={`flex ${saida ? "justify-end" : "justify-start"}`}>
      <div className={`flex max-w-[78%] flex-col ${saida ? "items-end" : "items-start"}`}>
        <div className={cn("rounded-2xl border px-4 py-2.5 shadow-realce", estilo)}>
          <Conteudo mensagem={mensagem} />
        </div>
        <span className="mt-1 flex items-center gap-1.5 px-1 text-[11px]">
          <span className={cn("font-medium", TOM_AUTOR[mensagem.autor] ?? "text-muted-foreground")}>
            {autor}
          </span>
          <span className="num font-mono text-muted-foreground">
            {formatarHora(mensagem.criado_em)}
          </span>
        </span>
      </div>
    </div>
  );
}

/** Linha divisória com texto no meio (dia, histórico), em caps. */
export function Separador({
  texto,
  destaque = false,
}: {
  texto: string;
  destaque?: boolean | undefined;
}) {
  return (
    <div className="flex items-center gap-3 py-1" role="separator" aria-label={texto}>
      <span className="h-px flex-1 bg-border" />
      <span
        className={cn(
          "rounded-full px-3 py-0.5 text-[10px] font-medium uppercase tracking-[0.08em] ring-1 ring-inset",
          destaque
            ? "bg-regua/15 text-regua ring-regua/25"
            : "bg-input text-muted-foreground ring-border",
        )}
      >
        {texto}
      </span>
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

export default Balao;
