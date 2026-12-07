// SDR Kit · catálogo de exemplo da loja fictícia Aurora Tech: 25 produtos e 8 condições.
// Cópia de .claude/sdr-kit/data/produtos.csv e condicoes_pagamento.csv; se o CSV mudar, atualize aqui.
// Usado pelo botão "Usar catálogo de exemplo" do onboarding (upsert por sku e por nome).
import { traduzirErroDoBanco } from "@/components/catalogo/importacao";
import { banco } from "@/lib/banco";
import type { TipoCondicao } from "@/types/catalogo";

export interface ProdutoExemplo {
  sku: string;
  nome: string;
  categoria: string;
  descricao: string;
  preco: number;
  preco_pix: number;
  estoque: number;
  prazo_envio_dias: number;
  peso_gramas: number;
  ativo: boolean;
}

export interface CondicaoExemplo {
  tipo: TipoCondicao;
  nome: string;
  descricao: string;
  parcelas_max: number;
  juros_mensal_pct: number;
  desconto_pct: number;
  valor_minimo: number;
  valor: number;
  regioes: string;
  ativo: boolean;
}

export const NOME_LOJA_EXEMPLO = "Aurora Tech";
export const CIDADE_EXEMPLO = "Florianópolis";
const NOME_RETIRADA = "Retirada na loja";

const p = (
  sku: string,
  nome: string,
  categoria: string,
  descricao: string,
  preco: number,
  preco_pix: number,
  estoque: number,
  prazo_envio_dias: number,
  peso_gramas: number,
): ProdutoExemplo => ({
  sku,
  nome,
  categoria,
  descricao,
  preco,
  preco_pix,
  estoque,
  prazo_envio_dias,
  peso_gramas,
  ativo: true,
});

export const PRODUTOS_EXEMPLO: ProdutoExemplo[] = [
  p(
    "AT-FONE-001",
    "Fone Bluetooth Aurora Pulse",
    "Fones",
    "Fone intra-auricular sem fio com estojo de carga e 24h de bateria",
    189.9,
    179.9,
    12,
    2,
    60,
  ),
  p(
    "AT-FONE-002",
    "Fone Bluetooth Aurora Pulse Pro",
    "Fones",
    "Cancelamento de ruído ativo e resistência a suor IPX5",
    349.9,
    329.9,
    5,
    2,
    70,
  ),
  p(
    "AT-FONE-003",
    "Headphone Aurora Studio",
    "Fones",
    "Over-ear com 40h de bateria e microfone para chamadas",
    459.9,
    429.9,
    3,
    3,
    280,
  ),
  p(
    "AT-FONE-004",
    "Fone com fio Aurora Basic",
    "Fones",
    "Conector P2 com microfone, ideal para reuniões",
    49.9,
    47.9,
    40,
    2,
    25,
  ),
  p(
    "AT-CAIXA-001",
    "Caixa de Som Aurora Beat 10W",
    "Caixas de som",
    "Bluetooth à prova d'água IPX7 com 12h de bateria",
    229.9,
    219.9,
    8,
    2,
    540,
  ),
  p(
    "AT-CAIXA-002",
    "Caixa de Som Aurora Beat 30W",
    "Caixas de som",
    "Som estéreo com graves reforçados e alça de transporte",
    449.9,
    419.9,
    0,
    3,
    1200,
  ),
  p(
    "AT-WATCH-001",
    "Smartwatch Aurora Fit",
    "Smartwatches",
    "Monitor cardíaco e de sono, GPS conectado, 7 dias de bateria",
    399.9,
    379.9,
    6,
    2,
    45,
  ),
  p(
    "AT-WATCH-002",
    "Smartwatch Aurora Fit Pro",
    "Smartwatches",
    "Tela AMOLED, chamadas pelo relógio, oxímetro e 10 dias de bateria",
    699.9,
    659.9,
    2,
    2,
    52,
  ),
  p(
    "AT-CARR-001",
    "Carregador Turbo 20W USB-C",
    "Carregadores",
    "Carregamento rápido compatível com iPhone e Android",
    79.9,
    75.9,
    30,
    2,
    60,
  ),
  p(
    "AT-CARR-002",
    "Carregador Duplo 45W USB-C e USB-A",
    "Carregadores",
    "Carrega notebook leve e celular ao mesmo tempo",
    149.9,
    142.9,
    15,
    2,
    110,
  ),
  p(
    "AT-CARR-003",
    "Carregador sem fio Aurora Pad 15W",
    "Carregadores",
    "Base de carregamento por indução com LED discreto",
    119.9,
    113.9,
    9,
    2,
    140,
  ),
  p(
    "AT-CABO-001",
    "Cabo USB-C para USB-C 1m",
    "Cabos",
    "Trançado em nylon, suporta 60W",
    39.9,
    37.9,
    50,
    2,
    35,
  ),
  p(
    "AT-CABO-002",
    "Cabo Lightning para USB-C 1m",
    "Cabos",
    "Certificado MFi, trançado em nylon",
    69.9,
    66.9,
    22,
    2,
    35,
  ),
  p(
    "AT-CABO-003",
    "Cabo USB-C 2m reforçado",
    "Cabos",
    "Trançado em nylon com proteção nas pontas, 100W",
    59.9,
    56.9,
    0,
    2,
    55,
  ),
  p(
    "AT-POWER-001",
    "Power Bank 10.000mAh",
    "Power banks",
    "Duas saídas, carrega o celular 2 vezes",
    139.9,
    132.9,
    18,
    2,
    220,
  ),
  p(
    "AT-POWER-002",
    "Power Bank 20.000mAh 22.5W",
    "Power banks",
    "Carregamento rápido bidirecional e visor de carga",
    229.9,
    219.9,
    7,
    2,
    410,
  ),
  p(
    "AT-CAPA-001",
    "Capa Anti-impacto Aurora Shield",
    "Capas e películas",
    "Bordas reforçadas, transparente, para os principais modelos",
    59.9,
    56.9,
    35,
    2,
    40,
  ),
  p(
    "AT-CAPA-002",
    "Película de vidro 3D",
    "Capas e películas",
    "Cobertura total com aplicador incluso",
    39.9,
    37.9,
    60,
    2,
    30,
  ),
  p(
    "AT-TECL-001",
    "Teclado Mecânico Aurora Key 60%",
    "Periféricos",
    "Switch tátil, RGB, cabo destacável",
    329.9,
    309.9,
    4,
    3,
    650,
  ),
  p(
    "AT-MOUSE-001",
    "Mouse sem fio Aurora Glide",
    "Periféricos",
    "Silencioso, 3 níveis de DPI, bateria de 6 meses",
    89.9,
    85.9,
    25,
    2,
    90,
  ),
  p(
    "AT-WEBCAM-001",
    "Webcam Full HD Aurora Cam",
    "Periféricos",
    "1080p 30fps com microfone duplo e tampa de privacidade",
    199.9,
    189.9,
    11,
    2,
    120,
  ),
  p(
    "AT-HUB-001",
    "Hub USB-C 6 em 1",
    "Periféricos",
    "HDMI 4K, 2 portas USB 3.0, leitor de cartão e PD 100W",
    179.9,
    169.9,
    9,
    2,
    95,
  ),
  p(
    "AT-SUP-001",
    "Suporte veicular magnético",
    "Suportes",
    "Fixação na saída de ar, compatível com qualquer celular",
    49.9,
    47.9,
    28,
    2,
    80,
  ),
  p(
    "AT-SUP-002",
    "Suporte de mesa articulado",
    "Suportes",
    "Alumínio, ajuste de altura e ângulo, para celular e tablet",
    79.9,
    75.9,
    14,
    2,
    300,
  ),
  p(
    "AT-RING-001",
    "Ring Light 10 polegadas com tripé",
    "Iluminação",
    "3 tons de luz, 10 níveis, tripé de 1,6m e suporte para celular",
    129.9,
    123.9,
    6,
    3,
    900,
  ),
];

const c = (
  tipo: TipoCondicao,
  nome: string,
  descricao: string,
  parcelas_max: number,
  juros_mensal_pct: number,
  desconto_pct: number,
  valor_minimo: number,
  valor: number,
  regioes: string,
): CondicaoExemplo => ({
  tipo,
  nome,
  descricao,
  parcelas_max,
  juros_mensal_pct,
  desconto_pct,
  valor_minimo,
  valor,
  regioes,
  ativo: true,
});

export const CONDICOES_EXEMPLO: CondicaoExemplo[] = [
  c(
    "pagamento",
    "PIX",
    "Pagamento à vista com 5% de desconto. Confirmação em minutos.",
    1,
    0,
    5,
    0,
    0,
    "todas",
  ),
  c(
    "pagamento",
    "Cartão de crédito até 3x",
    "Sem juros em até 3 parcelas.",
    3,
    0,
    0,
    50,
    0,
    "todas",
  ),
  c(
    "pagamento",
    "Cartão de crédito de 4x a 10x",
    "Parcelamento com juros de 1,99% ao mês. Parcela mínima de R$ 50.",
    10,
    1.99,
    0,
    50,
    0,
    "todas",
  ),
  c(
    "pagamento",
    "Boleto bancário",
    "À vista. Compensação em até 2 dias úteis.",
    1,
    0,
    0,
    0,
    0,
    "todas",
  ),
  c(
    "frete",
    "Frete grátis Sul e Sudeste",
    "Pedidos a partir de R$ 299 para capitais e regiões metropolitanas do Sul e Sudeste. Prazo de 2 a 4 dias úteis.",
    0,
    0,
    0,
    299,
    0,
    "Sul e Sudeste",
  ),
  c(
    "frete",
    "Frete fixo Sul e Sudeste",
    "Para pedidos abaixo de R$ 299. Prazo de 2 a 4 dias úteis.",
    0,
    0,
    0,
    0,
    19.9,
    "Sul e Sudeste",
  ),
  c(
    "frete",
    "Frete fixo demais regiões",
    "Norte, Nordeste e Centro-Oeste. Prazo de 5 a 9 dias úteis.",
    0,
    0,
    0,
    0,
    29.9,
    "Norte Nordeste e Centro-Oeste",
  ),
  c(
    "frete",
    NOME_RETIRADA,
    `Grátis. Retirada em até 2 dias úteis na loja em ${CIDADE_EXEMPLO}.`,
    0,
    0,
    0,
    0,
    0,
    CIDADE_EXEMPLO,
  ),
];

/** As 8 condições, com a retirada na loja apontando para a cidade informada. */
export function condicoesExemplo(cidade?: string | null): CondicaoExemplo[] {
  const nova = cidade?.trim();
  if (!nova || nova === CIDADE_EXEMPLO) return CONDICOES_EXEMPLO;
  return CONDICOES_EXEMPLO.map((cond) =>
    cond.nome === NOME_RETIRADA
      ? { ...cond, descricao: cond.descricao.replace(CIDADE_EXEMPLO, nova), regioes: nova }
      : cond,
  );
}

/**
 * Grava (ou atualiza) o catálogo de exemplo: produtos por `sku`, condições por `nome`.
 * Lança Error com mensagem em português quando o banco recusa.
 */
export async function instalarCatalogoExemplo(
  cidade?: string | null,
): Promise<{ produtos: number; condicoes: number }> {
  const produtos = await banco.from("produtos").upsert(PRODUTOS_EXEMPLO, { onConflict: "sku" });
  if (produtos.error) throw new Error(`Produtos: ${traduzirErroDoBanco(produtos.error.message)}`);

  const condicoes = condicoesExemplo(cidade);
  const gravacao = await banco
    .from("condicoes_pagamento")
    .upsert(condicoes, { onConflict: "nome" });
  if (gravacao.error) throw new Error(`Condições: ${traduzirErroDoBanco(gravacao.error.message)}`);

  return { produtos: PRODUTOS_EXEMPLO.length, condicoes: condicoes.length };
}
