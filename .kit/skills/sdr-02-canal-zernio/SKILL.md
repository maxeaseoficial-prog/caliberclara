---
name: sdr-02-canal-zernio
description: Canal WhatsApp oficial pela Zernio: Embedded Signup, webhook, envio com template fora da janela de 24 h
---

# Etapa 2 · Canal WhatsApp oficial (Zernio)

Alternativa à Evolution para quem quer a API oficial da Meta: número verificado, sem QR, sem risco de banimento por aparelho pareado. A Zernio faz o Embedded Signup e expõe uma API única; o kit só fala com ela. Tudo o que entra e sai grava em `mensagens` no mesmo formato da Evolution, com `origem='zernio'`; agente, CRM e régua não sabem de canal.

Referência literal da API consultada (o que a doc confirma e o que o kit assume): `docs/zernio-api.md`.

## Pré-condições
- Etapa 01 concluída. `ambiente.url_funcoes` preenchido (a pessoa abriu o app e entrou).
- Conta na Zernio (zernio.com) em plano com o addon de Inbox. Sem ele a API de conversas responde 403 "Inbox addon required".
- Número de WhatsApp conectado na Zernio: zernio.com › Accounts › Connect › WhatsApp abre o Embedded Signup da Meta (login no Facebook da empresa, escolhe ou cria a conta WhatsApp Business, escolhe o número). Quem já usa o app WhatsApp Business no número escolhe "conectar o app existente" no mesmo fluxo (coexistência: o app continua funcionando, ver "O que muda"). Precisa de uma Meta Business, verificada ou em verificação.
- Se a etapa Evolution já foi aplicada, tudo bem: as duas convivem e `configuracoes.canal_ativo` diz quem envia. Se não foi, esta skill traz fila e bucket sozinha e reaproveita as funções neutras de canal da skill Evolution (`fila-tick`, `midia-processar`, `whatsapp-envio`).

## Escolhas que mudam esta etapa

| Escolha | O que muda aqui |
|---|---|
| `canal` | **pré-condição**: esta etapa só roda com `canal = zernio`. Com `evolution`, rode `sdr-02-canal-evolution`. Com `simulador`, **nenhuma das duas roda**: a etapa 01 já entregou Conversas com o Simulador e o aviso "conecte um número quando quiser" em Configurações › WhatsApp; vá direto para a etapa 03 |
| `audio` | `false` → não peça a chave da OpenAI e a `midia-processar` grava "[áudio recebido]" sem transcrever |
| `negocio.tipo` | nada: canal é adaptador, não sabe o que a loja vende |
| `alcance`, `equipe`, `pagamento`, `visual`, `atendente`, `modelo_ia` | nada aqui |

### `audio = false`

1. **Pule a pergunta 4.** Nenhuma chave da OpenAI é pedida nesta etapa.
2. **`supabase/functions/midia-processar/index.ts`** (a mesma função da skill Evolution): no ramo `if (tipo === "audio")`, troque o `try/catch` inteiro por `conteudo = "[áudio recebido]";`, sem chamar `transcreverAudio` e **sem** registrar evento `erro`. Tire `transcreverAudio` do `import` de `../_shared/ia.ts` (`descreverImagem` continua).
3. **Conferir:** `deno check --no-lock supabase/functions/midia-processar/index.ts` verde; depois de publicar, um áudio do telefone de teste deve virar `select tipo, conteudo from public.mensagens order by criado_em desc limit 1` → `audio | [áudio recebido]`, sem evento `erro` de transcrição.
4. **Diga ao cliente em uma linha:** "áudio fica guardado mas não vira texto; quando quiser ligar a transcrição, me peça — é só cadastrar uma chave da OpenAI em Configurações › Integrações."

## Perguntas (AskUserQuestion, uma por vez)
1. Chave de API da Zernio (descrição: "zernio.com › Settings › API keys › Create key, com permissão read-write"). Grave na hora: `select public.set_integracao_chave('zernio','chave','<valor>')`. Nunca repita a chave de volta.
2. Conta WhatsApp: **não pergunte o id**. Depois de publicar, `?instalar=1` (em Publicar) devolve as contas WhatsApp da chave: com uma só, grava sozinho; com mais de uma, pergunte qual (mostre `usuario` e `nome`) e grave `set_integracao_chave('zernio','account_id','<id>')`.
3. Template da régua (descrição: "nome e idioma de um modelo APROVADO no Gerenciador do WhatsApp para retomar conversa parada há mais de 24 h; se não tiver, responda 'ainda não'"). Com nome: `insert into public.zernio_templates (nome, idioma, corpo, aprovado, uso) values ('<nome>','pt_BR','<corpo com {{1}} e {{2}}>',true,'regua') on conflict (nome, idioma) do update set corpo=excluded.corpo, aprovado=true, uso='regua'`. Confira `parametros` (ordem das variáveis: `nome_lead`, `nome_loja`, `produto` ou um texto literal). Sem template: a migration deixa `sdr_retomada` cadastrado e não aprovado; oriente a criar esse mesmo texto em business.facebook.com › WhatsApp Manager › Modelos de mensagem (idioma pt_BR, categoria Marketing) e marque `aprovado=true` quando a Meta aprovar (o webhook `whatsapp.template.status_updated` também marca sozinho).
4. **Só se `escolhas.audio` for `true`** e a OpenAI ainda não estiver configurada: chave da OpenAI (igual à skill Evolution).
5. Telefone de teste, se `configuracoes.telefone_teste` estiver vazio (igual à skill Evolution).

## Aplicar
1. **Banco.** Aplique `templates/migrations/0003_zernio.sql` pelo MCP e grave em `supabase/migrations/<timestamp>_sdr_02_zernio.sql`. Depois: `update public.configuracoes set canal_ativo = 'zernio' where id = 1`.
2. **Funções.** Copie `templates/functions/{zernio-entrada,zernio-envio}/index.ts` para `supabase/functions/<nome>/index.ts`. Se a etapa Evolution não foi aplicada, copie também `fila-tick`, `midia-processar` e `whatsapp-envio` da skill `sdr-02-canal-evolution` (o `whatsapp-envio` delega ao `zernio-envio` quando `canal_ativo='zernio'`; o `midia-processar` tem o ramo `url_anexo` da Zernio). Garanta `supabase/functions/_shared/*.ts` atualizado a partir de `.claude/sdr-kit/_shared/functions/_shared/` (inclui `zernio.ts`). Acrescente ao `supabase/config.toml` os blocos de `templates/config.toml.fragmento`.
3. **Marcador de versão.** `const VERSAO = "<AAAAMMDD-HHMM>"` em cada função copiada (mesma para todas desta publicação); anote em `.sdr/estado.json` → `versoes_publicadas`.
4. **Front.** A integração Zernio já aparece em Configurações › Integrações (linha `zernio` de `integracoes`: chave e ID da conta) pelo `PainelIntegracoes` da skill Evolution; a tela Conversas é a mesma. Conexão por QR não se aplica: se só o canal Zernio existir, esconda `ConexaoWhatsApp` e mostre no lugar o resultado de `zernio-entrada?ping=1` e o status do webhook. Templates ficam em `zernio_templates` (sem tela nesta etapa).
5. Se houver `deno`: `deno check --no-lock supabase/functions/*/index.ts` verde antes de commitar.

## Publicar
- Commit `sdr: etapa 02 canal zernio` com caminhos explícitos. Push. Confirme que o Lovable recebeu (`read_file` de `supabase/functions/zernio-entrada/index.ts` contém o `VERSAO`).
- Republicação (uma mensagem só ao agente do Lovable, pelo MCP, editor fechado): "Confirme que os arquivos supabase/functions/{zernio-entrada,zernio-envio,whatsapp-envio,midia-processar,fila-tick}/index.ts contêm a string `<VERSAO>`. Se todos contiverem, publique essas funções exatamente como estão no código, sem alterar nada, e aplique o config.toml. Se algum não contiver, não publique nada e me diga qual." Se disser que não contém, o sync não puxou: espere 1 minuto, confira com `read_file` e repita.
- **Prova por fora:** `curl -s "$VITE_SUPABASE_URL/functions/v1/zernio-entrada?ping=1"` → `{"funcao":"zernio-entrada","versao":"<VERSAO>"}`. Idem `zernio-envio`. Sem isso, não conclua.
- **Webhook na Zernio** (só depois da prova). Pegue o token com `select token_interno from public.ambiente` pelo MCP e chame `curl -s "$VITE_SUPABASE_URL/functions/v1/zernio-entrada?instalar=1&token=<token>"`:
  - `{"ok":true,"webhook":"criado"|"atualizado"|"reativado","conta":{...}}`: pronto. O segredo de assinatura foi gerado e gravado em `zernio:webhook_secret`; a URL registrada é `.../zernio-entrada?token=<token>`.
  - `{"ok":false,"motivo":"escolha_a_conta","contas":[...]}`: pergunta 2. Grave o `account_id` e repita.
  - `{"ok":false,"erro":"Integração zernio (chave) não configurada..."}`: a chave não está no cofre.
  - Repetir é seguro: procura o webhook pela URL (não duplica), regrava eventos e segredo, e reativa se a Zernio o desligou por falhas seguidas.

## Verificar
1. `select jobname from cron.job where jobname='sdr-fila-tick'` → 1 linha. `select campo, configurada from public.integracoes_status() where provedor='zernio'` → `chave` e `account_id` true.
2. `select nome, idioma, aprovado, uso from public.zernio_templates` → pelo menos uma linha com `uso='regua'`.
3. Peça: do telefone de teste, mandar "oi" para o número da loja. Confira `select tipo, conteudo, autor, origem, processada from public.mensagens order by criado_em desc limit 3` → `texto | oi | cliente | zernio | true`; e `select nome_whatsapp, zernio_conversation_id, ultima_mensagem_em from public.leads where telefone='<telefone_teste>'` → conversa preenchida (24 caracteres hexadecimais).
4. Confira que voltou "Recebi sua mensagem, já te respondo" no celular (`agente-sdr` provisório até a etapa 3) e que a linha de saída está em `mensagens` com `origem='zernio'`, `autor='agente'` e `whatsapp_id` começando com `wamid.`.
5. Áudio e foto: `[áudio] <transcrição>` (ou `[áudio recebido]` com `audio = false`) e `[imagem] <descrição>`, com `midia_url` = caminho no bucket `midias`. Se ficar só `[áudio]`, `select descricao, dados from public.lead_eventos where tipo='erro' order by criado_em desc limit 3`.
6. Fora da janela: `select count(*) from public.zernio_templates where uso='regua' and aprovado` → 1. Se 0, avise: régua e qualquer resposta depois de 24 h de silêncio ficam sem envio (evento `erro` "sem template aprovado") até a Meta aprovar um modelo.
7. Resultado, provas e `versoes_publicadas` em `.sdr/estado.json` com `concluida_em`.

## Critério de saída
Webhook registrado e ativo na Zernio, texto/áudio/foto entrando em `mensagens` com `origem='zernio'`, resposta automática saindo pelo `whatsapp-envio` → `zernio-envio`, template da régua cadastrado (aprovado, ou com o texto pronto para aprovação).

## O que muda em relação à Evolution
| Assunto | Evolution (QR) | Zernio (API oficial da Meta) |
|---|---|---|
| Conexão | QR ou código de pareamento pela tela do app | Embedded Signup da Meta em zernio.com › Accounts; nada de QR no app |
| Janela de 24 h | Não existe: manda quando quiser | Texto livre só até 24 h depois da última mensagem do cliente. Fora disso só modelo aprovado pela Meta (`zernio_templates`), e a Meta cobra por conversa iniciada pela empresa |
| Régua de nutrição | Texto livre da IA em cada passo | Passo fora da janela sai como template (`template_usado` no histórico do lead). Se o cliente responder, a janela reabre e os próximos passos saem em texto livre |
| App WhatsApp Business no mesmo número | Não convive: a Evolution vira o "aparelho conectado" | Convive (coexistência): o app continua e as mensagens são espelhadas nos dois lados. Limites da Meta: 20 mensagens por segundo fixas, grupos do app não aparecem na API, sem chamada de voz/vídeo pela API, mensagens temporárias e visualização única desligadas, listas de transmissão desligadas no app |
| Grupos | Ignorados (`groupsIgnore`) | Em número com coexistência não chegam; em número só Cloud API existem, e o kit ignora |
| Ritmo | 1 mensagem/s por instância (o kit controla) | 20 msg/s (coexistência) ou o tier da Meta; por destinatário a Meta corta em cerca de 10/min (erro 131056). A API da Zernio tem teto por plano (600 req/min de 3 a 2.000 contas) |
| Foto de perfil do contato | Vem da Evolution | Não existe na Cloud API: o CRM mostra iniciais |
| Histórico ao conectar | Importado (24 h) pela `historico-importar` | Sem replay por webhook. Mensagem com mais de 24 h que chegar (espelho da coexistência) entra como histórico e não acorda o agente |
| Mídia recebida | base64 no webhook | URL autenticada da Zernio (exige o Bearer da conta); a Meta apaga em dias, por isso a `midia-processar` baixa na hora |
| Envio de mídia | URL pública pela Evolution | URL pública por `attachmentUrl` (storage do Supabase é aceito); só dentro da janela |
| Custo | Servidor Evolution | Zernio por conta conectada + Meta por conversa (marketing, utility, service) |

## Socorro
- **Não chega mensagem.** Causa nº 1: webhook desligado pela Zernio por falhas seguidas (`disabledReason: auto:sustained_failure`). Rode `?instalar=1&token=` de novo: ele reativa. Depois `select descricao, dados from public.lead_eventos where tipo='erro' and dados->>'funcao'='zernio-entrada' order by criado_em desc limit 5`.
- **403 assinatura inválida** nos logs. O segredo do webhook na Zernio não é o do cofre (webhook criado à mão no painel). `?instalar=1` regrava o segredo no webhook do kit.
- **`fora_da_janela_sem_template`.** Cadastre e aprove um modelo (pergunta 3).
- **`TEMPLATE_REQUIRED` ou `131047` num evento erro.** A Meta fechou a janela antes do relógio do kit; o `zernio-envio` cai para template sozinho. Se o erro apareceu, o template não existe ou não está aprovado.
- **`[áudio]` sem transcrição e evento "download do anexo → 400".** A Meta já apagou a mídia; repetir não resolve.
- **Direct Send.** Fora da janela sem template, a Zernio aceita `category: utility` em WABA elegível. O kit não usa (régua é marketing), mas serve para confirmação de pedido na etapa 5; ver `docs/zernio-api.md`.

## Mensagem ao cliente
"Seu WhatsApp oficial está ligado ao app. Abra Conversas: o que chegar agora aparece na hora, e a resposta sai pelo número verificado. Para retomar conversas paradas há mais de um dia o WhatsApp exige um modelo aprovado pela Meta; deixei o texto pronto em Templates, é só aprovar no Gerenciador do WhatsApp."
