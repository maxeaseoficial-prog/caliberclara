---
name: sdr-05-fechamento
description: Etapa 5 do SDR Kit. Fechamento da venda com pedido, link de pagamento no Asaas (PIX, boleto e cartão), confirmação por webhook, baixa de estoque, tela Pedidos e link de rastreio enviado ao cliente.
---

# Etapa 5 · Fechamento

## Pré-condições
Etapa 04 concluída. Cobrar dentro da conversa é **opcional**: só rode esta etapa com a pessoa querendo isso, e com a conta do gateway dela já criada. Sem gateway, o pedido nasce igual e a atendente chama uma pessoa no ponto de pagamento (seção A).

## Escolhas que mudam esta etapa

| Escolha | O que muda aqui |
|---|---|
| `alcance` | **pré-condição**: esta etapa só existe em `vende` e `completo`. Com `qualifica` ela não roda: a atendente chama uma pessoa no ponto onde fecharia (etapa 03, seção C) |
| `pagamento` | `asaas` → tudo como está. `nenhum` → sem Asaas, sem webhook, sem `gerar_link_pagamento` → **seção A**. Outro provedor → **seção B** |
| `negocio.tipo` | `servicos`/`digital` → sem frete, sem rastreio, sem tabela `envios`; Pedidos perde a seção Envio; o pedido termina em `pago` → **seção C** |
| `atendente.nome`, `atendente.tom`, `equipe`, `canal`, `audio`, `modelo_ia`, `visual` | nada aqui |

**Antes de recopiar `_shared`:** as etapas 03 e 05 editam `supabase/functions/_shared/*.ts` por causa das escolhas. Leia `.sdr/estado.json` → `adaptacoes` e **reaplique** cada uma depois de copiar os helpers novos por cima. Registre também as adaptações desta etapa lá.

### A · `pagamento = nenhum`

1. **Pule as perguntas 1, 2 e 3.** Nenhuma chave do Asaas vai para o cofre e nenhum webhook é cadastrado.
2. **Banco:** aplique `templates/migrations/0005_fechamento.sql` inteiro, inclusive a tabela `pagamentos`. Sem gateway ela fica vazia; o pedido nasce `aguardando_pagamento` e alguém da loja marca como pago pela tela.
3. **Funções:** copie `envio-notificar` (se o tipo for `produtos`) e **não copie** `asaas-webhook`. Copie `_shared/asaas.ts` mesmo assim: `ferramentas-fechamento.ts` importa dele e sem o arquivo o `deno check` e a publicação quebram. Ele nunca é chamado, porque a ferramenta que o usa sai no passo 4.
4. **Ferramentas:** em `supabase/functions/_shared/ferramentas-fechamento.ts`, tire `gerarLinkPagamento` do array exportado `ferramentasFechamento` (a última linha do arquivo). `criar_pedido`, `consultar_pagamento` e `consultar_rastreio` continuam: os três leem o pedido, não o gateway.
5. **Persona:** no lugar do parágrafo de fechamento do passo 4 de *Aplicar*, grave este: "Quando o cliente confirmar itens, quantidade e forma de pagamento, chame `criar_pedido` e diga o número e o total do pedido. Você NÃO gera link de pagamento: diga que uma pessoa da loja combina o pagamento com ele e chame `transferir_para_humano` com o motivo 'combinar pagamento'."
6. **Conferir:** `select to_regclass('public.pagamentos')` → não nulo e `select count(*) from public.pagamentos` → 0; pelo Simulador, "fecho, pix" → "sim" cria `pedidos` com `status='aguardando_pagamento'` e **nenhuma** linha em `pagamentos`; a resposta da atendente não contém "link". Nos eventos, `ferramenta_chamada` com `criar_pedido` e depois `transferir_para_humano`.
7. **Diga ao cliente em uma linha:** "a atendente monta o pedido e chama você para combinar o pagamento; quando quiser link automático (PIX, boleto e cartão), me peça e eu ligo o Asaas."

### B · `pagamento` = outro provedor (Mercado Pago, Stripe, …)

O kit só tem cliente escrito para o Asaas. Não improvise um cliente novo. Faça, nesta ordem:

1. Diga em uma linha: "hoje o kit traz o Asaas pronto; vou montar com ele e deixo anotado para trocar depois."
2. Construa exatamente como `asaas` (perguntas 1 a 3 e todo o *Aplicar*).
3. Grave em `.sdr/estado.json` → `proximos_passos`: `"trocar o provedor de pagamento para <nome>: exige um cliente novo em _shared e um webhook próprio; o kit v0.3 só tem Asaas"`.

### C · `negocio.tipo = servicos` ou `digital`

Fonte dos rótulos: `.claude/skills/sdr-01-fundacao/templates/vocabulario.json`.

1. **Migration** (`0005_fechamento.sql`, antes de aplicar e de copiar para `supabase/migrations/`): apague a tabela `public.envios`, o trigger `envios_atualizado`, a função `public.envio_apos_rastreio()` e o trigger `envios_rastreio`; tire `'envios'` dos dois arrays de nomes de tabela no fim do arquivo (RLS e realtime). `pedidos`, `pedido_itens` e `pagamentos` ficam iguais.
2. **Funções:** não copie `envio-notificar` (ela só existe para avisar rastreio).
3. **Ferramentas** (`supabase/functions/_shared/ferramentas-fechamento.ts`):
   - tire `consultarRastreio` do array exportado `ferramentasFechamento`;
   - em `criarPedido`: apague de `parametros` as propriedades `entrega` e `cidade`; no `executar`, apague o bloco da cidade (o `let cidade …` e os dois `return { precisa: "cidade" }`) e o bloco do frete (`const { data: regrasData } …` até o `throw` da retirada), pondo no lugar `const frete = 0;`; tire de `observacao` as partes de frete e de entrega; tire do `resumo` as chaves `frete`, `frete_formatado`, `frete_regra`, `entrega`, `cidade` e `prazo_envio_dias`;
   - troque a `descricao` de `criar_pedido` para: "Cria o pedido do cliente com os itens confirmados. Chame só depois que o cliente confirmar itens, quantidade e forma de pagamento." (sem estoque, sem frete, sem cidade);
   - o `proximo_passo` do resumo continua apontando para `gerar_link_pagamento` (a menos que `pagamento = nenhum`, aí é o da seção A).
4. **Tela Pedidos:**
   - `src/routes/_app/pedidos.tsx`: tire `envios(*)` do `.select(...)` e a montagem de `envio` (deixe `envio: null`); troque a descrição do `PageHeader` para "Cada pedido que o agente fechou. Clique numa linha para ver itens e pagamento.";
   - `src/components/pedidos/DetalhePedido.tsx`: apague o componente `Envio`, a `<Secao titulo="Envio">` e a linha `<dt>Frete</dt>`;
   - `src/types/pedidos.ts`: tire `"enviado"` e `"entregue"` de `ORDEM_STATUS` (o filtro da tela). **Não** mexa em `StatusPedido` nem em `STATUS_PEDIDO`: o vocabulário do kit é fixo, só o filtro encolhe.
5. **Mensagem de confirmação depois do pagamento:** use `vocabulario.<tipo>.pos_pagamento` (com `verbo_entrega`) onde hoje se fala em envio e rastreio — na persona (passo 4 de *Aplicar*) e no texto que o `asaas-webhook` manda ao confirmar.
6. **Conferir:** `select to_regclass('public.envios')` → `null`; `deno check --no-lock supabase/functions/_shared/*.ts` verde; pelo Simulador, um fechamento completo não pergunta cidade nem cita frete, prazo ou rastreio; a tela Pedidos não tem seção Envio nem filtros Enviado/Entregue; depois do pagamento confirmado, `select conteudo from public.mensagens where autor='agente' order by criado_em desc limit 1` traz a frase de `pos_pagamento`.
7. **Limitação a declarar:** o kit não tem agenda nem entrega automática de acesso. Com `servicos`, o pedido pago para em `pago` e o agendamento é combinado por uma pessoa; com `digital`, quem libera o acesso é a loja. Diga isso em uma linha e grave em `estado.proximos_passos`.

## Perguntas
Só com `pagamento = asaas` (ou outro provedor, que é construído com Asaas — seção B). Com `pagamento = nenhum`, pule as três.

1. Chave de API do Asaas (descrição: "Asaas › Integrações › Chave de API › Gerar"). Grave `asaas/chave`.
2. Ambiente, e **pergunte sempre**, sem assumir: `producao` se a chave for da conta real, `sandbox` se ela tiver criado uma conta de testes. Grave `asaas/ambiente`. Chave de um ambiente com o outro escrito aqui devolve erro de autenticação, e o sintoma aparece só na hora de gerar o primeiro link.
3. Token do webhook: gere você (`openssl rand -hex 16`), grave `asaas/token_webhook` e mostre para a pessoa cadastrar no Asaas: "Asaas › Integrações › Webhooks › Adicionar: URL `<VITE_SUPABASE_URL>/functions/v1/asaas-webhook`, token `<token>`, eventos Cobrança recebida e Cobrança confirmada, fila habilitada". Espere ela confirmar que cadastrou.

## Aplicar
1. Banco: `templates/migrations/0005_fechamento.sql` pelo MCP + arquivo em `supabase/migrations/`.
2. Funções: `asaas-webhook`, `envio-notificar` de `templates/functions/`; `_shared/asaas.ts` e `_shared/ferramentas-fechamento.ts` atualizados de `.claude/sdr-kit/_shared/`. `agente-sdr` passa a oferecer as ferramentas de fechamento automaticamente (o catálogo detecta a tabela `pedidos`); republique `agente-sdr` também para garantir o `_shared` novo. Config.toml do fragmento. `VERSAO` nova.
3. Front: copie `templates/src/**` para `src/**` mantendo a árvore: `routes/_app/pedidos.tsx` sobrescreve o placeholder da etapa 1 (rota `/pedidos`, tela dentro do arquivo), `components/pedidos/DetalhePedido.tsx`, `types/pedidos.ts`. `bun run build` e `bunx tsc --noEmit` verdes.
4. Persona: acrescente ao `persona_agente` o parágrafo de fechamento (confirma itens, quantidade e forma de pagamento em UMA mensagem; com o sim, cria o pedido, gera o link e envia na mesma resposta; depois do pagamento fala de prazo e rastreio consultando o pedido). Com `pagamento = nenhum` use o parágrafo da **seção A**; com `negocio.tipo` diferente de `produtos`, o final do parágrafo é `vocabulario.<tipo>.pos_pagamento`, sem prazo e sem rastreio.

## Publicar
Commit `sdr: etapa 05 fechamento`, push, sync, republicação condicional de `asaas-webhook`, `envio-notificar`, `agente-sdr`, prova `?ping=1` nas três.

## Verificar
1. Simulador pelo MCP com o lead de teste: "fecho, pix" (o agente deve confirmar itens e total) e depois "sim". Confira `select numero, status, total from pedidos order by criado_em desc limit 1` → `aguardando_pagamento`; `select link, status from pagamentos order by criado_em desc limit 1` → link do Asaas; `select etapa from leads where id='<id>'` → `link_enviado`.
2. Peça à pessoa: abrir o link e pagar de verdade um valor baixo, ou (se ela estiver em `sandbox`) abrir a cobrança no painel e **confirmar o recebimento**. Em até 1 minuto: `select status, pago_em from pedidos ...` → `pago`; estoque do item baixou; lead `pago` com score 100; mensagem de confirmação em `mensagens` (autor agente).
3. Peça: abrir Pedidos, no pedido pago preencher um código de rastreio e salvar. Confira `select status, url_rastreio, notificado_em from envios` e a mensagem com o link em `mensagens`.
4. Se o webhook não chegar: `sdr-socorro` (fila pausada no Asaas, token diferente, URL errada).

## Critério de saída
Pedido criado pelo agente, link gerado, pagamento confirmado pelo webhook, estoque baixado, rastreio enviado ao cliente — **na medida das escolhas**: com `pagamento = nenhum` o critério para no pedido criado e na transferência para combinar pagamento; com `negocio.tipo` diferente de `produtos`, para no pedido pago com a frase de `pos_pagamento`, sem rastreio.

## Mensagem ao cliente
"A atendente fecha a venda sozinha: pedido, link de pagamento, confirmação e rastreio. Abra Pedidos para acompanhar. Quando for para valer, troque o ambiente do Asaas para produção em Configurações › Integrações."
