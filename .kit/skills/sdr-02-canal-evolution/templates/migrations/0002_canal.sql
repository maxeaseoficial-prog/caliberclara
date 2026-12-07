-- SDR Kit · Etapa 2 · Canal WhatsApp (Evolution), fila de agrupamento e mídias
create table if not exists public.whatsapp_instancias (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  status text not null default 'desconectado' check (status in ('desconectado','aguardando_leitura','conectando','conectado')),
  numero text,
  nome_perfil text,
  qr_base64 text,
  codigo_pareamento text,
  qr_atualizado_em timestamptz,
  conectado_em timestamptz,
  ultimo_evento_em timestamptz,
  historico_importado boolean not null default false,
  historico_conversas int not null default 0,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
-- ritmo de envio: whatsapp-envio garante no máximo 1 mensagem por segundo por instância
alter table public.whatsapp_instancias add column if not exists ultimo_envio_em timestamptz;
drop trigger if exists whatsapp_instancias_atualizado on public.whatsapp_instancias;
create trigger whatsapp_instancias_atualizado before update on public.whatsapp_instancias for each row execute function public.tocar_atualizado_em();

-- fila: um item por lead; três mensagens seguidas viram uma resposta só
create table if not exists public.fila_processamento (
  lead_id uuid primary key references public.leads(id) on delete cascade,
  processar_em timestamptz not null,
  tentativas int not null default 0,
  criado_em timestamptz not null default now()
);
create index if not exists fila_processar_em_idx on public.fila_processamento (processar_em);

-- agenda ou empurra o processamento de um lead (chamado por whatsapp-entrada)
create or replace function public.agendar_processamento(p_lead_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_seg int;
begin
  select tempo_agrupamento_segundos into v_seg from public.configuracoes where id = 1;
  insert into public.fila_processamento (lead_id, processar_em)
  values (p_lead_id, now() + make_interval(secs => coalesce(v_seg, 8)))
  on conflict (lead_id) do update set processar_em = excluded.processar_em;
end $$;

-- reivindica os itens vencidos de forma atômica (chamado por fila-tick)
create or replace function public.reivindicar_fila(p_limite int default 20)
returns setof public.fila_processamento language sql security definer set search_path = public as $$
  delete from public.fila_processamento
  where lead_id in (select lead_id from public.fila_processamento where processar_em <= now() order by processar_em limit p_limite for update skip locked)
  returning *;
$$;

-- bucket privado de mídias
insert into storage.buckets (id, name, public) values ('midias','midias', false) on conflict (id) do nothing;
drop policy if exists midias_le on storage.objects;
create policy midias_le on storage.objects for select to authenticated using (bucket_id = 'midias');

alter table public.whatsapp_instancias enable row level security;
alter table public.fila_processamento enable row level security;
drop policy if exists loja_le on public.whatsapp_instancias; drop policy if exists loja_escreve on public.whatsapp_instancias;
create policy loja_le on public.whatsapp_instancias for select to authenticated using (true);
create policy loja_escreve on public.whatsapp_instancias for all to authenticated using (true) with check (true);
drop policy if exists loja_le on public.fila_processamento;
create policy loja_le on public.fila_processamento for select to authenticated using (true);

-- cron: a cada 10 s, só chama a função se houver item vencido (não gasta invocação à toa)
select cron.unschedule('sdr-fila-tick') where exists (select 1 from cron.job where jobname = 'sdr-fila-tick');
select cron.schedule('sdr-fila-tick', '10 seconds', $$
  select public.chamar_funcao('fila-tick', '{}'::jsonb)
  where exists (select 1 from public.fila_processamento where processar_em <= now());
$$);

-- realtime: publica as tabelas que as telas assinam (idempotente)
do $$ declare t text; begin
  foreach t in array array['leads', 'mensagens', 'whatsapp_instancias', 'lead_eventos'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop; end $$;
