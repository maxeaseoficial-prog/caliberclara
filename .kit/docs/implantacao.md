# Implantação do SDR Kit, passo a passo

Nove passos. Em cada um está separado **o que é seu** e **o que o Claude faz**, porque as duas coisas existem: ele escreve o sistema inteiro, e as decisões, as contas e os testes com gente de verdade são seus. No fim você não terá um app que alguém montou para você. Terá um app que você desenhou e sabe operar.

Tempo total: uma tarde. A maior parte é espera de build.

---

## Passo 0 · Antes de abrir o Claude (você)

Cinco contas e três programas. Faça tudo antes: cada item que falta no meio do caminho custa dez minutos de troca de contexto.

**Na máquina**

- **Claude Code** instalado e logado (`npm install -g @anthropic-ai/claude-code`, depois `claude`).
- **Git** instalado, com seu nome e e-mail configurados.
- **Node LTS** e **bun** (`curl -fsSL https://bun.sh/install | bash`). O Lovable usa bun.

**Contas**

- **GitHub**, com o e-mail confirmado. Se o repositório vai ficar numa organização, você precisa ser administrador dela para instalar o app do Lovable.
- **Lovable**, com créditos disponíveis. O kit gasta poucos créditos (cerca de 3 no total), porque quem escreve o código é o Claude; o Lovable só hospeda e publica.
- **Conector do Lovable ligado no Claude Code**: dentro do `claude`, digite `/mcp`, escolha Lovable e entre na sua conta. É isso que deixa o Claude criar o projeto e falar com o banco.

**Para o WhatsApp, escolha um caminho agora**

- **Evolution API** (o caminho rápido): um servidor Evolution no ar, com a URL e a chave. Pode ser contratado pronto ou subido em um clique num serviço como o Railway. Mais um **chip dedicado** para a loja, num celular que você tenha em mãos na hora de ler o QR. Não use seu número pessoal.
- **Zernio** (número oficial da Meta): conta na Zernio com o número já conectado lá, e a chave de API.
- Se não tiver nenhum dos dois hoje, tudo bem: dá para construir e testar pelo simulador e conectar o WhatsApp depois.

**Se um dia ela for cobrar dentro da conversa (opcional)**

- **Conta num gateway de pagamento.** O kit já fala com o **Asaas**; trocar por outro é trocar uma
  ferramenta, não a arquitetura. Isto é um passo de depois: sem gateway, ela vende, registra o
  pedido e chama a pessoa certa, e o sistema inteiro funciona igual.

**Se ela vai entender áudio**

- **Chave da OpenAI** (platform.openai.com › API keys). É a única chave paga fora do Lovable, e serve só para transcrever.

**O que quase todo mundo esquece, e trava o passo 4**

- **Seu catálogo em planilha**: nome, preço, estoque e categoria de cada item. Pode ser um CSV exportado do seu sistema ou uma planilha simples. Sem isso a atendente não tem o que vender, e você vai acabar usando o catálogo de exemplo.
- **Suas condições de pagamento e frete** escritas: quantas parcelas, se dá desconto no PIX, quanto custa o frete por região, se tem retirada. A atendente nunca inventa esses números; ela lê os seus.
- **Seu horário de atendimento** e a **cidade da loja**.

---

## Passo 1 · Uma frase no Claude (você) e o projeto nasce (Claude)

Crie uma pasta vazia, **abra ela como pasta de trabalho no Claude**, arraste o `sdr-kit.zip` para
dentro e ligue o conector do Lovable. Depois digite, com suas palavras:

> Descompacte o sdr-kit.zip que está nesta pasta e instale o SDR Kit. Depois abra um projeto no Lovable pelo conector, ligue o banco (Lovable Cloud) e me guie na implantação desta ferramenta.

Nada disso exige terminal: quando um comando for necessário, quem roda é o Claude, pedindo a sua
autorização. (Quem preferir a linha de comando ainda pode rodar o `./install.sh` na pasta.)

**O Claude faz:** confere o que existe na máquina e no conector, pergunta o nome da sua empresa, cria o projeto no Lovable, liga o banco (Lovable Cloud), e para para te passar a bola.

**Você faz:** só a frase e o nome da empresa. Ainda não decidimos nada do produto: isso é o passo 3, e é de propósito, para você não ficar esperando build enquanto decide.

---

## Passo 2 · Ligar o GitHub (você, um clique)

O Claude te dá o link exato do seu projeto. Você abre, clica em **Connect** na conta ou organização onde o repositório vai morar, e volta dizendo "pronto".

Esse é o único passo que não dá para automatizar: o Lovable não expõe API para conectar repositório. E é um passo bom de fazer com a mão, porque é aqui que você escolhe onde o código da sua empresa vai ficar guardado.

**O Claude faz depois:** confere que o repositório apareceu e traz tudo para a sua pasta. A partir daqui, todo código nasce na sua máquina, entra no seu repositório e só então vai para o ar.

---

## Passo 3 · O wizard: você desenha a solução (você decide, Claude anota)

Aqui é o coração. São três telas de escolhas dentro do próprio Claude Code, e cada uma muda o sistema de verdade. Responda pensando na sua operação, não no que parece mais completo.

**Antes das telas**, uma linha de texto: nome da empresa, o que vocês vendem e a cidade.

**Tela 1 · O que a atendente faz**

| Pergunta | Opções | O que muda |
|---|---|---|
| O que vocês vendem? | Produtos com estoque e entrega · Serviços · Produtos digitais | Serviços e digitais não têm estoque, frete nem rastreio, e a atendente fala em agendar ou liberar acesso em vez de enviar |
| Até onde ela vai sozinha? | Tudo · Até fechar a venda · Só qualificar | Define quais partes são construídas. Quem escolhe "só qualificar" não ganha tela de pedido nem menu morto |
| Quem assume quando ela chama alguém? | Vendedores com WhatsApp próprio · Só eu, pelo painel · Ninguém | Com vendedores, cada um conecta o próprio número e recebe um briefing pronto no WhatsApp |
| Como o WhatsApp entra? | QR pela Evolution · Número oficial pela Zernio · Só simulador | Escolhe o adaptador de canal. O resto do sistema não muda |

**Tela 2 · Como ela trabalha**

| Pergunta | Opções | O que muda |
|---|---|---|
| Entende áudio? | Sim · Não por enquanto | Com sim, cada áudio vira texto antes de a atendente responder |
| Como o cliente paga? | Asaas · Combino por fora | Com Asaas, ela gera o link e sabe na hora que o pagamento caiu |
| Como ela fala? | Próxima e informal · Formal e objetiva · Descontraída | Reescreve a identidade dela, nunca as regras |
| Qual modelo de IA? | Rápido · Mais preciso · OpenAI | Custo e qualidade das respostas |

**Tela 3 · Cara do painel**

Escuro ou claro, e a cor de destaque. Se você colar o hex da sua marca, ele usa o seu, confere o contraste e avisa se a leitura piorar.

**O Claude faz:** grava suas escolhas, monta o plano de construção, mostra em cinco linhas o que vai construir, nessa ordem, e o que ficou de fora e por quê. Se alguma escolha não puder ser atendida como você pediu, ele diz na hora em vez de improvisar.

**Você faz:** decidir. E pode mudar depois com `/sdr escolhas`; ele te diz o que precisa ser reconstruído.

---

## Passo 4 · A fundação sobe e você entra no seu app (Claude constrói, você configura)

**O Claude faz:** cria o banco (leads, catálogo, cofre de chaves), o painel, o CRM e a tela de catálogo, aplica sua identidade visual, publica e te dá o endereço do app.

**Você faz:**

1. Abre o endereço, cria sua conta de administrador com seu e-mail e senha. Essa conta é sua; o Claude não tem acesso a ela.
2. Entra, e o **assistente de configuração** abre sozinho em cima do painel, em cinco passos: sua loja, catálogo, WhatsApp, inteligência e pagamento.
3. Importa seu catálogo pela tela (ou usa o de exemplo para ver funcionando primeiro).
4. Cola as chaves que forem pedidas. Elas vão direto para o cofre do seu projeto, e nem o Claude nem o kit guardam cópia.

Ao fim deste passo você já tem um sistema seu, com seus produtos, seus preços e sua cara.

---

## Passo 5 · WhatsApp no ar (Claude constrói, você lê o QR)

**O Claude faz:** constrói a conexão, o recebimento de mensagens, a fila que agrupa mensagens seguidas, a leitura de áudio e foto, e a tela de conversas.

**Você faz:** em Configurações › WhatsApp, cola a URL e a chave do seu servidor, clica em Conectar número e **lê o QR com o celular da loja**. As conversas das últimas 24 horas são importadas sozinhas. Depois manda um "oi" de outro celular e vê a mensagem chegar na tela.

Se você escolheu o número oficial pela Zernio, aqui você conecta a conta em vez de ler QR.

---

## Passo 6 · A atendente ganha cérebro (Claude constrói, você conversa com ela)

**O Claude faz:** monta a atendente com as ferramentas de catálogo, estoque e condições, o simulador dentro do app, e a inteligência do CRM (sentimento, resumo, próxima ação e pontuação do lead).

**Você faz:** conversa com ela. Primeiro no simulador, depois do seu celular. Pergunte preço, peça algo que não existe, diga que está caro, peça para falar com uma pessoa. **Este é o passo em que você mais influencia o resultado:** cada resposta estranha que você me contar vira um ajuste na personalidade dela. Vale gastar meia hora aqui.

**E aqui ela deixa de ser genérica.** Peça `/sdr voz`. Eu te dou dez situações do seu negócio (cliente pergunta preço, diz que está caro, some, quer fechar, chega bravo) e você responde como responderia no WhatsApp, com a mesma pressa. Dessas dez respostas eu tiro o jeito da casa falar: tamanho das mensagens, como você dá preço, como contorna o "tá caro", como chama cada produto, o que nunca promete. Isso vira a personalidade dela. Leva cinco minutos, e é o que mais muda o resultado do dia.

**Se você quiser que ela aprenda com o histórico da sua equipe**, é opcional e funciona assim: eu uso só o que a sua equipe escreveu nos últimos 90 dias, no máximo 150 mensagens. Mensagem de cliente não sai do seu banco em momento nenhum, e telefone, e-mail, CPF, CEP, link e o nome dos seus clientes são apagados lá dentro antes de eu ver. Eu peço a sua autorização antes, rodo uma conferência na sua frente que precisa dar zero, e nada disso é gravado de volta nem vai para o seu repositório.

Nesse modo vem de quebra um quadro do que **varia entre os seus vendedores**: o desconto citado variou de 5% a 15%, o prazo prometido para a mesma região foi de três a sete dias. Agregado, sem citar nome nem conversa. Não é para pegar ninguém. É para você decidir qual das versões vira a regra da casa, porque a partir de agora ela é uma só.

---

## Passo 7 · Ela fecha a venda (Claude constrói, você testa com dinheiro de mentira)

**O Claude faz:** pedido, link de pagamento, confirmação automática quando o cliente paga, baixa de estoque e a tela de pedidos com o rastreio.

**Você faz:** cadastra a chave do Asaas de testes, fecha uma compra fingindo ser cliente, confirma o pagamento no painel do Asaas e vê o pedido virar pago sozinho. Depois digita um código de rastreio e vê o cliente receber o link.

---

## Passo 8 · Quem sumiu e quem assume (Claude constrói, você cadastra sua equipe)

**O Claude faz:** a régua que reativa quem parou de responder, com mensagens escritas a partir da conversa, e a passagem para vendedor com gatilhos.

**Você faz:** cadastra seus vendedores com nome e telefone, e cada um conecta o próprio WhatsApp lendo um QR. Revê os gatilhos: quando a atendente deve chamar uma pessoa? Os padrões são sensatos, mas quem conhece seus clientes é você.

---

## Passo 9 · Virada de chave (você decide, Claude confere)

**Antes de virar, a banca.** Peça `/sdr banca`. Oito clientes difíceis conversam de verdade com ela, com os seus produtos e os seus preços: o que pechincha, o que some no meio, o que pergunta cinco coisas de uma vez, o que quer dez unidades com desconto, o que chegou bravo porque o pedido atrasou. Sai um boletim com nota, o que ela fechou, o que ela perdeu e por quê, e toda frase em que ela prometeu algo que a sua empresa não faz.

Aí você escolhe uma correção, eu aplico, e rodamos de novo com os mesmos clientes para você ver a nota subir. Nota abaixo de 7 não vira chave: vira lista do que falta.

**Você faz:** desliga o modo de teste (até aqui só o seu número recebia resposta), troca a chave do Asaas de testes pela de produção, e avisa a equipe.

**O Claude faz:** roda a verificação final comparando o que está no ar com o que você escolheu, e te entrega a lista do que sobrou.

A partir daqui é operação: você acompanha pelo painel, ajusta a persona quando quiser, e chama o Claude de volta quando precisar mudar algo. Todo o sistema está no seu repositório, no seu Lovable e no seu banco.

---

## O que fica com você, em uma lista

Decisões do passo 3. Suas contas e chaves. Seu catálogo e suas condições. O QR do WhatsApp. A conversa de teste que calibra a atendente. Os gatilhos de transferência. A hora de virar a chave.

## O que o Claude faz por você

O banco, as funções, as telas, a identidade visual, as publicações, as verificações e o conserto quando algo falha. Ele mostra o que fez em cada etapa e prova que funcionou antes de seguir.
