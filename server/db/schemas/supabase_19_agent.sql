-- Agent sessions. Run this whole file in Supabase SQL Editor as postgres.
-- Requires the existing Parascene chat, profile, notification and Supabase Realtime schema.
-- One transaction, safe to reapply. No data backfill, worker or provider calls.
begin;
set local lock_timeout = '5s';

-- Preserve the two original human thread shapes. Agent threads have no membership.
alter table public.prsn_chat_threads drop constraint if exists prsn_chat_threads_type_check,
 drop constraint if exists prsn_chat_threads_check;
alter table public.prsn_chat_threads add constraint prsn_chat_threads_type_check
 check (type in ('dm','channel','agent')) not valid,
 add constraint prsn_chat_threads_check check (
 (type='dm' and dm_pair_key is not null and channel_slug is null) or
 (type='channel' and channel_slug is not null and dm_pair_key is null) or
 (type='agent' and channel_slug is null and dm_pair_key is null)) not valid;
alter table public.prsn_chat_threads validate constraint prsn_chat_threads_type_check,
 validate constraint prsn_chat_threads_check;

create table if not exists public.prsn_ai_folders (
 id uuid primary key default gen_random_uuid(),
 environment text not null check(environment in ('beta','prod','local')),
 owner_user_id bigint not null references public.prsn_users(id) on delete cascade,
 name text not null check(length(trim(name)) between 1 and 100),
 sort_order integer not null default 0,
 created_at timestamptz not null default now(),
 unique(environment,owner_user_id,id)
);
create unique index if not exists prsn_ai_folder_name on public.prsn_ai_folders(environment,owner_user_id,lower(name));

create table if not exists public.prsn_ai_sessions (
 id uuid primary key default gen_random_uuid(),
 environment text not null check(environment in ('beta','prod','local')),
 owner_user_id bigint not null references public.prsn_users(id) on delete cascade,
 chat_thread_id bigint not null unique references public.prsn_chat_threads(id) on delete cascade,
 folder_id uuid,
 title text not null check(length(trim(title)) between 1 and 100),
 system_prompt text not null,
 prompt_version text not null default '1',
 provider_key text not null, model_key text not null, reasoning_effort text not null,
 pinned boolean not null default false, archived boolean not null default false,
 last_read_message_id bigint not null default 0, last_reply_id bigint not null default 0,
 created_at timestamptz not null default now(), last_activity_at timestamptz not null default now(),
 unique(environment,owner_user_id,id),
 foreign key(environment,owner_user_id,folder_id) references public.prsn_ai_folders(environment,owner_user_id,id)
 on delete set null (folder_id)
);
create index if not exists prsn_ai_recent on public.prsn_ai_sessions(environment,owner_user_id,last_activity_at desc);

create table if not exists public.prsn_ai_requests (
 id uuid primary key default gen_random_uuid(),
 environment text not null, owner_user_id bigint not null, session_id uuid not null,
 client_send_key uuid not null, payload_hash text not null,
 user_message_id bigint not null unique references public.prsn_chat_messages(id) on delete cascade,
 reply_message_id bigint unique references public.prsn_chat_messages(id) on delete cascade,
 provider_key text not null, model_key text not null, reasoning_effort text not null,
 prompt_version text not null, provider_request_id text,
 status text not null default 'queued' check(status in ('queued','running','completed','failed','canceled')),
 phase text not null default 'waiting', phase_started_at timestamptz not null default now(),
 revision bigint not null default 1, cancel_requested_at timestamptz,
 created_at timestamptz not null default now(), started_at timestamptz, finished_at timestamptz,
 attempt_count integer not null default 0, claim_token uuid, lease_expires_at timestamptz,
 error_code text, usage jsonb, cost numeric, notified_at timestamptz,
 unique(environment,owner_user_id,client_send_key),
 foreign key(environment,owner_user_id,session_id) references public.prsn_ai_sessions(environment,owner_user_id,id) on delete cascade,
 check ((status='completed') = (reply_message_id is not null))
);
create unique index if not exists prsn_ai_active on public.prsn_ai_requests(session_id) where status in ('queued','running');
create index if not exists prsn_ai_queue on public.prsn_ai_requests(environment,created_at) where status in ('queued','running');
create index if not exists prsn_ai_history on public.prsn_ai_requests(session_id,user_message_id desc);
create index if not exists prsn_ai_notify on public.prsn_ai_requests(environment,finished_at) where status='completed' and notified_at is null;

alter table public.prsn_ai_sessions enable row level security;
alter table public.prsn_ai_folders enable row level security;
alter table public.prsn_ai_requests enable row level security;
revoke all on public.prsn_ai_sessions, public.prsn_ai_requests, public.prsn_ai_folders from public, anon, authenticated;
grant select,insert,update,delete on public.prsn_ai_sessions, public.prsn_ai_requests, public.prsn_ai_folders to service_role;

create or replace function public.prsn_ai_no_members() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if exists(select 1 from prsn_chat_threads where id=new.thread_id and type='agent') then
  raise exception 'Agent threads cannot have Chat members';
 end if;
 return new;
end $$;
drop trigger if exists prsn_ai_no_members on public.prsn_chat_members;
create trigger prsn_ai_no_members before insert or update of thread_id on public.prsn_chat_members
 for each row execute function public.prsn_ai_no_members();

-- Authorize the verified Supabase identity, never client-editable user metadata.
create or replace function public.prsn_ai_topic_allowed(topic_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users a join public.prsn_users u on lower(u.email)=lower(a.email)
 join public.prsn_user_profiles p on p.user_id=u.id
 where a.id=auth.uid() and a.email_confirmed_at is not null and lower(p.user_name)='oceanman'
 and coalesce(u.meta->>'suspended','false') <> 'true'
 and topic_name in ('agent:beta:'||u.id,'agent:prod:'||u.id,'agent:local:'||u.id))
$$;
revoke all on function public.prsn_ai_topic_allowed(text) from public,anon;
grant execute on function public.prsn_ai_topic_allowed(text) to authenticated;
drop policy if exists prsn_ai_listen on realtime.messages;
create policy prsn_ai_listen on realtime.messages for select to authenticated
 using (extension='broadcast' and public.prsn_ai_topic_allowed(realtime.topic()));
-- The original Chat schema allows authenticated listeners on every broadcast.
-- A restrictive policy is ANDed with those permissive policies.
drop policy if exists prsn_ai_private_topic on realtime.messages;
create policy prsn_ai_private_topic on realtime.messages as restrictive for select to authenticated
 using (coalesce(realtime.topic(),'') not like 'agent:%' or public.prsn_ai_topic_allowed(realtime.topic()));
drop policy if exists prsn_ai_no_publish on realtime.messages;
create policy prsn_ai_no_publish on realtime.messages as restrictive for insert to authenticated,anon
 with check (coalesce(realtime.topic(),'') not like 'agent:%');

create or replace function public.prsn_ai_dirty() returns trigger language plpgsql set search_path=public,pg_temp as $$
declare item jsonb;
begin
 item:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 perform realtime.send('{"kind":"agent"}'::jsonb,'dirty','agent:'||(item->>'environment')||':'||(item->>'owner_user_id'),true);
 return null;
exception when others then
 raise warning 'Agent broadcast unavailable';
 return null;
end $$;
drop trigger if exists prsn_ai_changed on public.prsn_ai_sessions;
create trigger prsn_ai_changed after insert or update or delete on public.prsn_ai_sessions for each row execute function public.prsn_ai_dirty();
drop trigger if exists prsn_ai_changed on public.prsn_ai_folders;
create trigger prsn_ai_changed after insert or update or delete on public.prsn_ai_folders for each row execute function public.prsn_ai_dirty();
drop trigger if exists prsn_ai_changed on public.prsn_ai_requests;
create trigger prsn_ai_changed after insert or update of phase,status,cancel_requested_at,notified_at on public.prsn_ai_requests for each row execute function public.prsn_ai_dirty();

-- First-send replay protection also covers requests without an existing session ID.
create or replace function public.prsn_ai_send(env text, viewer bigint, args jsonb) returns jsonb
language plpgsql set search_path=public,pg_temp as $$
declare
 s prsn_ai_sessions; r prsn_ai_requests; tid bigint; mid bigint;
 key_id uuid:=(args->>'key')::uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended('agent:'||env||':'||viewer,0));
 select * into r from prsn_ai_requests where environment=env and owner_user_id=viewer and client_send_key=key_id;
 if found then
  if r.payload_hash is distinct from args->>'hash' then raise exception 'send_key_conflict'; end if;
  return jsonb_build_object('sessionId',r.session_id,'requestId',r.id);
 end if;
 if (select count(*) from prsn_ai_requests where environment=env and owner_user_id=viewer and created_at>now()-interval '1 day') >= (args->>'dailyLimit')::int
 or (select count(*) from prsn_ai_requests where environment=env and owner_user_id=viewer and status in ('queued','running'))>=4
 then raise exception 'agent_limit'; end if;
 if args->>'sessionId' is null then
  insert into prsn_chat_threads(type) values ('agent') returning id into tid;
  insert into prsn_ai_sessions(environment,owner_user_id,chat_thread_id,title,system_prompt,prompt_version,provider_key,model_key,reasoning_effort)
  values(env,viewer,tid,args->>'title',args->>'system',coalesce(args->>'promptVersion','1'),'openrouter',args->>'model',args->>'effort') returning * into s;
 else
  select * into s from prsn_ai_sessions where id=(args->>'sessionId')::uuid and owner_user_id=viewer and environment=env for update;
  if not found then raise exception 'agent_missing'; end if;
  if exists(select 1 from prsn_ai_requests where session_id=s.id and status in ('queued','running')) then raise exception 'agent_busy'; end if;
  update prsn_ai_sessions set provider_key='openrouter',model_key=args->>'model',reasoning_effort=args->>'effort',last_activity_at=now() where id=s.id returning * into s;
 end if;
 insert into prsn_chat_messages(thread_id,sender_id,body,meta) values(s.chat_thread_id,viewer,args->>'body',
 jsonb_build_object('agent_role','user','images',args->'images','model',s.model_key,'effort',s.reasoning_effort)) returning id into mid;
 insert into prsn_ai_requests(environment,owner_user_id,session_id,client_send_key,payload_hash,user_message_id,provider_key,model_key,reasoning_effort,prompt_version)
 values(env,viewer,s.id,key_id,args->>'hash',mid,s.provider_key,s.model_key,s.reasoning_effort,s.prompt_version) returning * into r;
 return jsonb_build_object('sessionId',s.id,'requestId',r.id);
end $$;

create or replace function public.prsn_ai_claim(env text) returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare r prsn_ai_requests;
begin
 select * into r from prsn_ai_requests where environment=env and
 (status='queued' or (status='running' and lease_expires_at<=now())) order by created_at limit 1 for update skip locked;
 if not found then return null; end if;
 update prsn_ai_requests set status='running',started_at=coalesce(started_at,now()),claim_token=gen_random_uuid(),
 lease_expires_at=now()+interval '90 seconds',attempt_count=attempt_count+1,revision=revision+1,
 phase=case when phase='waiting' then 'preparing' else phase end,phase_started_at=now()
 where id=r.id returning * into r;
 return to_jsonb(r);
end $$;

-- The worker and Stop serialize on the same row. A stale lease cannot publish.
create or replace function public.prsn_ai_step(env text, job uuid, token uuid, args jsonb) returns jsonb
language plpgsql set search_path=public,pg_temp as $$
declare r prsn_ai_requests; s prsn_ai_sessions; mid bigint; next_phase text:=args->>'phase';
begin
 select * into r from prsn_ai_requests where environment=env and id=job and status='running'
 and claim_token=token and lease_expires_at>now() for update;
 if not found then raise exception 'agent_stale'; end if;
 if next_phase is null then
  update prsn_ai_requests set lease_expires_at=now()+interval '90 seconds' where id=job;
  return jsonb_build_object('cancel',r.cancel_requested_at is not null);
 end if;
 if next_phase in ('completed','failed','canceled') then
  if r.cancel_requested_at is not null then next_phase:='canceled'; end if;
  if next_phase='completed' then
   if nullif(trim(args->>'text'),'') is null then raise exception 'agent_empty'; end if;
   select * into strict s from prsn_ai_sessions where id=r.session_id for update;
   -- sender_id is the account owning this private transcript. agent_role identifies the speaker.
   insert into prsn_chat_messages(thread_id,sender_id,body,meta)
   values(s.chat_thread_id,s.owner_user_id,args->>'text',jsonb_build_object('agent_role','assistant','model',r.model_key,'effort',r.reasoning_effort)) returning id into mid;
   update prsn_ai_sessions set last_reply_id=mid,last_activity_at=now() where id=s.id;
  end if;
  update prsn_ai_requests set status=next_phase,phase=next_phase,phase_started_at=now(),finished_at=now(),reply_message_id=mid,
  error_code=case when next_phase='failed' then args->>'error' end,usage=args->'usage',cost=(args->>'cost')::numeric,
  lease_expires_at=null,claim_token=null,revision=revision+1 where id=job;
 else
  update prsn_ai_requests set phase=next_phase,phase_started_at=now(),revision=revision+1,lease_expires_at=now()+interval '90 seconds',
  provider_request_id=coalesce(args->>'handle',provider_request_id) where id=job;
 end if;
 return jsonb_build_object('cancel',r.cancel_requested_at is not null,'phase',next_phase);
end $$;

create or replace function public.prsn_ai_action(env text, viewer bigint, action text, args jsonb) returns void
language plpgsql set search_path=public,pg_temp as $$
declare s prsn_ai_sessions; mid bigint; fid uuid:=(args->>'folderId')::uuid;
begin
 if action='cancel' then
  update prsn_ai_requests set cancel_requested_at=coalesce(cancel_requested_at,now()),revision=revision+1,
  status=case when status='queued' then 'canceled' else status end,
  phase=case when status='queued' then 'canceled' else phase end,
  finished_at=case when status='queued' then now() else finished_at end
  where environment=env and owner_user_id=viewer and id=(args->>'requestId')::uuid and session_id=(args->>'chatId')::uuid and status in ('queued','running');
  return;
 end if;
 select * into s from prsn_ai_sessions where environment=env and owner_user_id=viewer and id=(args->>'chatId')::uuid for update;
 if not found then raise exception 'agent_missing'; end if;
 if action='read' then
  select reply_message_id into mid from prsn_ai_requests where session_id=s.id and reply_message_id=(args->>'messageId')::bigint;
  if mid>s.last_read_message_id then
   update prsn_ai_sessions set last_read_message_id=mid where id=s.id;
   update prsn_notifications set acknowledged_at=now() where user_id=viewer and type='agent_reply' and meta->>'sessionId'=s.id::text
    and (meta->>'messageId')::bigint<=mid and acknowledged_at is null;
  end if;
 elsif action='delete' then
  if exists(select 1 from prsn_ai_requests where session_id=s.id and status in ('queued','running')) then raise exception 'agent_busy'; end if;
  delete from prsn_notifications where user_id=viewer and type='agent_reply' and meta->>'sessionId'=s.id::text;
  delete from prsn_chat_threads where id=s.chat_thread_id and type='agent';
 elsif action='move' then
  if args->>'title' is not null then
   insert into prsn_ai_folders(environment,owner_user_id,name) values(env,viewer,args->>'title') returning id into fid;
  end if;
  update prsn_ai_sessions set folder_id=fid where id=s.id;
 else raise exception 'agent_unknown';
 end if;
end $$;

-- Completed rows double as a durable outbox. A brief grace period lets a focused client acknowledge the reply.
create or replace function public.prsn_ai_notify(env text) returns integer language plpgsql set search_path=public,pg_temp as $$
declare r prsn_ai_requests; s prsn_ai_sessions; n integer:=0;
begin
 for r in select * from prsn_ai_requests where environment=env and status='completed' and notified_at is null
 and finished_at<now()-interval '4 seconds' order by finished_at limit 20 for update skip locked loop
  select * into s from prsn_ai_sessions where id=r.session_id for update;
  if s.last_read_message_id<r.reply_message_id then
   insert into prsn_notifications(user_id,title,message,link,type,meta)
   values(r.owner_user_id,'Agent','Your Agent reply is ready.','/assistant/chat/'||s.id,'agent_reply',
    jsonb_build_object('sessionId',s.id,'messageId',r.reply_message_id,'environment',env));
   n:=n+1;
  end if;
  update prsn_ai_requests set notified_at=now() where id=r.id;
 end loop;
 return n;
end $$;

do $$
declare f regprocedure;
begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.proname in ('prsn_ai_send','prsn_ai_claim','prsn_ai_step','prsn_ai_action','prsn_ai_notify','prsn_ai_dirty','prsn_ai_no_members') loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  execute format('grant execute on function %s to service_role',f);
 end loop;
end $$;
-- Private image attachments, accessed through the owner-checked Agent API only.
insert into storage.buckets(id,name,public) values ('prsn-agent-images','prsn-agent-images',false)
on conflict (id) do update set public=false;
drop policy if exists prsn_ai_private_images on storage.objects;
create policy prsn_ai_private_images on storage.objects as restrictive for all to anon,authenticated
 using (bucket_id <> 'prsn-agent-images') with check (bucket_id <> 'prsn-agent-images');
notify pgrst, 'reload schema';
commit;
