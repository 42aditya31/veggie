import { type Kysely, sql } from 'kysely';

/**
 * `customers` schema (14 §4.6): the customer directory and the append-only udhaar ledger, with the
 * 14 §2.3 grants. Shared-write schema: POS Backend reviews (08 §2.1). Not created here:
 * `udhaar_ledger.bill_id` → `sales.bills`, which the POS Backend adds in the migration that creates
 * that table.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    create table customers.customers (
      id                  bigint generated always as identity primary key,
      mobile              text not null,
      name                text not null default 'Customer',
      name_is_placeholder boolean not null default true,
      pincode             text not null default '',
      tags                text[] not null default '{Counter}',
      visits              integer not null default 1,
      last_seen_at        timestamptz not null,
      udhaar_due_paise    bigint not null default 0,
      udhaar_limit_paise  bigint,
      created_at          timestamptz not null default now(),
      updated_at          timestamptz not null default now(),
      constraint customers_mobile_key unique (mobile),
      constraint customers_mobile_chk check (mobile ~ '^[6-9][0-9]{9}$'),
      constraint customers_tags_chk check (tags <@ array['Counter', 'Udhaar', 'Weekly', 'Online']),
      constraint customers_udhaar_due_nonneg_chk check (udhaar_due_paise >= 0),
      constraint customers_udhaar_limit_nonneg_chk check (udhaar_limit_paise >= 0)
    );
    create trigger touch_updated_at before update on customers.customers
      for each row execute function platform.touch_updated_at();

    create table customers.udhaar_ledger (
      id            bigint generated always as identity primary key,
      customer_id   bigint not null references customers.customers (id),
      entry_type    text not null,
      amount_paise  bigint not null,
      bill_id       bigint,
      receipt_id    bigint,
      description   text not null,
      business_date date not null,
      actor_type    text,
      actor_id      bigint,
      created_at    timestamptz not null default now(),
      constraint udhaar_ledger_entry_type_chk
        check (entry_type in ('opening_balance', 'credit_bill', 'bill_edit', 'payment')),
      constraint udhaar_ledger_amount_nonzero_chk check (amount_paise <> 0)
    );
    create index udhaar_ledger_customer_created_idx
      on customers.udhaar_ledger (customer_id, created_at);
  `.execute(db);

  await sql`
    grant select, insert, update on customers.customers to vp_admin_app;
    grant select, insert on customers.udhaar_ledger to vp_admin_app;

    grant select, insert on customers.customers to vp_pos_app;
    grant update (name, name_is_placeholder, visits, last_seen_at, updated_at)
      on customers.customers to vp_pos_app;
    grant select on customers.udhaar_ledger to vp_pos_app;

    grant select on customers.customers, customers.udhaar_ledger to vp_readonly;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`drop table customers.udhaar_ledger, customers.customers;`.execute(db);
}
