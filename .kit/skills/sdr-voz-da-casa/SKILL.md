---
name: sdr-voz-da-casa
description: A atendente aprende a escrever como a empresa escreve, sem que conversa de cliente precise ser lida por ninguém. Ditado de dez situações (padrão) ou espelho do histórico com redação determinística no banco. Gera retrato de voz, quadro de divergência e persona nova. Comando /sdr voz.
---

# /sdr voz · a voz da casa

Tom de caixinha ("próxima e informal") deixa a atendente igual à de todo mundo. Aqui ela passa a
escrever como **esta** empresa escreve.

Roda depois da etapa 03, quantas vezes quiser.

## A regra que manda em tudo nesta skill

Conversa de WhatsApp é dado pessoal de terceiro, e quem responde por ela é o dono da empresa, não o
kit. Então:

1. **O padrão não usa conversa de cliente.** A fonte recomendada é o ditado: ele escreve dez
   respostas, e pronto. Ninguém precisa autorizar nada, nada sai do lugar.
2. **Nenhuma mensagem de cliente sai do banco, em nenhum modo.** A porta de saída é uma só, a função
   `public.amostras_de_voz`, e ela só devolve `autor = 'humano'`, que é o que gente da loja escreveu.
   `agente` também fica de fora: a atendente não aprende com ela mesma.
3. **A redação é determinística e acontece dentro do Postgres**, antes de qualquer texto chegar a
   você: telefone, e-mail, CPF, CNPJ, CEP, sequência longa de dígitos, link e o nome de todo lead
   viram máscara. Valor em real e hora ficam, porque é deles que a voz é feita.
4. **Você confere antes de ler.** `conferir_amostras_de_voz` tem que devolver zero em tudo. Não
   devolveu, a extração para e vira `sdr-socorro`.
5. **Nada de conversa é gravado de volta.** O que fica em `retrato_voz` são números, regras e
   exemplos reescritos por você. Mensagem literal de cliente não entra no banco nem no repositório.

Isso não é zelo excessivo. Numa aula com sessenta pessoas, ou num cliente que tem cliente, uma
tela projetada com telefone e nome de comprador é incidente, não detalhe.

## Passo 1 · De onde vêm as amostras

`AskUserQuestion` (`header: "Amostras"`, "De onde eu tiro o jeito da casa falar?"):

1. **Eu te dito dez respostas (recomendado)** · cinco minutos, e nenhuma conversa de cliente entra
   na história. `voz_fonte = 'ditado'`.
2. **Do histórico da minha loja** · só o que a sua equipe escreveu, mascarado antes de sair do banco.
   `voz_fonte = 'historico'`.
3. **De um arquivo que eu exporto do WhatsApp** · para quem ainda não ligou o canal.
   `voz_fonte = 'colado'`.

Diga em uma linha, antes de ele escolher: "a primeira não toca em conversa de cliente; a segunda usa
só o que a sua equipe escreveu, com telefone e nome apagados antes de eu ver".

### Modo 1 · Ditado (padrão)

Mande as dez situações de uma vez, numeradas, e peça para ele responder **como responderia no
WhatsApp, com a mesma pressa e a mesma falta de cerimônia**. Use os produtos reais do catálogo.

1. Cliente pergunta o preço do `<produto mais vendido>`.
2. Ele diz que está caro.
3. Pergunta se tem em estoque e quando chega.
4. Pergunta cinco coisas de uma vez.
5. Pede desconto.
6. Quer uma coisa que vocês não têm.
7. Sumiu faz dois dias e você vai retomar.
8. Quer fechar. Como você pede a venda?
9. Está bravo com um pedido atrasado.
10. Pergunta algo que só o dono sabe responder.

Dez respostas dele valem mais que quatrocentas mensagens do histórico, porque ele escreve como quer
que soe, e não como o vendedor mais apressado da equipe escreveu numa terça à noite. Se ele responder
só algumas, siga com as que vierem e diga quantas faltaram.

### Modo 2 · Espelho do histórico

**Consentimento primeiro, uma vez, em texto curto:**

> Vou usar só o que a sua equipe escreveu nos últimos 90 dias, no máximo 150 mensagens. Telefone,
> e-mail, CPF, CEP, link e o nome dos seus clientes são apagados dentro do seu banco antes de eu ver
> qualquer coisa, e mensagem de cliente não sai daí em nenhum momento. Nada disso vai para arquivo
> nem para o repositório. Posso seguir?

Só depois: `update public.configuracoes set voz_consentimento_em = now(), voz_fonte = 'historico' where id = 1;`
Sem essa coluna preenchida, **não chame as funções**. Se ele disser não, volte ao modo 1.

Depois, nesta ordem, e sem pular a conferência:

```sql
select * from public.conferir_amostras_de_voz(90, 150);   -- tem que vir 0 em todas as seis linhas
select public.metricas_de_voz(90, 150);                    -- números, sem ninguém ler mensagem
select texto from public.amostras_de_voz(90, 40);          -- só agora, e só 40, para o julgamento
```

Se a conferência acusar qualquer linha diferente de zero, pare, mostre a linha e vá para
`sdr-socorro`. Não tente limpar na mão.

As métricas já entregam os itens 1, 2, 3, 5 e 11 do retrato sem leitura nenhuma. As 40 amostras
servem para o que exige julgamento: frase de preço, resposta à objeção, fechamento, jargão.

### Modo 3 · Arquivo exportado

Ele exporta no celular ("Exportar conversa", **sem mídia**) e salva em `.sdr/voz/`. Antes de ler:

1. Confirme que `.sdr/` está no `.gitignore` do projeto; se não estiver, acrescente e commite essa
   linha antes de qualquer outra coisa.
2. Rode `node .claude/sdr-kit/scripts/redigir-export.mjs .sdr/voz/<arquivo>.txt` para ver os autores,
   e depois com `--eu "<o nome que é a loja>"`. Ele mantém só as linhas da loja, aplica as mesmas
   máscaras, confere o resultado e escreve `<arquivo>.redigido.txt`. Saída diferente de zero
   suspeitas: não use o arquivo.
3. **Leia apenas o `.redigido.txt`.** Apague os dois ao terminar: `rm .sdr/voz/*.txt`.

Se o script não existir ou falhar, use o modo 1. Não leia o export cru.

## Passo 2 · O retrato de voz

Preencha o molde de `templates/retrato-de-voz.md`: doze itens, cada um com a evidência (o número que
veio das métricas, ou a amostra redigida). Item sem evidência vira "não deu para saber" e não é
inventado.

Mostre o retrato inteiro a ele. O que ele corrigir vale mais que o que você contou.

## Passo 3 · O quadro de divergência (só no modo 2)

Com as amostras redigidas, procure onde a casa se contradiz: maior e menor desconto citado, prazos
diferentes para a mesma região, promessa fora do catálogo, respostas diferentes para "tá caro".

**Entregue agregado, nunca conversa.** "Desconto citado variou de 5% a 15% em 23 mensagens" é o
formato. Sem nome de vendedor, sem nome de cliente, sem trecho de conversa. Se ele quiser saber quem
disse o quê, isso está no app dele, em Conversas, e é decisão de gestão, não saída desta skill.

Duas frases antes da tabela: isto não é para pegar ninguém, é para decidir qual versão vira a regra
da casa. O que ele decidir entra na persona; o que ele não quiser decidir agora fica na versão mais
conservadora (menor desconto, maior prazo, nada fora do catálogo) e vai para `proximos_passos`.

## Passo 4 · Reescrever a persona

A persona continua montada como manda `sdr-03-agente/templates/persona-tons.md`. A voz da casa
**acrescenta duas seções ao fim**, e não mexe em mais nada:

```
Como a casa escreve
<8 a 14 regras duras, uma por linha, em imperativo>

Exemplos da casa
<6 a 10 pares, no formato:>
Cliente: <a SITUAÇÃO, escrita por você em uma linha neutra>
Você: <a resposta da casa>
```

**O lado do cliente é sempre escrito por você**, nunca copiado: "Cliente: pergunta o preço de um
produto" e não a mensagem que uma pessoa real mandou. O lado da casa é o que importa, e é o único
que sai das amostras. No modo 1, os dois lados já são material dele.

Regra boa é checável: "no máximo duas linhas por mensagem", "abra com 'oi, tudo bem?'", "escreva o
preço como 'fica 189 no pix'", "nunca use emoji além de 👍 e 🙂", "chame o produto de 'peça'".
Regra vaga ("seja simpática") não entra: isso já é o tom.

Grave tudo de uma vez:

```sql
update public.configuracoes
   set persona_agente = '<persona completa>',
       retrato_voz    = '<retrato em markdown, sem conversa literal>',
       estilo_casa    = '<json: {"regras":[...],"jargao":{...}}>',
       voz_fonte      = '<ditado|historico|colado>',
       voz_atualizada_em = now()
 where id = 1;
```

Se as colunas ou as funções não existirem, aplique antes `templates/migrations/0009_voz_da_casa.sql`
pelo MCP e grave o mesmo arquivo em `supabase/migrations/`, no mesmo commit. Nada mais muda no
backend: nenhuma função precisa ser republicada, porque a persona é lida do banco a cada mensagem.

## Passo 5 · Provar, com antes e depois

Guarde a resposta atual, regrave a persona, zere o lead de teste e rode a mesma pergunta de novo:

```sql
select public.chamar_funcao('agente-sdr', jsonb_build_object(
  'lead_id','<lead de teste>','simulador',true,'texto','quanto custa o <produto real>?'));
```

Mostre as duas lado a lado. É este quadro que vende a ideia, não a explicação.

Confira ainda: tamanho dentro da faixa do retrato, saudação igual à da casa, nenhum emoji fora da
lista, nenhum termo de `vocabulario.<tipo>.termos_proibidos`, e preço vindo de ferramenta.

## Critério de saída
Retrato aprovado por ele, persona regravada com as duas seções, antes e depois na tela, e
`voz_fonte` gravado. No modo 2, `conferir_amostras_de_voz` com zero em todas as linhas, registrado
em `.sdr/estado.json` → `voz: {fonte, data, conferencia: "0/0/0/0/0/0"}`.

## Mensagem ao cliente
"Ela parou de falar como IA e passou a falar como a sua loja. O que está em 'Como a casa escreve'
saiu <do que você me ditou | do que a sua equipe escreveu, com os dados dos clientes apagados antes
de eu ver>. Se algum exemplo ficou estranho, me diga qual e eu troco."
