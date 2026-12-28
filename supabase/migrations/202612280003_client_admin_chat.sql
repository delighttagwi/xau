begin;

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  sender_id uuid not null references public.profiles(id),
  body text not null default '' check (char_length(body) <= 4000),
  image_path text,
  deleted_at timestamptz,
  deleted_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  constraint messages_need_content check (
    deleted_at is not null or length(trim(body)) > 0 or image_path is not null
  ),
  constraint message_image_belongs_to_thread check (
    image_path is null or split_part(image_path, '/', 1) = user_id::text
  )
);

create index messages_thread_created_idx on public.messages (user_id, created_at);

alter table public.messages enable row level security;

create policy "Users and admins read permitted conversations"
  on public.messages for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "Users and admins send permitted messages"
  on public.messages for insert to authenticated
  with check (
    (
      user_id = (select auth.uid())
      and sender_id = (select auth.uid())
      and exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid())
          and p.role = 'user'
          and not p.is_suspended
      )
    )
    or (
      sender_id = (select auth.uid())
      and (select public.is_admin())
      and exists (
        select 1 from public.profiles p
        where p.id = user_id and p.role = 'user'
      )
    )
  );

revoke all on public.messages from anon, authenticated;
grant select, insert on public.messages to authenticated;

create or replace function public.delete_message(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_message public.messages%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  select * into strict v_message
  from public.messages
  where id = p_message_id
  for update;
  if v_message.sender_id <> v_actor and not public.is_admin() then
    raise exception 'You can only delete your own messages';
  end if;
  if v_message.deleted_at is not null then
    raise exception 'This message has already been deleted';
  end if;
  update public.messages
  set body = '', image_path = null, deleted_at = now(), deleted_by = v_actor
  where id = p_message_id;
end;
$$;

revoke all on function public.delete_message(uuid) from public, anon;
grant execute on function public.delete_message(uuid) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-attachments', 'chat-attachments', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

create policy "Chat participants upload conversation images"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'chat-attachments'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select public.is_admin())
    )
  );

create policy "Chat participants read conversation images"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'chat-attachments'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select public.is_admin())
    )
  );

create policy "Chat participants delete conversation images"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'chat-attachments'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select public.is_admin())
    )
  );

commit;
