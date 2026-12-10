create or replace function public.zelo_submit_purchase(p_campaign uuid, p_number integer, p_name text, p_purchase text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(regexp_replace(p_name, '[[:space:]]+', ' ', 'g'));
  v_purchase text := btrim(regexp_replace(p_purchase, '[[:space:]]+', ' ', 'g'));
  v_id uuid;
begin
  if p_number is null or p_number not between 1 and 100
    or v_name is null or char_length(v_name) not between 2 and 100
    or v_purchase is null or char_length(v_purchase) not between 2 and 240 then
    raise exception 'Confira o número, seu nome e o que você comprou.';
  end if;
  perform pg_advisory_xact_lock(70520031);
  if not exists (select 1 from zelo.campaigns where id = p_campaign) then
    raise exception 'A campanha mudou. Escolha um número na campanha atual.';
  end if;
  delete from zelo.requests where state = 'pending' and expires_at <= now();
  insert into zelo.requests (campaign_id, number, name, purchase)
    values (p_campaign, p_number, v_name, v_purchase)
    on conflict (campaign_id, number) where state in ('pending','approved') do nothing
    returning id into v_id;
  if not found then
    if exists (select 1 from zelo.requests where campaign_id = p_campaign and number = p_number and state = 'pending') then
      raise exception 'Este número está aguardando aprovação da Zêlo Desapego.';
    end if;
    raise exception 'Este número já foi confirmado. Escolha outro.';
  end if;
  return jsonb_build_object('reference', v_id);
end;
$$;

create or replace function public.zelo_manage_campaign(
  p_action text, p_campaign uuid default null, p_request uuid default null, p_title text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_campaign zelo.campaigns;
begin
  if not exists (select 1 from zelo.admins where user_id = auth.uid()) then
    raise exception 'Este usuário não tem acesso ao painel.' using errcode = '42501';
  end if;
  if p_action <> 'view' then
    perform pg_advisory_xact_lock(70520031);
  end if;
  select * into v_campaign from zelo.campaigns;

  if p_action = 'view' then
    return jsonb_build_object(
      'campaign', case when v_campaign.id is not null
        then jsonb_build_object('id', v_campaign.id, 'title', v_campaign.title) end,
      'requests', coalesce((
        select jsonb_agg(jsonb_build_object('id', id, 'number', number, 'name', name,
          'purchase', purchase, 'state', state, 'created_at', created_at) order by created_at desc)
          from zelo.requests
          where campaign_id = v_campaign.id and (state = 'approved' or expires_at > now())
      ), '[]'::jsonb)
    );
  end if;

  if p_campaign is distinct from v_campaign.id then
    raise exception 'A campanha mudou. Atualize o painel.';
  end if;
  if p_action = 'create' then
    if v_campaign.id is not null then
      raise exception 'Apague a campanha atual antes de criar outra.';
    end if;
    if p_title is null or char_length(btrim(p_title)) not between 1 and 80 then
      raise exception 'Informe um nome de campanha com até 80 caracteres.';
    end if;
    insert into zelo.campaigns (title, active) values (btrim(p_title), true);
    return '{}'::jsonb;
  end if;
  if v_campaign.id is null then
    raise exception 'Crie uma campanha primeiro.';
  end if;
  if p_action = 'delete' then
    delete from zelo.campaigns where id = v_campaign.id;
    return '{}'::jsonb;
  end if;

  if p_action = 'approve' then
    update zelo.requests set state = 'approved'
      where id = p_request and campaign_id = v_campaign.id and state = 'pending' and expires_at > now();
  elsif p_action = 'undo_approval' then
    update zelo.requests set state = 'pending', expires_at = now() + interval '24 hours'
      where id = p_request and campaign_id = v_campaign.id and state = 'approved';
  elsif p_action in ('reject','release') then
    delete from zelo.requests where id = p_request and campaign_id = v_campaign.id
      and state = case when p_action = 'reject' then 'pending' else 'approved' end;
  else
    raise exception 'Ação desconhecida.';
  end if;
  if not found then
    raise exception 'A solicitação já mudou ou expirou. Atualize o painel.';
  end if;
  return '{}'::jsonb;
end;
$$;
