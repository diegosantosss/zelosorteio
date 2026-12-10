create schema zelo;
revoke all on schema zelo from public, anon, authenticated;

create table zelo.admins (user_id uuid primary key references auth.users(id) on delete cascade);
create table zelo.campaigns (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 80),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index one_active_campaign on zelo.campaigns (active) where active;
create table zelo.codes (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references zelo.campaigns(id),
  digest bytea not null unique,
  expires_at timestamptz not null default now() + interval '7 days'
);
create table zelo.requests (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references zelo.campaigns(id),
  code_id uuid not null unique references zelo.codes(id),
  number integer not null check (number between 1 and 100),
  name text not null check (char_length(name) between 2 and 100),
  state text not null default 'pending' check (state in ('pending','approved','rejected','released','expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
create unique index one_number_per_campaign on zelo.requests (campaign_id, number)
  where state in ('pending','approved');
create index requests_history on zelo.requests (campaign_id, created_at desc);
create index codes_campaign on zelo.codes (campaign_id);

alter table zelo.admins enable row level security;
alter table zelo.campaigns enable row level security;
alter table zelo.codes enable row level security;
alter table zelo.requests enable row level security;

create function public.zelo_board() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_build_object('id', c.id, 'title', c.title, 'numbers', coalesce((
      select jsonb_object_agg(r.number, r.state) from zelo.requests r
      where r.campaign_id = c.id and
        (r.state = 'approved' or (r.state = 'pending' and r.expires_at > now()))
    ), '{}'::jsonb)) from zelo.campaigns c where c.active
  ), 'null'::jsonb);
$$;

create function public.zelo_request(p_campaign uuid, p_number integer, p_name text, p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_code zelo.codes;
  v_request zelo.requests;
  v_name text := regexp_replace(btrim(p_name), '[[:space:]]+', ' ', 'g');
  v_code_text text := upper(btrim(p_code));
begin
  if p_number is null or p_number not between 1 and 100
    or v_name is null or char_length(v_name) not between 2 and 100
    or v_code_text is null or v_code_text !~ '^[0-9A-F]{32}$' then
    raise exception 'Confira o nome, o número e o código.';
  end if;

  -- Serialize writes, including campaign changes and expiry cleanup.
  perform pg_advisory_xact_lock(70520031);
  if not exists (select 1 from zelo.campaigns where id = p_campaign and active) then
    raise exception 'A campanha mudou. Atualize a página e confira seu código.';
  end if;

  select * into v_code from zelo.codes
    where campaign_id = p_campaign and digest = sha256(convert_to(v_code_text, 'UTF8'));
  if not found then
    raise exception 'Código inválido, expirado ou já utilizado.';
  end if;

  select * into v_request from zelo.requests where code_id = v_code.id;
  if found then
    if v_request.number = p_number and v_request.name = v_name and
       (v_request.state = 'approved' or (v_request.state = 'pending' and v_request.expires_at > now())) then
      return jsonb_build_object('reference', v_request.id, 'state', v_request.state);
    end if;
    raise exception 'Código inválido, expirado ou já utilizado.';
  end if;
  if v_code.expires_at <= now() then
    raise exception 'Código inválido, expirado ou já utilizado.';
  end if;

  update zelo.requests set state = 'expired'
    where campaign_id = p_campaign and number = p_number and state = 'pending' and expires_at <= now();
  if exists (select 1 from zelo.requests where campaign_id = p_campaign and number = p_number
             and state in ('pending','approved')) then
    raise exception 'Esse número acabou de ficar indisponível. Escolha outro.';
  end if;
  insert into zelo.requests (campaign_id, code_id, number, name)
    values (p_campaign, v_code.id, p_number, v_name) returning * into v_request;
  return jsonb_build_object('reference', v_request.id, 'state', v_request.state);
end;
$$;

create function public.zelo_admin(
  p_action text, p_campaign uuid default null, p_request uuid default null,
  p_title text default null, p_count integer default 1
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_active zelo.campaigns;
  v_campaign uuid;
  v_code text;
  v_codes text[] := '{}';
begin
  if not exists (select 1 from zelo.admins where user_id = auth.uid()) then
    raise exception 'Este usuário não tem acesso ao painel.' using errcode = '42501';
  end if;

  if p_action <> 'view' then
    perform pg_advisory_xact_lock(70520031);
  end if;
  select * into v_active from zelo.campaigns where active;

  if p_action = 'view' then
    v_campaign := coalesce(p_campaign, v_active.id);
    return jsonb_build_object(
      'activeId', v_active.id,
      'campaigns', coalesce((
        select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'active', active, 'created_at', created_at)
          order by created_at desc) from zelo.campaigns
      ), '[]'::jsonb),
      'requests', coalesce((
        select jsonb_agg(jsonb_build_object('id', id, 'number', number, 'name', name,
          'state', case when state = 'pending' and (expires_at <= now() or v_campaign is distinct from v_active.id)
                        then 'expired' else state end,
          'created_at', created_at) order by created_at desc)
        from zelo.requests where campaign_id = v_campaign
      ), '[]'::jsonb)
    );
  end if;

  if p_campaign is distinct from v_active.id then
    raise exception 'A campanha mudou. Atualize o painel.';
  end if;
  if p_action in ('create','reset') then
    if p_action = 'reset' then
      p_title := v_active.title;
    end if;
    if p_title is null or char_length(btrim(p_title)) not between 1 and 80 then
      raise exception 'Informe um nome de campanha com até 80 caracteres.';
    end if;
    update zelo.campaigns set active = false where active;
    insert into zelo.campaigns (title) values (btrim(p_title)) returning id into v_campaign;
    return jsonb_build_object('id', v_campaign);
  end if;

  if v_active.id is null then
    raise exception 'Crie uma campanha primeiro.';
  end if;
  if p_action = 'codes' then
    if p_count is null or p_count not between 1 and 25 then
      raise exception 'Gere entre 1 e 25 códigos de cada vez.';
    end if;
    for i in 1..p_count loop
      v_code := upper(replace(gen_random_uuid()::text, '-', ''));
      insert into zelo.codes (campaign_id, digest)
        values (v_active.id, sha256(convert_to(v_code, 'UTF8')));
      v_codes := array_append(v_codes, v_code);
    end loop;
    return to_jsonb(v_codes);
  end if;

  if p_action in ('approve','reject','release') then
    update zelo.requests r
      set state = case p_action when 'approve' then 'approved' when 'reject' then 'rejected' else 'released' end
      where r.id = p_request and r.campaign_id = v_active.id
        and ((p_action in ('approve','reject') and r.state = 'pending' and r.expires_at > now())
          or (p_action = 'release' and r.state = 'approved'));
    if not found then
      raise exception 'A solicitação já mudou ou expirou. Atualize o painel.';
    end if;
    return '{}'::jsonb;
  end if;
  raise exception 'Ação desconhecida.';
end;
$$;

revoke all on function public.zelo_board(), public.zelo_request(uuid, integer, text, text),
  public.zelo_admin(text, uuid, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.zelo_board(), public.zelo_request(uuid, integer, text, text) to anon, authenticated;
grant execute on function public.zelo_admin(text, uuid, uuid, text, integer) to authenticated;
