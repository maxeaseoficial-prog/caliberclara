---
name: sdr-verificar
description: Verifica o SDR Kit instalado num projeto Lovable por fora, sem confiar em ninguém. Schema do banco contra as migrations do repo, versão publicada de cada função contra o código, agendamentos, cofre, ambiente e sync do GitHub.
---

# /sdr verificar

Cada item devolve ✓ ou ✗ com o motivo. Não corrija nada aqui: liste, e ofereça `sdr-socorro` para o que falhou. Grave o resultado em `.sdr/estado.json` → `ultima_verificacao`.

A verificação compara o app com **duas** fontes: o código do repo (itens 1 a 6) e `.sdr/escolhas.json` (item 7). O que o cliente escolheu tem que estar no app, e o que ele **não** escolheu não pode estar.

## 1. Sync do GitHub
`git log -1 --format=%H` local e no remoto (`git ls-remote origin HEAD`). Depois `read_file` pelo MCP de um arquivo alterado no último commit e compare com o local. Diferente → "o Lovable não puxou o commit X".

## 2. Schema vivo × migrations
- Tabelas esperadas (das migrations em `supabase/migrations/*sdr*`): `grep -hoE 'create table if not exists public\.[a-z_]+' supabase/migrations/*.sql | sort -u`.
- Tabelas vivas: `select table_name from information_schema.tables where table_schema='public' order by 1`.
- Faltando no banco → aplicar a migration. Sobrando no banco (tabela que nenhuma migration cria) → "DDL fora de migration": gerar o arquivo agora.
- Funções SQL esperadas: `buscar_produtos, registrar_evento, set_integracao_chave, integracoes_status, get_integracao_chave, registrar_ambiente, chamar_funcao, agendar_processamento, reivindicar_fila, cancelar_regua, garantir_sequencias` (as duas últimas só a partir da etapa 6) e `garantir_gatilhos, proximo_vendedor, devolver_para_ia, transferencias_abertas` (etapa 7): `select proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where nspname='public'`.
- Privilégio que não pode existir: `select has_function_privilege('authenticated','public.get_integracao_chave(text,text)','EXECUTE')` → tem que ser `false`.
- RLS: `select tablename from pg_tables where schemaname='public' and rowsecurity=false` → vazio.

## 3. Funções publicadas × código
Para cada `supabase/functions/<nome>/index.ts` do repo: `grep -o 'VERSAO = "[^"]*"'` e `curl -s "$VITE_SUPABASE_URL/functions/v1/<nome>?ping=1"`. Diferente ou 404 → "função <nome> não publicada na versão do código".

## 4. Agendamentos
`select jobname, schedule, active from cron.job where jobname like 'sdr-%'` → `sdr-fila-tick` (10 s) e, a partir da etapa 6, `sdr-regua-tick` (*/15). `select status, count(*) from cron.job_run_details where start_time > now() - interval '1 hour' group by 1` → sem `failed` em série.

## 5. Ambiente e cofre
- `select url_funcoes from ambiente` → igual a `VITE_SUPABASE_URL + '/functions/v1'`.
- `select * from integracoes_status()` → `evolution` (url, chave) configuradas se o canal é Evolution; `openai/chave` se áudio ligado; `asaas` a partir da etapa 5.
- `select status, numero from whatsapp_instancias` → `conectado` (a partir da etapa 2). A partir da etapa 7 pode haver mais de uma linha: a da loja é a de `vendedor_id null`; as de `vendedor-<slug>` são dos vendedores.

## 6. Saúde da operação (últimas 24 h)
- `select count(*) from mensagens where direcao='entrada' and criado_em > now()-interval '24 hours'` e o mesmo para `autor='agente'`.
- `select tipo, descricao, count(*) from lead_eventos where tipo='erro' and criado_em > now()-interval '24 hours' group by 1,2 order by 3 desc limit 10`.
- `select count(*) from fila_processamento where processar_em < now() - interval '2 minutes'` → 0 (fila travada se > 0).

## 7. O app × `escolhas.json`

O app tem que ser **o que o cliente escolheu**, não o kit inteiro. Leia `.sdr/escolhas.json` e confira cada linha. Falha aqui não é bug do Lovable: é etapa aplicada fora do plano ou escolha que não foi aplicada.

**7.1 Etapa fora do plano não deixa rastro.** Para cada etapa que **não** está em `escolhas.etapas_planejadas`, nenhuma das suas tabelas pode existir e nenhuma das suas rotas pode estar no menu:

| Etapa | Tabelas que não podem existir | Rota / item de menu |
|---|---|---|
| `02-canal-evolution` | `whatsapp_instancias`, `fila_processamento` | Configurações › WhatsApp com QR |
| `02-canal-zernio` | `zernio_templates` | — |
| `05-fechamento` | `pedidos`, `pedido_itens`, `pagamentos`, `envios` | `/pedidos` |
| `06-regua` | `sequencias`, `sequencia_passos`, `inscricoes_regua` | `/regua` |
| `07-equipe` | `vendedores`, `gatilhos_transferencia`, `transferencias` | `/equipe` |

- Tabelas: `select table_name from information_schema.tables where table_schema='public' order by 1` (ou `select to_regclass('public.<tabela>')` uma a uma) → **✗ "tabela órfã: etapa fora do plano"** para cada uma que aparecer.
- Menu: `grep -n 'rota: "/' src/components/layout/BarraLateral.tsx` → nenhuma rota de etapa fora do plano; `ls src/routes/_app/` → nenhum arquivo de rota de etapa fora do plano (nem placeholder). **✗ "item de menu leva a uma tela que não existe"**.
- Ao contrário também vale: etapa **no** plano e já concluída em `.sdr/estado.json` sem a tabela → ✗ já pego no item 2.

**7.2 Acento e tema.** Com `.claude/skills/sdr-01-fundacao/templates/paletas.json` na mão:

- `grep -nE '^\s+--primary:|^\s+--primary-foreground:|^\s+--ring:' src/styles.css` → os hexes de `acentos.<escolhas.visual.acento>` (ou o hex do cliente). ✗ se for `#35d49a` e o acento escolhido não for menta.
- `grep -n 'color-scheme' src/styles.css` → `dark` com `visual.estilo = noturno`, `light` com `claro`.
- `grep -nE '^\s+--quente:|^\s+--morno:|^\s+--frio:|^\s+--humano:|^\s+--regua:' src/styles.css` → **exatamente** `#ff8a5b`, `#f5c451`, `#6fa8ff`, `#c792ea`, `#e2a23b`. Semântica alterada é ✗: cor que significa coisa não se troca por gosto.

**7.3 Persona e modelo.** `select left(persona_agente, 160), modelo_ia from public.configuracoes` → a persona começa com `escolhas.atendente.nome` e cita `escolhas.negocio.empresa`; `modelo_ia` = `escolhas.modelo_ia`. ✗ se ainda estiver "Lia" e o cliente escolheu outro nome, ou se a persona citar um termo de `vocabulario.<negocio.tipo>.termos_proibidos` (frete, prazo de envio, rastreio, estoque em `servicos`/`digital`).

**7.4 Tipo de negócio.** Com `negocio.tipo` diferente de `produtos`:

- `grep -n 'TableHead' src/components/catalogo/TabelaProdutos.tsx` → sem `Estoque` nem `Prazo`; `grep -n '"estoque"\|"prazo_envio_dias"\|"peso_gramas"' src/components/catalogo/camposImportacao.ts` → nada.
- `select count(*) from public.produtos where estoque <= 0` → 0.
- `grep -rn 'frete\|rastreio' supabase/functions/_shared/ferramentas-fechamento.ts` (se a etapa 05 estiver no plano) → só o que sobrou de nome de coluna; `select to_regclass('public.envios')` → `null`.

**7.5 Canal, áudio, pagamento, equipe.**

| Escolha | Prova |
|---|---|
| `canal = simulador` | `select count(*) from public.whatsapp_instancias` dá erro de tabela inexistente **e** `/conversas` tem a aba Simulador (`grep -n Simulador src/routes/_app/conversas.tsx`) |
| `audio = false` | `select campo, configurada from public.integracoes_status() where provedor='openai'` → nada configurado; `grep -n transcreverAudio supabase/functions/midia-processar/index.ts` → nenhuma linha |
| `pagamento = nenhum` | não existe `supabase/functions/asaas-webhook/`; `select count(*) from public.pagamentos` → 0; `grep -n gerarLinkPagamento supabase/functions/_shared/ferramentas-fechamento.ts` → não aparece no array exportado |
| `equipe = so_eu` | `select count(*) from public.vendedores` → 0 e `select count(*) from public.gatilhos_transferencia` → 7 |
| `equipe = nenhuma` | `select to_regclass('public.transferencias')` → `null`, mas `transferir_para_humano` continua marcando: `select count(*) from public.leads where atendimento_humano` roda sem erro |

**7.6 O que o cliente escolheu e não existe.** Compare `escolhas.json` com `.sdr/estado.json` → `proximos_passos`. Toda limitação declarada (outro provedor de pagamento, entrega automática de acesso digital, agenda de serviços) tem que estar lá escrita. ✗ se você achar uma limitação que ninguém registrou.

## Saída
Tabela ✓/✗ por item (incluindo cada linha do item 7), três linhas de diagnóstico e a lista do que `sdr-socorro` resolve. Se o item 7 falhar, diga qual **escolha** não chegou ao app e qual etapa reconstruir (`/sdr <etapa>`), não qual arquivo mexer.
