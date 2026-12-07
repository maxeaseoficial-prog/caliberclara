---
name: sdr-02-canal-evolution
description: Etapa 2 do SDR Kit, canal WhatsApp pela Evolution API. Conexão inteira pela tela (instância, permissões, webhook, QR ou código), histórico de 24 h, áudio transcrito, foto descrita, figurinha e documento guardados, avatar e nome do contato, fila de agrupamento, tela Conversas com Assumir/Devolver.
---

# Etapa 2 · Canal WhatsApp (Evolution API)

## Pré-condições
- Etapa 01 concluída. `ambiente.url_funcoes` preenchido (a pessoa abriu o app e entrou).
- A pessoa tem um servidor Evolution API (v2) com URL e chave global. Se não tiver, explique em 3 linhas: "é o serviço que faz a ponte com o WhatsApp. O caminho mais curto é assinar na Cloudfy (cloudfy.host/br): em minutos a URL e a chave chegam no seu e-mail, sem instalar nada, com sete dias grátis. Também dá para instalar por conta própria (template Evolution API no Railway)". Não avance sem a URL e a chave.
- Um número de WhatsApp dedicado (chip ou WhatsApp Business) para ser o número da loja. Avise: número recém-criado mandando muitas mensagens pode ser bloqueado pelo WhatsApp; o kit limita o ritmo, mas comece com poucos contatos.

## Escolhas que mudam esta etapa

| Escolha | O que muda aqui |
|---|---|
| `canal` | **pré-condição**: esta etapa só roda com `canal = evolution`. Com `zernio`, rode `sdr-02-canal-zernio`. Com `simulador`, **nenhuma das duas roda**: a etapa 01 já entregou Conversas com o Simulador e o aviso "conecte um número quando quiser" em Configurações › WhatsApp; vá direto para a etapa 03 |
| `audio` | `false` → não peça a chave da OpenAI e a `midia-processar` grava "[áudio recebido]" sem transcrever |
| `negocio.tipo` | nada: canal é adaptador, não sabe o que a loja vende |
| `alcance`, `equipe`, `pagamento`, `visual`, `atendente`, `modelo_ia` | nada aqui |

### `audio = false`

1. **Pule a pergunta 3.** Nenhuma chave da OpenAI é pedida nesta etapa, e `openai/chave` fica sem valor no cofre.
2. **`supabase/functions/midia-processar/index.ts`**: no ramo `if (tipo === "audio")`, troque o `try/catch` inteiro por uma linha — `conteudo = "[áudio recebido]";`. Não chame `transcreverAudio` e **não registre evento `erro`**: com áudio desligado, não transcrever é a escolha do cliente, não uma falha. Tire `transcreverAudio` do `import` da linha 8 (`descreverImagem` continua: foto segue sendo descrita pelo modelo do Lovable, que não precisa de chave da OpenAI).
3. **Conferir:** `deno check --no-lock supabase/functions/midia-processar/index.ts` verde; depois de publicar, peça um áudio do telefone de teste e confira `select tipo, conteudo from public.mensagens order by criado_em desc limit 1` → `audio | [áudio recebido]`, e `select count(*) from public.lead_eventos where tipo='erro' and descricao ilike '%ranscri%'` → 0.
4. **Diga ao cliente em uma linha:** "áudio fica guardado mas não vira texto; quando quiser ligar a transcrição, me peça — é só cadastrar uma chave da OpenAI em Configurações › Integrações."

## Perguntas (AskUserQuestion, uma por vez)
1. URL do servidor Evolution (descrição: "algo como https://evolution.suaempresa.com, sem barra no fim"). Grave: `select public.set_integracao_chave('evolution','url','<valor>')`.
2. Chave de API global (descrição: "no painel do seu Evolution, AUTHENTICATION_API_KEY ou 'Global API Key'"). Grave: `set_integracao_chave('evolution','chave',...)`. Lembre a linha sobre o histórico da conversa.
3. **Só se `escolhas.audio` for `true`** e a OpenAI ainda não estiver configurada: chave da OpenAI (descrição: "platform.openai.com › API keys › Create new secret key; usada só para transcrever áudio"). Grave em `openai/chave`.
4. Telefone de teste (o celular da própria pessoa, com DDI, ex. 5548999990000). Grave em `configuracoes.telefone_teste`; `modo_teste` fica `true` até a etapa 6 (só esse número conversa com a atendente enquanto isso).

## Aplicar
1. **Banco.** Aplique `templates/migrations/0002_canal.sql` pelo MCP e grave em `supabase/migrations/<timestamp>_sdr_02_canal.sql`.
2. **Funções.** Copie `templates/functions/*/index.ts` para `supabase/functions/<nome>/index.ts`: `evolution-conectar`, `whatsapp-entrada`, `midia-processar`, `historico-importar`, `fila-tick`, `whatsapp-envio`. Garanta `supabase/functions/_shared/*.ts` atualizado a partir de `.claude/sdr-kit/_shared/functions/_shared/`. Acrescente ao `supabase/config.toml` os blocos de `templates/config.toml.fragmento`.
3. **Marcador de versão.** Em cada função copiada, defina `const VERSAO = "<AAAAMMDD-HHMM>"` (mesma para todas desta publicação) e anote em `.sdr/estado.json` → `versoes_publicadas`.
4. **Front.** Copie `templates/src/**` para `src/**` mantendo a árvore: `routes/_app/conversas.tsx` (tela Conversas com aba Simulador; `validateSearch` lê `?lead=` e `?aba=simulador`) e `routes/_app/configuracoes.tsx` (`?aba=`) **sobrescrevem os placeholders** da etapa 1; `components/whatsapp/ConexaoWhatsApp.tsx`, `components/integracoes/PainelIntegracoes.tsx`, `components/conversas/*`, `components/configuracoes/*`, `hooks/*`, `lib/persona-padrao.ts` (`lib/plataforma.ts` e `types/sdr.ts` já vieram na etapa 1). Nada a registrar: o plugin regenera `routeTree.gen.ts`. `bun run build` e `bunx tsc --noEmit` verdes. Detalhes: `templates/src/ROTAS.md`.
5. Se houver `deno`: `deno check --no-lock supabase/functions/*/index.ts` verde antes de commitar.

## Publicar
- Commit `sdr: etapa 02 canal evolution` com caminhos explícitos. Push. Confirme que o Lovable recebeu (`read_file` de `supabase/functions/whatsapp-entrada/index.ts` contém o `VERSAO`).
- Republicação (uma mensagem só ao agente do Lovable, pelo MCP, editor fechado): "Confirme que os arquivos supabase/functions/{evolution-conectar,whatsapp-entrada,midia-processar,historico-importar,fila-tick,whatsapp-envio}/index.ts contêm a string `<VERSAO>`. Se todos contiverem, publique essas seis funções exatamente como estão no código, sem alterar nada, e aplique o config.toml. Se algum não contiver, não publique nada e me diga qual." Se a resposta disser que não contém, o sync não puxou: espere 1 minuto, confira de novo com `read_file`, e repita.
- **Prova por fora:** `curl -s "$VITE_SUPABASE_URL/functions/v1/whatsapp-entrada?ping=1"` → `{"versao":"<VERSAO>"}`. Idem para `whatsapp-envio` e `fila-tick`. Sem isso, não conclua.

## Verificar
1. `select jobname, schedule from cron.job where jobname='sdr-fila-tick'` → 1 linha.
2. Peça à pessoa: abrir o app › Configurações › WhatsApp › **Testar servidor** (deve dizer "servidor respondeu") › **Conectar número** › ler o QR com o celular da loja (Dispositivos conectados › Conectar dispositivo). Se ela só tiver o próprio celular, **Conectar por código**.
3. `select status, numero, historico_importado, historico_conversas from public.whatsapp_instancias` → `conectado`, número preenchido; `historico_importado=true` em até 1 minuto.
4. Peça: do telefone de teste, mandar "oi" para o número da loja, depois um áudio curto e uma foto. Confira: `select tipo, conteudo, autor, origem from public.mensagens order by criado_em desc limit 5` → texto, `[áudio] ...` com `audio = true` ou `[áudio recebido]` com `audio = false`, `[imagem] ...`; e `select nome, avatar_url from public.leads where telefone='<telefone_teste>'`.
5. Confira que voltou "Recebi sua mensagem, já te respondo" no celular (é o `agente-sdr` provisório até a etapa 3). Se não voltou: `select * from public.lead_eventos where tipo='erro' order by criado_em desc limit 3` e `sdr-socorro`.

## Critério de saída
Instância conectada pela tela, histórico importado, texto/áudio/foto entrando em `mensagens` (com transcrição se `audio = true`, com "[áudio recebido]" se `false`) e descrição da foto, resposta automática saindo.

## Mensagem ao cliente
"Seu WhatsApp está conectado. Abra Conversas: as conversas de ontem já estão lá, e o que chegar agora aparece na hora. Na próxima etapa a atendente começa a responder de verdade."
