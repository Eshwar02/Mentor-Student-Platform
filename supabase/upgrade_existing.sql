-- Mentor-Student Coding Platform: upgrade an existing database to the full schema.
--
-- Use this when the Supabase project was created with the original 4-table
-- schema (backend/migrations/001_init.sql) or with an older release. It is
-- additive and idempotent, so it is also safe to re-run on an already
-- upgraded database (for example the one created by superseded revisions of
-- this file).
--
-- Every column type here matches the SQLAlchemy models in backend/app/models.py:
--   * enum-backed columns are stored as varchar(20) because the models map them to String
--   * users.auth_user_id is varchar(64) because the model maps it to String(64)
--   * whiteboard_events.payload is text because the model stores a JSON string
--
-- For a brand-new Supabase project, run supabase/full_schema.sql instead.

create extension if not exists pgcrypto;

-- Drop policies first: ALTER COLUMN TYPE fails while a policy references the column.
drop policy if exists users_select_self_or_public_mentors on public.users;
drop policy if exists users_update_self on public.users;

-- ---------------------------------------------------------------------------
-- users: profile + optional Supabase Auth link
-- ---------------------------------------------------------------------------
alter table public.users add column if not exists auth_user_id varchar(64) unique;
alter table public.users add column if not exists full_name varchar(120);
alter table public.users add column if not exists headline varchar(200);
alter table public.users add column if not exists bio text;
alter table public.users add column if not exists skills text;
alter table public.users add column if not exists avatar_url varchar(500);
alter table public.users add column if not exists timezone varchar(80) not null default 'UTC';
alter table public.users add column if not exists hourly_rate integer;
alter table public.users add column if not exists is_available boolean not null default true;
alter table public.users add column if not exists created_at timestamptz not null default now();

-- Legacy enum column -> varchar (matches Role mapped as String(20)).
alter table public.users alter column role type varchar(20) using role::text;

-- ---------------------------------------------------------------------------
-- sessions: scheduling + lifecycle columns
-- ---------------------------------------------------------------------------
alter table public.sessions add column if not exists slot_id bigint;
alter table public.sessions add column if not exists title varchar(200) not null default '1-on-1 mentoring session';
alter table public.sessions add column if not exists agenda text;
alter table public.sessions add column if not exists ended_at timestamptz;
alter table public.sessions add column if not exists cancelled_at timestamptz;

-- Legacy enum column -> varchar (matches SessionStatus mapped as String(20); adds 'cancelled').
alter table public.sessions alter column status type varchar(20) using status::text;
alter table public.sessions alter column status set default 'waiting';

-- ---------------------------------------------------------------------------
-- Tables added after the original 4-table schema
-- ---------------------------------------------------------------------------
create table if not exists public.availability_slots (
  id bigserial primary key,
  mentor_id bigint not null references public.users(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_booked boolean not null default false,
  created_at timestamptz not null default now(),
  constraint availability_slots_time_check check (ends_at > starts_at)
);

create table if not exists public.code_runs (
  id bigserial primary key,
  session_id bigint not null references public.sessions(id) on delete cascade,
  user_id bigint not null references public.users(id),
  language varchar(20) not null,
  code text not null,
  stdout text not null default '',
  stderr text not null default '',
  exit_code integer not null default 0,
  duration_ms integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.reviews (
  id bigserial primary key,
  session_id bigint not null references public.sessions(id) on delete cascade,
  reviewer_id bigint not null references public.users(id),
  reviewee_id bigint not null references public.users(id),
  rating integer not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now(),
  constraint reviews_one_per_reviewer unique (session_id, reviewer_id)
);

create table if not exists public.goals (
  id bigserial primary key,
  session_id bigint not null references public.sessions(id) on delete cascade,
  owner_id bigint not null references public.users(id),
  title varchar(200) not null,
  description text,
  status varchar(20) not null default 'open', -- matches GoalStatus mapped as String(20)
  due_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.session_notes (
  id bigserial primary key,
  session_id bigint not null references public.sessions(id) on delete cascade,
  author_id bigint not null references public.users(id),
  content text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.resources (
  id bigserial primary key,
  session_id bigint not null references public.sessions(id) on delete cascade,
  author_id bigint not null references public.users(id),
  title varchar(200) not null,
  url varchar(1000) not null,
  description text,
  created_at timestamptz not null default now()
);

create table if not exists public.direct_messages (
  id bigserial primary key,
  sender_id bigint not null references public.users(id) on delete cascade,
  recipient_id bigint not null references public.users(id) on delete cascade,
  message text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint direct_messages_not_self check (sender_id <> recipient_id)
);

create table if not exists public.whiteboard_events (
  id bigserial primary key,
  session_id bigint not null references public.sessions(id) on delete cascade,
  author_id bigint not null references public.users(id),
  event_type varchar(20) not null default 'stroke',
  payload text not null default '{}', -- JSON string, matches WhiteboardEvent.payload mapped as Text
  created_at timestamptz not null default now()
);

create table if not exists public.session_action_items (
  id bigserial primary key,
  session_id bigint not null references public.sessions(id) on delete cascade,
  owner_id bigint not null references public.users(id),
  title varchar(200) not null,
  is_done boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.mentor_packages (
  id bigserial primary key,
  mentor_id bigint not null references public.users(id) on delete cascade,
  name varchar(120) not null,
  description text,
  sessions_count integer not null default 4 check (sessions_count between 1 and 100),
  session_minutes integer not null default 60 check (session_minutes between 15 and 240),
  price_cents integer not null default 0 check (price_cents >= 0),
  currency varchar(10) not null default 'USD',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Align tables that an older release may have created with mismatched types.
alter table public.goals alter column status type varchar(20) using status::text;
alter table public.whiteboard_events alter column payload type text using payload::text;

-- Link sessions to the availability slot that was booked (availability_slots exists by now).
do $$ begin
  alter table public.sessions add constraint sessions_slot_id_fkey
    foreign key (slot_id) references public.availability_slots(id);
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index if not exists ix_users_email on public.users(email);
create index if not exists ix_users_role on public.users(role);
create index if not exists ix_users_auth_user_id on public.users(auth_user_id);
create index if not exists ix_availability_mentor_starts on public.availability_slots(mentor_id, starts_at);
create index if not exists ix_sessions_mentor_id on public.sessions(mentor_id);
create index if not exists ix_sessions_student_id on public.sessions(student_id);
create index if not exists ix_sessions_status on public.sessions(status);
create index if not exists ix_messages_session_id on public.messages(session_id);
create index if not exists ix_messages_timestamp on public.messages(session_id, timestamp);
create index if not exists ix_code_snapshots_session_id on public.code_snapshots(session_id);
create index if not exists ix_code_runs_session_id on public.code_runs(session_id);
create index if not exists ix_reviews_reviewee on public.reviews(reviewee_id);
create index if not exists ix_goals_session on public.goals(session_id);
create index if not exists ix_session_notes_session on public.session_notes(session_id);
create index if not exists ix_resources_session on public.resources(session_id);
create index if not exists ix_direct_messages_pair on public.direct_messages(sender_id, recipient_id, created_at desc);
create index if not exists ix_whiteboard_session on public.whiteboard_events(session_id, created_at);
create index if not exists ix_action_items_session on public.session_action_items(session_id, created_at);
create index if not exists ix_packages_mentor on public.mentor_packages(mentor_id, active);

-- ---------------------------------------------------------------------------
-- Functions and triggers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_goals_updated_at on public.goals;
create trigger trg_goals_updated_at
before update on public.goals
for each row execute function public.set_updated_at();

create or replace function public.current_app_user_id()
returns bigint
language sql stable security definer
set search_path = public
as $$
  select id from public.users where auth_user_id = (auth.uid())::text limit 1;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.users enable row level security;
alter table public.availability_slots enable row level security;
alter table public.sessions enable row level security;
alter table public.messages enable row level security;
alter table public.code_snapshots enable row level security;
alter table public.code_runs enable row level security;
alter table public.reviews enable row level security;
alter table public.goals enable row level security;
alter table public.session_notes enable row level security;
alter table public.resources enable row level security;
alter table public.direct_messages enable row level security;
alter table public.whiteboard_events enable row level security;
alter table public.session_action_items enable row level security;
alter table public.mentor_packages enable row level security;

drop policy if exists users_select_self_or_public_mentors on public.users;
create policy users_select_self_or_public_mentors on public.users
for select using (
  auth.uid() is not null and (
    auth_user_id = (auth.uid())::text
    or role = 'mentor'
    or id = public.current_app_user_id()
  )
);

drop policy if exists users_update_self on public.users;
create policy users_update_self on public.users
for update using (auth_user_id = (auth.uid())::text) with check (auth_user_id = (auth.uid())::text);

drop policy if exists availability_public_read on public.availability_slots;
create policy availability_public_read on public.availability_slots for select using (true);
drop policy if exists availability_mentor_manage on public.availability_slots;
create policy availability_mentor_manage on public.availability_slots for all
using (mentor_id = public.current_app_user_id())
with check (mentor_id = public.current_app_user_id());

drop policy if exists sessions_participant_access on public.sessions;
create policy sessions_participant_access on public.sessions for select using (
  mentor_id = public.current_app_user_id() or student_id = public.current_app_user_id()
);
drop policy if exists sessions_insert_participant on public.sessions;
create policy sessions_insert_participant on public.sessions for insert with check (
  mentor_id = public.current_app_user_id() or student_id = public.current_app_user_id()
);
drop policy if exists sessions_update_participant on public.sessions;
create policy sessions_update_participant on public.sessions for update using (
  mentor_id = public.current_app_user_id() or student_id = public.current_app_user_id()
);

-- Session-owned rows: participants only.
drop policy if exists messages_participant_access on public.messages;
create policy messages_participant_access on public.messages for all using (exists (
  select 1 from public.sessions s where s.id = session_id and (s.mentor_id = public.current_app_user_id() or s.student_id = public.current_app_user_id())
)) with check (exists (
  select 1 from public.sessions s where s.id = session_id and (s.mentor_id = public.current_app_user_id() or s.student_id = public.current_app_user_id())
));

drop policy if exists snapshots_participant_access on public.code_snapshots;
create policy snapshots_participant_access on public.code_snapshots for all using (exists (
  select 1 from public.sessions s where s.id = session_id and (s.mentor_id = public.current_app_user_id() or s.student_id = public.current_app_user_id())
)) with check (exists (
  select 1 from public.sessions s where s.id = session_id and (s.mentor_id = public.current_app_user_id() or s.student_id = public.current_app_user_id())
));

drop policy if exists runs_participant_access on public.code_runs;
create policy runs_participant_access on public.code_runs for all using (exists (
  select 1 from public.sessions s where s.id = session_id and (s.mentor_id = public.current_app_user_id() or s.student_id = public.current_app_user_id())
)) with check (exists (
  select 1 from public.sessions s where s.id = session_id and (s.mentor_id = public.current_app_user_id() or s.student_id = public.current_app_user_id())
));

drop policy if exists goals_participant_access on public.goals;
create policy goals_participant_access on public.goals for all using (exists (
  select 1 from public.sessions s where s.id = session_id and (s.mentor_id = public.current_app_user_id() or s.student_id = public.current_app_user_id())
)) with check (exists (
  select 1 from public.sessions s where s.id = session_id and (s.mentor_id = public.current_app_user_id() or s.student_id = public.current_app_user_id())
));

drop policy if exists notes_participant_access on public.session_notes;
create policy notes_participant_access on public.session_notes for all using (exists (
  select 1 from public.sessions s where s.id = session_id and (s.mentor_id = public.current_app_user_id() or s.student_id = public.current_app_user_id())
)) with check (exists (
  select 1 from public.sessions s where s.id = session_id and (s.mentor_id = public.current_app_user_id() or s.student_id = public.current_app_user_id())
));

drop policy if exists resources_participant_access on public.resources;
create policy resources_participant_access on public.resources for all using (exists (
  select 1 from public.sessions s where s.id = session_id and (s.mentor_id = public.current_app_user_id() or s.student_id = public.current_app_user_id())
)) with check (exists (
  select 1 from public.sessions s where s.id = session_id and (s.mentor_id = public.current_app_user_id() or s.student_id = public.current_app_user_id())
));

drop policy if exists whiteboard_participant_access on public.whiteboard_events;
create policy whiteboard_participant_access on public.whiteboard_events for all using (exists (
  select 1 from public.sessions s where s.id = session_id and (s.mentor_id = public.current_app_user_id() or s.student_id = public.current_app_user_id())
)) with check (exists (
  select 1 from public.sessions s where s.id = session_id and (s.mentor_id = public.current_app_user_id() or s.student_id = public.current_app_user_id())
));

drop policy if exists action_items_participant_access on public.session_action_items;
create policy action_items_participant_access on public.session_action_items for all using (exists (
  select 1 from public.sessions s where s.id = session_id and (s.mentor_id = public.current_app_user_id() or s.student_id = public.current_app_user_id())
)) with check (exists (
  select 1 from public.sessions s where s.id = session_id and (s.mentor_id = public.current_app_user_id() or s.student_id = public.current_app_user_id())
));

drop policy if exists reviews_visible_to_participants on public.reviews;
create policy reviews_visible_to_participants on public.reviews for select using (
  reviewer_id = public.current_app_user_id() or reviewee_id = public.current_app_user_id()
  or exists (select 1 from public.sessions s where s.id = session_id and (s.mentor_id = public.current_app_user_id() or s.student_id = public.current_app_user_id()))
);
drop policy if exists reviews_insert_participant on public.reviews;
create policy reviews_insert_participant on public.reviews for insert with check (reviewer_id = public.current_app_user_id());

drop policy if exists direct_messages_participants on public.direct_messages;
create policy direct_messages_participants on public.direct_messages for all
using (sender_id = public.current_app_user_id() or recipient_id = public.current_app_user_id())
with check (sender_id = public.current_app_user_id());

drop policy if exists packages_public_read on public.mentor_packages;
create policy packages_public_read on public.mentor_packages for select using (active = true);
drop policy if exists packages_mentor_manage on public.mentor_packages;
create policy packages_mentor_manage on public.mentor_packages for all
using (mentor_id = public.current_app_user_id()) with check (mentor_id = public.current_app_user_id());

-- Realtime publication (optional; ignore errors if already added).
do $$ begin alter publication supabase_realtime add table public.messages; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.direct_messages; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.whiteboard_events; exception when others then null; end $$;
