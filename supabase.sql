-- 생일 축하 트리의 편지 보관함
-- 읽기는 누구나, 쓰기와 떼기는 아래 함수로만 한다.

create table public.bday_letters (
  id          text primary key check (id ~ '^[a-z0-9]{6,12}$'),
  shape       smallint not null check (shape between 0 and 5),
  sender      text not null default '' check (char_length(sender) <= 12),
  body        text not null check (char_length(body) <= 200 and body ~ '\S'),
  secret_hash bytea not null,
  created_at  timestamptz not null default now()
);
comment on table public.bday_letters is 'christmas-mj 사이트의 생일 축하 편지';

alter table public.bday_letters enable row level security;
revoke all on public.bday_letters from anon, authenticated;
-- secret_hash 는 밖에서 읽을 수 없다.
grant select (id, shape, sender, body, created_at) on public.bday_letters to anon, authenticated;
create policy "누구나 편지를 읽는다" on public.bday_letters
  for select to anon, authenticated using (true);

-- 편지 걸기. 같은 id 로 다시 보내면 한 번만 저장된다.
create function public.bday_add(p_id text, p_shape int, p_sender text, p_body text, p_secret text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_secret is null or char_length(p_secret) not between 16 and 100 then
    raise exception 'bad_secret';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(20261225);
  if exists (select 1 from public.bday_letters where id = p_id) then
    return;
  end if;
  if (select count(*) from public.bday_letters) >= 240 then
    raise exception 'full';
  end if;
  if (select count(*) from public.bday_letters where created_at > now() - interval '1 minute') >= 60 then
    raise exception 'busy';
  end if;
  insert into public.bday_letters (id, shape, sender, body, secret_hash)
  values (p_id, p_shape, coalesce(p_sender, ''), p_body, pg_catalog.sha256(pg_catalog.convert_to(p_secret, 'UTF8')));
end;
$$;

-- 편지 떼기. 편지를 건 브라우저가 가진 값이 맞아야 지워진다.
create function public.bday_remove(p_id text, p_secret text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.bday_letters
  where id = p_id and secret_hash = pg_catalog.sha256(pg_catalog.convert_to(p_secret, 'UTF8'));
  return found;
end;
$$;

revoke execute on function public.bday_add(text, int, text, text, text) from public, authenticated;
revoke execute on function public.bday_remove(text, text) from public, authenticated;
grant execute on function public.bday_add(text, int, text, text, text) to anon;
grant execute on function public.bday_remove(text, text) to anon;
