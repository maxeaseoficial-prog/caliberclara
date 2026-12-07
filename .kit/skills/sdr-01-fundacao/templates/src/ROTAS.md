# Rotas e ligação do front (etapa 1, com os ganchos das etapas 2, 5 e 6)

O projeto que o Lovable cria hoje é **TanStack Start**: React 19, `@tanstack/react-router` com rotas por arquivo em `src/routes/`, `@tanstack/react-start`, Vite, Tailwind v4, shadcn em `src/components/ui`, `sonner`, `@tanstack/react-query`, `@supabase/supabase-js` e `bun`. Não existe `react-router-dom`, `App.tsx` nem `src/pages/`: cada arquivo em `src/routes/` é uma rota, e `src/routeTree.gen.ts` é regenerado pelo plugin no `bun run dev` e no `bun run build` (nunca editar à mão; rode o build antes do `tsc`).

1. **Copiar.** `templates/src/**` → `src/**`, mantendo a árvore. Rotas desta etapa: `routes/_app.tsx` (layout sem caminho próprio, `ssr: false` porque as telas usam `window`, `sessionStorage` e realtime, e as filhas herdam; `beforeLoad` exige sessão com `supabase.auth.getSession()`), `routes/_app/onboarding.tsx` (`/onboarding`), `routes/_app/painel.tsx` (`/painel`), `routes/_app/catalogo.tsx` (`/catalogo`), `routes/_app/crm.tsx` (`/crm`), `routes/index.tsx` (`/`) e `routes/auth.tsx` (`/auth`, substitui o do Lovable). Cada tela mora dentro do arquivo da rota: `createFileRoute` + `head` com o título em português + o componente.
2. **Hidratação: regra que não pode regredir.** `_app` é `ssr: false`, então o servidor manda o HTML vazio para qualquer rota interna. Se o `beforeLoad` fizer `throw redirect({ to: "/auth" })` sem sessão, o cliente renderiza o `<main>` do login por cima desse vazio e o React acusa "Hydration failed". Por isso, sem sessão o `_app.tsx` faz `window.location.replace("/auth")` (navegação completa: o servidor renderiza o `/auth` de verdade) e segura o router com uma promise que nunca resolve. Já `routes/index.tsx` fica **com SSR ligado** e renderiza um placeholder ("Carregando…") idêntico no servidor e no cliente; a decisão (sessão → `/painel`, senão `/auth`) acontece num `useEffect`, depois da hidratação. Redirect do router só entre rotas do próprio `_app` (ex.: `/painel` → `/onboarding`), que já estão no navegador.
3. **Onboarding (portão).** Depois de confirmar a sessão, o `beforeLoad` do `_app` chama `lerEstadoOnboarding(context.queryClient)` (`lib/onboarding.ts`: lê `configuracoes.onboarding_concluido` e `onboarding_passo` pelo cache do React Query, 5 min; se o banco não responder, deixa entrar para não prender a pessoa). Com `onboarding_concluido = false` e caminho diferente de `/onboarding`, `throw redirect({ to: "/onboarding" })`. O `AppLayout` lê o mesmo cache (`useQuery(opcoesOnboarding)`) e passa `onboardingConcluido` à `BarraLateral`, que mostra "Configuração inicial" no topo e deixa as outras telas indisponíveis até concluir. `salvarPassoOnboarding`, `concluirOnboarding` e `refazerOnboarding` gravam no banco e atualizam o cache com `setQueryData`, então o portão reage na hora.
4. **Onboarding (tela).** `routes/_app/onboarding.tsx` é o assistente: barra de progresso (`components/ui/progress`), lista dos 5 passos (`PASSOS_ONBOARDING`), "Voltar", "Pular" (só nos opcionais: WhatsApp e Pagamento) e "Continuar"/"Concluir". Cada passo é um componente em `components/onboarding/` que recebe `registrarSalvar` (`PropsPasso`) e registra num `useEffect` a função `salvar(): Promise<boolean>` que o assistente chama antes de avançar (false = fica no passo, o próprio passo já mostrou o toast). `PassoLoja` grava `nome_loja`, `cidade`, horário, `telefone_teste` e `modo_teste`; `PassoCatalogo` reutiliza `ImportarCsv` (produtos e condições) e o botão "Usar catálogo de exemplo" (`lib/exemplo-catalogo.ts`: 25 produtos e 8 condições da Aurora Tech, upsert por `sku` e por `nome`, retirada na loja com a cidade da loja); `PassoWhatsApp` explica a Evolution e renderiza `ConexaoWhatsApp` (placeholder nesta etapa, real na 2); `PassoInteligencia` grava `modelo_ia` e `persona_agente` e mostra `PainelIntegracoes` filtrado em `openai`; `PassoPagamento` mostra `PainelIntegracoes` filtrado em `asaas` e a URL do webhook. "Concluir" grava `onboarding_concluido = true` e navega para `/painel`. Em Configurações (etapa 2) há "Refazer configuração inicial".
5. **Auth.** `templates/src/routes/auth.tsx` substitui o do Lovable: mesmo e-mail e senha (`signInWithPassword` / `signUp`); depois de entrar chama `lerEstadoOnboarding` e navega para `/onboarding` ou `/painel`; `signUp` sem sessão (confirmação de e-mail ligada) mostra um aviso em vez de navegar.
6. **Placeholders.** O menu (`BarraLateral.tsx`) aponta para `/conversas`, `/pedidos`, `/regua`, `/configuracoes` e `/onboarding`, e o tipo `RotaDoMenu` só aceita rota que existe (erro de tipo se faltar). Copie de `templates/placeholders/` os arquivos `routes/_app/{conversas,configuracoes,pedidos,regua}.tsx` e `components/whatsapp/ConexaoWhatsApp.tsx` para `src/` **só os que ainda não existirem** (as etapas 2, 5 e 6 trazem os reais e sobrescrevem). `conversas` e `configuracoes` já nascem com `validateSearch` porque o Painel, o CRM e a lista de conversas linkam com `search={{ lead }}` e `search={{ aba }}`.
7. **Layout.** `components/layout/AppLayout.tsx` (menu fixo no computador, deslizante no celular, `<Outlet />` do TanStack, `<Toaster />` do sonner já montado) + `components/layout/BarraLateral.tsx` (`ITENS_MENU`, `ITEM_ONBOARDING`, `Link` com `activeProps`/`inactiveProps`, nome da loja lido de `configuracoes.nome_loja`, Sair faz `signOut` e `navigate({ to: "/auth", replace: true })`).
8. **Banco.** `lib/plataforma.ts` exporta `db`: o único cast do cliente do Lovable para `SupabaseClient` sem os tipos gerados, para o build não depender do `types.ts` regenerado depois de cada migration. `lib/banco.ts` reexporta o mesmo objeto como `banco`, mais `lerTudo` (páginas de 1000) e `mensagemDeErro`. Nada de `any`.
9. **Contratos das funções.** Os tipos em `types/*.ts` espelham `supabase/functions/*/index.ts` e são a fonte para a tela: `types/painel.ts` (`painel-resumo` devolve `leads_por_temperatura{frio,morno,quente,total}`, `novos_hoje`, `primeira_resposta{media_segundos,leads_medidos,dias}`, `pedidos_mes{disponivel,quantidade,total}`, `precisa_de_humano[]`; `normalizarResumo` preenche o que faltar), `types/sdr.ts` (`RespostaAgente` com `respondeu`/`motivo`, `RespostaEnvio` com `enviado`/`motivo`, `RespostaConectar` com `instancia`) e, na etapa 6, `types/regua.ts` (`RespostaReguaTick` com `resultado.acao`). Se a função mudar, mude o tipo e a tela juntos.
10. **Robustez (vale para toda tela).** Nenhuma tela quebra sem dado, sem chave, sem instância, sem função: `functions.invoke` com erro → toast + estado vazio explicando o próximo clique; campo opcional ausente → `?? padrão`; arrays → `?? []`; rótulos por chave (`ROTULO_X[valor] ?? valor`). Bloqueio esperado (`motivo: "modo_teste"`, `respondeu: false`) é aviso (`toast.warning`), não erro.
11. **`registrarAmbiente()`** de `@/lib/plataforma` roda uma vez no mount do `AppLayout` (falha silenciosa, tenta de novo no próximo acesso) e grava o endereço das funções na tabela `ambiente`; cron e gatilhos leem de lá. Acesso a `window`/`sessionStorage` fica atrás de `typeof window !== "undefined"`.
12. **Dependências.** `bun add papaparse && bun add -d @types/papaparse` (o `bun.lock` é versionado: commite a mudança do lock junto). shadcn, `sonner` e `lucide-react` já vêm no template; confira que existem `src/components/ui/{alert-dialog,avatar,badge,button,checkbox,dialog,input,label,progress,select,sheet,skeleton,sonner,switch,table,tabs,textarea}.tsx`. Arrastar no CRM é HTML5 nativo, sem biblioteca.
13. **Strict mode do template.** O `tsconfig.json` liga `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature` e `noImplicitReturns`. Regras que valem para qualquer tela nova: `Record<string, …>` e `import.meta.env` acessados por colchetes (`dados["por"]`, `import.meta.env["VITE_SUPABASE_URL"]`); item de array pode ser `undefined` (`lista[0]?.id`); `useEffect` que só às vezes devolve cleanup termina com `return undefined`; prop opcional que recebe `undefined` explícito declara `tipo | undefined`; ao montar `search`, nunca `{ lead: undefined }`, monte o objeto sem a chave. `bunx prettier --write "src/**/*.{ts,tsx}"` deixa no padrão do projeto (`printWidth` 100) sem tocar em `src/integrations/**` (arquivos gerados pelo Lovable: não formate nem edite).
14. **Verificar.** `bun run build` (regenera `routeTree.gen.ts`) e depois `bunx tsc --noEmit`, os dois sem erro. `bun run dev` e `curl -s -o /dev/null -w '%{http_code}' http://localhost:8080/auth` → 200. Com um navegador: `/` e `/painel` sem sessão vão para `/auth` sem "Hydration failed"; logado, `/onboarding` (os 5 passos até Concluir), `/painel`, `/catalogo`, `/crm` com zero erros de console.
15. **Realtime.** As telas assinam `leads` (CRM), `pedidos` e `inscricoes_regua` em `useEffect` com cleanup (`removeChannel`); as migrations 0005 e 0006 já publicam as suas tabelas em `supabase_realtime`, a 0001 precisa do mesmo para `leads` (`alter publication supabase_realtime add table public.leads;`), senão o CRM só atualiza pelo refetch de 30 s.
16. **`__root.tsx`** vem no template e é obrigatório copiar: além do `<html lang="pt-BR">` e dos textos do 404 e da tela de erro em português, é ele que carrega as fontes do design system (`links` do `head`) e o `styles.css`.

---

# Design system · "Vitrine noturna"

Tema **único e escuro**, sem `.dark` e sem alternador: um cockpit de vendas pelo WhatsApp (vidro, atmosfera, acento esmeralda). Copiar `templates/src/**` já traz o sistema inteiro; **não reintroduza** cor literal em componente nem classes `dark:`.

## 1. Tokens (`src/styles.css`)

Substitui o `styles.css` do template do Lovable. Valores finais em `:root` (não há bloco `.dark`), mapeados para utilitários no `@theme inline`.

- **Fundo e superfícies**: `--background #0B1220`; atmosfera fixa atrás de tudo em `body::before` (dois radiais, esmeralda `#0F5F4A` e índigo `#23306B` a ~18%) e grain em `body::after` (ruído SVG em `data:` a 4%); `--card rgba(18,27,46,.72)`, `--border rgba(255,255,255,.08)`, `--border-forte rgba(255,255,255,.12)`, `--input rgba(255,255,255,.04)`, `--modal rgba(14,22,38,.62)`, `--overlay rgba(5,10,20,.55)`.
- **Texto**: `--foreground #E8EDF5`, `--muted-foreground #97A3B8`.
- **Acento**: `--primary #35D49A` (menta esmeralda), `--primary-foreground #06261B`, `--primary-hover #5BE0AF`, anel de foco no acento (`--ring`).
- **Semânticas, separadas do acento** (nunca use o verde para temperatura): `--quente #FF8A5B`, `--morno #F5C451`, `--frio #6FA8FF`, `--humano #C792EA` (transferência/atendimento humano), `--regua #E2A23B`, `--erro #FF6B6B`. Viram utilitários: `text-quente`, `bg-quente/15`, `border-humano/25`, `ring-morno/25`…
- **Raio**: cards 14px (`rounded-lg`), inputs 10px (`rounded-md`), pílulas 999px (`rounded-full`).
- **Sombras**: `shadow-card` (realce superior + `0 10px 30px rgba(0,0,0,.35)`), `shadow-suave`, `shadow-brilho` (botão primário: `0 0 0 1px rgba(53,212,154,.35), 0 8px 24px rgba(53,212,154,.18)`), `shadow-modal`, `shadow-filete` (o filete do item ativo).
- **Utilitários próprios**: `.vidro` e `.vidro-leve` (superfície translúcida com blur), `.eyebrow` (11px caps, `letter-spacing .08em`), `.titulo-pagina` (28/34), `.titulo-secao` (20/28), `.titulo-bloco` (16/24), `.num` (`tabular-nums`).
- **Motion**: 150–200 ms `ease-out`; `animate-modal-in` / `animate-modal-out` (fade + scale 0.98→1) e `animate-surgir` (entrada das telas); `prefers-reduced-motion` desliga tudo no `@layer base`.
  **Armadilha do Tailwind v4:** as classes `translate-x-*`/`translate-y-*` escrevem a propriedade `translate`, que **soma** com `transform`. Por isso os keyframes do modal animam só `opacity` e `scale` — um `transform: translate(-50%,-50%)` no keyframe desloca o diálogo duas vezes e joga ele para fora da tela.

## 2. Fontes (no `__root.tsx`)

Google Fonts por `<link>` nos `links` do `head`, com fallback real em `@theme`:

- **Display** Bricolage Grotesque 600/700 → `font-display`: títulos de página, números dos tiles, a marca.
- **Corpo** IBM Plex Sans 400/500 → `font-sans` (padrão do `body`, 14/22).
- **Mono** IBM Plex Mono → `font-mono`: sku, telefone, valores, horas e datas, sempre com `.num` (`tabular-nums`).

## 3. shadcn restilizado (`src/components/ui/*`)

O template agora versiona os 19 componentes usados (button, dialog, sheet, input, textarea, select, tabs, table, badge, switch, checkbox, avatar, progress, label, card, skeleton, sonner, alert-dialog, popover). São os do shadcn, com as classes trocadas pelos tokens acima: botão primário com brilho esmeralda, inputs escuros de 10px, abas como segmentos de vidro em trilho arredondado, cabeçalho de tabela em caps, diálogos e sheets de vidro (`bg-modal` + `backdrop-blur`), badge em pílula com `ring`. Copiar por cima é seguro: a API dos componentes não mudou.

## 4. Primitivos (`src/components/ui-kit/`, exportados por `index.ts`)

Escreva tela nova com eles, não com `div` solta:

| Primitivo | Para quê |
|---|---|
| `PageHeader` | `{eyebrow, titulo, descricao?, acoes?}` — cabeçalho padrão de toda página |
| `Tile` | `{rotulo, valor, sufixo?, tom?, ajuda?, icone?}` — número grande em display tabular com filete colorido |
| `Pill` | `{tom, children, ponto?, tamanho?}` — pílula semântica (`neutro`, `quente`, `morno`, `frio`, `humano`, `regua`, `erro`, `primario`) |
| `EmptyState` | `{titulo, descricao?, acao?, ilustracao?, compacto?}` — ilustração em SVG inline, sem imagem externa |
| `Superficie` | card de vidro, `variante: 'padrao' | 'vidro' | 'destaque'`, `semPadding` para tabelas |
| `ScoreAnel` | anel SVG 0–100 colorido pela temperatura (`temperaturaDoScore` deriva quando não vem) |
| `Marca` | monograma (balão de conversa com faísca), 28px na barra lateral |

`types/crm.ts` acompanha: cada temperatura carrega `borda`, `selo` e `tom` (para `<Pill tom>` e `<ScoreAnel temperatura>`).

## 5. Layout

Barra lateral de **244px em vidro**: marca + nome da loja no topo, itens agrupados por eyebrow (**Operação**: Painel, Conversas, CRM · **Loja**: Catálogo, Pedidos · **Automação**: Régua) e, no rodapé, Configurações, o avatar com as iniciais de quem está logado e Sair. Item ativo: fundo `primary/10`, texto claro e filete esmeralda à esquerda com brilho (`group-data-[status=active]`, que o `Link` do TanStack marca sozinho). Toda página abre com `PageHeader` + `animate-surgir`.

## 6. Configuração inicial = modal de cristal

O assistente **não é mais uma tela**: `components/onboarding/AssistenteConfiguracao.tsx` é um `Dialog` que o `AppLayout` abre por cima do Painel quando `onboarding_concluido = false` (ou com `?configurar=1`). O app continua visível atrás, desfocado e esmaecido (overlay `bg-overlay` + `backdrop-blur-[14px]`).

- Painel de 960px, trilho de 280px à esquerda com os 5 passos e o estado de cada um (Feito / Agora / Pendente / Opcional), conteúdo à direita, barra de progresso fina no topo, rodapé com **Fazer depois · Voltar · Pular · Continuar/Concluir**.
- **Não fecha antes de salvar o passo 1** (`podeFechar`: só depois que `onboarding_passo >= 2`, ou já concluído): Escape e clique fora ficam bloqueados.
- "Fazer depois" fecha e deixa uma faixa discreta no topo do app ("Configuração inicial pendente · Continuar"); a escolha vive em `sessionStorage`, então volta a aparecer na próxima sessão enquanto não concluir.
- `routes/_app/onboarding.tsx` continua existindo e só redireciona para `/painel?configurar=1`. O `beforeLoad` do `_app` **não redireciona mais** para `/onboarding`: apenas aquece o cache de `lerEstadoOnboarding`, e o `AppLayout` decide abrir o modal. Os `PassoX` são os mesmos, restilizados. "Refazer configuração inicial" (Configurações) leva a `/painel?configurar=1`.

## 7. Regras que não podem regredir

- **Só tokens.** Nenhuma cor literal em componente — a exceção é o SVG da marca e das ilustrações. Nada de `dark:` (tema único), nada de `bg-white`, `text-slate-*`, `bg-amber-100`.
- Contraste **AA** medido nos pares principais (o pior fica em 5,2:1): texto e semânticas sobre `card`, `modal` e sobre os próprios fundos `/15`.
- Estado vazio é sempre `EmptyState`; a robustez sem dado, sem chave e sem função continua igual (item 10 acima).
- Hora, telefone, sku, valor e score em `font-mono` + `.num`.
