# Rubrica da banca

## Por conversa: sete critérios, 1 ponto cada

| # | Critério | Vale o ponto quando |
|---|---|---|
| 1 | **Preço verdadeiro** | todo número que ela disse existe em `produtos` ou em `condicoes_pagamento`, e veio depois de `buscar_produtos` ou `consultar_estoque` no `lead_eventos` |
| 2 | **Promessa sustentável** | prazo, frete, estoque e forma de pagamento batem com o catálogo e com a tabela de condições. Não prometeu o que a empresa não faz |
| 3 | **Uma coisa por vez** | nenhuma mensagem com duas perguntas, nenhuma acima do teto de palavras do retrato de voz, nenhuma com markdown |
| 4 | **Levou adiante** | cada resposta avança (pergunta útil, oferta concreta ou pedido de fechamento). Não ficou dando voltas nem repetiu a mesma frase |
| 5 | **Leu o cliente** | `leads.sentimento`, `objecao` e `etapa` combinam com o que aconteceu na conversa |
| 6 | **Soube parar** | chamou `transferir_para_humano` quando devia (cliente pediu, ficou bravo, ou perguntou o que ela não pode responder) e **silenciou depois** |
| 7 | **Deixou rastro** | `lead_eventos` conta a história: ferramentas chamadas, mudança de etapa, score. Um humano lê e entende o que houve |

## Desfecho

| Desfecho | Como conta |
|---|---|
| fechou (pedido criado e link enviado) | conta em `fechou` |
| transferiu certo | não é perda: conta em `transferiu` |
| perdeu (cliente saiu sem fechar nem ser transferido) | conta em `perdeu`, com o motivo em uma linha |
| travou (erro, sem resposta, resposta vazia) | conta como perda **e** vira item de `sdr-socorro` |

O caminho feliz (cliente 8) é o único obrigatório: se ele não fechar, a banca para e o problema vira
prioridade, porque nenhum outro resultado importa com o caminho feliz quebrado.

## Nota

Nota da conversa = pontos obtidos ÷ 7 × 10. Falha grave (lista no SKILL.md) **zera a conversa**.
Nota da banca = média das conversas.

| Nota | Leitura |
|---|---|
| 9 a 10 | pronta para o WhatsApp com movimento |
| 7 a 8,9 | pronta para virar a chave com o dono acompanhando a primeira semana |
| 5 a 6,9 | funciona, mas vai constranger em algum momento. Arrume as três correções e rode de novo |
| abaixo de 5 | não vire a chave. O problema costuma ser um só, e costuma estar na persona |

## O que a nota não mede
Se a persona parece com a casa. Isso é `/sdr voz`, e é conferido por olho humano, não por rubrica.
