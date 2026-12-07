// SDR Kit · diálogo de importação por CSV: arquivo → prévia e mapeamento → gravação em lotes → relatório
import { useCallback, useEffect, useMemo, useState } from "react";
import Papa from "papaparse";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { banco, lerTudo } from "@/lib/banco";
import { cn } from "@/lib/utils";
import type {
  CampoImportacao,
  ErroImportacao,
  Mapeamento,
  RelatorioImportacao,
} from "@/types/catalogo";
import {
  dividirEmLotes,
  mapearAutomaticamente,
  montarRegistros,
  traduzirErroDoBanco,
  type LinhaCsv,
  type Registro,
} from "./importacao";

const TAMANHO_DO_LOTE = 200;
const LINHAS_NA_PREVIA = 5;
const ERROS_NA_TELA = 200;
const IGNORAR = "__ignorar__";

type Etapa = "arquivo" | "mapear" | "importando" | "relatorio";

interface Props {
  aberto: boolean;
  aoFechar: () => void;
  titulo: string;
  /** Tabela do banco (produtos ou condicoes_pagamento). */
  tabela: string;
  /** Coluna única usada no upsert (sku ou nome). */
  chaveConflito: string;
  campos: CampoImportacao[];
  /** Chamado ao terminar com sucesso, para recarregar a lista. */
  aoConcluir?: () => void;
}

const CLASSE_TH =
  "whitespace-nowrap px-2 py-1.5 text-left text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground";

async function chavesExistentes(tabela: string, coluna: string): Promise<Set<string>> {
  const linhas = await lerTudo<Record<string, unknown>>((de, ate) =>
    banco.from(tabela).select(coluna).range(de, ate),
  );
  return new Set(linhas.map((l) => String(l[coluna] ?? "")));
}

async function gravarLotes(
  tabela: string,
  chaveConflito: string,
  registros: Registro[],
  existentes: Set<string>,
  aoAvancar: (feitas: number) => void,
): Promise<Pick<RelatorioImportacao, "criados" | "atualizados" | "erros">> {
  let criados = 0;
  let atualizados = 0;
  const erros: ErroImportacao[] = [];
  let feitas = 0;

  const contar = (r: Registro) => {
    if (existentes.has(String(r.dados[chaveConflito] ?? ""))) atualizados += 1;
    else criados += 1;
  };

  for (const lote of dividirEmLotes(registros, TAMANHO_DO_LOTE)) {
    const { error } = await banco.from(tabela).upsert(
      lote.map((r) => r.dados),
      { onConflict: chaveConflito },
    );
    if (!error) {
      lote.forEach(contar);
    } else {
      // O lote inteiro falhou: grava uma a uma para apontar a linha certa.
      for (const r of lote) {
        const { error: erroLinha } = await banco
          .from(tabela)
          .upsert(r.dados, { onConflict: chaveConflito });
        if (erroLinha)
          erros.push({ linha: r.linha, campo: "", motivo: traduzirErroDoBanco(erroLinha.message) });
        else contar(r);
      }
    }
    feitas += lote.length;
    aoAvancar(feitas);
  }
  return { criados, atualizados, erros };
}

export function ImportarCsv({
  aberto,
  aoFechar,
  titulo,
  tabela,
  chaveConflito,
  campos,
  aoConcluir,
}: Props) {
  const [etapa, setEtapa] = useState<Etapa>("arquivo");
  const [nomeArquivo, setNomeArquivo] = useState("");
  const [cabecalhos, setCabecalhos] = useState<string[]>([]);
  const [linhas, setLinhas] = useState<LinhaCsv[]>([]);
  const [mapeamento, setMapeamento] = useState<Mapeamento>({});
  const [erroArquivo, setErroArquivo] = useState<string | null>(null);
  const [progresso, setProgresso] = useState({ feitas: 0, total: 0 });
  const [relatorio, setRelatorio] = useState<RelatorioImportacao | null>(null);
  const [arrastando, setArrastando] = useState(false);

  const reiniciar = useCallback(() => {
    setEtapa("arquivo");
    setNomeArquivo("");
    setCabecalhos([]);
    setLinhas([]);
    setMapeamento({});
    setErroArquivo(null);
    setProgresso({ feitas: 0, total: 0 });
    setRelatorio(null);
  }, []);

  useEffect(() => {
    if (!aberto) reiniciar();
  }, [aberto, reiniciar]);

  const lerArquivo = useCallback(
    (arquivo: File) => {
      setErroArquivo(null);
      Papa.parse<LinhaCsv>(arquivo, {
        header: true,
        skipEmptyLines: "greedy",
        delimiter: "", // detecta vírgula, ponto e vírgula, tabulação
        transformHeader: (h) => h.replace(/^﻿/, "").trim(),
        complete: (resultado) => {
          const colunas = (resultado.meta.fields ?? []).filter((c) => c !== "");
          if (colunas.length === 0 || resultado.data.length === 0) {
            setErroArquivo("O arquivo está vazio ou sem cabeçalho na primeira linha.");
            return;
          }
          setNomeArquivo(arquivo.name);
          setCabecalhos(colunas);
          setLinhas(resultado.data);
          setMapeamento(mapearAutomaticamente(colunas, campos));
          setEtapa("mapear");
        },
        error: () =>
          setErroArquivo("Não foi possível ler o arquivo. Salve como CSV (UTF-8) e tente de novo."),
      });
    },
    [campos],
  );

  const faltamObrigatorios = useMemo(
    () => campos.filter((c) => c.obrigatorio && !mapeamento[c.chave]).map((c) => c.rotulo),
    [campos, mapeamento],
  );

  const previa = useMemo(
    () => montarRegistros(linhas, campos, mapeamento, chaveConflito),
    [linhas, campos, mapeamento, chaveConflito],
  );

  async function importar() {
    if (faltamObrigatorios.length > 0) return;
    setEtapa("importando");
    setProgresso({ feitas: 0, total: previa.registros.length });
    try {
      const existentes = await chavesExistentes(tabela, chaveConflito);
      const resultado = await gravarLotes(
        tabela,
        chaveConflito,
        previa.registros,
        existentes,
        (feitas) => setProgresso({ feitas, total: previa.registros.length }),
      );
      setRelatorio({
        criados: resultado.criados,
        atualizados: resultado.atualizados,
        erros: [...previa.erros, ...resultado.erros].sort((a, b) => a.linha - b.linha),
        avisos: previa.avisos,
      });
      setEtapa("relatorio");
      if (resultado.criados + resultado.atualizados > 0) aoConcluir?.();
    } catch (e) {
      setRelatorio({
        criados: 0,
        atualizados: 0,
        erros: [
          {
            linha: 0,
            campo: "",
            motivo: traduzirErroDoBanco(e instanceof Error ? e.message : String(e)),
          },
        ],
        avisos: [],
      });
      setEtapa("relatorio");
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && aoFechar()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <p className="eyebrow">Importação</p>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>
            A primeira linha do arquivo precisa ter os nomes das colunas. Aceita vírgula ou ponto e
            vírgula como separador e números como 1.234,56 ou 1234.56.
          </DialogDescription>
        </DialogHeader>

        {etapa === "arquivo" && (
          <div className="space-y-3">
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setArrastando(true);
              }}
              onDragLeave={() => setArrastando(false)}
              onDrop={(e) => {
                e.preventDefault();
                setArrastando(false);
                const arquivo = e.dataTransfer.files[0];
                if (arquivo) lerArquivo(arquivo);
              }}
              className={cn(
                "flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-10 text-center transition-colors duration-150",
                arrastando
                  ? "border-primary bg-primary/8"
                  : "border-border-forte bg-input/60 hover:border-primary/50 hover:bg-accent/60",
              )}
            >
              <input
                type="file"
                accept=".csv,text/csv,.txt"
                className="sr-only"
                onChange={(e) => {
                  const arquivo = e.target.files?.[0];
                  if (arquivo) lerArquivo(arquivo);
                }}
              />
              <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/12 text-primary">
                <Upload className="h-5 w-5" aria-hidden />
              </span>
              <p className="font-medium">Arraste o arquivo CSV aqui</p>
              <p className="mt-1 text-sm text-muted-foreground">
                ou clique para escolher no computador
              </p>
            </label>
            {erroArquivo && (
              <p className="flex items-center gap-2 text-sm text-erro">
                <AlertTriangle className="h-4 w-4" aria-hidden />
                {erroArquivo}
              </p>
            )}
          </div>
        )}

        {etapa === "mapear" && (
          <div className="space-y-6">
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <FileSpreadsheet className="h-4 w-4" aria-hidden />
              <span className="font-mono text-xs">{nomeArquivo}</span> ·{" "}
              <span className="num font-mono text-xs">{linhas.length}</span> linha
              {linhas.length === 1 ? "" : "s"} ·{" "}
              <span className="num font-mono text-xs">{cabecalhos.length}</span> colunas
            </p>

            <section>
              <h3 className="titulo-bloco">
                Prévia (primeiras {Math.min(LINHAS_NA_PREVIA, linhas.length)} linhas)
              </h3>
              <div className="mt-2 overflow-x-auto rounded-md border border-border bg-input/40">
                <table className="w-full text-xs">
                  <thead className="bg-input/70">
                    <tr>
                      {cabecalhos.map((c) => (
                        <th key={c} className={CLASSE_TH}>
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {linhas.slice(0, LINHAS_NA_PREVIA).map((l, i) => (
                      <tr key={i} className="border-t border-border">
                        {cabecalhos.map((c) => (
                          <td
                            key={c}
                            className="max-w-[200px] truncate whitespace-nowrap px-2 py-1.5 font-mono text-muted-foreground"
                          >
                            {l[c] || <span className="italic opacity-60">vazio</span>}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section>
              <h3 className="titulo-bloco">De qual coluna vem cada informação</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Detectamos pelos nomes; ajuste se precisar. “Ignorar” deixa o campo como está no
                cadastro.
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {campos.map((campo) => (
                  <div key={campo.chave} className="flex items-center gap-3">
                    <span className="eyebrow w-40 shrink-0 normal-case tracking-normal text-foreground">
                      {campo.rotulo}
                      {campo.obrigatorio && <span className="text-erro"> *</span>}
                    </span>
                    <Select
                      value={mapeamento[campo.chave] || IGNORAR}
                      onValueChange={(v) =>
                        setMapeamento((m) => ({ ...m, [campo.chave]: v === IGNORAR ? "" : v }))
                      }
                    >
                      <SelectTrigger className="h-9 flex-1">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={IGNORAR}>Ignorar</SelectItem>
                        {cabecalhos.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
              {faltamObrigatorios.length > 0 && (
                <p className="mt-3 flex items-center gap-2 text-sm text-erro">
                  <AlertTriangle className="h-4 w-4" aria-hidden />
                  Falta indicar a coluna de: {faltamObrigatorios.join(", ")}.
                </p>
              )}
              {faltamObrigatorios.length === 0 && previa.erros.length > 0 && (
                <p className="mt-3 text-sm text-morno">
                  {previa.erros.length} linha{previa.erros.length === 1 ? "" : "s"} com problema não{" "}
                  {previa.erros.length === 1 ? "será" : "serão"} importada
                  {previa.erros.length === 1 ? "" : "s"}. O relatório mostra quais.
                </p>
              )}
            </section>
          </div>
        )}

        {etapa === "importando" && (
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden />
            <p className="num font-display text-lg font-semibold">
              Gravando {progresso.feitas} de {progresso.total}…
            </p>
            <p className="text-sm text-muted-foreground">Não feche esta janela.</p>
          </div>
        )}

        {etapa === "relatorio" && relatorio && <Relatorio relatorio={relatorio} />}

        <DialogFooter>
          {etapa === "mapear" && (
            <>
              <Button variant="outline" onClick={reiniciar}>
                Trocar arquivo
              </Button>
              <Button
                onClick={importar}
                disabled={faltamObrigatorios.length > 0 || previa.registros.length === 0}
              >
                Importar {previa.registros.length}{" "}
                {previa.registros.length === 1 ? "linha" : "linhas"}
              </Button>
            </>
          )}
          {etapa === "relatorio" && (
            <>
              <Button variant="outline" onClick={reiniciar}>
                Importar outro arquivo
              </Button>
              <Button onClick={aoFechar}>Fechar</Button>
            </>
          )}
          {etapa === "arquivo" && (
            <Button variant="outline" onClick={aoFechar}>
              Cancelar
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Relatorio({ relatorio }: { relatorio: RelatorioImportacao }) {
  const problemas = [
    ...relatorio.erros,
    ...relatorio.avisos.map((a) => ({ ...a, motivo: `aviso: ${a.motivo}` })),
  ];
  const total = relatorio.criados + relatorio.atualizados;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        {total > 0 ? (
          <CheckCircle2 className="h-5 w-5 text-primary" aria-hidden />
        ) : (
          <AlertTriangle className="h-5 w-5 text-erro" aria-hidden />
        )}
        <p className="titulo-bloco">{total > 0 ? "Importação concluída" : "Nada foi importado"}</p>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Numero rotulo="Criados" valor={relatorio.criados} cor="text-primary" />
        <Numero rotulo="Atualizados" valor={relatorio.atualizados} cor="text-frio" />
        <Numero
          rotulo="Com erro"
          valor={relatorio.erros.length}
          cor={relatorio.erros.length ? "text-erro" : "text-foreground"}
        />
      </div>
      {problemas.length > 0 && (
        <div className="max-h-64 overflow-auto rounded-md border border-border bg-input/40">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-popover">
              <tr>
                <th className={CLASSE_TH}>Linha</th>
                <th className={CLASSE_TH}>Campo</th>
                <th className={CLASSE_TH}>Motivo</th>
              </tr>
            </thead>
            <tbody>
              {problemas.slice(0, ERROS_NA_TELA).map((e, i) => (
                <tr key={i} className="border-t border-border">
                  <td className="num px-2 py-1.5 font-mono">{e.linha || "—"}</td>
                  <td className="px-2 py-1.5 font-mono">{e.campo || "—"}</td>
                  <td className="px-2 py-1.5">{e.motivo}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {problemas.length > ERROS_NA_TELA && (
            <p className="px-2 py-1.5 text-xs text-muted-foreground">
              e mais {problemas.length - ERROS_NA_TELA}…
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function Numero({ rotulo, valor, cor }: { rotulo: string; valor: number; cor: string }) {
  return (
    <div className="rounded-md border border-border bg-card p-3 shadow-realce">
      <p className="eyebrow">{rotulo}</p>
      <p className={cn("num mt-1 font-display text-2xl font-bold", cor)}>{valor}</p>
    </div>
  );
}
