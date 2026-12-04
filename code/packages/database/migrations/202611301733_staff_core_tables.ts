import { type Kysely, sql } from 'kysely';

/**
 * `staff` schema (14 §4.4): employees, pay periods, payroll payments, advances, cashiers, terminals
 * and pairing codes, plus the `employee_balances` view (14 §5.2) and the 14 §2.3 grants.
 * Also adds the `platform.admin_users.employee_id` foreign key (the two tables reference each
 * other). Not created here: `terminal_pairing_codes.consumed_by_device_id` → `sales.terminal_devices`,
 * which the POS Backend adds in the migration that creates that table.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    create table staff.employees (
      id                    bigint generated always as identity primary key,
      code                  text not null,
      name                  text not null,
      designation           text not null,
      joined_on             date not null,
      monthly_salary_paise  bigint not null,
      mobile                text not null,
      email                 text not null default '',
      address               text not null default '',
      emergency_contact     text not null default '',
      shift_text            text not null default '9 AM – 6 PM',
      weekly_off            text not null default 'Sunday',
      id_proof_masked       text not null default 'Not added',
      salary_account_masked text not null default 'Not added',
      pays_cash_only        boolean not null default false,
      status                text not null default 'active',
      advance_emi_paise     bigint not null default 0,
      leaves_this_month     smallint not null default 0,
      created_at            timestamptz not null default now(),
      updated_at            timestamptz not null default now(),
      constraint employees_code_key unique (code),
      constraint employees_mobile_key unique (mobile),
      constraint employees_mobile_chk check (mobile ~ '^[6-9][0-9]{9}$'),
      constraint employees_salary_positive_chk check (monthly_salary_paise > 0),
      constraint employees_status_chk check (status in ('active', 'inactive')),
      constraint employees_advance_emi_nonneg_chk check (advance_emi_paise >= 0)
    );
    create trigger touch_updated_at before update on staff.employees
      for each row execute function platform.touch_updated_at();

    alter table platform.admin_users add constraint admin_users_employee_id_fkey
      foreign key (employee_id) references staff.employees (id);

    create table staff.pay_periods (
      month      date not null,
      due_on     date not null,
      closed_at  timestamptz,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      constraint pay_periods_pkey primary key (month),
      constraint pay_periods_month_first_day_chk check (extract(day from month) = 1)
    );
    create trigger touch_updated_at before update on staff.pay_periods
      for each row execute function platform.touch_updated_at();

    create table staff.advances (
      id                 bigint generated always as identity primary key,
      code               text not null,
      employee_id        bigint not null references staff.employees (id),
      amount_paise       bigint not null,
      reason             text not null,
      recovery_months    smallint not null,
      status             text not null,
      requested_on       date not null,
      decided_on         date,
      decided_by_user_id bigint references platform.admin_users (id),
      staff_payment_id   bigint,
      created_at         timestamptz not null default now(),
      updated_at         timestamptz not null default now(),
      constraint advances_code_key unique (code),
      constraint advances_staff_payment_id_key unique (staff_payment_id),
      constraint advances_amount_positive_chk check (amount_paise > 0),
      constraint advances_recovery_months_chk check (recovery_months in (1, 2, 3, 4, 6)),
      constraint advances_status_chk check (status in ('requested', 'paid', 'rejected'))
    );
    create trigger touch_updated_at before update on staff.advances
      for each row execute function platform.touch_updated_at();

    create table staff.staff_payments (
      id                 bigint generated always as identity primary key,
      code               text not null,
      employee_id        bigint not null references staff.employees (id),
      kind               text not null,
      pay_month          date not null references staff.pay_periods (month),
      amount_paise       bigint not null,
      paid_on            date not null,
      mode               text not null,
      reference          text not null default '',
      note               text not null default '',
      advance_id         bigint references staff.advances (id),
      created_by_user_id bigint not null references platform.admin_users (id),
      created_at         timestamptz not null default now(),
      constraint staff_payments_code_key unique (code),
      constraint staff_payments_kind_chk check (kind in ('salary', 'advance', 'recovery', 'bonus')),
      constraint staff_payments_mode_chk check (mode in ('cash', 'upi', 'bank', 'deducted')),
      constraint staff_payments_deducted_mode_chk check ((kind = 'recovery') = (mode = 'deducted')),
      constraint staff_payments_amount_positive_chk check (amount_paise > 0)
    );
    create index staff_payments_employee_month_idx on staff.staff_payments (employee_id, pay_month);
    create index staff_payments_pay_month_idx on staff.staff_payments (pay_month);

    alter table staff.advances add constraint advances_staff_payment_id_fkey
      foreign key (staff_payment_id) references staff.staff_payments (id);

    create table staff.cashiers (
      id                 bigint generated always as identity primary key,
      code               text not null,
      name               text not null,
      short_name         text not null,
      employee_id        bigint references staff.employees (id),
      role               text not null,
      pin_hash           text not null,
      credential_version integer not null default 1,
      active             boolean not null default true,
      mobile             text,
      created_by_user_id bigint references platform.admin_users (id),
      created_at         timestamptz not null default now(),
      updated_at         timestamptz not null default now(),
      constraint cashiers_code_key unique (code),
      constraint cashiers_employee_id_key unique (employee_id),
      constraint cashiers_role_chk check (role in ('cashier', 'manager')),
      constraint cashiers_mobile_chk check (mobile ~ '^[6-9][0-9]{9}$')
    );
    create unique index cashiers_active_name_uidx on staff.cashiers (lower(name)) where active;
    create trigger touch_updated_at before update on staff.cashiers
      for each row execute function platform.touch_updated_at();

    create table staff.terminals (
      id                  bigint generated always as identity primary key,
      code                text not null,
      name                text not null,
      location            text not null default 'Not set',
      device_label        text not null default 'Not paired yet',
      printer_width_mm    smallint not null default 80,
      locked              boolean not null default false,
      assigned_cashier_id bigint references staff.cashiers (id),
      session_epoch       integer not null default 0,
      device_epoch        integer not null default 0,
      created_at          timestamptz not null default now(),
      updated_at          timestamptz not null default now(),
      constraint terminals_code_key unique (code),
      constraint terminals_printer_width_chk check (printer_width_mm in (58, 80))
    );
    create unique index terminals_name_lower_uidx on staff.terminals (lower(name));
    create unique index terminals_assigned_cashier_uidx on staff.terminals (assigned_cashier_id)
      where assigned_cashier_id is not null;
    create trigger touch_updated_at before update on staff.terminals
      for each row execute function platform.touch_updated_at();

    create table staff.terminal_pairing_codes (
      id                    bigint generated always as identity primary key,
      terminal_id           bigint not null references staff.terminals (id),
      code_hash             bytea not null,
      expires_at            timestamptz not null,
      created_by_user_id    bigint not null references platform.admin_users (id),
      consumed_at           timestamptz,
      consumed_by_device_id bigint,
      created_at            timestamptz not null default now(),
      updated_at            timestamptz not null default now()
    );
    create index terminal_pairing_codes_open_idx on staff.terminal_pairing_codes (terminal_id)
      where consumed_at is null;
    create trigger touch_updated_at before update on staff.terminal_pairing_codes
      for each row execute function platform.touch_updated_at();

    -- 14 §5.2: advance balance = Σ advance − Σ recovery. Only employees with such payments appear.
    create view staff.employee_balances as
    select employee_id,
           coalesce(sum(amount_paise) filter (where kind = 'advance'), 0)::bigint
             as advance_given_paise,
           coalesce(sum(amount_paise) filter (where kind = 'recovery'), 0)::bigint
             as advance_recovered_paise,
           (coalesce(sum(amount_paise) filter (where kind = 'advance'), 0)
             - coalesce(sum(amount_paise) filter (where kind = 'recovery'), 0))::bigint
             as balance_paise
    from staff.staff_payments
    where kind in ('advance', 'recovery')
    group by employee_id;
  `.execute(db);

  await sql`
    grant select, insert, update on staff.employees, staff.pay_periods, staff.staff_payments,
      staff.advances, staff.cashiers, staff.terminals, staff.terminal_pairing_codes to vp_admin_app;
    grant select on staff.employee_balances to vp_admin_app;

    grant select on staff.cashiers, staff.terminals, staff.terminal_pairing_codes to vp_pos_app;
    grant update (consumed_at, consumed_by_device_id) on staff.terminal_pairing_codes to vp_pos_app;

    grant select on staff.employees, staff.pay_periods, staff.staff_payments, staff.advances,
      staff.cashiers, staff.terminals, staff.terminal_pairing_codes, staff.employee_balances
      to vp_readonly;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    drop view staff.employee_balances;
    alter table platform.admin_users drop constraint admin_users_employee_id_fkey;
    drop table staff.terminal_pairing_codes, staff.terminals, staff.cashiers, staff.staff_payments,
      staff.advances, staff.pay_periods, staff.employees;
  `.execute(db);
}
