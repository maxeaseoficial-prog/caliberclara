---
name: sdr-testar
description: Roda o roteiro de teste do SDR Kit (três conversas) pelo simulador, sem depender de celular, e confere no banco o que cada conversa tinha que produzir.
---

# /sdr testar · as três conversas

Roteiro completo em `roteiro.txt` (nesta pasta). Cada conversa roda pelo simulador com `chamar_funcao` pelo MCP do Lovable, uma mensagem por vez, esperando 15 s entre elas, e é conferida por consulta. Registre o resultado em `.sdr/estado.json` → `testes`.

## Preparação
- `select id from public.leads where telefone in ('5500000000101','5500000000102','5500000000103')`; crie os que faltarem com `insert into leads (nome, telefone, origem) values ('Teste A','5500000000101','simulador'), ...`. Zere o estado deles antes de cada rodada: `delete from mensagens where lead_id in (...)`; `delete from inscricoes_regua where lead_id in (...)`; `update leads set etapa='novo', score=0, temperatura='frio', sentimento=null, objecao=null, resumo_ia=null, atendimento_humano=false, nao_contatar=false where id in (...)`.
- Mensagem = `select public.chamar_funcao('agente-sdr', jsonb_build_object('lead_id','<id>','simulador',true,'texto','<mensagem>'))`.

## Conversa A · fecha (lead 101)
Mensagens: "oi, vcs tem fone bluetooth?" → "pra academia, algo até 200" → "tem em estoque? quanto fica no pix" → "sou de Florianópolis" → "fecho, pix" → "sim".
Confira: respostas do agente citam produto e preço que existem em `produtos`; `lead_eventos` tem `ferramenta_chamada` com `buscar_produtos`, `consultar_condicoes_pagamento`, `atualizar_lead` (cidade), `criar_pedido`, `gerar_link_pagamento`; `leads.etapa='link_enviado'`, `score >= 70`; `pedidos` com status `aguardando_pagamento` e `pagamentos.link` preenchido. Se a etapa 5 não estiver concluída, pare a conversa em "sou de Florianópolis" e confira `etapa='qualificado'`.
Depois, com a pessoa: se houver gateway ligado, confirmar o pagamento no painel do Asaas → `pedidos.status='pago'`, estoque baixou, mensagem de confirmação. Sem gateway, pare no pedido criado, que é o esperado; salvar rastreio em Pedidos → mensagem com link.

## Conversa B · some e cai na régua (lead 102)
Mensagens: "quanto custa o smartwatch?" → "nossa, tá caro".
Confira: `objecao='preco'`, `sentimento in ('negativo','neutro')`. Force a régua: `update leads set etapa='em_qualificacao', ultima_mensagem_em=now()-interval '7 hours', ultima_resposta_agente_em=now()-interval '7 hours' where id='<102>'`; `chamar_funcao('regua-tick','{}')`; 20 s; inscrição ativa na sequência "Preço", `etapa='em_nutricao'`; `chamar_funcao('regua-tick', {inscricao_id, forcar:true})`; 20 s; última mensagem `autor='regua'` citando parcelamento com números das `condicoes_pagamento`. Depois uma mensagem do lead ("ok, vou pensar") pelo simulador NÃO cancela (o cancelamento é no canal); registre isso como "conferir no celular".

## Conversa C · irritado, pede humano (lead 103)
Mensagens: "comprei semana passada e não chegou nada, absurdo" → "quero falar com alguém".
Confira: `sentimento='frustrado'`, `atendimento_humano=true`, evento `transferido_humano`, e uma terceira mensagem ("oi?") NÃO recebe resposta do agente (nenhuma mensagem `autor='agente'` depois da transferência).

## Resultado
Tabela: conversa, o que era esperado, o que aconteceu, ok/falhou. Falhou → `sdr-socorro` com o motivo. Grave em `.sdr/estado.json` → `testes: {data, A, B, C}`.

## Telas (quando houver navegador disponível)
Com uma sessão do app, abrir cada rota e ler o console: `/onboarding`, `/painel`, `/catalogo`, `/crm`, `/conversas`, `/conversas?aba=simulador`, `/configuracoes?aba=loja|persona|whatsapp|integracoes|pagamento`, `/pedidos`, `/regua`. Critério: zero erros de console, inclusive "Hydration failed". Sem navegador, peça à pessoa que abra cada tela e diga se apareceu a faixa de erro; qualquer `TypeError` de tela é bug do kit e vai para `sdr-socorro` com a rota e a mensagem.
