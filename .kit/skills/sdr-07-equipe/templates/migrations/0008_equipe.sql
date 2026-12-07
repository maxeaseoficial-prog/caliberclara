-- SDR Kit · Etapa 7 · Equipe: vendedores, gatilhos de transferência, transferências e briefing
-- Idempotente: pode ser reaplicada. Nomes em português, sem acento. Tabelas no plural.

-- ---------------------------------------------------------------------------
-- vendedores: quem recebe a conversa quando a atendente virtual passa o bastão
-- ---------------------------------------------------------------------------
create table if not exists public.vendedores (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  telefone text not null unique,               -- E.164 só dígitos (5548999990000)
  ativo boolean not null default true,
  recebe_briefing boolean not null default true,
  ordem int not null default 100,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
drop trigger if exists vendedores_atualizado on public.vendedores;
create trigger vendedores_atualizado before update on public.vendedores for each row execute function public.tocar_atualizado_em();

-- dono do lead (null = atendente virtual)
alter table public.leads add column if not exists vendedor_id uuid references public.vendedores(id) on delete set null;
create index if not exists leads_vendedor_idx on public.leads (vendedor_id) where vendedor_id is not null;

-- instância de WhatsApp do vendedor; a da loja continua com vendedor_id null
alter table public.whatsapp_instancias add column if not exists vendedor_id uuid references public.vendedores(id) on delete cascade;
create unique index if not exists whatsapp_instancias_vendedor_idx on public.whatsapp_instancias (vendedor_id) where vendedor_id is not null;

-- endereço do app, gravado no login (window.location.origin); entra no link "Abrir" do briefing
alter table public.configuracoes add column if not exists url_app text;

-- ---------------------------------------------------------------------------
-- gatilhos_transferencia: regras pré-estabelecidas; o cliente liga/desliga e ajusta parametros
-- ---------------------------------------------------------------------------
create table if not exists public.gatilhos_transferencia (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  descricao text,
  tipo text not null check (tipo in ('pediu_humano','sentimento','quente_com_objecao','problema_pos_venda','valor_alto','erro_ferramenta','manual')),
  parametros jsonb not null default '{}'::jsonb,
  ativo boolean not null default true,
  ordem int not null default 100,
  criado_em timestamptz not null default now()
);

-- seed por função idempotente (sobrevive a remix). Nome, descrição, tipo e ordem são do kit;
-- parametros e ativo são do cliente e só entram na primeira vez. "Transferência manual" fica sempre ativa.
create or replace function public.garantir_gatilhos() returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.gatilhos_transferencia (nome, descricao, tipo, parametros, ordem) values
    ('Pediu uma pessoa', 'O cliente escreveu que quer falar com alguém da loja.', 'pediu_humano',
      '{"palavras": ["falar com alguém", "atendente", "humano", "pessoa", "gerente"]}'::jsonb, 10),
    ('Cliente frustrado', 'A análise da conversa marcou o cliente como frustrado.', 'sentimento',
      '{"sentimentos": ["frustrado"]}'::jsonb, 20),
    ('Quente com objeção', 'Lead quente travado em preço, prazo ou confiança: uma pessoa fecha melhor.', 'quente_com_objecao',
      '{"objecoes": ["preco", "prazo", "confianca"]}'::jsonb, 30),
    ('Problema depois de pagar', 'Cliente com pedido pago reclamando de entrega, defeito ou pedindo reembolso.', 'problema_pos_venda',
      '{"palavras": ["não chegou", "nao chegou", "atrasou", "defeito", "quebrado", "reembolso", "cancelar", "errado"]}'::jsonb, 40),
    ('Pedido de valor alto', 'Compra estimada acima do valor mínimo: vale a atenção de um vendedor.', 'valor_alto',
      '{"valor_minimo": 500}'::jsonb, 50),
    ('Ferramenta falhou duas vezes', 'A atendente virtual não conseguiu consultar ou registrar algo repetidas vezes na mesma resposta.', 'erro_ferramenta',
      '{"falhas": 2}'::jsonb, 60),
    ('Transferência manual', 'Alguém da loja passou a conversa pela tela.', 'manual', '{}'::jsonb, 70)
  on conflict (nome) do update set descricao = excluded.descricao, tipo = excluded.tipo, ordem = excluded.ordem;
  update public.gatilhos_transferencia set ativo = true where tipo = 'manual' and not ativo;
end $$;
select public.garantir_gatilhos();

-- ---------------------------------------------------------------------------
-- transferencias: uma por passagem de bastão; no máximo uma viva (aberta/assumida) por lead
-- ---------------------------------------------------------------------------
create table if not exists public.transferencias (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  vendedor_id uuid references public.vendedores(id) on delete set null,
  gatilho_id uuid references public.gatilhos_transferencia(id) on delete set null,
  motivo text,
  briefing text,
  status text not null default 'aberta' check (status in ('aberta','assumida','devolvida','encerrada')),
  aviso_cliente_enviado_em timestamptz,
  briefing_enviado_em timestamptz,
  criado_em timestamptz not null default now(),
  assumida_em timestamptz,
  encerrada_em timestamptz,
  atualizado_em timestamptz not null default now()
);
create unique index if not exists transferencias_lead_viva_idx on public.transferencias (lead_id) where status in ('aberta','assumida');
create index if not exists transferencias_status_idx on public.transferencias (status, criado_em desc);
create index if not exists transferencias_vendedor_idx on public.transferencias (vendedor_id, criado_em desc);
drop trigger if exists transferencias_atualizado on public.transferencias;
create trigger transferencias_atualizado before update on public.transferencias for each row execute function public.tocar_atualizado_em();

-- ---------------------------------------------------------------------------
-- rodízio: vendedor ativo que nunca recebeu transferência (por ordem) ou cuja última transferência é a mais antiga
-- ---------------------------------------------------------------------------
create or replace function public.proximo_vendedor() returns uuid language sql stable security definer set search_path = public as $$
  select v.id
  from public.vendedores v
  left join lateral (
    select max(t.criado_em) as ultima from public.transferencias t where t.vendedor_id = v.id
  ) u on true
  where v.ativo
  order by u.ultima asc nulls first, v.ordem asc, v.criado_em asc
  limit 1;
$$;

-- devolve o lead para a atendente virtual: transferência viva vira 'devolvida', lead sem dono e sem trava
create or replace function public.devolver_para_ia(p_lead_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  update public.transferencias set status = 'devolvida', encerrada_em = now()
   where lead_id = p_lead_id and status in ('aberta','assumida');
  update public.leads set atendimento_humano = false, vendedor_id = null where id = p_lead_id;
  perform public.registrar_evento(p_lead_id, 'devolvido_ia', 'Conversa devolvida para a atendente virtual', '{}'::jsonb);
end $$;

-- coerência com a tela Conversas (botão "Devolver para a IA" grava atendimento_humano=false direto):
-- soltar o lead fecha a transferência viva como 'devolvida'. devolver_para_ia e a ação encerrar mexem na transferência
-- ANTES do lead, então o gatilho não os atrapalha.
create or replace function public.leads_ao_soltar_humano() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.atendimento_humano and not new.atendimento_humano then
    update public.transferencias set status = 'devolvida', encerrada_em = now()
     where lead_id = new.id and status in ('aberta','assumida');
  end if;
  return new;
end $$;
drop trigger if exists leads_soltar_humano on public.leads;
create trigger leads_soltar_humano after update of atendimento_humano on public.leads for each row execute function public.leads_ao_soltar_humano();

-- transferências vivas com os nomes que a tela e o Painel mostram
create or replace function public.transferencias_abertas()
returns table (
  id uuid, lead_id uuid, lead_nome text, telefone text, vendedor_id uuid, vendedor_nome text,
  gatilho_id uuid, gatilho_nome text, motivo text, briefing text, status text,
  aviso_cliente_enviado_em timestamptz, briefing_enviado_em timestamptz, criado_em timestamptz, assumida_em timestamptz
) language sql stable security definer set search_path = public as $$
  select t.id, t.lead_id, coalesce(l.nome, l.nome_whatsapp) as lead_nome, l.telefone, t.vendedor_id, v.nome as vendedor_nome,
         t.gatilho_id, g.nome as gatilho_nome, t.motivo, t.briefing, t.status,
         t.aviso_cliente_enviado_em, t.briefing_enviado_em, t.criado_em, t.assumida_em
  from public.transferencias t
  join public.leads l on l.id = t.lead_id
  left join public.vendedores v on v.id = t.vendedor_id
  left join public.gatilhos_transferencia g on g.id = t.gatilho_id
  where t.status in ('aberta','assumida')
  order by t.criado_em desc;
$$;

revoke execute on function public.proximo_vendedor() from public, anon;
grant execute on function public.proximo_vendedor() to authenticated, service_role;
revoke execute on function public.devolver_para_ia(uuid) from public, anon;
grant execute on function public.devolver_para_ia(uuid) to authenticated, service_role;
revoke execute on function public.transferencias_abertas() from public, anon;
grant execute on function public.transferencias_abertas() to authenticated, service_role;
revoke execute on function public.garantir_gatilhos() from public, anon;
grant execute on function public.garantir_gatilhos() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- RLS: app interno de uma loja. Usuário autenticado vê e edita tudo da loja.
-- ---------------------------------------------------------------------------
do $$ declare t text; begin
  foreach t in array array['vendedores','gatilhos_transferencia','transferencias'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists loja_le on public.%I', t);
    execute format('drop policy if exists loja_escreve on public.%I', t);
    execute format('create policy loja_le on public.%I for select to authenticated using (true)', t);
    execute format('create policy loja_escreve on public.%I for all to authenticated using (true) with check (true)', t);
  end loop; end $$;

-- realtime: publica as tabelas que as telas assinam (idempotente)
do $$ declare t text; begin
  foreach t in array array['vendedores', 'gatilhos_transferencia', 'transferencias'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop; end $$;
