# O que cada escolha muda

O `/sdr` pergunta antes de escrever qualquer linha e grava as respostas em `.sdr/escolhas.json`.
Cada etapa lê esse arquivo. Este documento é o contrato: se uma escolha não muda nada aqui, ela
não deveria ser perguntada.

## 1. Negócio (texto livre: empresa, o que vende, cidade)

| Onde entra | Efeito |
|---|---|
| `configuracoes.nome_loja`, `cidade` | cabeçalho do app, frete, retirada, briefing |
| Persona da atendente | primeira linha ("Você é a {atendente}, vendedora da {empresa}, que vende {o_que_vende}") |
| `CLAUDE.md` do projeto | contexto de negócio para qualquer sessão futura |
| Catálogo de exemplo | só entra se a pessoa pedir; o padrão é importar o CSV dela |

## 2. `tipo` · o que ela vende

| Valor | O que muda |
|---|---|
| `produtos` (padrão) | tudo como o kit foi construído: estoque, prazo de envio, frete por região, rastreio |
| `servicos` | catálogo vira lista de serviços: colunas de estoque, peso e prazo de envio somem da tela e das ferramentas; `criar_pedido` não valida estoque nem calcula frete; a etapa 5 fica só com pedido e link de pagamento (sem rastreio); a persona fala em "agendar" e não em "enviar" |
| `digital` | sem estoque, sem frete, sem rastreio; depois do pagamento a atendente entrega o acesso (campo `entrega_url` no produto) |
| `outro` | o Claude pergunta uma frase a mais e decide entre os três acima, declarando a escolha |

## 3. `alcance` · até onde a atendente vai

| Valor | Etapas construídas |
|---|---|
| `qualifica` | 01, canal, 03, 04 (+07 se houver equipe). Sem pedido, sem pagamento, sem régua |
| `vende` | acima + 05 (pedido e link de pagamento) |
| `completo` (padrão) | acima + 06 (régua de nutrição) |

Etapa não construída não deixa buraco: o menu não mostra o item e a atendente é instruída a
chamar uma pessoa no ponto onde o fluxo terminaria.

## 4. `equipe`

| Valor | Efeito |
|---|---|
| `vendedores` (padrão) | etapa 07 completa: cadastro, gatilhos, WhatsApp do vendedor, briefing |
| `so_eu` | etapa 07 sem cadastro de equipe: os gatilhos ficam, a transferência marca "atendimento manual" e o briefing aparece na tela em vez de ir para outro WhatsApp |
| `nenhuma` | etapa 07 fora; a ferramenta `transferir_para_humano` continua existindo e só marca o lead |

## 5. `canal`

`evolution` (padrão) instala a etapa 02-canal-evolution; `zernio` instala a 02-canal-zernio;
`simulador` não instala canal nenhum e o app funciona só pelo Simulador (útil para testar antes
de ter chip). Em qualquer caso o resto do kit não muda: canal é adaptador.

## 6. `audio`

`true` acrescenta a pergunta da chave da OpenAI no assistente e liga a transcrição em
`midia-processar`. `false` grava o áudio e responde "[áudio recebido]" sem transcrever.

## 7. `pagamento`

`asaas` (padrão, pronto), `nenhum` (a etapa 5 cria o pedido e a atendente combina o pagamento com
uma pessoa). `mercadopago` e `stripe` ainda não têm cliente escrito: o Claude avisa, constrói com
Asaas e registra a troca como próximo passo.

## 8. Atendente: `nome` e `tom`

Entram na persona gravada em `configuracoes.persona_agente`. `proxima` (padrão), `formal`,
`descontraida` trocam as frases de identidade e os exemplos, nunca as regras (nunca inventar
preço, uma pergunta por vez, sem markdown).

## 9. `modelo_ia`

Vai para `configuracoes.modelo_ia` e é usado por `agente-sdr`, `analisar-conversa`, a régua e o
briefing.

## 10. `visual`

| Escolha | O que muda em `src/styles.css` |
|---|---|
| `noturno` (padrão) | Vitrine noturna como está |
| `claro` | inverte os tokens de superfície e texto mantendo a mesma estrutura e o mesmo acento |
| `marca` | mantém o escuro e troca o acento pela cor da marca |

`acento`: `menta` (padrão), `azul`, `violeta`, `rosa` ou um hex. Trocar o acento é reescrever
`--primary`, `--primary-foreground` (contraste conferido) e o brilho do botão. As cores semânticas
(quente, morno, frio, humano) não mudam: elas significam coisas.

## Arquivos de apoio (onde a instrução vira valor concreto)

| Arquivo | O que traz | Quem lê |
|---|---|---|
| `skills/sdr-01-fundacao/templates/vocabulario.json` | rótulos por `negocio.tipo`: `item_singular`, `item_plural`, `titulo_catalogo`, `colunas_ocultas`, `verbo_entrega`, frase de estoque zero, `pos_pagamento`, `termos_proibidos`, `alterar_defaults` | etapas 01, 03, 05 e 06 |
| `skills/sdr-01-fundacao/templates/paletas.json` | tokens de `noturno` e `claro`, os quatro acentos com contraste conferido, o mínimo de 4.5 e o procedimento para o hex do cliente | etapa 01 |
| `skills/sdr-03-agente/templates/persona-tons.md` | os três blocos de identidade que substituem "Quem você é", e os ajustes por tipo, alcance e equipe | etapas 01 e 03 |

Cada skill de etapa tem, logo depois de "Pré-condições", uma seção **"Escolhas que mudam esta etapa"**: a tabela do que muda ali e o passo a passo com o arquivo a tocar e o que conferir depois. `sdr-verificar` compara o app pronto com `escolhas.json` (item 7): etapa fora do plano não pode ter tabela órfã nem item de menu, o acento tem que estar aplicado e a persona tem que ter o nome escolhido.

## O que o kit ainda não faz (declare e registre)

Onde a escolha pede algo que o kit não tem, a etapa **diz a limitação ao cliente em uma linha** e grava em `.sdr/estado.json` → `proximos_passos`. Nunca improvise o recurso.

| Escolha | Limitação | O que a etapa faz |
|---|---|---|
| `pagamento` = Mercado Pago, Stripe, … | só existe cliente do Asaas em `_shared` | avisa, constrói com Asaas, registra a troca |
| `negocio.tipo = digital` | não existe campo `entrega_url` nem envio automático do acesso | o link vai na descrição do produto; a loja libera depois do pagamento |
| `negocio.tipo = servicos` | não existe agenda | o pedido pago para em `pago`; o agendamento é combinado por uma pessoa |
