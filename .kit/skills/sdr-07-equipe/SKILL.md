---
name: sdr-07-equipe
description: Etapa 7 do SDR Kit: vendedores, gatilhos de transferência, instância de WhatsApp do vendedor e briefing da IA
---

# Etapa 7 · Equipe: transferência para vendedor

A atendente virtual passa o bastão para uma pessoa quando um **gatilho** dispara (cliente pediu alguém, frustrado, quente com objeção, problema depois de pagar, valor alto, ferramenta falhando) ou quando alguém da loja manda pela tela. O vendedor da vez (rodízio) recebe no próprio WhatsApp um **briefing** escrito pela IA (quem é, o que quer, onde parou, o que fazer, tom, link para abrir). O cliente é avisado. Se o vendedor conectou o **próprio WhatsApp** no app, a primeira mensagem já sai do número dele e o cliente passa a falar direto com ele; a atendente virtual fica fora dessa conversa.

## Pré-condições
- Etapas 02, 03 e 04 concluídas (canal, agente e análise da conversa). `ambiente.url_funcoes` preenchido.
- `escolhas.equipe` é `vendedores` ou `so_eu`. Com `nenhuma`, esta etapa não roda (seção B abaixo).
- Número da loja conectado (`whatsapp_instancias` com `vendedor_id null` e `status='conectado'`): é por ele que o briefing chega ao vendedor. Com `equipe = so_eu` ou `canal = simulador` isso não se aplica: o briefing fica na tela.
- Vale com Evolution. Com Zernio como canal da loja, o briefing ao vendedor exige uma instância Evolution conectada (a Zernio não manda para número sem conversa aberta); avise se for o caso.

## Escolhas que mudam esta etapa

| Escolha | O que muda aqui |
|---|---|
| `equipe` | `vendedores` → a etapa inteira, como está descrita abaixo. `so_eu` → **seção A**. `nenhuma` → **a etapa não roda** (seção B) |
| `canal` | com `zernio`, o briefing ao vendedor exige uma instância Evolution conectada (já está nas pré-condições). Com `simulador` não existe canal: o briefing fica só na tela, como em `so_eu` |
| `negocio.tipo`, `alcance`, `audio`, `pagamento`, `modelo_ia`, `visual`, `atendente.*` | nada aqui |

**Antes de recopiar `_shared`:** leia `.sdr/estado.json` → `adaptacoes` e reaplique as edições das etapas 03 e 05 em `supabase/functions/_shared/*.ts` depois de copiar os helpers novos por cima. Registre as desta etapa lá também.

### A · `equipe = so_eu`

A transferência inteira continua: gatilhos, aviso ao cliente, briefing escrito pela IA, pausa do agente. O que sai é a **equipe**.

1. **Perguntas:** faça só a 2 (quais gatilhos ligar) e a 4 (endereço do app). Pule a 1 (cadastro de vendedores) e a 3 (WhatsApp do vendedor). **Não crie nenhum vendedor**: `select count(*) from public.vendedores` fica 0.
2. **Banco:** aplique `templates/migrations/0008_equipe.sql` inteiro. As tabelas nascem iguais; `vendedores` fica vazia e as transferências saem com `vendedor_id` nulo — o `transferir` já trata isso (`proximo_vendedor()` devolve nulo e o fluxo segue).
3. **Helpers:** em `supabase/functions/_shared/transferencia.ts`, apague a linha `if (!vendedor) await registrarEvento(db, lead.id, "erro", "Transferência sem vendedor: …")`. Com `so_eu`, não ter vendedor é o desenho, não uma falha: manter essa linha enche a linha do tempo de erro falso. Registre a edição em `estado.adaptacoes`.
4. **Briefing:** ele **não sai por WhatsApp** (não há para quem mandar) e aparece na tela: completo no `PainelTransferencia` em Conversas e resumido em "Transferências abertas" no Painel. `enviarBriefingAoVendedor` já devolve `false` sem vendedor; nada a mudar.
5. **Front:** copie `routes/_app/equipe.tsx`, `components/equipe/Gatilhos.tsx`, `components/equipe/useEquipe.ts`, `components/transferencias/TransferenciasAbertas.tsx`, `components/conversas/PainelTransferencia.tsx`, `lib/equipe.ts` e `types/equipe.ts`. **Não copie** `components/equipe/{Vendedores,DialogoVendedor,ConexaoVendedor}.tsx`; apague de `equipe.tsx` a seção Vendedores e os imports desses três. No menu (`BarraLateral.tsx`), o rótulo do item vira **"Transferências"** (a rota continua `/equipe`). No `PainelTransferencia`, o popover de transferir perde o seletor de vendedor e manda só `{ acao: "transferir", lead_id, motivo }`; troque "Transferir para um vendedor" por "Assumir esta conversa" e o texto "A `<nome>` avisa o cliente, manda o briefing ao vendedor e para de responder" por "A `<nome>` avisa o cliente, monta o briefing aqui e para de responder".
6. **Conferir:** `select count(*) from public.vendedores` → 0; pelo Simulador, "quero falar com alguém" → `select status, vendedor_id, briefing from public.transferencias where lead_id='<id>'` → `aberta`, `vendedor_id` nulo, briefing preenchido; `select count(*) from public.lead_eventos where lead_id='<id>' and tipo='erro'` → 0; a tela Conversas mostra o briefing e os botões Assumir / Devolver / Encerrar.
7. **Mensagem ao cliente:** "Quando um cliente pedir uma pessoa, reclamar depois de pagar ou ficar travado, a atendente para de responder, avisa o cliente e monta para você um resumo do que ele quer e o que fazer. Ele aparece na conversa e no Painel, em Transferências abertas."

### B · `equipe = nenhuma`

**Esta etapa não roda.** Não aplique a migration 0008, não copie as funções nem o front, e `/equipe` não vira item de menu nem placeholder (etapa 01, seção C).

O que continua funcionando sem ela, e é isso que você diz ao cliente:

- a ferramenta `transferir_para_humano` existe e **marca o lead**: `leads.atendimento_humano = true`, evento `transferido_humano` na linha do tempo e o agente para de responder naquele cliente (`transferirSemEquipe` no `_shared/transferencia.ts` cuida disso sem a tabela `transferencias`);
- a lista do Painel mostra quem está marcado (etapa 04, com o texto de `equipe = nenhuma`);
- Conversas › Devolver para a IA volta o lead para o agente.

**Conferir:** `select to_regclass('public.transferencias')` → `null`; pelo Simulador, "quero falar com alguém" → `select atendimento_humano from public.leads where id='<id>'` → `true`, `select tipo from public.lead_eventos where lead_id='<id>' order by criado_em desc limit 1` → `transferido_humano`, e a próxima mensagem do cliente **não** acorda o agente.

**Diga em uma linha:** "sem equipe cadastrada, a atendente marca a conversa e para; ela aparece na lista do Painel. Quando você tiver vendedores, me peça `/sdr 07` e eu ligo o rodízio, o briefing no WhatsApp deles e a reatribuição."

## Perguntas (AskUserQuestion, uma por vez)
1. **Vendedores** (só com `equipe = vendedores`)**:** nome e WhatsApp (com DDD) de cada um, na ordem de preferência do rodízio. Grave: `insert into public.vendedores (nome, telefone, ordem) values ('Rafael','5548999990001',10), ...` (telefone só dígitos, com 55). Sem vendedor cadastrado, a transferência acontece mesmo assim, mas o lead fica sem dono e a linha do tempo registra um `erro` pedindo o cadastro.
2. **Quais gatilhos ligar:** **Todos os seis** (padrão) / **Só "Pediu uma pessoa" e "Problema depois de pagar"** / **Outro**. Desligue com `update public.gatilhos_transferencia set ativo=false where nome in (...)`. Ajustes comuns: `valor_minimo` do "Pedido de valor alto" (`parametros`), tirar a palavra "pessoa" de "Pediu uma pessoa" se estiver disparando demais (`parametros->'palavras'`).
3. **Cada vendedor conecta o próprio WhatsApp?** (só com `equipe = vendedores`) **Sim, o vendedor fala do número dele** / **Não, tudo continua pelo número da loja**. Se sim: a pessoa conecta em Configurações › Equipe › Conectar (o app chama `evolution-conectar` com `vendedor_id`, mesmo fluxo de QR ou código da loja). Avise: o número do vendedor vira uma instância na Evolution; toda conversa que chegar nele entra no CRM como lead dele, então use um número de trabalho, não o pessoal.
4. **Endereço do app** para o link "Abrir" do briefing: o front grava `configuracoes.url_app` no login; se ainda não gravou, `update public.configuracoes set url_app='https://<app>' where id=1`. Sem valor, o briefing sai sem a linha "Abrir".

## Aplicar
1. **Banco.** `templates/migrations/0008_equipe.sql` pelo MCP (uma chamada, sem `ROLLBACK`) e grave em `supabase/migrations/<timestamp>_sdr_08_equipe.sql`. Confira `select count(*) from public.gatilhos_transferencia` → 7.
2. **Compartilhado.** Atualize `supabase/functions/_shared/*.ts` a partir de `.claude/sdr-kit/_shared/functions/_shared/` (novo `transferencia.ts`; `db.ts`, `texto.ts` e `ferramentas.ts` mudaram).
3. **Funções alteradas (mesma `VERSAO` para todas):** `whatsapp-envio`, `whatsapp-entrada`, `evolution-conectar` (etapa 02), `agente-sdr` (03), `analisar-conversa`, `painel-resumo` (04). **Nova:** `templates/functions/transferencia-acao/index.ts` → `supabase/functions/transferencia-acao/index.ts`. Config.toml do fragmento.
4. **Front** (skill de front desta etapa, `src/**`): Configurações › Equipe (vendedores, gatilhos, conexão do WhatsApp do vendedor via `evolution-conectar {acao, vendedor_id}`), Painel com o bloco "Transferências abertas" (`painel-resumo.transferencias_abertas`), e na tela Conversas os botões Transferir / Assumir / Devolver / Encerrar / Reatribuir chamando `transferencia-acao`. O login grava `configuracoes.url_app = window.location.origin`.
5. Se houver `deno`: `deno check --no-lock supabase/functions/*/index.ts` verde antes de commitar.

## O que muda no comportamento (para explicar ao cliente)
- **Quem pede uma pessoa não passa pela IA:** o `whatsapp-entrada` olha o texto antes de agendar o agente; se casar com "Pediu uma pessoa" ou "Problema depois de pagar", transfere na hora e o agente não roda.
- **O agente também transfere** (ferramenta `transferir_para_humano`) e, se as ferramentas falharem `parametros.falhas` vezes na mesma resposta, transfere por "Ferramenta falhou".
- **A análise da conversa transfere** por sentimento, quente com objeção e valor alto, depois de cada resposta do agente.
- **Rodízio:** `proximo_vendedor()` escolhe quem nunca recebeu (por `ordem`) ou quem recebeu há mais tempo.
- **Aviso ao cliente:** com instância do vendedor conectada, "O Rafael vai continuar com você e te chama pelo número +55 48 ..." e a saudação sai do número dele; sem, "Uma pessoa da {loja} vai continuar com você por aqui".
- **Conversa no número do vendedor:** o que ele manda vira `humano` e assume a transferência aberta; o que o cliente manda fica com ele, o agente não é agendado. Não importa histórico do número do vendedor.
- **Lead do simulador** (telefone `5500000000…`): transferência e briefing ficam no banco e na linha do tempo; nada sai pelo WhatsApp. Para provar o envio de verdade, use o lead do telefone de teste.
- **Encerrar** = atendimento concluído: a atendente virtual volta a responder no número da loja e o vendedor continua dono do lead. **Devolver** = volta para a IA sem dono.

## Publicar
- Commit `sdr: etapa 07 equipe` com caminhos explícitos. Push. Confirme que o Lovable recebeu (`read_file` de `supabase/functions/transferencia-acao/index.ts` contém o `VERSAO`).
- Republicação condicional, uma mensagem ao agente do Lovable, editor fechado: "Confirme que os arquivos supabase/functions/{whatsapp-envio,whatsapp-entrada,evolution-conectar,agente-sdr,analisar-conversa,painel-resumo,transferencia-acao}/index.ts contêm a string `<VERSAO>`. Se todos contiverem, publique essas sete funções exatamente como estão no código, sem alterar nada, e aplique o config.toml. Se algum não contiver, não publique nada e me diga qual."
- **Prova por fora:** `curl -s "$VITE_SUPABASE_URL/functions/v1/transferencia-acao?ping=1"` → `{"versao":"<VERSAO>"}`. Idem para as outras seis. Sem isso, não conclua.

## Verificar
1. Schema: `select table_name from information_schema.tables where table_schema='public' and table_name in ('vendedores','gatilhos_transferencia','transferencias')` → 3 linhas; `select nome, tipo, ativo from public.gatilhos_transferencia order by ordem` → 7; `select proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where nspname='public' and proname in ('proximo_vendedor','devolver_para_ia','transferencias_abertas','garantir_gatilhos')` → 4.
2. Rodízio: `select public.proximo_vendedor()` → id do primeiro vendedor por `ordem`.
3. Simulador (pelo MCP, mesmo lead de teste da etapa 3, `chamar_funcao('agente-sdr', jsonb_build_object('lead_id','<id>','simulador',true,'texto','quero falar com alguém'))`; espere 20 s):
   - `select status, motivo, vendedor_id, briefing from public.transferencias where lead_id='<id>'` → `aberta`, motivo com as palavras do cliente, briefing com as linhas "🔔 Transferência", "Quer:", "Faça:".
   - `select tipo, dados->'vendedor', dados->>'aviso_cliente', dados->'briefing_json' from public.lead_eventos where lead_id='<id>' and tipo='transferido_humano'` → vendedor, aviso ("Uma pessoa da ..." ou "O Rafael vai continuar ...") e o JSON do briefing.
   - `select conteudo from public.mensagens where lead_id='<id>' and autor='agente' order by criado_em desc limit 1` → a resposta do agente é o aviso ao cliente.
   - `select atendimento_humano, vendedor_id from public.leads where id='<id>'` → `true` e o vendedor do rodízio.
4. Ao vivo (telefone de teste, número da loja): mande "quero falar com um atendente". Confira: transferência criada sem o agente responder (`select count(*) from public.fila_processamento where lead_id='<id>'` → 0), mensagem `sistema` na conversa com o aviso, e o vendedor recebeu o briefing no WhatsApp dele (`select dados from public.lead_eventos where tipo='aviso_vendedor' order by criado_em desc limit 1`).
5. Com instância do vendedor: Configurações › Equipe › Conectar (QR); `select nome, status, numero, vendedor_id from public.whatsapp_instancias` → `vendedor-<slug>` conectado. Repita o passo 4: o cliente recebe a saudação do número do vendedor (`select autor, conteudo from public.mensagens where lead_id='<id>' order by criado_em desc limit 3` → `humano`, "Oi ..., aqui é o Rafael da ..."). O vendedor responde do celular dele → `select status, assumida_em from public.transferencias where lead_id='<id>'` → `assumida`.
6. Tela: Painel mostra "Transferências abertas"; Conversas › Devolver → `select status from public.transferencias where lead_id='<id>'` → `devolvida` e `atendimento_humano=false`.

## Critério de saída
"quero falar com alguém" cria a transferência sem o agente responder, o vendedor da vez recebe o briefing no WhatsApp, o cliente recebe o aviso (e a saudação do número do vendedor, se conectado), o Painel lista a transferência e Devolver/Encerrar funcionam pela tela.

## Mensagem ao cliente
"Quando um cliente pedir para falar com alguém, reclamar depois de pagar, ficar frustrado ou estiver quente e travado, a atendente passa a conversa para o vendedor da vez, que recebe no WhatsApp dele um resumo do que o cliente quer e o que fazer. Cadastre a equipe em Configurações › Equipe; quem quiser atender do próprio número conecta o WhatsApp ali. As transferências abertas ficam no Painel."
