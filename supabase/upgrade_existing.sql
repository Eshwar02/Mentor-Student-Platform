-- Run this only on an existing project that already has the original 4-table schema.
-- It upgrades the schema to the full feature set.

create extension if not exists pgcrypto;

do $$ begin create type goal_status as enum ('open', 'done'); exception when duplicate_object then null; end $$;
do $$ begin alter type session_status add value if not exists 'cancelled'; exception when others then null; end $$;

alter table public.users add column if not exists auth_user_id uuid unique;
alter table public.users add column if not exists full_name varchar(120);
alter table public.users add column if not exists headline varchar(200);
alter table public.users add column if not exists bio text;
alter table public.users add column if not exists skills text;
alter table public.users add column if not exists avatar_url varchar(500);
alter table public.users add column if not exists timezone varchar(80) not null default 'UTC';
alter table public.users add column if not exists hourly_rate integer;
alter table public.users add column if not exists is_available boolean not null default true;
alter table public.users add column if not exists created_at timestamptz not null default now();

alter table public.sessions add column if not exists slot_id bigint;
alter table public.sessions add column if not exists title varchar(200) not null default '1-on-1 mentoring session';
alter table public.sessions add column if not exists agenda text;
alter table public.sessions add column if not exists ended_at timestamptz;
alter table public.sessions add column if not exists cancelled_at timestamptz;

create table if not exists public.availability_slots (
  id bigserial primary key,
  mentor_id bigint not null references public.users(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_booked boolean not null default false,
  created_at timestamptz not null default now(),
  constraint availability_slots_time_check check (ends_at > starts_at)
);

do $$ begin
  alter table public.sessions
    add constraint sessions_slot_id_fkey
    foreign key (slot_id) references public.availability_slots(id);
exception when duplicate_object then null; end $$;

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
  status goal_status not null default 'open',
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
  payload jsonb not null default '{}'::jsonb,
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

create index if not exists ix_users_role on public.users(role);
create index if not exists ix_availability_mentor_starts on public.availability_slots(mentor_id, starts_at);
create index if not exists ix_sessions_status on public.sessions(status);
create index if not exists ix_code_runs_session_id on public.code_runs(session_id);
create index if not exists ix_reviews_reviewee on public.reviews(reviewee_id);
create index if not exists ix_goals_session on public.goals(session_id);
create index if not exists ix_session_notes_session on public.session_notes(session_id);
create index if not exists ix_resources_session on public.resources(session_id);
create index if not exists ix_direct_messages_pair on public.direct_messages(sender_id, recipient_id, created_at desc);
create index if not exists ix_whiteboard_session on public.whiteboard_events(session_id, created_at);
create index if not exists ix_action_items_session on public.session_action_items(session_id, created_at);
create index if not exists ix_packages_mentor on public.mentor_packages(mentor_id, active);
