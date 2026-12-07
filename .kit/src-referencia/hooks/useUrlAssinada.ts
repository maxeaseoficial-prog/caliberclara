// SDR Kit · URL assinada do bucket privado `midias` (1 h), com cache em memória
// para não assinar de novo a cada renderização.
import { useEffect, useState } from "react";
import { db } from "@/lib/plataforma";

const VALIDADE_S = 3600;
const MARGEM_MS = 60_000;
const cache = new Map<string, { url: string; expira: number }>();

function daCache(caminho: string): string | null {
  const c = cache.get(caminho);
  return c && c.expira > Date.now() ? c.url : null;
}

function normalizar(caminho: string): string {
  return caminho.replace(/^midias\//, "");
}

export function useUrlAssinada(caminho: string | null | undefined): {
  url: string | null;
  erro: boolean;
  carregando: boolean;
} {
  const [url, setUrl] = useState<string | null>(() =>
    caminho ? daCache(normalizar(caminho)) : null,
  );
  const [erro, setErro] = useState(false);
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    if (!caminho) {
      setUrl(null);
      return undefined;
    }
    if (/^https?:\/\//.test(caminho)) {
      setUrl(caminho);
      return undefined;
    }
    const chave = normalizar(caminho);
    const pronta = daCache(chave);
    if (pronta) {
      setUrl(pronta);
      return undefined;
    }
    let ativo = true;
    setCarregando(true);
    setErro(false);
    db.storage
      .from("midias")
      .createSignedUrl(chave, VALIDADE_S)
      .then(({ data, error }) => {
        if (!ativo) return;
        if (error || !data?.signedUrl) {
          setErro(true);
          setUrl(null);
        } else {
          cache.set(chave, {
            url: data.signedUrl,
            expira: Date.now() + VALIDADE_S * 1000 - MARGEM_MS,
          });
          setUrl(data.signedUrl);
        }
        setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, [caminho]);

  return { url, erro, carregando };
}
