import { type Kysely, sql } from 'kysely';

/**
 * `platform` schema (14 §4.1): back-office users and sessions, settings, number series, the event
 * outbox, audit log, file metadata and Admin idempotency keys. Also the shared trigger functions
 * `touch_updated_at()` and `notify_app_event()` (14 §5.1), the number-series RLS (14 §5.3) and the
 * 14 §2.3 grants. `admin_users.employee_id` gets its foreign key in the staff migration, because
 * `staff.employees` references `admin_users` too. Constraint names follow 14 §1 / 04 Z-6.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    create function platform.touch_updated_at() returns trigger language plpgsql as $$
    begin
      new.updated_at := now();
      return new;
    end
    $$;

    create function platform.notify_app_event() returns trigger language plpgsql as $$
    begin
      perform pg_notify('vp_events', new.seq::text);
      return null;
    end
    $$;
  `.execute(db);

  await sql`
    create table platform.admin_users (
      id              bigint generated always as identity primary key,
      mobile          text not null,
      name            text not null,
      role            text not null,
      employee_id     bigint,
      pin_hash        text not null,
      active          boolean not null default true,
      failed_attempts smallint not null default 0,
      last_failed_at  timestamptz,
      locked_until    timestamptz,
      created_at      timestamptz not null default now(),
      updated_at      timestamptz not null default now(),
      constraint admin_users_mobile_key unique (mobile),
      constraint admin_users_employee_id_key unique (employee_id),
      constraint admin_users_mobile_chk check (mobile ~ '^[6-9][0-9]{9}$'),
      constraint admin_users_role_chk check (role in ('owner', 'manager'))
    );
    create unique index admin_users_one_owner_uidx on platform.admin_users (role)
      where role = 'owner' and active;
    create trigger touch_updated_at before update on platform.admin_users
      for each row execute function platform.touch_updated_at();

    create table platform.admin_sessions (
      id           bigint generated always as identity primary key,
      user_id      bigint not null references platform.admin_users (id),
      token_hash   bytea not null,
      last_seen_at timestamptz not null,
      expires_at   timestamptz not null,
      revoked_at   timestamptz,
      ip           inet,
      user_agent   text,
      created_at   timestamptz not null default now(),
      updated_at   timestamptz not null default now(),
      constraint admin_sessions_token_hash_key unique (token_hash)
    );
    create index admin_sessions_user_open_idx on platform.admin_sessions (user_id)
      where revoked_at is null;
    create trigger touch_updated_at before update on platform.admin_sessions
      for each row execute function platform.touch_updated_at();
  `.execute(db);

  await sql`
    create table platform.store_settings (
      id                      smallint primary key,
      shop_name               text not null default 'Veggie Point',
      shop_phone              text not null,
      shop_address            text not null,
      gst_mode                text not null default 'none',
      gstin                   text,
      upi_id                  text not null,
      edit_limit_paise        bigint not null default 50000,
      owner_approval_pin_hash text not null,
      owner_approver_name     text not null default 'Owner',
      updated_by_user_id      bigint references platform.admin_users (id),
      created_at              timestamptz not null default now(),
      updated_at              timestamptz not null default now(),
      constraint store_settings_singleton_chk check (id = 1),
      constraint store_settings_gst_mode_chk check (gst_mode in ('none', 'regular')),
      constraint store_settings_gstin_required_chk check (gst_mode <> 'regular' or gstin is not null),
      constraint store_settings_edit_limit_nonneg_chk check (edit_limit_paise >= 0)
    );
    create trigger touch_updated_at before update on platform.store_settings
      for each row execute function platform.touch_updated_at();

    create table platform.number_series (
      series_key text not null,
      fy_code    text not null default '',
      next_value bigint not null,
      pad        smallint not null,
      owner_app  text not null,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      constraint number_series_pkey primary key (series_key, fy_code),
      constraint number_series_series_key_chk
        check (series_key in ('VP-C', 'VP-R', 'VP-P', 'EMP', 'SAL', 'ADV', 'EXP', 'CSH', 'POS')),
      constraint number_series_next_value_chk check (next_value >= 1),
      -- VP-C and VP-R belong to the POS Backend, every other series to the Admin Backend (14 §4.1).
      constraint number_series_owner_app_chk check (
        owner_app in ('admin', 'pos') and (owner_app = 'pos') = (series_key in ('VP-C', 'VP-R')))
    );
    create trigger touch_updated_at before update on platform.number_series
      for each row execute function platform.touch_updated_at();
    alter table platform.number_series enable row level security;
    create policy pos_own_series on platform.number_series to vp_pos_app
      using (owner_app = 'pos') with check (owner_app = 'pos');
    create policy admin_own_series on platform.number_series to vp_admin_app
      using (true) with check (owner_app = 'admin');
    create policy readonly_select on platform.number_series for select to vp_readonly using (true);
  `.execute(db);

  await sql`
    create table platform.app_events (
      seq           bigint generated always as identity primary key,
      type          text not null,
      source_app    text not null,
      entity_type   text not null,
      entity_id     text not null,
      actor_type    text,
      actor_id      bigint,
      terminal_id   bigint,
      activity_type text,
      text          text,
      payload       jsonb not null default '{}'::jsonb,
      created_at    timestamptz not null default now(),
      constraint app_events_source_app_chk check (source_app in ('admin', 'pos')),
      constraint app_events_actor_type_chk check (actor_type in ('admin_user', 'cashier', 'system')),
      constraint app_events_activity_type_chk
        check (activity_type in ('price', 'stock', 'sale', 'edit', 'pos', 'staff', 'expense'))
    );
    create index app_events_created_at_idx on platform.app_events (created_at);
    create index app_events_activity_idx on platform.app_events (activity_type, seq desc)
      where activity_type is not null;
    create trigger notify_app_event after insert on platform.app_events
      for each row execute function platform.notify_app_event();

    create table platform.audit_log (
      id          bigint generated always as identity primary key,
      actor_type  text not null,
      actor_id    bigint,
      action      text not null,
      entity_type text not null,
      entity_id   text not null,
      before      jsonb,
      after       jsonb,
      request_id  uuid,
      created_at  timestamptz not null default now(),
      constraint audit_log_actor_type_chk check (actor_type in ('admin_user', 'cashier', 'system'))
    );
    create index audit_log_entity_idx on platform.audit_log (entity_type, entity_id, created_at desc);

    create table platform.files (
      id                 uuid primary key default gen_random_uuid(),
      storage_key        text not null,
      mime_type          text not null,
      size_bytes         integer not null,
      sha256             bytea not null,
      created_by_user_id bigint not null references platform.admin_users (id),
      created_at         timestamptz not null default now(),
      updated_at         timestamptz not null default now(),
      constraint files_storage_key_key unique (storage_key),
      constraint files_mime_type_chk check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
      constraint files_size_bytes_chk check (size_bytes > 0 and size_bytes <= 5242880)
    );
    create trigger touch_updated_at before update on platform.files
      for each row execute function platform.touch_updated_at();

    create table platform.idempotency_keys (
      key           text not null,
      scope         text not null,
      actor_id      bigint not null,
      request_hash  bytea not null,
      status_code   smallint,
      response_body jsonb,
      created_at    timestamptz not null default now(),
      updated_at    timestamptz not null default now(),
      constraint idempotency_keys_pkey primary key (scope, actor_id, key)
    );
    create trigger touch_updated_at before update on platform.idempotency_keys
      for each row execute function platform.touch_updated_at();
  `.execute(db);

  // 14 §2.3. vp_readonly reads everything except sessions (14 §2.2).
  await sql`
    grant select, update on platform.store_settings to vp_admin_app;
    grant select, insert, update on platform.number_series to vp_admin_app;
    grant select, insert, delete on platform.app_events to vp_admin_app;
    grant select, insert, update on platform.admin_users to vp_admin_app;
    grant select, insert, update, delete on platform.admin_sessions to vp_admin_app;
    grant select, insert on platform.audit_log to vp_admin_app;
    grant select, insert, update, delete on platform.files to vp_admin_app;
    grant select, insert, update, delete on platform.idempotency_keys to vp_admin_app;

    grant select on platform.store_settings to vp_pos_app;
    grant select, insert on platform.number_series to vp_pos_app;
    grant update (next_value) on platform.number_series to vp_pos_app;
    grant select, insert on platform.app_events to vp_pos_app;
    grant insert on platform.audit_log to vp_pos_app;

    grant select on platform.store_settings, platform.number_series, platform.app_events,
      platform.admin_users, platform.audit_log, platform.files, platform.idempotency_keys
      to vp_readonly;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    drop table platform.idempotency_keys, platform.files, platform.audit_log, platform.app_events,
      platform.number_series, platform.store_settings, platform.admin_sessions, platform.admin_users;
    drop function platform.notify_app_event();
    drop function platform.touch_updated_at();
  `.execute(db);
}
