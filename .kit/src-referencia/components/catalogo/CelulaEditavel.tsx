// SDR Kit · célula de tabela que vira campo ao clicar; salva ao sair ou apertar Enter
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { numeroDeTexto } from "@/lib/normalizar";
import { cn } from "@/lib/utils";

interface Props {
  valor: number | string | null;
  tipo: "texto" | "numero" | "inteiro";
  aoSalvar: (novo: number | string | null) => Promise<void> | void;
  /** Como mostrar quando não está editando (ex.: moeda). */
  formatar?: (valor: number | string | null) => string;
  /** Texto quando o valor está vazio. */
  vazio?: string;
  alinhar?: "esquerda" | "direita";
  className?: string;
  rotulo?: string;
}

export function CelulaEditavel({
  valor,
  tipo,
  aoSalvar,
  formatar,
  vazio = "—",
  alinhar = "esquerda",
  className,
  rotulo,
}: Props) {
  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState("");
  const [salvando, setSalvando] = useState(false);
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editando) campo.current?.select();
  }, [editando]);

  function abrir() {
    setRascunho(valor == null ? "" : String(valor));
    setEditando(true);
  }

  async function confirmar() {
    setEditando(false);
    const texto = rascunho.trim();
    let novo: number | string | null;
    if (tipo === "texto") {
      novo = texto === "" ? null : texto;
    } else {
      const n = numeroDeTexto(texto);
      if (texto !== "" && n == null) return; // não é número: descarta a edição
      novo = n == null ? null : tipo === "inteiro" ? Math.round(n) : n;
    }
    if (novo === valor || (novo == null && valor == null)) return;
    setSalvando(true);
    try {
      await aoSalvar(novo);
    } finally {
      setSalvando(false);
    }
  }

  function teclas(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      void confirmar();
    } else if (e.key === "Escape") {
      setEditando(false);
    }
  }

  const alinhamento = alinhar === "direita" ? "text-right" : "text-left";

  if (editando) {
    return (
      <input
        ref={campo}
        value={rascunho}
        onChange={(e) => setRascunho(e.target.value)}
        onBlur={() => void confirmar()}
        onKeyDown={teclas}
        inputMode={tipo === "texto" ? "text" : "decimal"}
        aria-label={rotulo}
        className={cn(
          "h-8 w-full min-w-[4rem] rounded-sm border border-primary/60 bg-input px-2 text-sm text-foreground outline-none ring-2 ring-ring/25",
          alinhamento,
          className,
        )}
      />
    );
  }

  const exibicao =
    valor == null || valor === "" ? vazio : formatar ? formatar(valor) : String(valor);
  return (
    <button
      type="button"
      onClick={abrir}
      title="Clique para editar"
      aria-label={rotulo ? `${rotulo}: ${exibicao}` : undefined}
      className={cn(
        "h-8 w-full cursor-text rounded-sm px-2 text-sm transition-colors duration-150 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
        alinhamento,
        salvando && "opacity-50",
        (valor == null || valor === "") && "text-muted-foreground",
        className,
      )}
    >
      {exibicao}
    </button>
  );
}
