---
name: sdr-03-agente
description: Etapa 3 do SDR Kit. A atendente de verdade, com ferramentas de catálogo, estoque, condições, ficha do lead e transferência para humano; simulador dentro do app.
---

# Etapa 3 · O cérebro

## Pré-condições
- Etapas 01 e 02 concluídas (ou 01 + canal Zernio). Catálogo importado (`select count(*) from produtos` > 0).

## Escolhas que mudam esta etapa

| Escolha | O que muda aqui |
|---|---|
| `atendente.tom`, `atendente.nome` | a persona gravada em `configuracoes.persona_agente` → **seção A** |
| `negocio.tipo` | verbo de entrega na persona e nas descrições das ferramentas; em `servicos`/`digital` a persona não promete prazo, frete nem estoque → **seção B** |
| `alcance` | `qualifica` → a persona chama `transferir_para_humano` na hora de fechar, e as ferramentas de fechamento não existem → **seção C** |
| `equipe` | `nenhuma` → a persona não promete que alguém já está entrando na conversa (ajuste em `persona-tons.md`) |
| `modelo_ia` | `update public.configuracoes set modelo_ia = '<escolhas.modelo_ia>' where id = 1` (a etapa 01 já gravou; confirme e regrave se mudou) |
| `canal`, `audio`, `pagamento`, `visual` | nada aqui |

**Regra que vale para as duas seções abaixo:** as edições B e C são feitas na **cópia** em `supabase/functions/_shared/ferramentas.ts`, não no kit. As etapas 05 e 07 recopiam `_shared` por cima. Por isso, ao terminar, registre cada edição em `.sdr/estado.json` → `adaptacoes` (ex.: `{"arquivo":"supabase/functions/_shared/ferramentas.ts","motivo":"negocio.tipo=servicos","o_que":"resumirProduto sem estoque/disponibilidade/prazo; descrições de buscar_produtos e consultar_estoque em 'serviços'"}`) e reaplique depois de qualquer recópia.

### A · Persona (`atendente.tom`, `atendente.nome`)

A etapa 01 já gravou a persona montada. Aqui você só **refina**: se o cliente pediu outro tom, remonte por `.claude/skills/sdr-03-agente/templates/persona-tons.md` (linha de abertura + "Quem você é" do tom, seções de regras literais de `persona-padrao.txt`, depois os ajustes por tipo, alcance e equipe) e regrave com `update public.configuracoes set persona_agente = '<persona>' where id = 1`. A persona sempre cita as ferramentas pelo nome (`buscar_produtos`, `consultar_estoque`, `consultar_condicoes_pagamento`, `atualizar_lead`, `transferir_para_humano`, e as de fechamento quando existirem).

### B · Vocabulário do tipo de negócio (`negocio.tipo`)

Fonte: `.claude/skills/sdr-01-fundacao/templates/vocabulario.json`. Com `produtos` não há nada a fazer. Com `servicos` ou `digital`, em `supabase/functions/_shared/ferramentas.ts`:

1. `resumirProduto`: tire do objeto devolvido os campos `estoque`, `disponibilidade` e `prazo_envio_dias`. O modelo não pode ver o que não existe no negócio.
2. `buscarProdutos.descricao`: troque "produtos" por `item_plural`, e apague "estoque" e "prazo de envio" da frase ("…antes de falar de preço" fica). A `observacao` de lista cheia perde a frase "Produto sem estoque não se oferece."
3. `consultarEstoque.descricao`: "Confere preço e condição de UM `<item_singular>` pelo código (sku) que veio de `buscar_produtos`. Use antes de confirmar e antes de fechar." A `observacao` vira fixa: "Pode confirmar: disponível. Combine o próximo passo com o cliente." (o ramo de estoque zero sai).
4. **O nome das ferramentas não muda.** `consultar_estoque` continua se chamando assim: nome de ferramenta é vocabulário do kit, igual a nome de tabela. Só a descrição muda.
5. A persona (seção A) já vem sem prazo, frete e rastreio pelos ajustes por tipo de `persona-tons.md`.
6. **Conferir:** `deno check --no-lock supabase/functions/_shared/ferramentas.ts` verde; depois de publicar, pelo Simulador, `select dados from public.lead_eventos where tipo='ferramenta_chamada' order by criado_em desc limit 1` não traz `estoque` nem `prazo_envio_dias` no resultado, e nenhuma resposta da atendente fala em frete, prazo de envio ou rastreio.

### C · Alcance (`alcance = qualifica`)

1. **Nada a fazer no código:** o catálogo de ferramentas detecta a tabela `pedidos` (`temTabelaPedidos`). Sem a etapa 05, `criar_pedido`, `gerar_link_pagamento`, `consultar_pagamento` e `consultar_rastreio` simplesmente não entram.
2. **Persona:** aplique o *Ajuste por alcance* de `persona-tons.md` — na hora de fechar, chamar `transferir_para_humano` com o motivo "cliente quer fechar" e avisar que uma pessoa da loja continua para combinar pagamento e `verbo_entrega`. **Nunca prometer link de pagamento.**
3. **Conferir:** `select to_regclass('public.pedidos')` → `null`; pelo Simulador, "quero comprar, me manda o link" → a atendente **não** promete link, e `select tipo, descricao from public.lead_eventos where lead_id='<id>' order by criado_em desc limit 3` traz `ferramenta_chamada` com `transferir_para_humano`.

## Perguntas
Nenhuma nova: tom e modelo vieram do `/sdr` e estão em `.sdr/escolhas.json`. Só pergunte se o cliente pedir para mudar; nesse caso grave a resposta nova em `escolhas.json` antes de aplicar.

## Aplicar
1. Copie `templates/functions/agente-sdr/index.ts` para `supabase/functions/agente-sdr/index.ts` (substitui o provisório da etapa 2, se existia). Sincronize TODOS os helpers: copie `.claude/sdr-kit/_shared/functions/_shared/*.ts` para `supabase/functions/_shared/` (ferramentas.ts importa ferramentas-fechamento.ts, que importa asaas.ts e ferramentas-tipos.ts; faltar um quebra a publicação). Config.toml: `templates/config.toml.fragmento`.
2. Persona, vocabulário e alcance: aplique as **seções A, B e C** acima antes de commitar, e registre o que editou em `.sdr/estado.json` → `adaptacoes`. Confirme `configuracoes.modelo_ia` = `escolhas.modelo_ia`.
3. `VERSAO` nova em `agente-sdr`. `deno check` se houver.

## Publicar
Commit `sdr: etapa 03 agente`, push, confirmação de sync, pedido condicional de republicação de `agente-sdr` (e de `whatsapp-envio` se `_shared` mudou), prova `?ping=1`.

## Verificar
1. Simulador pelo MCP, sem depender de celular: `insert into public.leads (nome, telefone, origem) values ('Teste Kit','5500000000001','simulador') on conflict (telefone) do nothing returning id;` depois `select public.chamar_funcao('agente-sdr', jsonb_build_object('lead_id','<id>','simulador',true,'texto','oi, vocês têm fone bluetooth?'));` espere 15 s e leia `select autor, conteudo from public.mensagens where lead_id='<id>' order by criado_em` e `select tipo, descricao from public.lead_eventos where lead_id='<id>' order by criado_em`. Esperado: resposta da atendente citando um item e o preço REAL do catálogo, evento `ferramenta_chamada` com `buscar_produtos`. Com `negocio.tipo` diferente de `produtos`, a resposta não pode citar estoque, prazo de envio nem frete.
2. Se o erro for "Nenhum modelo disponível": o projeto não tem o Lovable AI ligado. Peça ao agente do Lovable, pelo MCP, apenas: "habilite o Lovable AI neste projeto (LOVABLE_API_KEY para as funções)". Alternativa: chave da OpenAI no cofre (`openai/chave`) e `modelo_ia = 'openai/gpt-5-mini'`.
3. Peça à pessoa: abrir Conversas › Simulador, conversar, e ver as ferramentas chamadas ao lado. Depois, do telefone de teste, mandar "quanto custa o <produto>?" e receber a resposta no celular.
4. Teste de transferência: "quero falar com uma pessoa" → `select atendimento_humano from leads where id=...` → true, e a atendente para de responder.

## Critério de saída
Resposta com preço real vinda de ferramenta, no simulador e no celular; transferência para humano funcionando; persona com o nome e o tom escolhidos e sem nenhum termo de `vocabulario.<tipo>.termos_proibidos`. Com `alcance = qualifica`, a atendente chama uma pessoa em vez de prometer link.

## Mensagem ao cliente
"A atendente está respondendo com os produtos e preços do seu catálogo. Teste no Simulador e no seu celular. Se ela errar algo, me diga o que ela disse e eu ajusto a persona."
