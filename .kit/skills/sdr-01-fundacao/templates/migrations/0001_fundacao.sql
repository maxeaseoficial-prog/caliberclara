-- SDR Kit · Etapa 1 · Fundação
-- Idempotente: pode ser reaplicada. Nomes em português, sem acento. Tabelas no plural.
create extension if not exists pg_trgm;
create extension if not exists pgcrypto;
create extension if not exists pg_net;
create extension if not exists pg_cron;

-- ---------------------------------------------------------------------------
-- ambiente: endereço das funções e token interno. É DADO gravado pelo app no
-- login (registrar_ambiente), nunca URL fixa em função. Sobrevive a remix.
-- ---------------------------------------------------------------------------
create table if not exists public.ambiente (
  id int primary key default 1 check (id = 1),
  url_funcoes text,
  token_interno text not null default encode(gen_random_bytes(24), 'hex'),
  atualizado_em timestamptz not null default now()
);
insert into public.ambiente (id) values (1) on conflict (id) do nothing;

create or replace function public.registrar_ambiente(p_url_funcoes text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_url_funcoes !~ '^https://[a-z0-9-]+\.supabase\.co/functions/v1$' then
    raise exception 'url_funcoes invalida: %', p_url_funcoes;
  end if;
  update public.ambiente set url_funcoes = p_url_funcoes, atualizado_em = now() where id = 1;
end $$;

-- chamar_funcao: usada por cron e gatilhos. Só chama se o ambiente estiver registrado.
create or replace function public.chamar_funcao(p_nome text, p_corpo jsonb default '{}'::jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_url text; v_token text; v_id bigint;
begin
  select url_funcoes, token_interno into v_url, v_token from public.ambiente where id = 1;
  if v_url is null then return null; end if;
  select net.http_post(
    url := v_url || '/' || p_nome,
    body := p_corpo,
    headers := jsonb_build_object('Content-Type','application/json','x-token-interno', v_token),
    timeout_milliseconds := 25000
  ) into v_id;
  return v_id;
end $$;
revoke execute on function public.chamar_funcao(text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- configuracoes (uma linha)
-- ---------------------------------------------------------------------------
create table if not exists public.configuracoes (
  id int primary key default 1 check (id = 1),
  nome_loja text not null default 'Minha loja',
  persona_agente text,
  horario_inicio time not null default '08:00',
  horario_fim time not null default '20:00',
  fuso text not null default 'America/Sao_Paulo',
  tempo_agrupamento_segundos int not null default 8,
  horas_sem_resposta_para_regua int not null default 6,
  agente_ativo boolean not null default true,
  modo_teste boolean not null default true,
  telefone_teste text,
  modelo_ia text not null default 'google/gemini-2.5-flash',
  canal_ativo text not null default 'evolution' check (canal_ativo in ('evolution','zernio')),
  cidade text,
  onboarding_concluido boolean not null default false,
  onboarding_passo int not null default 1,
  atualizado_em timestamptz not null default now()
);
insert into public.configuracoes (id) values (1) on conflict (id) do nothing;
-- projetos criados antes do onboarding
alter table public.configuracoes add column if not exists cidade text;
alter table public.configuracoes add column if not exists onboarding_concluido boolean not null default false;
alter table public.configuracoes add column if not exists onboarding_passo int not null default 1;

-- ---------------------------------------------------------------------------
-- catálogo e condições
-- ---------------------------------------------------------------------------
create table if not exists public.produtos (
  id uuid primary key default gen_random_uuid(),
  sku text not null unique,
  nome text not null,
  categoria text,
  descricao text,
  preco numeric(12,2) not null default 0,
  preco_pix numeric(12,2),
  estoque int not null default 0,
  prazo_envio_dias int not null default 2,
  peso_gramas int,
  imagem_url text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists produtos_nome_trgm on public.produtos using gin (nome gin_trgm_ops);
create index if not exists produtos_descricao_trgm on public.produtos using gin (coalesce(descricao,'') gin_trgm_ops);

create table if not exists public.condicoes_pagamento (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('pagamento','frete')),
  nome text not null unique,
  descricao text,
  parcelas_max int not null default 1,
  juros_mensal_pct numeric(6,2) not null default 0,
  desconto_pct numeric(6,2) not null default 0,
  valor_minimo numeric(12,2) not null default 0,
  valor numeric(12,2) not null default 0,
  regioes text default 'todas',
  ativo boolean not null default true,
  atualizado_em timestamptz not null default now()
);

-- busca tolerante a erro de digitação (usada pela ferramenta buscar_produtos)
create or replace function public.buscar_produtos(p_termo text, p_limite int default 5)
returns setof public.produtos language sql stable as $$
  select p.* from public.produtos p
  where p.ativo
    and (
      p.nome ilike '%' || p_termo || '%'
      or coalesce(p.categoria,'') ilike '%' || p_termo || '%'
      or coalesce(p.descricao,'') ilike '%' || p_termo || '%'
      or p.sku ilike '%' || p_termo || '%'
      or similarity(p.nome, p_termo) > 0.25
    )
  order by greatest(similarity(p.nome, p_termo), case when p.nome ilike '%' || p_termo || '%' then 0.9 else 0 end) desc, p.estoque desc
  limit p_limite;
$$;

-- ---------------------------------------------------------------------------
-- leads (o card do CRM), mensagens, eventos
-- ---------------------------------------------------------------------------
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  nome text,
  nome_whatsapp text,
  telefone text not null unique,
  avatar_url text,
  avatar_atualizado_em timestamptz,
  origem text not null default 'whatsapp',
  cidade text,
  etapa text not null default 'novo' check (etapa in ('novo','em_qualificacao','qualificado','link_enviado','pago','enviado','perdido','em_nutricao')),
  temperatura text not null default 'frio' check (temperatura in ('frio','morno','quente')),
  score int not null default 0 check (score between 0 and 100),
  sentimento text check (sentimento in ('positivo','neutro','negativo','frustrado')),
  objecao text check (objecao in ('preco','prazo','confianca','indecisao','nenhuma')),
  resumo_ia text,
  proxima_acao text,
  produto_interesse text,
  valor_potencial numeric(12,2),
  atendimento_humano boolean not null default false,
  nao_contatar boolean not null default false,
  ultima_mensagem_em timestamptz,
  ultima_resposta_agente_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists leads_etapa_idx on public.leads (etapa);
create index if not exists leads_ultima_msg_idx on public.leads (ultima_mensagem_em desc);

create table if not exists public.mensagens (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  direcao text not null check (direcao in ('entrada','saida')),
  conteudo text not null default '',
  tipo text not null default 'texto' check (tipo in ('texto','audio','imagem','figurinha','documento','video','localizacao','contato')),
  midia_url text,
  midia_mime text,
  whatsapp_id text,
  autor text not null default 'cliente' check (autor in ('cliente','agente','humano','regua','sistema')),
  origem text not null default 'whatsapp' check (origem in ('whatsapp','simulador','historico','zernio')),
  processada boolean not null default false,
  criado_em timestamptz not null default now()
);
create index if not exists mensagens_lead_idx on public.mensagens (lead_id, criado_em);
create unique index if not exists mensagens_whatsapp_id_idx on public.mensagens (whatsapp_id) where whatsapp_id is not null;

create table if not exists public.lead_eventos (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads(id) on delete cascade,
  tipo text not null,
  descricao text,
  dados jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now()
);
create index if not exists lead_eventos_lead_idx on public.lead_eventos (lead_id, criado_em desc);

create or replace function public.registrar_evento(p_lead_id uuid, p_tipo text, p_descricao text, p_dados jsonb default '{}'::jsonb)
returns uuid language sql security definer set search_path = public as $$
  insert into public.lead_eventos (lead_id, tipo, descricao, dados) values (p_lead_id, p_tipo, p_descricao, coalesce(p_dados,'{}'::jsonb)) returning id;
$$;

create or replace function public.tocar_atualizado_em() returns trigger language plpgsql as $$
begin new.atualizado_em = now(); return new; end $$;
do $$ declare t text; begin
  foreach t in array array['produtos','condicoes_pagamento','leads','configuracoes'] loop
    execute format('drop trigger if exists %I_atualizado on public.%I', t, t);
    execute format('create trigger %I_atualizado before update on public.%I for each row execute function public.tocar_atualizado_em()', t, t);
  end loop; end $$;

-- ---------------------------------------------------------------------------
-- cofre de integrações (Supabase Vault). Chave nunca fica em coluna nem em env.
-- ---------------------------------------------------------------------------
create table if not exists public.integracoes (
  provedor text primary key,
  nome text not null,
  descricao text,
  url_obter text,
  onde_obter text,
  obrigatoria boolean not null default false,
  ordem int not null default 100,
  campos jsonb not null default '[]'::jsonb  -- [{"campo":"chave","rotulo":"Chave de API"}]
);
insert into public.integracoes (provedor, nome, descricao, url_obter, onde_obter, obrigatoria, ordem, campos) values
 ('evolution','Evolution API','Ponte com o WhatsApp por leitura de QR code.', null, 'Painel do seu servidor Evolution: URL e a chave global (AUTHENTICATION_API_KEY).', true, 10, '[{"campo":"url","rotulo":"URL do servidor"},{"campo":"chave","rotulo":"Chave de API"}]'),
 ('openai','OpenAI (transcrição de áudio)','Transcreve os áudios recebidos. Só é usada se você quiser entender áudio.', 'https://platform.openai.com/api-keys', 'platform.openai.com › API keys › Create new secret key', false, 20, '[{"campo":"chave","rotulo":"Chave de API"}]'),
 ('asaas','Asaas (pagamentos)','Gera o link de pagamento com PIX, boleto e cartão e avisa quando cair.', 'https://www.asaas.com', 'Asaas › Integrações › Chave de API. Cadastre também o webhook com o token mostrado aqui.', false, 30, '[{"campo":"chave","rotulo":"Chave de API"},{"campo":"token_webhook","rotulo":"Token do webhook"},{"campo":"ambiente","rotulo":"sandbox ou producao"}]'),
 ('zernio','Zernio (WhatsApp oficial)','API oficial do WhatsApp pela Zernio, com Instagram e Messenger no mesmo lugar.', 'https://zernio.com', 'Zernio › Settings › API keys. Conecte o número em Accounts › WhatsApp.', false, 40, '[{"campo":"chave","rotulo":"Chave de API"},{"campo":"account_id","rotulo":"ID da conta WhatsApp"}]')
on conflict (provedor) do update set nome = excluded.nome, descricao = excluded.descricao, url_obter = excluded.url_obter, onde_obter = excluded.onde_obter, campos = excluded.campos;

create or replace function public.set_integracao_chave(p_provedor text, p_campo text, p_valor text)
returns void language plpgsql security definer set search_path = public, vault as $$
declare v_nome text := 'integracao:' || p_provedor || ':' || p_campo; v_id uuid;
begin
  if not exists (select 1 from public.integracoes where provedor = p_provedor) then
    raise exception 'integracao desconhecida: %', p_provedor;
  end if;
  select id into v_id from vault.secrets where name = v_nome;
  if p_valor is null or length(trim(p_valor)) = 0 then
    if v_id is not null then delete from vault.secrets where id = v_id; end if;
    return;
  end if;
  if v_id is null then perform vault.create_secret(trim(p_valor), v_nome, 'SDR Kit');
  else perform vault.update_secret(v_id, trim(p_valor), v_nome, 'SDR Kit'); end if;
end $$;

create or replace function public.integracoes_status()
returns table (provedor text, campo text, configurada boolean) language sql security definer set search_path = public, vault as $$
  select i.provedor, c->>'campo' as campo,
         exists (select 1 from vault.secrets s where s.name = 'integracao:' || i.provedor || ':' || (c->>'campo')) as configurada
  from public.integracoes i, jsonb_array_elements(i.campos) c
  order by i.ordem;
$$;

create or replace function public.get_integracao_chave(p_provedor text, p_campo text)
returns text language sql security definer set search_path = public, vault as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'integracao:' || p_provedor || ':' || p_campo limit 1;
$$;
revoke execute on function public.get_integracao_chave(text, text) from public, anon, authenticated;
grant execute on function public.get_integracao_chave(text, text) to service_role;
revoke execute on function public.set_integracao_chave(text, text, text) from public, anon;
grant execute on function public.set_integracao_chave(text, text, text) to authenticated, service_role;
revoke execute on function public.integracoes_status() from public, anon;
grant execute on function public.integracoes_status() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- RLS: app interno de uma loja. Usuário autenticado vê e edita tudo da loja.
-- ---------------------------------------------------------------------------
do $$ declare t text; begin
  foreach t in array array['ambiente','configuracoes','produtos','condicoes_pagamento','leads','mensagens','lead_eventos','integracoes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists loja_le on public.%I', t);
    execute format('drop policy if exists loja_escreve on public.%I', t);
    execute format('create policy loja_le on public.%I for select to authenticated using (true)', t);
    execute format('create policy loja_escreve on public.%I for all to authenticated using (true) with check (true)', t);
  end loop; end $$;
-- ambiente: authenticated só lê; escrita pela função registrar_ambiente
drop policy if exists loja_escreve on public.ambiente;

-- leads de exemplo (só se a tabela estiver vazia)
insert into public.leads (nome, telefone, origem, etapa, temperatura, score, produto_interesse, resumo_ia)
select * from (values
  ('Marina Souza','5548999010001','exemplo','novo','frio',10,'Fone Bluetooth','Perguntou se tem fone bluetooth. Ainda não disse para quê.'),
  ('Carlos Lima','5548999010002','exemplo','em_qualificacao','morno',45,'Smartwatch Aurora Fit','Quer relógio para corrida, perguntou preço e parcelamento.'),
  ('Ana Beatriz','5548999010003','exemplo','qualificado','quente',75,'Headphone Aurora Studio','Vai comprar esta semana, pediu frete para Curitiba.'),
  ('Rafael Costa','5548999010004','exemplo','link_enviado','quente',85,'Power Bank 20.000mAh','Recebeu o link do PIX, ainda não pagou.'),
  ('Juliana Prado','5548999010005','exemplo','pago','quente',100,'Teclado Mecânico Aurora Key','Pagou no PIX, aguardando código de rastreio.'),
  ('Pedro Alves','5548999010006','exemplo','em_nutricao','frio',25,'Caixa de Som Aurora Beat 30W','Achou caro e sumiu. Na régua de preço.')
) as v(nome, telefone, origem, etapa, temperatura, score, produto_interesse, resumo_ia)
where not exists (select 1 from public.leads);

-- realtime: publica as tabelas que as telas assinam (idempotente)
do $$ declare t text; begin
  foreach t in array array['leads','mensagens','lead_eventos'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop; end $$;
