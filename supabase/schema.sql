-- Player profiles for Imposter Yield. Cosmetic only (name + character).
-- Append-only: each row carries an EIP-191 signature from the wallet; the app verifies
-- every row on read and ignores rows whose signature does not match the address.
create table if not exists public.profiles (
  id bigint generated always as identity primary key,
  address text not null check (address ~ '^0x[0-9a-f]{40}$'),
  name text not null check (char_length(name) between 2 and 16),
  kind text not null check (kind in ('detective','hacker','scientist','doctor','ninja','robot','pirate','alien')),
  ts bigint not null,
  sig text not null check (sig ~ '^0x[0-9a-fA-F]{130}$'),
  created_at timestamptz not null default now()
);
create index if not exists profiles_address_ts on public.profiles (address, ts desc);

alter table public.profiles enable row level security;
create policy "anyone can read profiles" on public.profiles for select using (true);
create policy "anyone can append a signed profile" on public.profiles for insert with check (true);
-- No update or delete policies: rows cannot be changed or removed with the anon key.
