-- Smart Electric IoT Builder — PostgreSQL / Supabase Migration
-- Covers all relational entities, ownership, RBAC, anti-replay commands, and Row Level Security.

create extension if not exists "pgcrypto";

create type user_role as enum ('user', 'technician', 'moderator', 'admin');
create type device_status as enum ('online', 'offline', 'provisioning', 'revoked');
create type build_status as enum ('queued_external_worker', 'validating', 'compiling', 'succeeded', 'failed', 'cancelled');
create type signature_status as enum ('verified', 'unsigned', 'revoked', 'pending_worker');

create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  display_name text not null,
  role user_role not null default 'user',
  company text,
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.homes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  location text,
  timezone text not null default 'Asia/Dhaka',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  home_id uuid not null references public.homes(id) on delete cascade,
  owner_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  floor text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.hardware_profiles (
  id text primary key,
  board_name text not null,
  mcu_family text not null,
  flash_mb integer not null,
  psram_mb integer not null default 0,
  supports_mcp23017 boolean not null default true,
  safe_gpio_registry jsonb not null,
  reserved_pins jsonb not null,
  hardware_revision text not null,
  created_at timestamptz not null default now()
);

create table public.device_models (
  model_code text primary key,
  name text not null,
  product_type text not null,
  board_family text not null,
  channel_count integer not null check (channel_count between 1 and 16),
  hardware_revision text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.devices (
  id uuid primary key default gen_random_uuid(),
  device_id text not null unique,
  owner_id uuid not null references public.users(id) on delete cascade,
  home_id uuid references public.homes(id) on delete set null,
  room_id uuid references public.rooms(id) on delete set null,
  model_code text references public.device_models(model_code),
  brand text not null default 'Smart Electric Home',
  name text not null,
  device_type text not null,
  board_type text not null,
  hardware_version text not null,
  firmware_version text not null,
  protocol_version text not null default '1.0',
  channel_count integer not null check (channel_count between 0 and 16),
  connection_mode text not null default 'local',
  status device_status not null default 'offline',
  rssi integer,
  local_ip inet,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.device_channels (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.devices(id) on delete cascade,
  channel_index integer not null check (channel_index between 0 and 15),
  name text not null,
  control_type text not null default 'relay',
  state boolean not null default false,
  level integer check (level between 0 and 100),
  gpio_or_expander text not null,
  unique (device_id, channel_index)
);

create table public.device_capabilities (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.devices(id) on delete cascade,
  capability text not null,
  unique (device_id, capability)
);

create table public.device_ownership (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.devices(id) on delete cascade,
  owner_id uuid not null references public.users(id) on delete cascade,
  paired_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (device_id, owner_id)
);

create table public.device_members (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.devices(id) on delete cascade,
  member_id uuid not null references public.users(id) on delete cascade,
  permission text not null check (permission in ('control', 'view', 'admin')),
  created_at timestamptz not null default now(),
  unique (device_id, member_id)
);

create table public.firmware_versions (
  id uuid primary key default gen_random_uuid(),
  board_family text not null,
  device_type text not null,
  model_code text not null,
  firmware_version text not null,
  protocol_version text not null default '1.0',
  supported_channels integer[] not null,
  signature_status signature_status not null default 'pending_worker',
  release_notes text,
  published_by uuid references public.users(id),
  created_at timestamptz not null default now()
);

create table public.firmware_builds (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users(id) on delete cascade,
  board_id text not null,
  model_code text not null,
  product_type text not null,
  channel_count integer not null,
  firmware_version text not null,
  status build_status not null default 'queued_external_worker',
  config_sha256 text not null,
  pin_map jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.firmware_artifacts (
  id uuid primary key default gen_random_uuid(),
  build_id uuid not null references public.firmware_builds(id) on delete cascade,
  storage_path text not null,
  sha256 text not null,
  size_bytes bigint not null,
  signature text,
  signature_status signature_status not null default 'unsigned',
  created_at timestamptz not null default now()
);

create table public.device_commands (
  id uuid primary key default gen_random_uuid(),
  command_id text not null unique,
  nonce text not null unique,
  device_id uuid not null references public.devices(id) on delete cascade,
  owner_id uuid not null references public.users(id) on delete cascade,
  channel_index integer,
  action text not null,
  value text,
  source text not null default 'manual',
  status text not null default 'pending_broker',
  created_at timestamptz not null default now()
);

create table public.device_events (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.devices(id) on delete cascade,
  event_type text not null,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

create table public.schedules (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users(id) on delete cascade,
  device_id uuid not null references public.devices(id) on delete cascade,
  name text not null,
  channel_index integer not null,
  action text not null,
  run_time text not null,
  days integer[] not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.automation_scenes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  description text,
  actions jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.voice_preferences (
  user_id uuid primary key references public.users(id) on delete cascade,
  primary_language text not null default 'bn-BD',
  secondary_language text not null default 'en-US',
  wake_word text not null default 'Ex Dimooo',
  tts_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.warranties (
  id uuid primary key default gen_random_uuid(),
  device_serial text not null unique,
  owner_id uuid references public.users(id) on delete set null,
  model_code text not null references public.device_models(model_code),
  purchased_at date not null,
  expires_at date not null,
  status text not null default 'active',
  created_at timestamptz not null default now()
);

-- Enable Row Level Security
alter table public.users enable row level security;
alter table public.homes enable row level security;
alter table public.rooms enable row level security;
alter table public.devices enable row level security;
alter table public.device_commands enable row level security;
alter table public.firmware_builds enable row level security;
alter table public.schedules enable row level security;
alter table public.automation_scenes enable row level security;

create policy "users_select_own" on public.users for select using (auth.uid() = id);
create policy "homes_owner_all" on public.homes for all using (auth.uid() = owner_id);
create policy "rooms_owner_all" on public.rooms for all using (auth.uid() = owner_id);
create policy "devices_owner_all" on public.devices for all using (auth.uid() = owner_id);
create policy "commands_owner_all" on public.device_commands for all using (auth.uid() = owner_id);
create policy "builds_owner_all" on public.firmware_builds for all using (auth.uid() = owner_id);
create policy "schedules_owner_all" on public.schedules for all using (auth.uid() = owner_id);
create policy "scenes_owner_all" on public.automation_scenes for all using (auth.uid() = owner_id);
