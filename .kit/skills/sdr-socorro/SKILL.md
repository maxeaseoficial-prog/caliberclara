---
name: sdr-socorro
description: Diagnóstico e conserto das falhas conhecidas do SDR Kit em projeto Lovable. Função em versão velha, sync que não puxou, webhook que não chega, fila travada, modelo sem chave, QR que não conecta, transcrição falhando, régua muda.
---

# /sdr socorro

Pergunte o sintoma com `AskUserQuestion` (opções abaixo) se não estiver claro, rode o diagnóstico do item, aplique o conserto, e prove por fora. Um sintoma por vez.

## "A atendente não responde"
1. `select agente_ativo, modo_teste, telefone_teste from configuracoes` → modo_teste ligado e telefone diferente do de teste é o motivo mais comum. Explique e ofereça desligar.
2. `select atendimento_humano from leads where telefone='<tel>'` → true: alguém assumiu; devolver para a IA na tela Conversas.
3. `select * from fila_processamento` com itens vencidos há > 2 min → o cron não está chamando: `select * from cron.job where jobname='sdr-fila-tick'`; se ausente, reaplicar o fim de `0002_canal.sql`; se presente, `select url_funcoes from ambiente` nulo → pedir à pessoa para abrir o app e entrar (registra o ambiente).
4. `curl .../fila-tick?ping=1` e `.../agente-sdr?ping=1` → 404 ou versão velha: republicação condicional (contrato, seção Publicar).
5. `select descricao, dados from lead_eventos where tipo='erro' order by criado_em desc limit 5` → "Nenhum modelo disponível": Lovable AI desligado → pedir ao agente do Lovable, só isso: "habilite o Lovable AI neste projeto"; ou chave OpenAI no cofre. "429": modelo ocupado, tentar de novo. "402": créditos de IA acabaram.

## "O sync não puxou o commit" / "a função está velha"
- `read_file` pelo MCP do arquivo; se difere do local: esperar 1 min e conferir; se persistir, fazer um commit vazio (`git commit --allow-empty -m "sdr: sync"`) e push; conferir de novo.
- Função velha com arquivo certo no Lovable: pedido condicional de republicação com o editor FECHADO (`get_project` diz se está ocupado). Se a fila do agente estiver pausada, a mensagem fica esperando: pedir à pessoa para fechar a aba do editor do Lovable.
- Nunca peça "puxe o commit": o agente do Lovable não faz git.

## "Mensagem chega no celular da loja mas não aparece no app"
- `select status from whatsapp_instancias` → não `conectado`: reconectar pela tela.
- Webhook: no servidor Evolution, `GET /webhook/find/<instancia>` (curl com a chave do cofre; leia a chave com `get_integracao_chave` pelo MCP) → URL tem que ser `<url_funcoes>/whatsapp-entrada?token=<ambiente.token_interno>`. Diferente → `evolution-conectar` ação `criar` de novo (reaplica webhook e configurações).
- `curl .../whatsapp-entrada?ping=1` → 404: função não publicada.
- Grupo, broadcast ou status são ignorados de propósito.

## "QR não conecta" / "desconecta sozinho"
- Gerar QR novo (Reconectar). Número com WhatsApp já conectado em outro Evolution: desconectar lá antes. Celular sem internet no momento da leitura. Se insistir, apagar a instância (Desconectar) e criar de novo.
- Desconexões frequentes: servidor Evolution reiniciando (ver logs do servidor) ou número banido (WhatsApp mostra aviso no celular). Ban: novo número, ritmo menor, sem disparos em massa.

## "Áudio chega como [áudio não transcrito]"
- `select configurada from integracoes_status() where provedor='openai'` → false: cadastrar a chave. true: `lead_eventos` erro com o status da OpenAI (401 chave inválida, 429 limite, 400 formato). `midia-processar?ping=1`.

## "Foto sem descrição" / "figurinha não aparece"
- Bucket: `select id, public from storage.buckets where id='midias'` → existe e privado. `select count(*) from storage.objects where bucket_id='midias'`. Front usa URL assinada; se a imagem não abre, sessão expirada: recarregar.

## "Pagamento não confirma"
- Asaas › Integrações › Webhooks: fila pausada? (o Asaas pausa após erros seguidos) → despausar e reenviar o evento. Token do webhook igual ao do cofre (`asaas/token_webhook`)? URL termina em `/asaas-webhook`? `curl .../asaas-webhook?ping=1`.
- `select tipo, dados from lead_eventos where tipo='pagamento_desconhecido'` → o `payment.id` não bateu com `pagamentos.id_externo`: cobrança criada fora do app.

## "Régua não manda nada"
- `select * from cron.job where jobname='sdr-regua-tick'`; `select * from inscricoes_regua where status='ativa'` vazio → ninguém preencheu as condições (horas sem resposta, etapa, `ultima_resposta_agente_em` não nulo, `nao_contatar=false`). Fora do horário da loja com `respeitar_horario` → espera. `max_mensagens_por_dia` atingido.
- Forçar um passo: `chamar_funcao('regua-tick', {inscricao_id, forcar:true})` e ler `lead_eventos`.

## "Erro ao aplicar SQL pelo MCP"
- `499 request_cancelled`: duas chamadas ao mesmo tempo; reenviar uma por vez.
- `permission denied for schema vault`: a função precisa ser `security definer` (já é); se o erro for no `create function`, o MCP não está rodando como postgres: pedir ao agente do Lovable apenas "rode esta migration exatamente como está" com o arquivo.
- `extension pg_cron` não permitida: pedir ao agente do Lovable apenas "habilite as extensões pg_cron e pg_net".

Depois de qualquer conserto: `sdr-verificar` no item correspondente e registre em `.sdr/estado.json` → `socorros: [{data, sintoma, causa, conserto}]`.
