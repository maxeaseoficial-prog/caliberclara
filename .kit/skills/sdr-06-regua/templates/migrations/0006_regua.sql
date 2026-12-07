-- SDR Kit · Etapa 6 · Régua de nutrição por motivo
create table if not exists public.sequencias (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  gatilho text not null check (gatilho in ('sem_resposta','objecao_preco','link_nao_pago')),
  ativa boolean not null default true,
  max_mensagens_por_dia int not null default 1,
  respeitar_horario boolean not null default true,
  criado_em timestamptz not null default now()
);
create table if not exists public.sequencia_passos (
  id uuid primary key default gen_random_uuid(),
  sequencia_id uuid not null references public.sequencias(id) on delete cascade,
  ordem int not null,
  atraso_horas numeric(8,2) not null,
  objetivo text not null,
  unique (sequencia_id, ordem)
);
create table if not exists public.inscricoes_regua (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  sequencia_id uuid not null references public.sequencias(id) on delete cascade,
  passo_atual int not null default 0,
  proximo_envio_em timestamptz,
  status text not null default 'ativa' check (status in ('ativa','concluida','cancelada')),
  motivo_cancelamento text,
  ultimo_envio_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index if not exists inscricoes_regua_ativa_idx on public.inscricoes_regua (lead_id) where status = 'ativa';
drop trigger if exists inscricoes_regua_atualizado on public.inscricoes_regua;
create trigger inscricoes_regua_atualizado before update on public.inscricoes_regua for each row execute function public.tocar_atualizado_em();

-- sequências padrão: função idempotente (seed por função sobrevive a remix)
create or replace function public.garantir_sequencias() returns void language plpgsql security definer set search_path = public as $$
declare s uuid;
begin
  insert into public.sequencias (nome, gatilho) values ('Sumiu sem objeção','sem_resposta') on conflict (nome) do nothing;
  insert into public.sequencias (nome, gatilho) values ('Preço','objecao_preco') on conflict (nome) do nothing;
  insert into public.sequencias (nome, gatilho) values ('Link enviado e não pago','link_nao_pago') on conflict (nome) do nothing;

  select id into s from public.sequencias where nome = 'Sumiu sem objeção';
  insert into public.sequencia_passos (sequencia_id, ordem, atraso_horas, objetivo) values
    (s, 1, 6,  'Retomar a conversa lembrando o produto que ele olhou e perguntar se ficou alguma dúvida.'),
    (s, 2, 24, 'Trazer um benefício concreto do produto e o prazo de envio para a cidade dele.'),
    (s, 3, 72, 'Última mensagem, leve: deixar a porta aberta e avisar que o estoque muda.')
  on conflict (sequencia_id, ordem) do nothing;

  select id into s from public.sequencias where nome = 'Preço';
  insert into public.sequencia_passos (sequencia_id, ordem, atraso_horas, objetivo) values
    (s, 1, 3,   'Mostrar o parcelamento e o desconto no PIX com os números reais das condições de pagamento.'),
    (s, 2, 48,  'Oferecer uma alternativa mais barata do catálogo na mesma categoria.'),
    (s, 3, 120, 'Encerrar com cordialidade, sem pressão.')
  on conflict (sequencia_id, ordem) do nothing;

  select id into s from public.sequencias where nome = 'Link enviado e não pago';
  insert into public.sequencia_passos (sequencia_id, ordem, atraso_horas, objetivo) values
    (s, 1, 2,  'Perguntar se teve alguma dificuldade com o pagamento e reenviar o link.'),
    (s, 2, 24, 'Avisar que o pedido será cancelado em 24 horas para liberar o estoque.')
  on conflict (sequencia_id, ordem) do nothing;
end $$;
select public.garantir_sequencias();

-- cancela a inscrição ativa de um lead (usada por whatsapp-entrada e asaas-webhook)
create or replace function public.cancelar_regua(p_lead_id uuid, p_motivo text) returns void language plpgsql security definer set search_path = public as $$
begin
  update public.inscricoes_regua set status = 'cancelada', motivo_cancelamento = p_motivo where lead_id = p_lead_id and status = 'ativa';
  if p_motivo = 'opt-out' then update public.leads set nao_contatar = true where id = p_lead_id; end if;
  if p_motivo = 'respondeu' then update public.leads set etapa = 'em_qualificacao' where id = p_lead_id and etapa = 'em_nutricao'; end if;
end $$;

do $$ declare t text; begin
  foreach t in array array['sequencias','sequencia_passos','inscricoes_regua'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists loja_le on public.%I', t);
    execute format('drop policy if exists loja_escreve on public.%I', t);
    execute format('create policy loja_le on public.%I for select to authenticated using (true)', t);
    execute format('create policy loja_escreve on public.%I for all to authenticated using (true) with check (true)', t);
  end loop; end $$;

select cron.unschedule('sdr-regua-tick') where exists (select 1 from cron.job where jobname = 'sdr-regua-tick');
select cron.schedule('sdr-regua-tick', '*/15 * * * *', $$ select public.chamar_funcao('regua-tick', '{}'::jsonb); $$);

-- realtime: publica as tabelas que as telas assinam (idempotente)
do $$ declare t text; begin
  foreach t in array array['inscricoes_regua', 'sequencias', 'sequencia_passos'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop; end $$;
