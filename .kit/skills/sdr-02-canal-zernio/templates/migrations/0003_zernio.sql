-- SDR Kit · Etapa 2 (canal Zernio) · WhatsApp oficial pela Meta Cloud API
-- Idempotente: pode ser reaplicada. Traz a fila de agrupamento e o bucket de mídias (os mesmos da
-- Evolution, com os mesmos nomes) para o canal funcionar sozinho quando o cliente escolhe a Zernio
-- sem passar pela 0002. Quem já aplicou a 0002 não é afetado.

-- ---------------------------------------------------------------------------
-- leads: id da conversa na Zernio (estável por telefone + conta; é o que endereça o envio)
-- ---------------------------------------------------------------------------
alter table public.leads add column if not exists zernio_conversation_id text;
create index if not exists leads_zernio_conversation_idx on public.leads (zernio_conversation_id) where zernio_conversation_id is not null;

-- ---------------------------------------------------------------------------
-- templates aprovados pela Meta (o que pode ser enviado fora da janela de 24 h)
-- `parametros` é a ordem das variáveis {{1}}, {{2}}…: nome_lead, nome_loja, produto ou texto literal
-- ---------------------------------------------------------------------------
create table if not exists public.zernio_templates (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  idioma text not null default 'pt_BR',
  corpo text not null,
  aprovado boolean not null default false,
  uso text not null check (uso in ('regua','confirmacao','rastreio')),
  parametros text[] not null default '{nome_lead,nome_loja}',
  meta_id text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (nome, idioma)
);
drop trigger if exists zernio_templates_atualizado on public.zernio_templates;
create trigger zernio_templates_atualizado before update on public.zernio_templates for each row execute function public.tocar_atualizado_em();

-- modelo de referência (não aprovado): o cliente cria este mesmo texto no Gerenciador do WhatsApp e marca `aprovado`
insert into public.zernio_templates (nome, idioma, corpo, aprovado, uso, parametros)
select 'sdr_retomada', 'pt_BR',
  'Oi {{1}}, aqui é da {{2}}. Vi que você olhou nossos produtos e fiquei à disposição para ajudar. Quer continuar de onde paramos?',
  false, 'regua', '{nome_lead,nome_loja}'
where not exists (select 1 from public.zernio_templates);

-- ---------------------------------------------------------------------------
-- fila de agrupamento (idêntica à da Evolution; create if not exists / or replace)
-- ---------------------------------------------------------------------------
create table if not exists public.fila_processamento (
  lead_id uuid primary key references public.leads(id) on delete cascade,
  processar_em timestamptz not null,
  tentativas int not null default 0,
  criado_em timestamptz not null default now()
);
create index if not exists fila_processar_em_idx on public.fila_processamento (processar_em);

create or replace function public.agendar_processamento(p_lead_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_seg int;
begin
  select tempo_agrupamento_segundos into v_seg from public.configuracoes where id = 1;
  insert into public.fila_processamento (lead_id, processar_em)
  values (p_lead_id, now() + make_interval(secs => coalesce(v_seg, 8)))
  on conflict (lead_id) do update set processar_em = excluded.processar_em;
end $$;

create or replace function public.reivindicar_fila(p_limite int default 20)
returns setof public.fila_processamento language sql security definer set search_path = public as $$
  delete from public.fila_processamento
  where lead_id in (select lead_id from public.fila_processamento where processar_em <= now() order by processar_em limit p_limite for update skip locked)
  returning *;
$$;

-- bucket privado de mídias (o midia-processar grava aqui)
insert into storage.buckets (id, name, public) values ('midias','midias', false) on conflict (id) do nothing;
drop policy if exists midias_le on storage.objects;
create policy midias_le on storage.objects for select to authenticated using (bucket_id = 'midias');

-- ---------------------------------------------------------------------------
-- RLS igual às outras tabelas da loja
-- ---------------------------------------------------------------------------
alter table public.zernio_templates enable row level security;
drop policy if exists loja_le on public.zernio_templates; drop policy if exists loja_escreve on public.zernio_templates;
create policy loja_le on public.zernio_templates for select to authenticated using (true);
create policy loja_escreve on public.zernio_templates for all to authenticated using (true) with check (true);

alter table public.fila_processamento enable row level security;
drop policy if exists loja_le on public.fila_processamento;
create policy loja_le on public.fila_processamento for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- cron da fila: a cada 10 s, só chama a função se houver item vencido
-- ---------------------------------------------------------------------------
select cron.unschedule('sdr-fila-tick') where exists (select 1 from cron.job where jobname = 'sdr-fila-tick');
select cron.schedule('sdr-fila-tick', '10 seconds', $$
  select public.chamar_funcao('fila-tick', '{}'::jsonb)
  where exists (select 1 from public.fila_processamento where processar_em <= now());
$$);
