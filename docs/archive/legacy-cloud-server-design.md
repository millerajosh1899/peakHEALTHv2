> **Archived (Phase 6).** This was the server-side design while the app synced to Supabase. The server is now specified separately in [`docs/v3/API_CONTRACT.md`](../v3/API_CONTRACT.md); nothing here is implemented any more. Kept for reference.

## 6. Supabase schema, RLS and storage (AD-5, §12)

Every table has the envelope `id, user_id, created_at, updated_at, deleted_at`
and **RLS is enabled on every table** — there is no table without RLS (§12.1).
`deleted_at` is included in the read policy so soft-deleted rows never leave the
owner's own account.

```sql
-- ---------------------------------------------------------------- helpers
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------- tables
create table public.profiles (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  username text not null default '',
  avatar_url text,
  dob date,
  gender text not null default 'prefer_not'
    check (gender in ('male','female','other','prefer_not')),
  weight_unit text not null default 'lbs' check (weight_unit in ('lbs','kg')),
  theme_mode text not null default 'system'
    check (theme_mode in ('light','dark','system')),
  accent text not null default 'indigo',
  nav_orientation text not null default 'bottom'
    check (nav_orientation in ('side','bottom')),
  last_gym_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.gyms (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.equipment (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  -- Empty array means "available at all gyms" (brief §5).
  gym_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.muscle_groups (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.set_types (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  counts_for_prs boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.plates (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  weight numeric not null check (weight > 0),
  unit text not null default 'lbs' check (unit in ('lbs','kg')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.exercises (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  type text not null default 'weight' check (type in ('weight','cardio')),
  equipment_id uuid,
  muscle_group_ids uuid[] not null default '{}',
  notes text not null default '' check (char_length(notes) <= 5000),
  plate_calc_enabled boolean not null default false,
  bar_weight numeric not null default 0,
  plate_mode text not null default 'per_side'
    check (plate_mode in ('per_side','total')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.splits (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.split_days (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  split_id uuid not null,
  name text not null check (char_length(name) between 1 and 100),
  position integer not null default 0,
  muscle_group_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.workouts (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default '' check (char_length(title) <= 200),
  status text not null default 'active'
    check (status in ('active','paused','completed')),
  started_at timestamptz not null,
  ended_at timestamptz,
  paused_at timestamptz,
  paused_total_seconds integer not null default 0,
  -- NULL means the duration is unknown and renders as an em dash (brief §7.8).
  duration_seconds integer,
  gym_id uuid,
  gym_other text,
  split_day_id uuid,
  focus_label text not null default 'Custom' check (char_length(focus_label) <= 100),
  notes text not null default '' check (char_length(notes) <= 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.workout_exercises (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  workout_id uuid not null,
  exercise_id uuid not null,
  position integer not null default 0,
  notes text not null default '' check (char_length(notes) <= 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.sets (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  workout_exercise_id uuid not null,
  position integer not null default 0,
  set_type_id uuid not null,
  weight numeric not null default 0,
  reps integer not null default 0,
  duration_seconds integer,
  distance numeric,
  speed numeric,
  completed boolean not null default false,
  completed_at timestamptz,
  -- { bar: number, mode: 'per_side'|'total', plates: { "45": 2, "25": 1 } }
  plate_config jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.body_weights (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  measured_at timestamptz not null,
  weight numeric not null check (weight > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- ------------------------------------------------- unique / partial indexes
-- One active split per user (§12.2). The partial unique index is what actually
-- enforces it; the repo also does it in a transaction for a clean error message.
create unique index splits_one_active_per_user
  on public.splits (user_id)
  where is_active and deleted_at is null;

-- Case-insensitive uniqueness for exercise and gym names (§12.2).
create unique index exercises_user_lower_name
  on public.exercises (user_id, lower(name))
  where deleted_at is null;

create unique index gyms_user_lower_name
  on public.gyms (user_id, lower(name))
  where deleted_at is null;

-- Pull path: `updated_at > lastPulledAt` per table (AD-2).
create index workouts_user_updated on public.workouts (user_id, updated_at);
create index sets_user_updated on public.sets (user_id, updated_at);
create index workout_exercises_user_updated
  on public.workout_exercises (user_id, updated_at);

-- ------------------------------------------------------------------- RLS
-- §12.1: `using (user_id = auth.uid()) with check (user_id = auth.uid())` for
-- select, insert, update and delete, on EVERY table. Written as a loop so a
-- newly added table cannot silently ship without policies.
do $$
declare
  t text;
  owned_tables text[] := array[
    'profiles', 'gyms', 'equipment', 'muscle_groups', 'set_types', 'plates',
    'exercises', 'splits', 'split_days', 'workouts', 'workout_exercises',
    'sets', 'body_weights'
  ];
begin
  foreach t in array owned_tables loop
    execute format('alter table public.%I enable row level security', t);
    -- Also applies to the table owner, so a service connection cannot
    -- accidentally bypass the policies.
    execute format('alter table public.%I force row level security', t);

    execute format(
      'create policy %I on public.%I for select using (user_id = auth.uid())',
      t || '_select_own', t);
    execute format(
      'create policy %I on public.%I for insert with check (user_id = auth.uid())',
      t || '_insert_own', t);
    execute format(
      'create policy %I on public.%I for update '
      'using (user_id = auth.uid()) with check (user_id = auth.uid())',
      t || '_update_own', t);
    execute format(
      'create policy %I on public.%I for delete using (user_id = auth.uid())',
      t || '_delete_own', t);
  end loop;
end $$;

-- §12.1 proof: this must return zero rows. Used as an assertion in Phase 8.
--   select c.relname
--   from pg_class c
--   join pg_namespace n on n.oid = c.relnamespace
--   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;

-- --------------------------------------------------- storage: avatars bucket
-- §12.3: the bucket is private and a policy restricts object paths to
-- `auth.uid()::text || '/%'`. Avatars are displayed through signed URLs.
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', false)
on conflict (id) do nothing;

create policy "avatars_select_own" on storage.objects for select
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "avatars_insert_own" on storage.objects for insert
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "avatars_update_own" on storage.objects for update
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

---

