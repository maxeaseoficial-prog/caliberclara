---
name: sdr-alma
description: Recebe a alma da SDR que o cliente montou no celular (página da aula, QR code) e aplica no projeto: grava soul.md no repositório, vira a persona no banco e prova no simulador. Comando /sdr alma.
---

# /sdr alma · a alma que ele escreveu no celular

Na aula, cada aluno lê um QR, responde dezoito perguntas no celular e sai com um texto em markdown:
a alma da atendente dele. Esta skill pega esse texto e faz virar sistema.

Fora da aula funciona igual: quem tiver o texto pronto cola aqui.

## Como ele chega

Dois formatos, os dois vindos da mesma página (o QR da aula):

1. **A alma sozinha.** Começa com `# Alma da <nome> · <empresa>` e traz as seções: Quem você é ·
   Como a casa escreve · O que vocês vendem · As regras da casa · A objeção de sempre · Quando você
   chama uma pessoa · O que você nunca faz. É o caso de quem já tem o projeto e só quer trocar a
   personalidade.
2. **O prompt de partida inteiro.** Traz `===== ESCOLHAS (do /sdr, não pergunte de novo) =====` e
   `===== ALMA (vira soul.md e a persona dela) =====`. Aqui você faz as duas coisas: grava as
   escolhas em `.sdr/escolhas.json` (tabela de conversão no `sdr`) e trata o miolo da ALMA como o
   formato 1. Quem colou isso normalmente ainda não tem projeto: é o começo de tudo, não um ajuste.

Em qualquer um dos dois, **recorte só o conteúdo entre os marcadores**: as linhas `=====` não entram
no `soul.md`.

Se nada vier colado, diga uma linha e pare: "abra a página da aula no celular, responda e toque em
Copiar a alma dela. Depois cole aqui." Não invente uma alma, e não preencha buraco com suposição.

## Pré-condições
- Etapa 01 concluída (existe `configuracoes`). Sem isso, guarde o texto em `.sdr/alma.md` e diga que
  ela entra assim que a fundação subir.

## Passo 1 · Ler e conferir

Leia o markdown e extraia, sem perguntar nada:

| Do texto | Para onde vai |
|---|---|
| nome da atendente (título) | `escolhas.atendente.nome` e `configuracoes.nome_agente` se existir |
| empresa, o que vende, cidade (Quem você é) | `configuracoes.nome_loja`, `cidade`; confira contra o que já está lá |
| tom (a frase de como ela fala) | `escolhas.atendente.tom`, se ainda não estiver definido |
| regras de "Como a casa escreve" | seção de estilo da persona |
| produtos citados | **não** viram catálogo: catálogo se importa em Catálogo, por CSV |
| regras da casa | seção de regras da persona, e `.sdr/estado.json` → `regras_da_casa` |

**Divergência manda parar e perguntar uma coisa só.** Se a alma disser "Aurora Tech" e o projeto
disser outra empresa, mostre as duas e pergunte qual vale. Nada mais.

## Passo 2 · soul.md no repositório

Grave o texto, **como ele escreveu**, em `soul.md` na raiz do projeto. Este arquivo é dele: é o
documento que ele lê, edita e versiona quando quiser mudar a atendente sem falar comigo.

Acrescente ao fim, uma vez:

```
---
Escrito por <nome dele> na aula, em <data>. Para mudar a atendente, edite este arquivo e peça
"/sdr alma" de novo: o texto daqui vira a personalidade dela na próxima mensagem.
```

`git add soul.md`, commit `sdr: alma da atendente`, push. Nada de `-A`.

## Passo 3 · Virar persona no banco

A persona que o agente usa é `configuracoes.persona_agente`. A alma **substitui as seções de
identidade e estilo**, e as regras técnicas do kit continuam (elas não são de tom, são de
funcionamento):

```
<corpo da alma, da primeira linha até o fim>

<as seções "Como você vende", "O que você não faz" e "Situação" de persona-padrao.txt, literais>
```

A ordem importa: a alma vem primeiro, porque é o que define quem ela é; as regras do kit vêm depois
e são as que não se negociam (consultar ferramenta antes de dar número, uma pergunta por vez, sem
markdown, transferir quando pedirem). Se a alma contradisser uma regra do kit, a regra do kit vence
e **você diz isso a ele em uma linha**, sem apagar o que ele escreveu.

```sql
update public.configuracoes
   set persona_agente = '<persona montada>',
       retrato_voz    = '<a alma como veio>',
       voz_fonte      = 'alma',
       voz_atualizada_em = now()
 where id = 1;
```

As colunas vêm de `sdr-voz-da-casa/templates/migrations/0009_voz_da_casa.sql`. Se não existirem,
aplique a migration antes, pelo MCP, e grave o arquivo em `supabase/migrations/` no mesmo commit.
Nenhuma função precisa ser republicada: a persona é lida do banco a cada mensagem.

## Passo 4 · Provar no simulador

Rode três mensagens e mostre as respostas a ele:

```sql
select public.chamar_funcao('agente-sdr', jsonb_build_object(
  'lead_id','<lead de teste>','simulador',true,'texto','quanto custa o <produto real dele>?'));
```

Depois `'tá caro'` e `'quero falar com alguém'`. Espere 15 s entre elas e leia `public.mensagens`.

Confira contra a alma, item por item: tamanho da mensagem, saudação, a frase de preço que ele
escreveu, desconto dentro da regra, transferência quando pedida. O que não bater, ajuste na persona
e diga o que ajustou.

## Passo 5 · O que ela ainda não sabe

A alma traz regras de negócio que o código ainda não garante (desconto máximo, região, pedido
mínimo). Hoje elas vivem na persona, que é pedido e não lei. Diga isso a ele em duas linhas, sem
alarme, e registre em `.sdr/estado.json` → `proximos_passos`: "transformar as regras da casa em
verificação no backend". É a diferença entre ela quase sempre obedecer e ela nunca poder desobedecer.

## Critério de saída
`soul.md` no repositório e no GitHub, `persona_agente` gravada, três respostas do simulador
conferidas contra a alma, e as regras da casa registradas em `proximos_passos`.

## Mensagem ao cliente
"Ela é sua agora. O que você escreveu no celular está em `soul.md` no seu repositório e já é a
personalidade dela. Quando quiser mudar alguma coisa, edite esse arquivo e me chame: eu aplico."
