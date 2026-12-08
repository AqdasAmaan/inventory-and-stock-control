create schema if not exists stock;
set search_path to stock,pg_catalog;
create table if not exists accounts (
 id integer generated always as identity primary key, email text unique not null,
 role text not null check(role in ('manager','staff')), provider_id uuid unique, password_hash text
);
create table if not exists sessions (
 token_hash text primary key, account_id integer not null references accounts, expires_at timestamptz not null
);
create table if not exists categories (id integer generated always as identity primary key, name text not null unique check(trim(name)<>''));
create table if not exists locations (id integer generated always as identity primary key, name text not null unique check(trim(name)<>''));
create table if not exists assignments (
 account_id integer references accounts, location_id integer references locations, primary key(account_id,location_id)
);
create table if not exists items (
 id integer generated always as identity primary key, sku text unique not null, name text not null, description text not null,
 unit text not null, reorder_level numeric(14,3) not null check(reorder_level>=0), category_id integer not null references categories,
 archived boolean not null default false
);
create table if not exists movements (
 id integer generated always as identity primary key, item_id integer not null references items,
 kind text not null check(kind in ('receipt','issue','transfer','adjustment')),
 quantity numeric(14,3) not null check(quantity<>0 and (kind='adjustment' or quantity>0)),
 location_id integer not null references locations, destination_id integer references locations,
 actor_id integer not null references accounts, reason text not null default '', at timestamptz not null default clock_timestamp(),
 check((kind='transfer')=(destination_id is not null)), check(location_id<>destination_id),
 check(kind<>'adjustment' or trim(reason)<>'')
);
create index if not exists movement_item_time on movements(item_id,at,id);
create index if not exists movement_time on movements(at);
create table if not exists events (
 id integer generated always as identity primary key, item_id integer not null references items,
 actor_id integer not null references accounts, at timestamptz not null default clock_timestamp(),
 kind text not null check(kind in ('created','changed','note')), field text, old_value text, new_value text
);
create index if not exists event_item_time on events(item_id,at,id);
create table if not exists dismissals (
 item_id integer primary key references items, actor_id integer not null references accounts, at timestamptz not null default now()
);
create or replace view legs as
 select item_id,location_id,case when kind in ('issue','transfer') then -quantity else quantity end as delta from movements
 union all select item_id,destination_id,quantity from movements where kind='transfer';
create or replace view balances as select item_id,location_id,sum(delta) as qty from legs group by item_id,location_id;
create or replace view catalog as
 select i.*,c.name as category,coalesce(b.qty,0) as total from items i join categories c on c.id=i.category_id
 left join (select item_id,sum(qty) qty from balances group by item_id) b on b.item_id=i.id;
create or replace function immutable_history() returns trigger language plpgsql as $$
begin raise exception 'History is append-only'; end $$;
create or replace trigger preserve_movements before update or delete or truncate on movements for each statement execute function immutable_history();
create or replace trigger preserve_events before update or delete or truncate on events for each statement execute function immutable_history();
