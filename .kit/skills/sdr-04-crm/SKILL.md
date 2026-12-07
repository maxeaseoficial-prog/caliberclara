---
name: sdr-04-crm
description: Etapa 4 do SDR Kit. Inteligência do CRM depois de cada resposta, com sentimento, objeção, resumo, próxima ação, score calculado no backend, etapa automática, linha do tempo e lista "precisa de humano" no Painel.
---

# Etapa 4 · Inteligência do CRM

## Pré-condições
Etapa 03 concluída (o agente responde com ferramentas).

## Escolhas que mudam esta etapa

| Escolha | O que muda aqui |
|---|---|
| `equipe` | só o **texto** da lista "Precisa de você" (Painel) e o motivo que `painel-resumo` devolve → abaixo |
| `atendente.nome` | a frase de lista vazia do Painel cita a atendente pelo nome |
| `negocio.tipo`, `alcance`, `canal`, `audio`, `pagamento`, `modelo_ia`, `visual` | nada: a inteligência do CRM é igual para todo mundo |

### Texto da lista "Precisa de você" (`equipe`)

1. **`src/routes/_app/painel.tsx`**, seção "Precisa de você":
   - a frase de lista vazia é `"Nenhuma conversa esperando por você. A Lia está dando conta."` — troque `Lia` por `escolhas.atendente.nome` (isso vale para os três valores de `equipe`);
   - `equipe = vendedores`: título "Precisa de uma pessoa" e frase vazia "Nenhuma conversa esperando. A `<nome>` está dando conta.";
   - `equipe = so_eu`: mantenha "Precisa de você";
   - `equipe = nenhuma`: título "Marcados para atendimento manual" e frase vazia "Nenhuma conversa marcada. A `<nome>` está dando conta."
2. **`supabase/functions/painel-resumo/index.ts`**, função `motivoHumano`: o primeiro ramo devolve `"Atendimento transferido para uma pessoa"`. Com `equipe = so_eu` troque por `"Esperando você"`; com `equipe = nenhuma`, por `"Marcado para atendimento manual"`. Com `vendedores`, fica como está.
3. **Nada de tabela nova:** `equipe` não muda schema aqui. Quem cria `vendedores` é a etapa 07.
4. **Conferir:** `bun run build` e `bunx tsc --noEmit` verdes; peça à pessoa para abrir o Painel e ler o título e a frase da lista — têm que bater com a escolha e citar a atendente pelo nome certo.

## Perguntas
1. Quando avisar uma pessoa da loja? **Cliente frustrado ou quente com objeção** (padrão) / **Só quando pedir humano** / **Sempre que ficar quente**. Ajuste a regra da lista "precisa de humano" em `painel-resumo` se não for a padrão.

## Aplicar
1. Copie `templates/functions/analisar-conversa/index.ts` e `templates/functions/painel-resumo/index.ts` para `supabase/functions/`. Config.toml do fragmento. `VERSAO` nova.
2. Front: a etapa 1 já instalou `src/routes/_app/crm.tsx` e `src/routes/_app/painel.tsx`; confira que o Painel chama `painel-resumo` e que o card do CRM mostra temperatura, score, sentimento e resumo (se a etapa 1 instalou uma versão mais simples, substitua pelos arquivos de `.claude/skills/sdr-01-fundacao/templates/src/routes/_app/` e `components/crm/`).
3. Slide do score (para a pessoa entender o número): +15 informou produto, +10 preço, +15 estoque, +20 pagamento, +10 cidade, +25 pediu link, +urgência, +intenção, −10 sentimento negativo, −15 "só olhando"; pago = 100; frio <35, morno 35–69, quente ≥70. Está no `docs/arquitetura.md`.

## Publicar
Commit `sdr: etapa 04 crm`, push, sync, republicação condicional de `analisar-conversa` e `painel-resumo`, prova `?ping=1`.

## Verificar
1. Simulador pelo MCP (mesmo lead de teste da etapa 3): mande em sequência "pra academia, algo até 200", "tem em estoque? quanto fica no pix", "sou de Florianópolis" (uma `chamar_funcao` por mensagem, 15 s entre elas). Depois: `select score, temperatura, sentimento, objecao, resumo_ia, proxima_acao, etapa from leads where id='<id>'` → score ≥ 50, `qualificado`, resumo em até 4 linhas.
2. `select tipo, dados from lead_eventos where lead_id='<id>' and tipo in ('score_alterado','etapa_alterada','temperatura_alterada') order by criado_em`.
3. `select public.chamar_funcao('painel-resumo','{}'::jsonb)` não serve (exige usuário); peça à pessoa para abrir o Painel e ver os números e a lista de quem precisa de gente — com o título e a frase da escolha de `equipe`, citando a atendente pelo nome escolhido.

## Critério de saída
Card do lead de teste com sentimento, resumo, score e etapa `qualificado`, sem ninguém tocar.

## Mensagem ao cliente
"Abra o CRM: o card do lead de teste mostra sentimento, resumo e score, e andou de coluna sozinho. Clique nele para ver a linha do tempo de tudo que a atendente fez."
