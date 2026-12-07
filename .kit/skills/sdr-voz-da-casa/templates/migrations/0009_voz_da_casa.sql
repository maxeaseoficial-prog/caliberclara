-- 0009 · voz da casa
--
-- Objetivo: extrair COMO a casa escreve sem que conversa de cliente precise ser lida por ninguém.
-- Três garantias, todas no banco e não no bom senso de quem opera:
--   1. Só o que a LOJA escreveu (autor = 'humano'). Mensagem de cliente nunca sai daqui.
--      'agente' também fica de fora: a atendente não pode aprender com ela mesma.
--   2. Redação determinística antes de sair: telefone, e-mail, CPF/CNPJ, CEP, sequências longas
--      de dígitos, links e o nome de todo lead são mascarados dentro do Postgres.
--   3. Teto de janela e de volume, e uma função de conferência que precisa devolver zero.

alter table public.configuracoes
  add column if not exists retrato_voz text,
  add column if not exists estilo_casa jsonb not null default '{}'::jsonb,
  add column if not exists voz_fonte text,
  add column if not exists voz_consentimento_em timestamptz,
  add column if not exists voz_atualizada_em timestamptz;

comment on column public.configuracoes.retrato_voz is
  'Retrato de voz em markdown: números, regras e exemplos já reescritos. Nunca conversa literal de cliente.';
comment on column public.configuracoes.estilo_casa is
  'Regras duras de estilo em "regras" e o glossário da casa em "jargao".';
comment on column public.configuracoes.voz_fonte is
  'ditado | historico | colado. De onde vieram as amostras da última extração.';
comment on column public.configuracoes.voz_consentimento_em is
  'Quando o responsável autorizou usar o histórico da loja. Nulo = nunca autorizou, e a fonte historico fica bloqueada.';

-- ---------------------------------------------------------------------------
-- Redação: tira dado pessoal de um texto. Determinística, sem IA no caminho.
-- ---------------------------------------------------------------------------
create or replace function public.redigir_texto(p_texto text, p_nomes text[] default '{}')
returns text language plpgsql immutable as $$
declare t text := coalesce(p_texto, ''); n text; escapado text;
begin
  -- nomes primeiro: depois que os dígitos viram [x], o contexto se perde
  foreach n in array coalesce(p_nomes, '{}') loop
    if n is not null and length(btrim(n)) >= 3 then
      escapado := regexp_replace(btrim(n), '([\^\$\.\|\?\*\+\(\)\[\]\{\}\\])', '\\\1', 'g');
      t := regexp_replace(t, '\m' || escapado || '\M', '[nome]', 'gi');
    end if;
  end loop;

  t := regexp_replace(t, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[email]', 'g');
  t := regexp_replace(t, 'https?://\S+', '[link]', 'g');
  -- sequência longa de dígitos ANTES das máscaras específicas: se vier depois, o padrão de CPF
  -- casa no meio de um número de 14 dígitos e deixa resto ("pedido 2026...456" virava "[documento]456")
  t := regexp_replace(t, '\m\d{8,}\M', '[numero]', 'g');   -- telefone sem máscara, pedido, rastreio
  t := regexp_replace(t, '\m\d{3}\.\d{3}\.\d{3}-?\d{2}\M', '[documento]', 'g');        -- CPF
  t := regexp_replace(t, '\m\d{2}\.\d{3}\.\d{3}/\d{4}-?\d{2}\M', '[documento]', 'g'); -- CNPJ
  t := regexp_replace(t, '\m\d{5}-\d{3}\M', '[cep]', 'g');                              -- CEP
  -- sem \s? à esquerda: comia o espaço anterior e colava a máscara na palavra ("zap[telefone]")
  t := regexp_replace(t, '\(?\d{2}\)?[\s.-]?9?\d{4}[-.\s]?\d{4}', '[telefone]', 'g');
  -- valor em real fica: "fica 189 no pix" é exatamente o que queremos aprender
  return btrim(t);
end $$;

-- ---------------------------------------------------------------------------
-- Amostras: só o lado da loja, redigido, com janela e teto.
-- ---------------------------------------------------------------------------
create or replace function public.amostras_de_voz(p_dias int default 90, p_limite int default 150)
returns table (texto text, quando timestamptz)
language plpgsql as $$
declare v_nomes text[];
begin
  if p_limite > 300 then p_limite := 300; end if;
  if p_dias > 365 then p_dias := 365; end if;

  select coalesce(array_agg(distinct l.nome), '{}') into v_nomes
    from public.leads l where l.nome is not null and length(btrim(l.nome)) >= 3;

  return query
  select public.redigir_texto(m.conteudo, v_nomes), m.criado_em
    from public.mensagens m
   where m.autor = 'humano'                    -- gente da loja. 'cliente' nunca sai daqui, e 'agente' fica de fora para a IA não aprender com ela mesma
     and m.tipo = 'texto'
     and m.criado_em >= now() - make_interval(days => p_dias)
     and length(btrim(m.conteudo)) between 2 and 600
   order by m.criado_em desc
   limit p_limite;
end $$;

-- ---------------------------------------------------------------------------
-- Métricas: o que dá para saber SEM ninguém ler mensagem nenhuma.
-- ---------------------------------------------------------------------------
create or replace function public.metricas_de_voz(p_dias int default 90, p_limite int default 150)
returns jsonb language sql as $$
-- Lê das amostras JÁ REDIGIDAS, nunca de mensagens.conteudo. A primeira versão desta função lia o
-- texto cru e devolvia "oi marcelo" e "te mandei no (48) 99123-4567" em aberturas_frequentes:
-- uma porta de saída só, e ela passa pela redação.
with base as (
  select texto as conteudo from public.amostras_de_voz(p_dias, p_limite)
), palavras as (
  select array_length(regexp_split_to_array(btrim(conteudo), '\s+'), 1) as n from base
), inicios as (
  select lower(btrim((regexp_match(conteudo, '^(\S+)'))[1])) as p1,
         lower(btrim(coalesce((regexp_match(conteudo, '^\S+\s+(\S+)'))[1], ''))) as p2
    from base where conteudo ~ '^[A-Za-zÀ-ÿ]'
), aberturas as (
  -- duas palavras quando a segunda é limpa; senão só a primeira, para "oi [nome]" virar "oi"
  select case when p2 <> '' and p2 !~ '[\[\]0-9]' then p1 || ' ' || p2 else p1 end as abertura
    from inicios where p1 !~ '[\[\]0-9]'
), emojis as (
  select e from base, unnest(array['👍','🙂','😊','😉','🤝','🔥','✅','❤️','😅','🙏','😁','👏']) as e
   where position(e in conteudo) > 0
)
select jsonb_build_object(
  'mensagens', (select count(*) from base),
  'palavras_media', (select round(avg(n)::numeric, 1) from palavras),
  'palavras_mediana', (select percentile_disc(0.5) within group (order by n) from palavras),
  'palavras_p90', (select percentile_disc(0.9) within group (order by n) from palavras),
  'aberturas_frequentes', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
      select jsonb_build_object('abertura', abertura, 'vezes', count(*)) as x
        from aberturas where length(abertura) between 2 and 24 group by abertura order by count(*) desc limit 5) a),
  'emojis', (select coalesce(jsonb_agg(y), '[]'::jsonb) from (
      select jsonb_build_object('emoji', e, 'vezes', count(*)) as y
        from emojis group by e order by count(*) desc limit 8) b),
  'com_preco', (select count(*) from base where conteudo ~ '(R\$|\mreais\M|\mpix\M)'),
  'com_interrogacao', (select count(*) from base where conteudo like '%?%')
) $$;

-- ---------------------------------------------------------------------------
-- Conferência: tem que devolver 0. Se não devolver, a redação falhou e a extração para.
-- ---------------------------------------------------------------------------
create or replace function public.conferir_amostras_de_voz(p_dias int default 90, p_limite int default 150)
returns table (suspeita text, ocorrencias bigint)
language sql as $$
  with a as (select texto from public.amostras_de_voz(p_dias, p_limite))
  select 'email', count(*) from a where texto ~ '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'
  union all select 'telefone', count(*) from a where texto ~ '\(?\d{2}\)?\s?9?\d{4}[-.\s]?\d{4}'
  union all select 'documento', count(*) from a where texto ~ '\d{3}\.?\d{3}\.?\d{3}-?\d{2}'
  union all select 'digitos_longos', count(*) from a where texto ~ '\m\d{8,}\M'
  union all select 'link', count(*) from a where texto ~ 'https?://'
  union all select 'nome_de_lead', count(*) from a
     where exists (select 1 from public.leads l
                    where l.nome is not null and length(btrim(l.nome)) >= 3
                      and a.texto ~* ('\m' || regexp_replace(btrim(l.nome), '([\^\$\.\|\?\*\+\(\)\[\]\{\}\\])', '\\\1', 'g') || '\M'));
$$;
