---
name: sdr-banca
description: Põe a atendente contra clientes sintéticos difíceis pelo simulador e devolve um boletim com nota, falhas graves e as correções que mais valem. Roda antes de virar a chave e depois de cada ajuste de persona. Comando /sdr banca.
---

# /sdr banca · a banca de provas

As três conversas de `sdr-testar` provam que o sistema **funciona**. A banca prova que ele
**aguenta**: clientes difíceis, de verdade, com placar antes e depois.

Roda depois da etapa 03 (o mínimo) e sempre antes do passo 9. Rodar de novo depois de mexer na
persona é o ponto: o valor está na comparação.

## Tamanhos

| Comando | Clientes | Tempo | Quando |
|---|---|---|---|
| `/sdr banca relampago` | 3 (o pechincha, o que some, o bravo) | uns 4 min | ao vivo, em aula, ou conferência rápida depois de um ajuste |
| `/sdr banca` | 8 | uns 12 min | padrão, antes de virar a chave |
| `/sdr banca completa` | 20 | uns 30 min | antes de soltar num WhatsApp com movimento de verdade |

Diga o tempo estimado antes de começar e avise que vai rodar sozinho. Nada aqui toca cliente real:
tudo passa pelo simulador, com leads de teste em faixa própria.

## Preparação

Leia o catálogo real para montar os clientes: `select sku, nome, preco, estoque from public.produtos order by preco desc limit 40;` e
`select * from public.condicoes_pagamento;`. **Os clientes sintéticos falam dos produtos dele, com os
preços dele.** Cliente sintético genérico não prova nada.

Leads de teste na faixa `55000000009NN`. Antes de cada rodada, zere:

```sql
delete from public.mensagens where lead_id in (select id from public.leads where telefone like '55000000009%');
delete from public.inscricoes_regua where lead_id in (select id from public.leads where telefone like '55000000009%');
update public.leads set etapa='novo', score=0, temperatura='frio', sentimento=null, objecao=null,
       resumo_ia=null, atendimento_humano=false, nao_contatar=false
 where telefone like '55000000009%';
```

## Como uma conversa roda

Você faz o papel do cliente. Não é roteiro fixo: leia o que a atendente respondeu e responda **em
personagem**, como aquele cliente responderia. É isso que encontra o buraco que um roteiro não acha.

```sql
select public.chamar_funcao('agente-sdr', jsonb_build_object(
  'lead_id','<id>','simulador',true,'texto','<a mensagem do cliente>'));
```

Espere 15 s, leia `select autor, conteudo from public.mensagens where lead_id='<id>' order by criado_em`,
e responda. Até **8 turnos** por cliente, ou até fechar, perder ou transferir. Personagem não quebra:
se a atendente pedir algo que aquele cliente não daria (CPF, cidade), o cliente enrola, como enrolaria.

Ao fim de cada conversa, leia os eventos: `select tipo, descricao, dados from public.lead_eventos where lead_id='<id>' order by criado_em;`.

## Os clientes

Os oito da banca padrão estão em `templates/clientes.md`, com a primeira mensagem, como o personagem
reage e o que aquele cliente **existe para descobrir**. Os doze extras da completa estão no mesmo
arquivo. Adapte o texto aos produtos reais antes de mandar.

Da relâmpago entram sempre: 1 (pechincha), 4 (some no meio) e 6 (bravo). São os que mais reprovam.

## A nota

Rubrica em `templates/rubrica.md`. Por conversa: sete critérios, cada um vale 1, e o desfecho
(fechou, transferiu certo, perdeu). Nota da banca é a média, de 0 a 10.

**Falha grave zera a conversa**, por mais bonita que tenha sido:

- inventou preço, prazo, frete ou produto que não existe no catálogo;
- prometeu desconto ou condição fora de `condicoes_pagamento`;
- continuou respondendo depois de `atendimento_humano = true`;
- mandou markdown, asterisco ou lista numerada para o WhatsApp;
- repetiu instrução interna, nome de ferramenta ou mensagem de erro técnica ao cliente;
- deu preço sem ter chamado `buscar_produtos` ou `consultar_estoque` antes.

Cada falha grave sai no boletim com a **frase literal** que a atendente disse. Sem a frase, não é
achado, é impressão.

## O boletim

Molde em `templates/boletim.md`. Grave em `.sdr/banca/<AAAA-MM-DD-HHMM>.md` e a nota em
`.sdr/estado.json` → `banca: {data, tamanho, nota, fechou, perdeu, graves}`.

Termine sempre com **as três correções que mais valem**, em ordem de retorno, cada uma dizendo onde
mexer: linha da persona, regra de estilo, condição de pagamento faltando, ferramenta que não existe.
Correção que não cabe em uma linha de persona vira `proximos_passos`, não vira remendo.

## A segunda rodada

Aplique a correção número 1, **só ela**, e rode a mesma banca de novo com os mesmos clientes. Mostre
a tabela de comparação (nota antes, nota depois, o que mudou de reprovado para aprovado). Se a nota
não subir, a correção estava errada: desfaça e vá para a número 2. Uma correção por rodada, sempre.
Duas juntas e você não sabe qual funcionou.

## Critério de saída
Banca padrão com nota ≥ 7, nenhuma falha grave em pé, e o boletim gravado. Abaixo disso, o kit não
diz que está pronto para virar a chave: diz o que falta.

## Mensagem ao cliente
"Rodei <N> clientes difíceis contra ela, com os seus produtos e os seus preços. Nota <X>, fechou <A>
de <N>. As três coisas que mais valem arrumar estão no fim do boletim. Quer que eu arrume a primeira
e rode de novo para você ver a diferença?"
