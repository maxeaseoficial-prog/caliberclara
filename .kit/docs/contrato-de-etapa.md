# Contrato de etapa do SDR Kit

Toda skill `sdr-NN-*` obedece ao mesmo contrato. É o que torna o kit previsível para o cliente e verificável pelo Claude.

## 1. Pré-condições
Lista do que precisa existir antes (etapa anterior concluída no `.sdr/estado.json`, integração configurada no cofre, repo limpo). Se faltar, a skill diz o que falta e para.

## 2. Perguntas ao cliente
Só o que muda o resultado. Cada pergunta é uma chamada `AskUserQuestion` com opções concretas e uma opção "Outro". Chave de API é sempre pedida com o link e o caminho do menu na descrição, e é gravada no cofre pelo MCP na hora (`select public.set_integracao_chave('provedor','campo','valor')`). Nunca em arquivo, nunca repetida de volta.

## 3. Aplicar
- **Banco:** aplicar o SQL do template pelo MCP oficial do Lovable (`query_database`, uma chamada por arquivo, sem `ROLLBACK`), e gravar o mesmo arquivo em `supabase/migrations/<timestamp>_<nome>.sql` no mesmo commit.
- **Funções de backend:** copiar `templates/functions/<nome>/index.ts` para `supabase/functions/<nome>/index.ts` e `_shared/*.ts` para `supabase/functions/_shared/`. Registrar em `supabase/config.toml` (`verify_jwt = false` nas que recebem webhook ou chamada interna).
- **Front:** copiar `templates/src/**` para `src/**` mantendo a árvore; as telas são rotas por arquivo em `src/routes/` (a etapa 1 traz o layout `_app` e o menu, as seguintes só sobrescrevem o placeholder da sua rota). O projeto que o Lovable cria hoje é TanStack Start: React 19, `@tanstack/react-router` com rotas em `src/routes/` (`routeTree.gen.ts` gerado no build, nunca editado à mão), `@tanstack/react-start`, Vite, Tailwind v4, shadcn em `@/components/ui`, `sonner`, `@tanstack/react-query`, `@/integrations/supabase/client`, `lucide-react`, `bun` (com `bun.lock` versionado). Não existe `react-router-dom`, `App.tsx` nem `src/pages/`. Verificação: `bun run build` e `bunx tsc --noEmit` sem erro.
- Adaptar nomes de loja, nicho e persona ao que o cliente respondeu. Nunca renomear tabela, campo, função ou etapa do funil: o vocabulário é o mesmo em todo o kit.

## 4. Publicar
1. `git add <arquivos explícitos>` (nunca `-A`), commit com mensagem `sdr: etapa N <nome>`, push.
2. Front e migrations: o sync do GitHub leva. Confirmar que o commit chegou (`get_diff`/`read_file` pelo MCP ou preview).
3. Função de backend: pedir ao agente do Lovable pelo MCP (`send_message`) com pedido **condicional**: "confirme que `supabase/functions/<nome>/index.ts` contém `<marcador único desta versão>`; se contiver, republique exatamente como está, sem alterar nada; se não contiver, não republique e me avise". Editor do Lovable fechado, senão a fila fica pausada.
4. **Prova por fora, obrigatória:** chamar a função com um discriminador (ex.: `GET .../functions/v1/<nome>?ping=1` devolve `{versao: "<marcador>"}`). Toda função do kit expõe `?ping=1` com a sua versão. Sem prova, a etapa não conclui.

## 5. Verificar
Consultas pelo MCP que provam o resultado (tabelas existem, seed presente, cron agendado, função responde). Cada skill lista as suas. Resultado vai para `.sdr/estado.json` com `concluida_em` e as provas.

## 6. Critério de saída e mensagem ao cliente
Uma frase do que ele vai ver e onde clicar ("abra o app em Catálogo e importe o CSV"). Se algo ficou de fora, dizer o quê e por quê.

## Convenções de código
- Funções em Deno/TypeScript, `Deno.serve`, imports dos helpers em `../_shared/*.ts`. Sempre: `preflight`, `?ping=1`, `json()` com CORS, `try/catch` que registra `lead_eventos` em falha e devolve 200 em webhooks de terceiros.
- Chaves só pelo cofre (`chave(db, provedor, campo)`). `Deno.env` só para `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `LOVABLE_API_KEY`.
- Chamada interna entre funções: `chamarFuncao(db, nome, corpo)` com `x-token-interno`; a função chamada valida com `exigirInterno`.
- Texto para WhatsApp: `limparParaWhatsApp` antes de enviar. Sem markdown.
- Toda ação do agente gera `lead_eventos` (tipo curto em snake_case: `ferramenta_chamada`, `etapa_alterada`, `score_alterado`, `regua_enviada`, `erro`).
- Front em português, sem termo técnico na tela. Estados vazios explicam o próximo clique.
