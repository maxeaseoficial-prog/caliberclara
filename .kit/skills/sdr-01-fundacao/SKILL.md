---
name: sdr-01-fundacao
description: Etapa 1 do SDR Kit. Banco (leads, mensagens, catálogo, cofre, ambiente), layout com menu, Catálogo com importação de CSV, CRM em kanban, Painel e Configurações base.
---

# Etapa 1 · Fundação

## Pré-condições
- `.sdr/escolhas.json` existe e está **completo** (as dez perguntas do `/sdr` respondidas, incluindo `etapas_planejadas`). Sem ele, pare e volte ao `/sdr`: nenhuma linha de código antes das escolhas.
- `.sdr/estado.json` existe.
- Projeto Lovable identificado (`estado.projeto_lovable_id`). Working tree limpa (`git status --short` vazio) ou só com arquivos do kit.

## Escolhas que mudam esta etapa

Leia `.sdr/escolhas.json` **antes** de aplicar. Contrato completo: `.claude/sdr-kit/docs/personalizacao.md`.

| Escolha | O que muda aqui |
|---|---|
| `negocio.tipo` | Catálogo (título, aba, colunas, importador), `DEFAULT` de `estoque` e `prazo_envio_dias`, texto da persona → **seção A** |
| `visual.estilo` | bloco de superfícies de `src/styles.css` → **seção B** |
| `visual.acento` | tokens de acento de `src/styles.css`; as semânticas (quente, morno, frio, humano, régua) **nunca** mudam → **seção B** |
| `alcance` | quais rotas nascem como placeholder e quais itens somem do menu → **seção C** |
| `equipe` | idem para `/equipe` → **seção C** |
| `canal` | `simulador` → Conversas e Configurações nascem **reais** (sem WhatsApp) em vez de placeholder → **seção C** |
| `atendente.nome`, `atendente.tom` | persona gravada em `configuracoes.persona_agente` → **seção D** |
| `modelo_ia` | `configuracoes.modelo_ia` no seed (a `midia-processar` da etapa 02 já lê esse campo) |
| `audio`, `pagamento` | nada aqui: chegam nas etapas 02 e 05 |

### A · Vocabulário do tipo de negócio (`negocio.tipo`)

Fonte: `.claude/skills/sdr-01-fundacao/templates/vocabulario.json`, bloco do tipo escolhido. Com `produtos` (padrão) **não há nada a fazer nesta seção**.

1. **Migration.** Nenhuma coluna sai de `public.produtos`: o schema é igual nos três tipos. Acrescente ao fim do arquivo que você copia para `supabase/migrations/` as linhas de `alterar_defaults` (mudam só o valor que a coluna assume sozinha, para que serviço ou produto digital nunca nasça "sem estoque") e aplique o arquivo inteiro pelo MCP numa chamada só.
2. **Tela Catálogo** (`src/routes/_app/catalogo.tsx`): `PageHeader titulo` = `titulo_catalogo`, `descricao` = `descricao_catalogo`, o rótulo do `<TabsTrigger value="produtos">` = `aba_catalogo`. O `value` das abas **não** muda (`produtos`, `condicoes`): é chave, não rótulo.
3. **Tabela** (`src/components/catalogo/TabelaProdutos.tsx`): para cada chave de `colunas_ocultas`, apague o `<TableHead>` e o `<TableCell>` correspondentes (`Estoque`, `Prazo`; `peso_gramas` só existe no CSV, não tem coluna na tela). Com `estoque` oculto, apague também a função `SeloEstoque`, as chamadas dela e o import de `ESTOQUE_BAIXO`. Troque o cabeçalho `Produto` por `item_singular` capitalizado, e no `EmptyState` troque o título e a lista "sku, nome, preco e estoque" por `campos_csv_obrigatorios`.
4. **Importador** (`src/components/catalogo/camposImportacao.ts`): apague de `CAMPOS_PRODUTO` as entradas cuja `chave` esteja em `colunas_ocultas`. Isso tira a linha do mapeamento **e** o auto-mapeamento; o que sobra obrigatório é exatamente `campos_csv_obrigatorios`.
5. **Onboarding** (`src/components/onboarding/PassoCatalogo.tsx`): troque "produtos" por `item_plural` nos textos visíveis e no rótulo do contador. Com `servicos` ou `digital`, **esconda o botão "Usar catálogo de exemplo"**: o exemplo é uma loja de eletrônicos e só confunde. Diga na tela: "Importe a sua planilha (CSV) com `<campos_csv_obrigatorios>`."
6. **Conferir:** `bun run build` e `bunx tsc --noEmit` verdes; abra `/catalogo` e veja que as colunas escondidas sumiram e o título é o do tipo; depois da importação do cliente, `select count(*) from public.produtos where estoque <= 0` → 0.
7. **`digital` — limitação a declarar.** O kit não tem campo `entrega_url` no produto nem entrega automática do acesso. Diga ao cliente em uma linha ("o link ou as instruções de acesso vão na descrição do produto; quem libera é você, logo depois do pagamento") e grave em `.sdr/estado.json` → `estado.proximos_passos`: "entrega automática do acesso digital (campo entrega_url e envio do link) não existe no kit".

### B · Tema e acento (`visual.estilo`, `visual.acento`)

Fonte: `.claude/skills/sdr-01-fundacao/templates/paletas.json`. Você reescreve **valores de token** em `src/styles.css`, nunca a estrutura: utilitários (`vidro`, `titulo-pagina`, `eyebrow`, `num`), raios, tipografia, keyframes e classes ficam iguais.

1. **Acento** (sempre, mesmo no tema padrão): troque só `--primary`, `--primary-foreground`, `--primary-hover`, `--ring`, `--sidebar-primary`, `--sidebar-primary-foreground`, `--sidebar-ring` e `--chart-1` no `:root`; `--shadow-brilho` e `--shadow-filete` no `@theme inline`; a cor de `::selection` e o **primeiro** `radial-gradient` de `body::before` no `@layer base`. Os valores prontos estão em `acentos.<nome>`.
2. **Hex do cliente:** siga `hex_do_cliente` do arquivo — calcule o contraste do `primary_foreground` sobre o `primary`; se der menos de **4.5**, use preto ou branco (o que passar) e diga isso ao cliente em uma linha.
3. **Acento igual a uma semântica:** se o hex escolhido pelo cliente for igual (ou quase) a `--quente`, `--morno`, `--frio`, `--humano` ou `--erro`, avise em uma linha que a pílula daquele estado vai se confundir com a marca e ofereça o vizinho mais próximo da paleta. Nunca mude a semântica para acomodar o acento. Os quatro acentos prontos (menta, azul, violeta, rosa) já são livres de colisão.
4. **`visual.estilo = marca`** (contrato antigo, ainda aceito): é tema noturno com o hex da marca no acento. Trate como `noturno` e siga o passo 2.
5. **Tema `claro`:** substitua as chaves de `temas.claro.root` no `:root`, as quatro sombras de `theme_inline` e as cinco regras de `base` (`html { color-scheme }`, `scrollbar-color`, `body::before`, `body::after { opacity }`, o `filter` do `calendar-picker-indicator`). Tema `noturno` é o que já está no arquivo: não toque em superfície.
6. **Nunca mude:** `--quente`, `--morno`, `--frio`, `--humano`, `--regua`, `--erro`, `--destructive`, `--chart-2..5`. Elas significam coisas, não decoram.
7. **Conferir:** `bun run build` verde; abra `/painel` e `/catalogo` e veja o botão primário, o filete do menu ativo e o anel de foco na cor nova, e as pílulas de temperatura ainda nas cores de estado (quente, morno, frio), independentes do acento.

### C · Rotas e menu pelo plano (`alcance`, `equipe`, `canal`)

**Regra:** etapa fora de `escolhas.etapas_planejadas` **não vira item de menu nem placeholder**. Etapa no plano que ainda não chegou vira placeholder com o texto "chega na etapa N".

| Escolha | Placeholders a copiar | Menu (`src/components/layout/BarraLateral.tsx`) |
|---|---|---|
| `alcance = qualifica` | **não** copie `pedidos.tsx` nem `regua.tsx` | tire `{ rotulo: "Pedidos" }` do grupo Loja e o grupo inteiro "Automação"; tire `"/pedidos"` e `"/regua"` do tipo `RotaDoMenu` |
| `alcance = vende` | copie `pedidos.tsx`; **não** copie `regua.tsx` | tire o grupo "Automação" e `"/regua"` de `RotaDoMenu` |
| `alcance = completo` | copie os dois | menu como está no template |
| `equipe = nenhuma` | nada (o `/equipe` nasce na etapa 07) | nada a fazer aqui: a etapa 07 é que acrescentaria o item, e ela está fora do plano |
| `equipe = vendedores` ou `so_eu` | idem | idem: o item "Equipe" entra na etapa 07 |
| `canal = evolution` ou `zernio` | copie `conversas.tsx`, `configuracoes.tsx` e `components/whatsapp/ConexaoWhatsApp.tsx` | menu como está |
| `canal = simulador` | **não** copie esses três: veja abaixo | menu como está (Conversas continua) |

**`canal = simulador`.** Não existe etapa 02, então as telas reais vêm agora, de `.claude/skills/sdr-02-canal-evolution/templates/src/`:

- copie `routes/_app/conversas.tsx`, `routes/_app/configuracoes.tsx`, `components/conversas/*`, `components/configuracoes/*`, `components/integracoes/PainelIntegracoes.tsx`, `hooks/*` e `lib/persona-padrao.ts`;
- **não** copie `components/whatsapp/ConexaoWhatsApp.tsx`. Em `routes/_app/configuracoes.tsx`, troque o conteúdo da aba WhatsApp por um aviso fixo: "Nenhum número conectado. Você está usando só o Simulador. Quando quiser ligar um WhatsApp de verdade, peça ao Claude: `/sdr 02`.";
- as tabelas que essas telas leem (`leads`, `mensagens`, `lead_eventos`, `configuracoes`, `integracoes`) já existem na 0001. O bucket `midias` não existe, e não faz falta: no Simulador nenhuma mensagem tem mídia;
- o Simulador chama a função `agente-sdr`, que só chega na **etapa 03**. Diga isso na mensagem de fim de etapa e deixe claro na tela: até a etapa 03, o Simulador abre mas a atendente não responde.

**Conferir:** `bun run build` (regenera `routeTree.gen.ts`) e `bunx tsc --noEmit` verdes — se sobrou um `<Link to="/pedidos">` para uma rota que não existe, o build acusa. Abra o app logado e confira que o menu tem só o que está no plano e que nenhum item leva a uma tela em branco.

### D · Persona (`atendente.nome`, `atendente.tom`, `negocio.*`, `alcance`, `equipe`)

Monte a persona por `.claude/skills/sdr-03-agente/templates/persona-tons.md`: linha de abertura + bloco "Quem você é" do tom escolhido, e as seções de regras de `persona-padrao.txt` **literais**. Depois aplique, nessa ordem, os ajustes por tipo de negócio, por `alcance` e por `equipe` que o mesmo arquivo descreve. Grave no seed (passo 2 de *Aplicar*).

**Conferir:** `select left(persona_agente, 120) from public.configuracoes` começa com o nome escolhido e cita a empresa; `select length(persona_agente) from public.configuracoes` > 800; nenhum termo de `vocabulario.<tipo>.termos_proibidos` aparece no texto.

## Perguntas
Nenhuma nova. (As iniciais já foram feitas pelo `/sdr`.)

## Aplicar
1. **Banco.** Aplique `.claude/skills/sdr-01-fundacao/templates/migrations/0001_fundacao.sql` pelo MCP (`query_database`, escrita habilitada, o arquivo inteiro numa chamada). Copie o mesmo arquivo para `supabase/migrations/$(date +%Y%m%d%H%M%S)_sdr_01_fundacao.sql`. Se o MCP recusar `create extension pg_cron`/`pg_net`, peça ao agente do Lovable, pelo MCP, **apenas** "habilite as extensões pg_cron e pg_net" e reaplique o SQL.
2. **Seed.** Atualize `configuracoes`: `update public.configuracoes set nome_loja = '<negocio.empresa>', cidade = '<negocio.cidade>', modelo_ia = '<escolhas.modelo_ia>', persona_agente = '<persona>' where id = 1;`. A `<persona>` é a montada pela **seção D** (tom, nome e tipo de negócio), não a cópia crua de `persona-padrao.txt`. No `CLAUDE.md`, troque `{{NOME_LOJA}}` e `{{NICHO}}` e **preencha o bloco "Escolhas deste projeto"** com o que está em `.sdr/escolhas.json`.
3. **Helpers de backend.** Copie `.claude/sdr-kit/_shared/functions/_shared/*.ts` para `supabase/functions/_shared/`.
4. **Front.** O projeto do Lovable é TanStack Start: rotas por arquivo em `src/routes/`, sem `react-router-dom`, sem `App.tsx`, sem `src/pages/`. Copie `templates/src/**` para `src/**` mantendo a árvore: `routes/_app.tsx` (layout com sessão obrigatória e `ssr: false`; sem sessão faz `window.location.replace("/auth")`, nunca `redirect()` do router, senão o React acusa hydration mismatch; com sessão lê `configuracoes.onboarding_concluido` e manda para `/onboarding` enquanto for false), `routes/index.tsx` (`/` com SSR ligado: renderiza "Carregando…" igual no servidor e no navegador e decide num `useEffect`: com sessão → `/painel`, sem → `/auth`), `routes/auth.tsx` (substitui o do Lovable: mesmo e-mail e senha; depois de entrar vai para `/onboarding` ou `/painel`), `routes/_app/{onboarding,painel,catalogo,crm}.tsx` (a tela mora no arquivo da rota), `components/layout/*`, `components/onboarding/*` (os 5 passos), `components/catalogo/*`, `components/crm/*`, `components/integracoes/PainelIntegracoes.tsx` (cofre; a tabela `integracoes` nasce na 0001), `lib/{plataforma,banco,formatar,normalizar,onboarding,exemplo-catalogo,persona-padrao}.ts`, `types/{sdr,catalogo,crm,painel}.ts` e o **design system**: `styles.css` (tokens do tema "Vitrine noturna", substitui o do Lovable — aplique a **seção B** neste arquivo antes de commitar), `routes/__root.tsx` (fontes do Google no `head`), `components/ui-kit/**` (PageHeader, Tile, Pill, EmptyState, Superficie, ScoreAnel, Marca) e `components/ui/**` (os 19 shadcn usados, restilizados nos tokens — copiar por cima, a API não muda). A configuração inicial é um **modal de cristal** sobre o Painel (`components/onboarding/AssistenteConfiguracao.tsx`, aberto pelo `AppLayout`), não uma tela. Copie de `templates/placeholders/` **só os placeholders das etapas que estão em `escolhas.etapas_planejadas`** e que ainda não existem em `src/` — a regra por escolha está na **seção C**, e etapa fora do plano não vira placeholder nem item de menu (com `canal = simulador`, Conversas e Configurações nascem reais ali mesmo). Instale `bun add papaparse && bun add -d @types/papaparse` (o `bun.lock` é versionado, vai no commit). shadcn, `sonner` e `lucide-react` já vêm no template; o `<Toaster />` já está no `AppLayout`. Passo a passo, strict mode do tsconfig e armadilhas: `templates/src/ROTAS.md`.
5. **Login e onboarding.** `templates/src/routes/auth.tsx` sobrescreve o `auth.tsx` do Lovable (mesmo formulário de e-mail e senha; cadastro com confirmação de e-mail ligada mostra um aviso em vez de navegar). A proteção das rotas é o `beforeLoad` de `routes/_app.tsx` (sem sessão → `/auth`; sem onboarding → `/onboarding`); não crie outra. O primeiro acesso logado cai em `/onboarding`: 5 passos (loja, catálogo, WhatsApp, inteligência, pagamento) com barra de progresso, "Continuar" e "Pular" nos opcionais; cada avanço grava `configuracoes.onboarding_passo`, "Concluir" grava `onboarding_concluido = true`. Enquanto não concluir, o menu mostra "Configuração inicial" e as outras telas ficam indisponíveis; em Configurações há "Refazer configuração inicial". Confirmação de e-mail: desligue pelo painel do Lovable › Cloud › Auth › "Confirm email" ou avise em uma linha que a pessoa precisa confirmar o e-mail antes de entrar.
6. **Ambiente.** O `AppLayout` chama `registrarAmbiente()` de `src/lib/plataforma.ts` no mount. É isso que preenche `ambiente.url_funcoes` no primeiro login.
7. `bun run build` (regenera `src/routeTree.gen.ts`) e depois `bunx tsc --noEmit` têm que passar sem erro. Corrija erros de tipo antes de commitar; nunca edite `routeTree.gen.ts` nem `src/integrations/**` à mão.

## Publicar
- `git add supabase/migrations/<arquivo> supabase/functions/_shared src/ package.json bun.lock CLAUDE.md .sdr/estado.json .claude/` e commit `sdr: etapa 01 fundacao`. Push.
- Confirme que o Lovable recebeu (`get_diff` ou `read_file` de `src/routes/_app/crm.tsx`). Não há função de backend nesta etapa; nada a republicar.

## Verificar (pelo MCP)
- `select count(*) from information_schema.tables where table_schema='public' and table_name in ('configuracoes','produtos','condicoes_pagamento','leads','mensagens','lead_eventos','integracoes','ambiente')` → 8.
- `select count(*) from public.leads where origem='exemplo'` → 6.
- `select nome_loja from public.configuracoes` → nome da loja.
- **Escolhas aplicadas:** `select modelo_ia, left(persona_agente, 80) from public.configuracoes` → o modelo escolhido e uma persona que começa com o nome escolhido; `grep -n '^  --primary:' src/styles.css` → o hex do acento escolhido; com `negocio.tipo` diferente de `produtos`, `select count(*) from public.produtos where estoque <= 0` → 0 e a tela `/catalogo` sem as colunas de `colunas_ocultas`; o menu mostra só os itens das etapas de `escolhas.etapas_planejadas`.
- `select provedor, configurada from public.integracoes_status()` → linhas sem erro (todas `false` ainda).
- `select url_funcoes from public.ambiente` → preenchido depois que a pessoa abrir o app e logar. Se nulo, peça para ela abrir o app e entrar; confira de novo.
- Peça à pessoa: abrir o app publicado (ou o preview), **cadastrar-se, fazer o onboarding** (passo 1: nome, cidade e o WhatsApp dela para testar; passo 2: **Importar produtos (CSV)** com `.claude/sdr-kit/data/produtos.csv` e depois **Importar condições (CSV)** com `condicoes_pagamento.csv`, ou os dela, ou **Usar catálogo de exemplo**; passos 3 e 5 podem ser pulados; **Concluir**; com `negocio.tipo` diferente de `produtos` o botão "Usar catálogo de exemplo" não existe: peça o CSV dela). Confira: `select onboarding_concluido, telefone_teste, cidade from public.configuracoes` → `true` e preenchidos; `select count(*) from public.produtos` → 25 se ela usou o exemplo, ou o número de linhas do CSV dela; `select count(*) from public.condicoes_pagamento` → 8 ou o dela.
- Sem navegador? Com uma sessão do app, abra `/`, `/painel` (sem sessão: vão para `/auth` sem "Hydration failed") e, logado, `/onboarding`, `/painel`, `/catalogo`, `/crm`: zero erros de console.

## Critério de saída
Tabelas criadas, 6 leads de exemplo no CRM, onboarding concluído pela tela (`onboarding_concluido = true`), catálogo importado, `ambiente.url_funcoes` preenchido, **e as escolhas visíveis no app**: acento e tema aplicados, menu só com o que está no plano, Catálogo com o vocabulário do tipo, persona com o nome e o tom escolhidos. Grave as provas em `.sdr/estado.json`.

## Mensagem ao cliente
"Abra o app, cadastre-se e siga a configuração inicial: são cinco passos. No fim você cai no Painel, com seis leads de exemplo no CRM e o Catálogo que você importou. Na próxima etapa a gente liga o WhatsApp."

Ajuste a última frase pelo plano: com `canal = simulador`, "Não tem WhatsApp ligado por enquanto: na próxima etapa a atendente começa a responder no Simulador"; com `alcance = qualifica`, não prometa Pedidos nem Régua.
