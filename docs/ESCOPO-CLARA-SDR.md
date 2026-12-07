# Cáliber Clara · escopo v0.2

Rascunho feito a partir da leitura do site da aula (alma-da-sdr.lovable.app) e do `sdr-kit.zip`. Tudo o que está marcado como **[decidir]** ainda não foi decidido.

## 1. O que a Clara é
IA de prospecção e relacionamento da Cáliber: busca novos clientes no Instagram e em outras redes, nutre leads, responde mensagens e alimenta o CRM. Entra no mesmo conjunto de Cáliber IA (assistente) e Cáliber Tower (gestão da rotina dos clientes).

## 2. O que o kit já entrega (reaproveitar)
Base técnica: Supabase (banco, Vault de chaves, cron, Edge Functions em Deno) + app React (TanStack, shadcn). O Lovable Cloud é só um Supabase gerido.

| Peça do kit | Serve para a Clara |
|---|---|
| Canal WhatsApp (Evolution por QR, ou oficial Meta via Zernio) | Sim, falar com o lead. Os dois gravam no mesmo formato, então outros canais entram como novo adaptador |
| Percepção: áudio transcrito, imagem descrita, fila de 8s que agrupa mensagens | Sim, sem mudança |
| Agente com ferramentas (até 5 rodadas), alma/persona em `soul.md`, voz da casa | Sim, trocando as ferramentas de loja por ferramentas de SDR |
| CRM que se preenche (resumo, temperatura, objeção, score, etapa, linha do tempo) | Sim, é a parte mais próxima do que a Clara faz |
| Régua de reativação (sequências por motivo, cancela ao responder ou pedir para sair) | Sim, é a nutrição de leads |
| Transferência para humano com briefing escrito pela IA | Sim, passa o lead quente para o time |
| Banca (8 clientes difíceis + nota) e simulador | Sim, adaptando os clientes de teste para leads frios |
| Cofre de chaves, pre-commit contra segredo, skill de socorro | Sim |

## 3. O que não serve e sai
Catálogo e estoque, pedido, link de pagamento (Asaas), rastreio. A Clara não vende produto num carrinho: qualifica, agenda e passa para uma pessoa. **[decidir]** se ela agenda reunião sozinha (precisa de agenda) ou só entrega o lead quente.

## 4. O que precisa ser construído (não existe no kit)
1. **Descoberta de leads** em Instagram e outras redes. Não há conector pronto.
2. **Abordagem ativa (outbound)**: fila de contatos, limite diário, horários, mensagem de abertura escrita pela IA, parada ao primeiro "não".
3. **Perfil do lead**: dados do perfil, sinais de interesse, origem, e dedupe.
4. **Integração com o CRM da Cáliber** **[decidir]**: usar o CRM do kit ou alimentar o que já existe.
5. **Ligação com a Tower e com a Cáliber IA**: memória e dados compartilhados **[decidir]**.
6. **Ferramentas de SDR para o agente**: registrar lead, qualificar, marcar etapa, agendar, pedir humano.

## 5. Adaptação para hospedarmos nós mesmos
Pontos do kit presos ao Lovable e a troca proposta:

| Hoje | Troca |
|---|---|
| Backend no Lovable Cloud | Projeto Supabase nosso (já temos conector) |
| Modelo pelo gateway do Lovable (`_shared/ia.ts`; fallback OpenAI direto) | Provedor nosso, incluindo Claude, com a chave no Vault |
| Funções republicadas pedindo ao agente do Lovable | Deploy direto das Edge Functions no Supabase |
| App publicado pelo Lovable a cada commit | Hospedagem nossa (Vercel, já temos conector) |
| `install.sh` e skills assumem o conector do Lovable | Reescrever o passo de implantação |
| `lib/lovable-error-reporting` importado no `__root.tsx` | Remover |

O que já é portátil: migrations SQL, Edge Functions, `registrar_ambiente`, cron, Vault.

## 6. Riscos para decidir antes de construir
- **Regras das redes**: pelo que conheço, a API oficial do Instagram só permite mensagem para quem interagiu com a conta, e coletar perfis em massa (scraping) vai contra os termos da Meta. Conferir antes de escolher a fonte de leads; alternativas são formulários, anúncios, comentários/DM de entrada e bases de dados licenciadas.
- **WhatsApp**: número por QR pode ser bloqueado em abordagem ativa; o oficial exige template aprovado para iniciar conversa.
- **LGPD**: base legal para contatar, opt-out em toda mensagem e registro de origem do dado.

## 7. Decisões (07/12)
1. **Quem a Clara contata:** leads que interagem (entrada) **e** abordagem a frio.
2. **Canais de abordagem a frio:** Instagram e LinkedIn. Entrada: Instagram e, se a gente quiser, WhatsApp.
3. **CRM:** próprio, integrado ao app da Clara. Conexão com outro CRM (e com a Tower) fica para depois, por adaptador.
4. **Hospedagem:** app na Vercel (deploy automático a cada push na `main`), banco no Supabase nosso.

### Ainda em aberto
- Quem recebe o lead quente e como (pessoa, agenda, reunião).
- Perfil de cliente ideal que a Clara deve buscar.
- Modelo de IA e chave (Claude ou outro).
- Como fazer a abordagem a frio dentro das regras: Instagram e LinkedIn não oferecem API oficial para mensagem fria em massa, e automação por login/scraping viola os termos e pode derrubar as contas. Caminhos possíveis: a Clara prepara a lista e a mensagem e uma pessoa envia (semiautomático), ferramenta aprovada do LinkedIn (ex.: Sales Navigator com limites), ou convite/comentário feito pela conta de forma humana. Decidir antes da fase 5.

## 8. Fases sugeridas
1. **Fundação**: Supabase e app nossos, sem Lovable; kit rodando no simulador.
2. **Cérebro**: alma da Clara e ferramentas de SDR; banca adaptada.
3. **CRM próprio e canal de entrada**: leads, funil, conversas e histórico no banco; Instagram/WhatsApp de entrada.
4. **Nutrição e transferência**: régua e briefing para o time.
5. **Prospecção a frio (Instagram e LinkedIn)**: descoberta de leads, mensagem e fila de envio, no formato definido nas regras acima.
