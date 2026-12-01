import { type Kysely, sql } from 'kysely';

/**
 * `catalog` schema (14 §4.2): categories, products and append-only price history, with the 14 §2.3
 * grants. `pg_trgm` backs the product search index; it is installed in `public` (outside the
 * generated types, unreachable for the app roles), and the index uses it by OID.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    create extension if not exists pg_trgm with schema public;

    create table catalog.categories (
      id         smallint primary key,
      name       text not null,
      icon       text not null,
      sort_order smallint not null,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      constraint categories_name_key unique (name)
    );
    create trigger touch_updated_at before update on catalog.categories
      for each row execute function platform.touch_updated_at();

    create table catalog.products (
      id                 integer generated always as identity primary key,
      name               text not null,
      name_hi            text not null default '',
      name_dev           text not null default '',
      category_id        smallint not null references catalog.categories (id),
      unit               text not null,
      price_paise        bigint not null,
      cost_paise         bigint not null,
      margin_pct         integer not null,
      mrp_paise          bigint,
      track_stock        boolean not null default true,
      available          boolean not null default true,
      favourite          boolean not null default false,
      icon               text,
      price_changed_at   timestamptz,
      archived_at        timestamptz,
      created_by_user_id bigint references platform.admin_users (id),
      updated_by_user_id bigint references platform.admin_users (id),
      created_at         timestamptz not null default now(),
      updated_at         timestamptz not null default now(),
      constraint products_unit_chk check (unit in ('kg', 'g', 'piece', 'bunch', 'dozen', 'packet')),
      constraint products_price_min_chk check (price_paise >= 100),
      constraint products_cost_positive_chk check (cost_paise > 0),
      constraint products_margin_nonneg_chk check (margin_pct >= 0),
      constraint products_price_lte_mrp_chk check (mrp_paise is null or price_paise <= mrp_paise)
    );
    create index products_category_idx on catalog.products (category_id) where archived_at is null;
    create index products_search_trgm_idx on catalog.products
      using gin (lower(name || ' ' || name_hi) public.gin_trgm_ops);
    create trigger touch_updated_at before update on catalog.products
      for each row execute function platform.touch_updated_at();

    create table catalog.price_history (
      id                 bigint generated always as identity primary key,
      product_id         integer not null references catalog.products (id),
      business_date      date not null,
      cost_paise         bigint not null,
      price_paise        bigint not null,
      margin_pct         integer not null,
      source             text not null,
      changed_by_user_id bigint references platform.admin_users (id),
      created_at         timestamptz not null default now(),
      constraint price_history_source_chk
        check (source in ('daily_cost', 'margin_update', 'product_edit', 'seed')),
      constraint price_history_amounts_chk
        check (cost_paise > 0 and price_paise > 0 and margin_pct >= 0)
    );
    create index price_history_product_created_idx on catalog.price_history (product_id, created_at desc);
    create index price_history_date_source_idx on catalog.price_history (business_date, source);
  `.execute(db);

  await sql`
    grant select, insert, update on catalog.categories, catalog.products, catalog.price_history
      to vp_admin_app;
    grant select on catalog.categories, catalog.products, catalog.price_history
      to vp_pos_app, vp_readonly;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    drop table catalog.price_history, catalog.products, catalog.categories;
    drop extension if exists pg_trgm;
  `.execute(db);
}
