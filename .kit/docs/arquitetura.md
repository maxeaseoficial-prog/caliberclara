# Arquitetura

Cinco circuitos, um banco (Lovable Cloud = Supabase gerido). Detalhe em cada skill.

| Circuito | Funções | Tabelas |
|---|---|---|
| Entrada | `whatsapp-entrada` (webhook Evolution) → gatilhos por texto (etapa 7) → `agendar_processamento` → cron 10 s → `fila-tick` → `agente-sdr` | leads, mensagens, fila_processamento, whatsapp_instancias |
| Cérebro | `agente-sdr` (persona + ficha + 20 msgs + ferramentas, ≤5 rodadas) → `whatsapp-envio`; em paralelo `analisar-conversa` (JSON) → score/etapa → gatilhos por análise | leads, lead_eventos, produtos, condicoes_pagamento |
| Fechamento | ferramentas `criar_pedido`, `gerar_link_pagamento` (Asaas) → `asaas-webhook` → pedido pago → `envios` (gatilho) → `envio-notificar` | pedidos, pedido_itens, pagamentos, envios |
| Nutrição | cron 15 min → `regua-tick` (inscreve por motivo, escreve o passo com IA, cancela ao responder/pagar/opt-out) | sequencias, sequencia_passos, inscricoes_regua |
| Transferência | `_shared/transferencia.ts` (`avaliarGatilhos` → `transferir`): chamado por `whatsapp-entrada` (texto), `agente-sdr` (ferramenta `transferir_para_humano` e gatilho `erro_ferramenta`), `analisar-conversa` (sentimento, quente com objeção, valor alto) e `transferencia-acao` (tela). Rodízio `proximo_vendedor()`, briefing pela IA → `whatsapp-envio {telefone}` ao vendedor pelo número da loja, aviso ao cliente, saudação pelo número do vendedor (`instancia_vendedor_id`). `evolution-conectar {vendedor_id}` cria `vendedor-<slug>`; `whatsapp-entrada` nessa instância grava `humano`/assume e não agenda o agente. `devolver_para_ia()` e `transferencias_abertas()` para a tela. | vendedores, gatilhos_transferencia, transferencias, leads.vendedor_id, whatsapp_instancias.vendedor_id, configuracoes.url_app |

Canal é adaptador: Evolution (QR, não oficial) e Zernio (API oficial da Meta, Embedded Signup). Os dois gravam o mesmo formato em `mensagens` e enviam pelo mesmo `whatsapp-envio` (que escolhe o canal por `configuracoes.canal_ativo`). Mídia vira texto em `mensagens.conteudo`, então agente, CRM e régua não sabem de canal nem de tipo.

Chaves: só no cofre (Vault) via `set_integracao_chave` / `get_integracao_chave`. Endereço das funções: tabela `ambiente`, gravada pelo app no login (`registrar_ambiente`). Cron e gatilhos chamam funções por `chamar_funcao`, que lê `ambiente`.

Transferência em uma linha: quem pede uma pessoa não passa pela IA (entrada), quem a IA não resolve vai para uma pessoa (agente/análise), e a pessoa recebe no próprio WhatsApp o que precisa saber antes de responder (briefing). Sem a etapa 7 aplicada, `avaliarGatilhos` devolve null e `transferir` só marca `atendimento_humano`, como nas etapas 3 a 6.
