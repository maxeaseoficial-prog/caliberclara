-- SDR Kit · Etapa 5 · Pedidos, pagamentos (Asaas) e envios
create table if not exists public.pedidos (
  id uuid primary key default gen_random_uuid(),
  numero int generated always as identity,
  lead_id uuid not null references public.leads(id) on delete cascade,
  status text not null default 'aguardando_pagamento' check (status in ('aguardando_pagamento','pago','enviado','entregue','cancelado')),
  subtotal numeric(12,2) not null default 0,
  desconto numeric(12,2) not null default 0,
  frete numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  forma_pagamento text,
  observacao text,
  criado_em timestamptz not null default now(),
  pago_em timestamptz,
  atualizado_em timestamptz not null default now()
);
create index if not exists pedidos_lead_idx on public.pedidos (lead_id, criado_em desc);
drop trigger if exists pedidos_atualizado on public.pedidos;
create trigger pedidos_atualizado before update on public.pedidos for each row execute function public.tocar_atualizado_em();

create table if not exists public.pedido_itens (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.pedidos(id) on delete cascade,
  produto_id uuid references public.produtos(id),
  sku text not null,
  nome text not null,
  quantidade int not null default 1 check (quantidade > 0),
  preco_unitario numeric(12,2) not null default 0
);

create table if not exists public.pagamentos (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.pedidos(id) on delete cascade,
  provedor text not null default 'asaas',
  id_externo text unique,
  link text,
  status text not null default 'pendente' check (status in ('pendente','pago','cancelado','estornado')),
  valor numeric(12,2) not null default 0,
  evento_bruto jsonb,
  criado_em timestamptz not null default now(),
  confirmado_em timestamptz
);

create table if not exists public.envios (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null unique references public.pedidos(id) on delete cascade,
  transportadora text,
  codigo_rastreio text,
  url_rastreio text,
  status text not null default 'preparando' check (status in ('preparando','enviado','entregue')),
  notificado_em timestamptz,
  atualizado_em timestamptz not null default now()
);
drop trigger if exists envios_atualizado on public.envios;
create trigger envios_atualizado before update on public.envios for each row execute function public.tocar_atualizado_em();

-- ao gravar o código de rastreio: pedido vai para enviado, lead para etapa enviado, e a função envio-notificar avisa o cliente
create or replace function public.envio_apos_rastreio() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.codigo_rastreio is not null and (tg_op = 'INSERT' or new.codigo_rastreio is distinct from old.codigo_rastreio) then
    if new.url_rastreio is null then
      new.url_rastreio := 'https://www.linkcorreios.com.br/?id=' || new.codigo_rastreio;
    end if;
    new.status := 'enviado';
    update public.pedidos set status = 'enviado' where id = new.pedido_id and status = 'pago';
    update public.leads l set etapa = 'enviado' from public.pedidos p where p.id = new.pedido_id and l.id = p.lead_id and l.etapa in ('pago','link_enviado');
    perform public.chamar_funcao('envio-notificar', jsonb_build_object('pedido_id', new.pedido_id));
  end if;
  return new;
end $$;
drop trigger if exists envios_rastreio on public.envios;
create trigger envios_rastreio before insert or update of codigo_rastreio on public.envios for each row execute function public.envio_apos_rastreio();

do $$ declare t text; begin
  foreach t in array array['pedidos','pedido_itens','pagamentos','envios'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists loja_le on public.%I', t);
    execute format('drop policy if exists loja_escreve on public.%I', t);
    execute format('create policy loja_le on public.%I for select to authenticated using (true)', t);
    execute format('create policy loja_escreve on public.%I for all to authenticated using (true) with check (true)', t);
  end loop; end $$;

-- realtime: publica as tabelas que as telas assinam (idempotente)
do $$ declare t text; begin
  foreach t in array array['pedidos', 'pagamentos', 'envios'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop; end $$;
