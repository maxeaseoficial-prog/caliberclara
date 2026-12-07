---
name: sdr-06-regua
description: Etapa 6 do SDR Kit. Régua de nutrição por motivo (sumiu, preço, link não pago) com passos escritos pela IA a partir do resumo do lead, inscrição e cancelamento automáticos, opt-out, tela Régua, e saída do modo de teste.
---

# Etapa 6 · Régua e humano

## Pré-condições
Etapa 05 concluída (a régua "link não pago" depende de `pedidos`). `ambiente.url_funcoes` preenchido.

## Escolhas que mudam esta etapa

| Escolha | O que muda aqui |
|---|---|
| `alcance` | **pré-condição**: esta etapa só existe em `completo`. Com `qualifica` ou `vende` ela não roda, `/regua` não vira item de menu (etapa 01, seção C) e ninguém é inscrito em régua nenhuma |
| `negocio.tipo` | o **texto dos objetivos** dos passos das sequências: não se fala em "estoque muda" para serviço nem em prazo de envio para produto digital → abaixo |
| `pagamento` | `nenhum` → a sequência "Link enviado e não pago" nunca dispara (não existe link): deixe-a `ativa = false` e diga por quê |
| `atendente.*`, `equipe`, `canal`, `audio`, `modelo_ia`, `visual` | nada: os passos são escritos pela IA com a persona que já está no banco |

### Objetivos por tipo de negócio (`negocio.tipo`)

Fonte: `.claude/skills/sdr-01-fundacao/templates/vocabulario.json`. Edite `templates/migrations/0006_regua.sql` **antes** de aplicar (a função `garantir_sequencias()` é idempotente e o `on conflict do nothing` não corrige texto depois: se você já aplicou, corrija com `update public.sequencia_passos set objetivo = '...' where ...`).

| Sequência · passo | `produtos` (como está) | `servicos` e `digital` |
|---|---|---|
| Sumiu sem objeção · 2 | "Trazer um benefício concreto do produto e o prazo de envio para a cidade dele." | "Trazer um benefício concreto do `<item_singular>` e responder a dúvida mais provável de quem ainda não decidiu." |
| Sumiu sem objeção · 3 | "…avisar que o estoque muda." | `vocabulario.<tipo>.objetivo_estoque_muda` |
| Preço · 1 e 2 | como está | como está (parcelamento e alternativa mais barata valem para os três tipos) |
| Link enviado e não pago · 2 | "Avisar que o pedido será cancelado em 24 horas para liberar o estoque." | "Avisar que o pedido será cancelado em 24 horas se o pagamento não for feito." |

Troque também a palavra "produto" por `item_singular` em qualquer objetivo onde ela apareça.

**`pagamento = nenhum`:** depois de aplicar a migration, `update public.sequencias set ativa = false where nome = 'Link enviado e não pago';` e diga ao cliente em uma linha: "essa régua espera um link de pagamento; como o pagamento é combinado por fora, deixei ela desligada — quando ligar o Asaas, eu religo."

**Conferir:** `select nome, ordem, objetivo from public.sequencia_passos p join public.sequencias s on s.id = p.sequencia_id order by s.nome, p.ordem` → nenhum objetivo cita estoque, frete ou prazo de envio quando o tipo é `servicos` ou `digital`; `select nome, ativa from public.sequencias` → 3 linhas, com "Link enviado e não pago" em `false` se `pagamento = nenhum`.

## Perguntas
1. Depois de quantas horas sem resposta a atendente retoma a conversa? **6 h** (padrão) / **12 h** / **24 h**. Grave em `configuracoes.horas_sem_resposta_para_regua`.
2. Só em horário comercial? **Sim** (padrão, usa `horario_inicio/fim`) / **Qualquer hora**. Grave em `sequencias.respeitar_horario`.
3. Sair do modo de teste agora? **Sim, atender todo mundo** / **Ainda não** (só o telefone de teste). Grave `configuracoes.modo_teste`.

## Aplicar
1. Banco: `templates/migrations/0006_regua.sql` pelo MCP + arquivo em `supabase/migrations/`, **com os objetivos já ajustados ao `negocio.tipo`** (seção acima). Confira `select count(*) from sequencias` → 3 e `select count(*) from sequencia_passos` → 8.
2. Função: `regua-tick` de `templates/functions/`. Config.toml. `VERSAO` nova. Republique também `whatsapp-entrada` e `asaas-webhook`? Não precisa: elas já chamam `cancelar_regua` tolerando ausência; agora a função existe.
3. Front: copie `templates/src/**` para `src/**` mantendo a árvore: `routes/_app/regua.tsx` sobrescreve o placeholder da etapa 1 (rota `/regua`, tela dentro do arquivo), `components/regua/*`, `types/regua.ts`. `bun run build` e `bunx tsc --noEmit` verdes. A tela Conversas já tem Assumir/Devolver desde a etapa 2.

## Publicar
Commit `sdr: etapa 06 regua`, push, sync, republicação condicional de `regua-tick`, prova `?ping=1`.

## Verificar
1. `select jobname, schedule from cron.job where jobname='sdr-regua-tick'` → `*/15 * * * *`.
2. Inscrição forçada para teste, pelo MCP: pegue o lead de teste, `update leads set objecao='preco', etapa='em_qualificacao', ultima_mensagem_em = now() - interval '7 hours', ultima_resposta_agente_em = now() - interval '7 hours' where id='<id>'`; `select public.chamar_funcao('regua-tick','{}'::jsonb)`; espere 20 s; `select sequencia_id, passo_atual, proximo_envio_em, status from inscricoes_regua where lead_id='<id>'` → ativa na sequência Preço; lead em `em_nutricao`.
3. Envio forçado: `select public.chamar_funcao('regua-tick', jsonb_build_object('inscricao_id','<inscricao>','forcar',true))`; espere 20 s; `select autor, conteudo from mensagens where lead_id='<id>' order by criado_em desc limit 1` → `regua`, texto citando parcelamento com números reais das condições; evento `regua_enviada`.
4. Cancelamento: mande "ok, vou pensar" pelo simulador (`chamar_funcao('agente-sdr', ... simulador true)`)? Não: o cancelamento por resposta acontece em `whatsapp-entrada`. Peça à pessoa para responder a mensagem da régua do celular de teste, e confira `status='cancelada', motivo_cancelamento='respondeu'` e lead de volta a `em_qualificacao`.
5. Opt-out: "para de mandar" do celular → `nao_contatar=true`, inscrição cancelada com `opt-out`.
6. Peça: abrir Régua e ver as três sequências, e Conversas › Assumir conversa / Devolver para a IA.

## Critério de saída
Inscrição automática por motivo, passo escrito pela IA com dados reais, cancelamento ao responder e opt-out funcionando, botão "Enviar passo agora" na tela.

## Mensagem ao cliente
"Quem parar de responder recebe até três mensagens da atendente, escritas a partir da conversa, no horário da loja, e para na hora se a pessoa responder ou pedir para parar. Se você tirou o modo de teste, a atendente já está atendendo todo mundo. Para ver como está indo: Painel."
