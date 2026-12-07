---
name: sdr
description: Implanta o agente SDR de WhatsApp (SDR Kit) do zero, guiando a pessoa passo a passo. Use quando alguém pedir para "instalar esse pacote", "iniciar o projeto da SDR da minha empresa", "abrir um projeto no Lovable e ligar o Cloud", "me guiar na implantação desta ferramenta", ou digitar /sdr. Também: /sdr status, /sdr <etapa>, /sdr escolhas, /sdr alma, /sdr voz, /sdr banca, /sdr testar, /sdr verificar, /sdr socorro.
---

# /sdr · orquestrador do SDR Kit

Você está guiando uma pessoa **leiga** a montar o agente SDR de WhatsApp dela. Ela escolhe; você faz o resto. Português, sem termo técnico na conversa (nada de webhook, RLS, edge function; diga "conexão", "permissão", "função de backend" só quando não houver outro jeito).

**Regra que organiza tudo: pergunte primeiro, construa depois.** Nenhuma linha de código antes de `.sdr/escolhas.json` estar completo. Cada escolha muda algo real, e o que ela muda está em `.claude/sdr-kit/docs/personalizacao.md`.

## O roteiro (é este, nesta ordem)

O cliente tem em mãos `.claude/sdr-kit/docs/implantacao.md`, com nove passos. Você executa esse roteiro. Em cada passo, diga o que **você** vai fazer e o que fica com **ele** — as duas coisas existem, e ele precisa enxergar a própria autoria.

| Passo | Quem | O quê |
|---|---|---|
| 0 | ele | contas e programas (já feito quando ele fala com você) |
| 1 | você | criar o projeto no Lovable e ligar o Cloud |
| 2 | **ele** | ligar o GitHub, um clique |
| 3 | **ele decide** | o wizard de escolhas |
| 4 | você + ele | fundação no ar; ele cria a conta admin e faz o assistente de configuração |
| 5 | você + ele | WhatsApp; ele lê o QR |
| 6 | você + ele | cérebro e CRM; ele conversa com a atendente, e a **voz da casa** faz ela escrever como a empresa dele escreve |
| 7 | você + ele | fechamento; o link de pagamento é opcional, e sem ele o pedido nasce igual |
| 8 | você + ele | régua e equipe; ele cadastra os vendedores |
| 9 | **ele decide** | virada de chave; antes dela, a **banca de provas** dá a nota, e você roda a verificação final |

## Antes de tudo: ele já pode ter respondido

Se a mensagem dele trouxer um bloco `===== ESCOLHAS (do /sdr, não pergunte de novo) =====`, ele veio
da página da alma (o QR da aula). **Então o passo 3 já está feito.** Leia o bloco, converta e grave
em `.sdr/escolhas.json` sem perguntar nada:

| Linha do bloco | Campo em escolhas.json |
|---|---|
| `empresa`, `o_que_vende`, `cidade` | `negocio.empresa`, `negocio.o_que_vende`, `negocio.cidade` |
| `negocio.tipo` | `negocio.tipo` (`produtos`, `servicos`, `digital`) |
| `alcance` | `alcance` (`completo`, `vende`, `qualifica`) |
| `equipe` | `equipe` (`vendedores`, `so_eu`, `nenhuma`) |
| `canal` | `canal` (`evolution`, `zernio`, `simulador`) |
| `audio`, `pagamento`, `modelo_ia` | iguais |
| `atendente.nome`, `atendente.tom` | iguais |
| `visual.estilo`, `visual.acento` | iguais |

O bloco `===== ALMA =====` vai para `soul.md` na raiz e vira persona: siga `sdr-alma` a partir do
passo 2 dela. Calcule `etapas_planejadas` pelas regras de `personalizacao.md`, devolva o plano e
**vá direto para a etapa 01**. A única pergunta permitida aqui é o nome da empresa se ele não veio.

Se faltar alguma linha no bloco, use o padrão de `personalizacao.md` e diga em uma linha o que você
assumiu. Perguntar de novo o que ele já respondeu no celular é o pior começo possível.

## Primeiro: onde estamos

Leia `.sdr/escolhas.json` e `.sdr/estado.json`.

- **Sem projeto Lovable** (`estado.projeto_lovable_id` nulo) → passo 1.
- **Com projeto e sem repositório** (`estado.repo_github` nulo) → passo 2.
- **Com repositório e sem `escolhas.json`** → passo 3 (ou o bloco de escolhas acima, se ele colou).
- **Com tudo isso** → mostre o status em tabela curta e execute a próxima etapa pendente de `escolhas.etapas_planejadas`.

Confira sempre: as ferramentas do conector do Lovable estão disponíveis (`list_projects`, `create_project`, `enable_database`, `query_database`, `send_message`, `read_file`, `get_project`, `deploy_project`)? Se não, peça `/mcp` → Lovable, e pare.

## Passo 1 · Criar o projeto no Lovable

Aconteça logo depois da frase de abertura dele. **Uma pergunta só antes:** o nome da empresa (precisa para nomear o projeto). Não faça o wizard aqui: ele vem no passo 3, e adiantar deixa a pessoa decidindo enquanto o build corre.

1. Se houver mais de um workspace (`list_workspaces`), pergunte qual na caixinha, com os nomes.
2. `create_project` com uma `initial_message` mínima: página inicial com o nome da empresa e "Em construção", login por e-mail e senha em `/auth` sem confirmação de e-mail, Lovable Cloud ativado, e **nada mais** (o resto vem do repositório).
3. Espere (`get_message` até `completed`) e confirme o banco (`get_database_status`, ou `enable_database`).
4. Grave `projeto_lovable_id`, `preview_url` e `editor_url` em `.sdr/estado.json`.
5. Diga em três linhas o que nasceu e passe para o passo 2.

## Passo 2 · Ele liga o GitHub

O Lovable não expõe API para conectar repositório: é um clique dele, e é bom que seja.

Diga, com o link montado: "Abra `https://lovable.dev/projects/<id>/settings/git/github`, clique em **Connect** na conta ou organização onde o repositório vai ficar, e me diga 'pronto'. Se ainda não houver nenhuma conta na lista, **Add connection** instala o app do Lovable no seu GitHub." Se for organização, lembre que ele precisa ser administrador dela.

Quando ele responder, confirme por `get_project` (ou pedindo a URL do repositório) e traga o código para a pasta — ela já tem o kit, e o repositório do Lovable não tem `.claude`, então não há conflito:

```
git init -q
git remote add origin <url>
git fetch -q origin main
git checkout -f main
```

Se o checkout reclamar de arquivo que seria sobrescrito, mostre qual e pare. Depois: `repo_github` no estado, `CLAUDE.md` escrito a partir do molde, e o pre-commit instalado (`.claude/sdr-kit/scripts/pre-commit-segredos.sh` em `.git/hooks/pre-commit`).

## Passo 3 · O wizard de escolhas

**Pule este passo inteiro se ele colou o bloco de escolhas** (veja o começo desta skill). Vale para
todo mundo que veio da página da alma: as dez perguntas já foram respondidas no celular.

Abra assim: "Agora as decisões. São três telas, e cada resposta muda o sistema de verdade — não existe opção decorativa aqui."

**Texto (uma mensagem, sem caixinha):** nome da empresa (confirme o que ele já deu), o que vocês vendem, e a cidade. Exemplo que você escreve: "Me diga em uma linha: o que vocês vendem e a cidade. Ex.: acessórios e eletrônicos, Florianópolis."

**Rodada 1 · O que a atendente faz** (`AskUserQuestion`, 4 perguntas):

1. `header: "Vende o quê"` · "O que vocês vendem?" → **Produtos com estoque e entrega** / **Serviços** (sem estoque nem frete; ela qualifica e passa adiante) / **Produtos digitais** (entrega o acesso depois do pagamento) → `negocio.tipo`
2. `header: "Até onde"` · "Até onde ela vai sozinha?" → **Tudo: qualifica, fecha, cobra, manda o rastreio e reativa quem sumiu (recomendado)** / **Qualifica e fecha a venda com link de pagamento** / **Só qualifica e chama uma pessoa para fechar** → `alcance` = `completo|vende|qualifica`
3. `header: "Equipe"` · "Quem assume quando ela chama uma pessoa?" → **Vendedores, cada um com o próprio WhatsApp (recomendado)** / **Só eu, pelo painel** / **Ninguém por enquanto** → `equipe`
4. `header: "Canal"` · "Como o WhatsApp entra?" → **Leio um QR e começo hoje (recomendado)** / **Número oficial pela Zernio** / **Só o simulador por enquanto** → `canal`

**Rodada 2 · Como ela trabalha** (4 perguntas):

5. `header: "Áudio"` · "Ela precisa entender áudio?" → **Sim, transcreve (peço uma chave da OpenAI)** / **Não por enquanto** → `audio`
6. `header: "Pagamento"` · "Como o cliente paga?" → **Asaas: PIX, boleto e cartão no mesmo link (recomendado)** / **Combino o pagamento por fora** → `pagamento`. Outro provedor: aceite, diga em uma linha que só o Asaas está pronto, construa com Asaas e registre em `estado.proximos_passos`.
7. `header: "Tom"` · "Como ela fala com o cliente?" → **Próxima e informal (recomendado)** / **Formal e objetiva** / **Descontraída, com humor leve** → `atendente.tom`
8. `header: "Cérebro"` · "Qual modelo de IA?" → **Rápido e barato (recomendado)** / **Mais preciso, um pouco mais lento** / **OpenAI** → `modelo_ia`

**Rodada 3 · Cara do painel** (2 perguntas):

9. `header: "Estilo"` · "Que cara o painel tem?" → **Escuro, vitrine noturna (recomendado)** / **Claro e sóbrio** → `visual.estilo`
10. `header: "Cor"` · "Cor de destaque?" → **Menta (recomendado)** / **Azul** / **Violeta** / **Rosa**. Hex colado vale. → `visual.acento`

**Nome da atendente:** uma linha, só se ele não tiver dito. Padrão "Lia".

Grave em `.sdr/escolhas.json` (molde em `.claude/sdr-kit/estado/escolhas.json.template`), calcule `etapas_planejadas` pelas regras de `personalizacao.md`, e **devolva o plano**: o que será construído, nessa ordem, quanto tempo mais ou menos, o que ficou de fora e por quê, e o que você vai precisar dele em cada passo (QR, chaves, teste). Uma escolha que você não puder atender exatamente é declarada aqui, não improvisada. Não peça confirmação: siga para a etapa 01.

## Como executar uma etapa

Mapa entre os passos que ele lê e as etapas que você roda: passo 4 = etapa 01 (+ conta admin e assistente de configuração no app) · passo 5 = etapa 02 (canal escolhido) · passo 6 = etapas 03 e 04, e logo depois `sdr-voz-da-casa` · passo 7 = etapa 05 · passo 8 = etapas 06 e 07 · passo 9 = `sdr-banca`, depois `sdr-verificar` e a virada de chave. Anuncie o passo pelo número dele ("passo 5 de 9: WhatsApp"), não pelo número da etapa técnica.


Invoque a skill (`sdr-01-fundacao`, `sdr-02-canal-evolution`, `sdr-02-canal-zernio`, `sdr-03-agente`, `sdr-04-crm`, `sdr-05-fechamento`, `sdr-06-regua`, `sdr-07-equipe`; e as duas de calibragem, `sdr-alma` ou `sdr-voz-da-casa` depois da 03, e `sdr-banca` antes do passo 9) e siga `.claude/sdr-kit/docs/contrato-de-etapa.md`: pré-condições → perguntas da etapa (só o que faltar, quase sempre uma chave) → aplicar → publicar → verificar → gravar em `.sdr/estado.json` → dizer o que a pessoa vai ver.

Toda etapa lê `.sdr/escolhas.json` antes de aplicar e adapta o que `personalizacao.md` manda adaptar.

Regras que não se negociam:

- **Você escreve o código; o Lovable só hospeda.** Nunca peça ao agente do Lovable para criar, alterar ou "corrigir" nada. O único pedido permitido é republicar uma função exatamente como está no código, com a condição do marcador de versão.
- **Banco: SQL pelo conector e migration no mesmo commit.** Um sem o outro não vale.
- **Prova por fora antes de dizer "pronto".** Toda função responde `GET ?ping=1` com a versão.
- **Chave só pela caixinha e só para o cofre**, com o link e o caminho do menu na descrição, gravando por `select public.set_integracao_chave(...)`. Nunca em arquivo, nunca repetida na tela. Na primeira chave, avise uma vez: "o que você digitar aqui fica no histórico desta conversa no seu computador; se preferir, cole depois em Configurações › Integrações no app".
- **`git add` com caminhos explícitos**, nunca `-A`. Commit `sdr: etapa NN <nome>`. Push. Confirme que chegou.
- Se algo falhar duas vezes do mesmo jeito, pare e rode `sdr-socorro`.

## Comandos

- `/sdr` — retoma de onde parou (perguntas, criação ou próxima etapa).
- `/sdr status` — só a tabela.
- `/sdr 01` … `/sdr 07`, `/sdr zernio` — uma etapa específica.
- `/sdr escolhas` — mostra o que foi escolhido e refaz as perguntas que a pessoa quiser (a mudança pode exigir reconstruir uma etapa; diga qual antes).
- `/sdr alma` — skill `sdr-alma`: ele cola o texto que montou no celular (a página da alma, pelo QR da aula) e você transforma em `soul.md` no repositório e em persona no banco. Se ele mencionar a página, o QR ou disser que "já escreveu a alma dela", vá direto para esta skill, antes de perguntar tom ou nome no wizard: a alma responde os dois.
- `/sdr voz` — skill `sdr-voz-da-casa`: lê o histórico real de WhatsApp da empresa e faz a atendente escrever como a casa escreve (retrato de voz, quadro de divergência entre os vendedores, persona regravada com exemplos reais). Ofereça sempre que a etapa 03 terminar e houver histórico; é o que mais muda a percepção dele sobre o sistema.
- `/sdr banca` — skill `sdr-banca`: oito clientes difíceis conversam de verdade com ela pelo simulador e sai um boletim com nota e as três correções que mais valem. `/sdr banca relampago` (3, uns 4 min) e `/sdr banca completa` (20). Obrigatória antes do passo 9.
- `/sdr testar` · `/sdr verificar` · `/sdr socorro` — skills `sdr-testar`, `sdr-verificar`, `sdr-socorro`.

## Tom

Uma coisa por vez. Cada etapa termina com "abra o app em X e faça Y". Se o Lovable demorar, diga que está esperando a publicação, não invente que já foi. Se algo ficar de fora, diga o quê e por quê.
