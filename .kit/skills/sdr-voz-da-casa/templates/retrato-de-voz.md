# Retrato de voz da casa

Molde. Cada item sai com evidência (o número contado ou a mensagem real que serviu de base).
Item sem evidência vira "não deu para saber", e não é inventado.

| # | Item | O que medir | Evidência |
|---|---|---|---|
| 1 | Tamanho | palavras por mensagem: média e teto. A casa manda uma linha ou um bloco? | média de N mensagens |
| 2 | Ritmo | uma mensagem longa ou três curtas seguidas? | quantas vezes mandou 2+ seguidas |
| 3 | Saudação | a primeira frase, literal, e as variações | as 3 aberturas mais frequentes |
| 4 | Tratamento | você, senhor, o nome do cliente, apelido | contagem |
| 5 | Emoji | quais aparecem, com que frequência, e onde (fim de frase? nunca no preço?) | lista com contagem |
| 6 | Preço | a frase exata usada para dar preço: "fica", "sai por", "custa", "está" | 3 exemplos reais |
| 7 | Objeção de preço | o que a casa responde para "tá caro" | 2 exemplos reais |
| 8 | Fechamento | a frase que pede a venda | 2 exemplos reais |
| 9 | Jargão | como a casa chama os produtos e as coisas do dia a dia (peça, unidade, kit, sku, "o azulzinho") | glossário de 5 a 15 termos |
| 10 | Nunca diz | o que não aparece em nenhuma mensagem e seria de esperar (desconto? prazo? "não temos"?) | ausência observada |
| 11 | Tempo de resposta | mediana entre a pergunta do cliente e a resposta da casa, no horário comercial | mediana |
| 12 | Erros que a casa comete | abreviação, caixa alta, falta de pontuação, áudio no meio do texto | o que reproduzir e o que não |

## Do retrato para a persona

Item vira regra dura quando é checável. A tradução costuma ser esta:

| Item | Vira |
|---|---|
| 1 e 2 | "no máximo N palavras por mensagem" e "uma mensagem por vez, nunca duas seguidas" |
| 3 e 4 | "abra com '<frase>'" e "trate por <tratamento>, nunca por <o outro>" |
| 5 | "use no máximo os emoji <lista>, no fim da frase, nunca junto do preço" |
| 6 | "escreva preço assim: '<frase da casa>'" |
| 7 e 8 | não vira regra, vira **exemplo** na seção "Exemplos da casa" |
| 9 | "chame <coisa> de <termo da casa>" |
| 10 | "nunca prometa <o que a casa nunca promete>" |
| 12 | quase sempre **não** se reproduz: erro de digitação humano em máquina vira desleixo. A exceção é abreviação que a casa usa sempre ("pq", "vc"), e mesmo essa só se o dono confirmar. |

## De onde sai cada evidência

| Itens | Fonte | Ninguém lê mensagem? |
|---|---|---|
| 1, 2, 3, 5, 11 | `metricas_de_voz()` | sim, são só números |
| 6, 7, 8, 9, 10, 12 | até 40 amostras já redigidas | leitura mínima, e só do lado da loja |
| todos, no modo ditado | as dez respostas que ele escreveu | não há conversa de cliente na história |

## O que nunca entra
Nome, telefone, endereço, CPF, número de pedido e valor de compra de cliente. No modo histórico
isso já vem mascarado do banco pela `redigir_texto`, e a `conferir_amostras_de_voz` prova. Nos
exemplos da persona, **o lado do cliente é escrito por você em uma linha neutra** ("pergunta o preço
de um produto"), nunca copiado de uma conversa real. O que fica gravado é estilo, não dado de gente.
