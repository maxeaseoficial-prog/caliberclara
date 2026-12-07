// SDR Kit · tipos das ferramentas do agente. A definição mora em ferramentas.ts; este arquivo só re-exporta
// (import só de tipo, apagado em runtime), para ferramentas-fechamento.ts não criar ciclo de módulo com o catálogo.
export type { Capacidade, ContextoFerramenta, Efeito, Ferramenta } from "./ferramentas.ts";
