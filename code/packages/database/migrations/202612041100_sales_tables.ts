import { type Kysely, sql } from 'kysely';

/**
 * `sales` schema tables (14 §4.7, 06 §E.1): counter devices and cashier sessions, PIN failures,
 * bills with versioned lines, payments, edits, credit notes and the POS idempotency keys, with the
 * 14 §2.3 grants. Constraint names the POS Backend maps errors on are fixed (06 §E.5). Also adds
 * the two foreign keys the Admin migrations left for this one: pairing code → device and udhaar
 * ledger row → bill.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    create table sales.terminal_devices (
      id                      bigint generated always as identity primary key,
      terminal_id             bigint not null references staff.terminals (id),
      token_hash              bytea not null,
      device_epoch_at_pairing integer not null,
      user_agent              text not null,
      paired_at               timestamptz not null,
      last_seen_at            timestamptz not null,
      offline_since           timestamptz,
      app_version             text,
      revoked_at              timestamptz,
      constraint terminal_devices_token_hash_key unique (token_hash)
    );
    create index terminal_devices_terminal_idx on sales.terminal_devices (terminal_id)
      where revoked_at is null;

    alter table staff.terminal_pairing_codes add constraint terminal_pairing_codes_consumed_by_device_id_fkey
      foreign key (consumed_by_device_id) references sales.terminal_devices (id);

    create table sales.pin_failures (
      id          bigint generated always as identity primary key,
      kind        text not null,
      terminal_id bigint not null references staff.terminals (id),
      cashier_id  bigint references staff.cashiers (id),
      device_id   bigint not null references sales.terminal_devices (id),
      created_at  timestamptz not null,
      constraint pin_failures_kind_chk check (kind in ('sign_in', 'approval'))
    );
    create index pin_failures_lookup_idx
      on sales.pin_failures (kind, terminal_id, cashier_id, created_at desc);

    create table sales.terminal_sessions (
      id                          bigint generated always as identity primary key,
      terminal_id                 bigint not null references staff.terminals (id),
      cashier_id                  bigint not null references staff.cashiers (id),
      device_id                   bigint not null references sales.terminal_devices (id),
      token_hash                  bytea not null,
      session_epoch_at_start      integer not null,
      credential_version_at_start integer not null,
      started_at                  timestamptz not null,
      last_seen_at                timestamptz not null,
      ended_at                    timestamptz,
      ended_reason                text,
      constraint terminal_sessions_token_hash_key unique (token_hash),
      constraint terminal_sessions_ended_reason_chk check (ended_reason in (
        'signed_out', 'taken_over', 'signed_in_elsewhere', 'terminal_locked', 'admin_signed_out',
        'cashier_disabled', 'reassigned', 'device_revoked', 'pin_reset')),
      constraint terminal_sessions_ended_pair_chk check ((ended_at is null) = (ended_reason is null))
    );
    create unique index terminal_sessions_one_open_per_terminal on sales.terminal_sessions (terminal_id)
      where ended_at is null;
    create unique index terminal_sessions_one_open_per_cashier on sales.terminal_sessions (cashier_id)
      where ended_at is null;
    create index terminal_sessions_device_idx on sales.terminal_sessions (device_id);

    create table sales.bills (
      id                     bigint generated always as identity primary key,
      bill_no                text not null,
      txn                    text not null,
      terminal_id            bigint not null references staff.terminals (id),
      cashier_id             bigint not null references staff.cashiers (id),
      session_id             bigint not null references sales.terminal_sessions (id),
      customer_id            bigint references customers.customers (id),
      customer_name_snapshot text not null default 'Walk-in',
      customer_mobile        text,
      rev                    integer not null default 1,
      status                 text not null default 'completed',
      subtotal_paise         bigint not null,
      round_off_paise        bigint not null,
      total_paise            bigint not null,
      business_date          date not null,
      delivery               text not null default 'print',
      edited_at              timestamptz,
      created_at             timestamptz not null,
      updated_at             timestamptz not null default now(),
      constraint bills_bill_no_key unique (bill_no),
      constraint bills_txn_key unique (txn),
      constraint bills_bill_no_chk check (bill_no ~ '^VP-C-[0-9]{4}-[0-9]{6}$'),
      constraint bills_customer_mobile_chk check (customer_mobile ~ '^[6-9][0-9]{9}$'),
      constraint bills_rev_chk check (rev >= 1),
      constraint bills_status_chk check (status in ('completed', 'edited', 'voided')),
      constraint bills_subtotal_nonneg_chk check (subtotal_paise >= 0),
      constraint bills_total_nonneg_chk check (total_paise >= 0),
      constraint bills_delivery_chk check (delivery in ('print', 'print_whatsapp', 'whatsapp'))
    );
    create index bills_business_date_terminal_idx on sales.bills (business_date, terminal_id);
    create index bills_business_date_cashier_idx on sales.bills (business_date, cashier_id);
    create index bills_customer_mobile_idx on sales.bills (customer_mobile);
    create index bills_created_at_idx on sales.bills (created_at desc, id desc);
    create index bills_cashier_created_idx on sales.bills (cashier_id, created_at desc, id desc);
    create index bills_terminal_created_idx on sales.bills (terminal_id, created_at desc, id desc);
    create index bills_customer_id_idx on sales.bills (customer_id);
    create index bills_session_idx on sales.bills (session_id);
    create trigger touch_updated_at before update on sales.bills
      for each row execute function platform.touch_updated_at();

    alter table customers.udhaar_ledger add constraint udhaar_ledger_bill_id_fkey
      foreign key (bill_id) references sales.bills (id);

    create table sales.bill_lines (
      id                       bigint generated always as identity primary key,
      bill_id                  bigint not null references sales.bills (id),
      line_no                  smallint not null,
      product_id               integer not null references catalog.products (id),
      product_name_snapshot    text not null,
      product_name_hi_snapshot text,
      unit_snapshot            text not null,
      unit_price_paise         bigint not null,
      qty_milli                bigint not null,
      amount_paise             bigint not null,
      entry_mode               text not null,
      valid_from_rev           integer not null,
      valid_to_rev             integer,
      constraint bill_lines_line_no_chk check (line_no >= 1),
      constraint bill_lines_unit_chk
        check (unit_snapshot in ('kg', 'g', 'piece', 'bunch', 'dozen', 'packet')),
      constraint bill_lines_unit_price_positive_chk check (unit_price_paise > 0),
      constraint bill_lines_qty_positive_chk check (qty_milli > 0),
      constraint bill_lines_amount_nonneg_chk check (amount_paise >= 0),
      constraint bill_lines_entry_mode_chk
        check (entry_mode in ('scale', 'typed_weight', 'typed_amount', 'count')),
      constraint bill_lines_rev_range_chk check (valid_to_rev is null or valid_to_rev > valid_from_rev)
    );
    create index bill_lines_current_idx on sales.bill_lines (bill_id) where valid_to_rev is null;
    create unique index bill_lines_current_line_uidx on sales.bill_lines (bill_id, line_no)
      where valid_to_rev is null;
    create index bill_lines_product_idx on sales.bill_lines (product_id);

    create table sales.bill_edits (
      id                     bigint generated always as identity primary key,
      bill_id                bigint not null references sales.bills (id),
      from_rev               integer not null,
      to_rev                 integer not null,
      edited_by_cashier_id   bigint not null references staff.cashiers (id),
      terminal_id            bigint not null references staff.terminals (id),
      approval_reason        text,
      approved_by_cashier_id bigint references staff.cashiers (id),
      approved_by_owner      boolean not null default false,
      approver_name_snapshot text,
      reason                 text not null,
      from_total_paise       bigint not null,
      to_total_paise         bigint not null,
      delta_paise            bigint not null,
      settlement_mode        text,
      idempotency_key        text not null,
      created_at             timestamptz not null,
      constraint bill_edits_bill_idempotency_key unique (bill_id, idempotency_key),
      constraint bill_edits_bill_to_rev_key unique (bill_id, to_rev),
      constraint bill_edits_rev_step_chk check (to_rev = from_rev + 1),
      constraint bill_edits_approval_reason_chk
        check (approval_reason in ('billed_by_other', 'void', 'refund_above_limit')),
      constraint bill_edits_approval_iff_chk check (
        (approval_reason is not null)
          = (approved_by_cashier_id is not null or approved_by_owner)),
      constraint bill_edits_one_approver_chk
        check (not (approved_by_cashier_id is not null and approved_by_owner)),
      constraint bill_edits_approver_name_chk
        check ((approval_reason is null) = (approver_name_snapshot is null)),
      constraint bill_edits_reason_chk check (reason in (
        'Customer changed mind', 'Wrong quantity', 'Wrong item billed', 'Damaged / not fresh')),
      constraint bill_edits_totals_chk check (
        from_total_paise >= 0 and to_total_paise >= 0
          and delta_paise = to_total_paise - from_total_paise),
      constraint bill_edits_settlement_mode_chk check (
        settlement_mode in ('cash', 'upi', 'credit')
          and delta_paise <> 0 or settlement_mode is null and delta_paise = 0)
    );
    create index bill_edits_created_at_idx on sales.bill_edits (created_at);
    create index bill_edits_terminal_idx on sales.bill_edits (terminal_id);

    create table sales.bill_edit_lines (
      edit_id      bigint not null references sales.bill_edits (id),
      product_id   integer not null references catalog.products (id),
      change_milli bigint not null,
      constraint bill_edit_lines_pkey primary key (edit_id, product_id),
      constraint bill_edit_lines_change_nonzero_chk check (change_milli <> 0)
    );
    create index bill_edit_lines_product_idx on sales.bill_edit_lines (product_id);

    create table sales.bill_payments (
      id             bigint generated always as identity primary key,
      bill_id        bigint not null references sales.bills (id),
      rev            integer not null,
      direction      text not null,
      mode           text not null,
      amount_paise   bigint not null,
      tendered_paise bigint,
      change_paise   bigint,
      business_date  date not null,
      created_at     timestamptz not null,
      constraint bill_payments_direction_chk check (direction in ('sale', 'refund', 'collect')),
      constraint bill_payments_mode_chk check (mode in ('cash', 'upi', 'credit')),
      constraint bill_payments_amount_positive_chk check (amount_paise > 0),
      constraint bill_payments_cash_tender_chk check (
        (tendered_paise is null and change_paise is null)
          or (direction = 'sale' and mode = 'cash' and change_paise >= 0
              and tendered_paise = amount_paise + change_paise))
    );
    create index bill_payments_business_date_mode_idx on sales.bill_payments (business_date, mode);
    create index bill_payments_bill_idx on sales.bill_payments (bill_id);

    create table sales.credit_notes (
      id           bigint generated always as identity primary key,
      cn_no        text not null,
      bill_id      bigint not null references sales.bills (id),
      edit_id      bigint not null references sales.bill_edits (id),
      amount_paise bigint not null,
      mode         text not null,
      created_at   timestamptz not null,
      constraint credit_notes_cn_no_key unique (cn_no),
      constraint credit_notes_edit_id_key unique (edit_id),
      constraint credit_notes_cn_no_chk check (cn_no ~ '^VP-R-[0-9]{4}-[0-9]{6}$'),
      constraint credit_notes_amount_positive_chk check (amount_paise > 0),
      constraint credit_notes_mode_chk check (mode in ('cash', 'upi', 'credit'))
    );
    create index credit_notes_bill_idx on sales.credit_notes (bill_id);

    create table sales.idempotency_keys (
      key           text not null,
      scope         text not null,
      actor_id      bigint not null,
      request_hash  bytea not null,
      status_code   smallint,
      response_body jsonb,
      created_at    timestamptz not null default now(),
      updated_at    timestamptz not null default now(),
      constraint sales_idempotency_keys_pkey primary key (scope, actor_id, key)
    );
    create index sales_idempotency_keys_created_at_idx on sales.idempotency_keys (created_at);
    create trigger touch_updated_at before update on sales.idempotency_keys
      for each row execute function platform.touch_updated_at();
  `.execute(db);

  // 14 §2.3: the POS owns sales.*, deleting only its idempotency keys (48 h) and PIN failures
  // (24 h, 14 §4.7 / 06 §B.12); the Admin reads all of it except the PIN failures; vp_readonly
  // reads all but the device, session and PIN tables (14 §2.2).
  await sql`
    grant select, insert, update on sales.terminal_devices, sales.terminal_sessions, sales.bills,
      sales.bill_lines, sales.bill_payments, sales.bill_edits, sales.bill_edit_lines,
      sales.credit_notes to vp_pos_app;
    grant select, insert, delete on sales.pin_failures to vp_pos_app;
    grant select, insert, update, delete on sales.idempotency_keys to vp_pos_app;

    grant select on sales.terminal_devices, sales.terminal_sessions, sales.bills, sales.bill_lines,
      sales.bill_payments, sales.bill_edits, sales.bill_edit_lines, sales.credit_notes,
      sales.idempotency_keys to vp_admin_app;

    grant select on sales.bills, sales.bill_lines, sales.bill_payments, sales.bill_edits,
      sales.bill_edit_lines, sales.credit_notes, sales.idempotency_keys to vp_readonly;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    alter table customers.udhaar_ledger drop constraint udhaar_ledger_bill_id_fkey;
    alter table staff.terminal_pairing_codes
      drop constraint terminal_pairing_codes_consumed_by_device_id_fkey;
    drop table sales.idempotency_keys, sales.credit_notes, sales.bill_payments,
      sales.bill_edit_lines, sales.bill_edits, sales.bill_lines, sales.bills,
      sales.terminal_sessions, sales.pin_failures, sales.terminal_devices;
  `.execute(db);
}
