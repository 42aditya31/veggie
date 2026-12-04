import { type Kysely, sql } from 'kysely';

/**
 * `inventory` schema (14 §4.3): stock levels, the append-only movement ledger, wastage and counts.
 * Also `catalog.create_stock_level()` (14 §5.1), which gives every new product its stock row. It is
 * created here because it writes `inventory.stock_levels`. RLS on `stock_movements` limits the POS
 * to `sale` / `bill_edit` rows (14 §5.3). Shared-write schema: POS Backend reviews (08 §2.1).
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    create table inventory.stock_levels (
      product_id     integer primary key references catalog.products (id),
      on_hand_milli  bigint not null default 0,
      mismatch       boolean not null default false,
      mismatch_since timestamptz,
      created_at     timestamptz not null default now(),
      updated_at     timestamptz not null default now()
    );
    create trigger touch_updated_at before update on inventory.stock_levels
      for each row execute function platform.touch_updated_at();

    create table inventory.stock_movements (
      id          bigint generated always as identity primary key,
      product_id  integer not null references catalog.products (id),
      type        text not null,
      delta_milli bigint not null,
      ref_type    text,
      ref_id      text,
      actor_type  text not null,
      actor_id    bigint not null,
      note        text,
      created_at  timestamptz not null default now(),
      constraint stock_movements_type_chk
        check (type in ('receive', 'wastage', 'count_correction', 'sale', 'bill_edit')),
      constraint stock_movements_delta_sign_chk check (
        delta_milli <> 0
        and (type <> 'sale' or delta_milli < 0)
        and (type <> 'receive' or delta_milli > 0)
        and (type <> 'wastage' or delta_milli < 0)),
      constraint stock_movements_actor_type_chk check (actor_type in ('admin_user', 'cashier'))
    );
    create index stock_movements_product_created_idx
      on inventory.stock_movements (product_id, created_at desc);
    create index stock_movements_ref_idx on inventory.stock_movements (ref_type, ref_id);
    alter table inventory.stock_movements enable row level security;
    create policy pos_insert_sale_types on inventory.stock_movements for insert to vp_pos_app
      with check (type in ('sale', 'bill_edit'));
    create policy pos_select on inventory.stock_movements for select to vp_pos_app using (true);
    create policy admin_all on inventory.stock_movements to vp_admin_app
      using (true) with check (true);
    create policy readonly_select on inventory.stock_movements for select to vp_readonly
      using (true);

    create table inventory.wastage_entries (
      id                 bigint generated always as identity primary key,
      product_id         integer not null references catalog.products (id),
      qty_milli          bigint not null,
      reason             text not null,
      cost_paise         bigint not null,
      movement_id        bigint references inventory.stock_movements (id),
      business_date      date not null,
      created_by_user_id bigint not null references platform.admin_users (id),
      created_at         timestamptz not null default now(),
      updated_at         timestamptz not null default now(),
      constraint wastage_entries_movement_id_key unique (movement_id),
      constraint wastage_entries_qty_positive_chk check (qty_milli > 0),
      constraint wastage_entries_reason_chk
        check (reason in ('Spoiled', 'Damaged', 'Free sample', 'Count correction', 'Self use')),
      constraint wastage_entries_cost_nonneg_chk check (cost_paise >= 0)
    );
    create index wastage_entries_business_date_idx on inventory.wastage_entries (business_date);
    create trigger touch_updated_at before update on inventory.wastage_entries
      for each row execute function platform.touch_updated_at();

    create table inventory.stock_counts (
      id                 bigint generated always as identity primary key,
      product_id         integer not null references catalog.products (id),
      counted_milli      bigint not null,
      previous_milli     bigint not null,
      movement_id        bigint references inventory.stock_movements (id),
      cleared_mismatch   boolean not null,
      created_by_user_id bigint not null references platform.admin_users (id),
      created_at         timestamptz not null default now(),
      updated_at         timestamptz not null default now(),
      constraint stock_counts_counted_nonneg_chk check (counted_milli >= 0)
    );
    create trigger touch_updated_at before update on inventory.stock_counts
      for each row execute function platform.touch_updated_at();

    create function catalog.create_stock_level() returns trigger language plpgsql as $$
    begin
      insert into inventory.stock_levels (product_id) values (new.id);
      return null;
    end
    $$;
    create trigger create_stock_level after insert on catalog.products
      for each row execute function catalog.create_stock_level();
  `.execute(db);

  await sql`
    grant select, insert, update on inventory.stock_levels to vp_admin_app;
    grant select, insert on inventory.stock_movements, inventory.wastage_entries,
      inventory.stock_counts to vp_admin_app;

    grant select on inventory.stock_levels to vp_pos_app;
    grant update (on_hand_milli, mismatch, mismatch_since, updated_at) on inventory.stock_levels
      to vp_pos_app;
    grant select, insert on inventory.stock_movements to vp_pos_app;

    grant select on inventory.stock_levels, inventory.stock_movements, inventory.wastage_entries,
      inventory.stock_counts to vp_readonly;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    drop trigger create_stock_level on catalog.products;
    drop function catalog.create_stock_level();
    drop table inventory.stock_counts, inventory.wastage_entries, inventory.stock_movements,
      inventory.stock_levels;
  `.execute(db);
}
