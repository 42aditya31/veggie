import { type Kysely, sql } from 'kysely';

/**
 * `finance` schema (14 §4.5): expense categories and budgets, expenses (soft delete), day closes and
 * udhaar receipts, plus the `expense_book` view (14 §5.2, 04 Z-4) and the 14 §2.3 grants. The POS
 * Backend has no access to this schema.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    create table finance.expense_categories (
      id             smallint primary key,
      name           text not null,
      group_name     text not null,
      color          text not null,
      is_payroll     boolean not null,
      is_recoverable boolean not null,
      sort_order     smallint not null,
      created_at     timestamptz not null default now(),
      updated_at     timestamptz not null default now(),
      constraint expense_categories_name_key unique (name)
    );
    create trigger touch_updated_at before update on finance.expense_categories
      for each row execute function platform.touch_updated_at();

    create table finance.expense_budgets (
      category_id          smallint primary key references finance.expense_categories (id),
      monthly_budget_paise bigint not null,
      updated_by_user_id   bigint references platform.admin_users (id),
      created_at           timestamptz not null default now(),
      updated_at           timestamptz not null default now(),
      constraint expense_budgets_amount_nonneg_chk check (monthly_budget_paise >= 0)
    );
    create trigger touch_updated_at before update on finance.expense_budgets
      for each row execute function platform.touch_updated_at();

    create table finance.expenses (
      id                 bigint generated always as identity primary key,
      code               text not null,
      expense_date       date not null,
      category_id        smallint not null references finance.expense_categories (id),
      payee              text not null,
      amount_paise       bigint not null,
      mode               text not null,
      reference          text not null default '',
      note               text not null default '',
      status             text not null,
      due_on             date,
      paid_on            date,
      photo_file_id      uuid references platform.files (id),
      entered_by_user_id bigint not null references platform.admin_users (id),
      deleted_at         timestamptz,
      deleted_by_user_id bigint references platform.admin_users (id),
      created_at         timestamptz not null default now(),
      updated_at         timestamptz not null default now(),
      constraint expenses_code_key unique (code),
      constraint expenses_payee_nonempty_chk check (btrim(payee) <> ''),
      constraint expenses_amount_positive_chk check (amount_paise > 0),
      constraint expenses_mode_chk check (mode in ('cash', 'upi', 'bank', 'card')),
      constraint expenses_status_chk check (status in ('paid', 'unpaid')),
      constraint expenses_due_required_chk check (status <> 'unpaid' or due_on is not null),
      constraint expenses_due_after_date_chk check (due_on >= expense_date)
    );
    create index expenses_expense_date_idx on finance.expenses (expense_date)
      where deleted_at is null;
    create index expenses_paid_on_idx on finance.expenses (paid_on)
      where status = 'paid' and deleted_at is null;
    create index expenses_unpaid_due_idx on finance.expenses (status, due_on)
      where status = 'unpaid' and deleted_at is null;
    create index expenses_duplicate_check_idx
      on finance.expenses (lower(payee), amount_paise, expense_date) where deleted_at is null;
    create trigger touch_updated_at before update on finance.expenses
      for each row execute function platform.touch_updated_at();

    create table finance.day_closes (
      id                  bigint generated always as identity primary key,
      business_date       date not null,
      opening_float_paise bigint not null,
      expected_cash_paise bigint not null,
      counted_cash_paise  bigint not null,
      denominations       jsonb not null,
      difference_paise    bigint not null,
      difference_reason   text,
      upi_total_paise     bigint not null,
      status              text not null,
      approved_by_user_id bigint not null references platform.admin_users (id),
      approved_at         timestamptz not null,
      reopened_by_user_id bigint references platform.admin_users (id),
      reopened_at         timestamptz,
      reopen_reason       text,
      created_at          timestamptz not null default now(),
      updated_at          timestamptz not null default now(),
      constraint day_closes_business_date_key unique (business_date),
      constraint day_closes_status_chk check (status in ('closed', 'reopened')),
      constraint day_closes_reason_chk check (
        difference_reason in ('Wrong change given', 'Petty expense', 'Counting error', 'Other')),
      constraint day_closes_reason_required_chk
        check (difference_paise = 0 or difference_reason is not null),
      constraint day_closes_amounts_nonneg_chk
        check (opening_float_paise >= 0 and counted_cash_paise >= 0)
    );
    create trigger touch_updated_at before update on finance.day_closes
      for each row execute function platform.touch_updated_at();

    create table finance.udhaar_receipts (
      id                  bigint generated always as identity primary key,
      code                text not null,
      customer_id         bigint not null references customers.customers (id),
      amount_paise        bigint not null,
      mode                text not null default 'cash',
      business_date       date not null,
      received_by_user_id bigint not null references platform.admin_users (id),
      ledger_entry_id     bigint not null references customers.udhaar_ledger (id),
      created_at          timestamptz not null default now(),
      updated_at          timestamptz not null default now(),
      constraint udhaar_receipts_code_key unique (code),
      constraint udhaar_receipts_ledger_entry_id_key unique (ledger_entry_id),
      constraint udhaar_receipts_amount_positive_chk check (amount_paise > 0),
      constraint udhaar_receipts_mode_chk check (mode in ('cash'))
    );
    create index udhaar_receipts_business_date_idx on finance.udhaar_receipts (business_date);
    create trigger touch_updated_at before update on finance.udhaar_receipts
      for each row execute function platform.touch_updated_at();

    -- 04 Z-4 / 14 §5.2: manual expenses (not deleted) plus payroll payments of kind salary, bonus
    -- and advance (never recovery). Entry date = paid_on for paid rows, bill date for unpaid ones
    -- (04 §C.12). Payroll rows have no "entered by" (the UI shows "Payroll"); their category is the
    -- payroll category (Staff advances for advances, Salaries & wages otherwise).
    create view finance.expense_book as
    select e.code,
           'manual'::text as source,
           case when e.status = 'paid' then e.paid_on else e.expense_date end as entry_date,
           e.expense_date,
           e.paid_on,
           e.due_on,
           e.category_id,
           e.payee,
           e.amount_paise,
           e.mode,
           e.reference,
           e.note,
           e.status,
           e.entered_by_user_id,
           u.name as entered_by_name,
           e.photo_file_id,
           null::bigint as employee_id,
           null::text as employee_code,
           null::text as staff_payment_kind,
           e.created_at
    from finance.expenses e
    join platform.admin_users u on u.id = e.entered_by_user_id
    where e.deleted_at is null
    union all
    select p.code,
           'payroll'::text,
           p.paid_on,
           p.paid_on,
           p.paid_on,
           null::date,
           (select c.id from finance.expense_categories c
            where c.is_payroll and c.is_recoverable = (p.kind = 'advance')
            order by c.id limit 1),
           emp.name || ' · ' || to_char(p.pay_month, 'Mon YYYY') || ' ' || p.kind,
           p.amount_paise,
           p.mode,
           p.reference,
           p.note,
           'paid'::text,
           null::bigint,
           null::text,
           null::uuid,
           p.employee_id,
           emp.code,
           p.kind,
           p.created_at
    from staff.staff_payments p
    join staff.employees emp on emp.id = p.employee_id
    where p.kind in ('salary', 'bonus', 'advance');
  `.execute(db);

  await sql`
    grant select, insert, update on finance.expense_categories, finance.expense_budgets,
      finance.expenses, finance.day_closes, finance.udhaar_receipts to vp_admin_app;
    grant select on finance.expense_book to vp_admin_app;

    grant select on finance.expense_categories, finance.expense_budgets, finance.expenses,
      finance.day_closes, finance.udhaar_receipts, finance.expense_book to vp_readonly;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    drop view finance.expense_book;
    drop table finance.udhaar_receipts, finance.day_closes, finance.expenses,
      finance.expense_budgets, finance.expense_categories;
  `.execute(db);
}
