import { type Kysely, sql } from 'kysely';

/**
 * The read contracts the POS provides to the Admin (06 §E.3, 13 §8, 14 §5.2). Column names and
 * meanings are a contract: change them only by the expand/contract process (13 §10).
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    -- Current lines of every bill.
    create view sales.bill_current_lines as
    select l.bill_id, l.line_no, l.product_id, l.product_name_snapshot, l.product_name_hi_snapshot,
           l.unit_snapshot, l.unit_price_paise, l.qty_milli, l.amount_paise
      from sales.bill_lines l
     where l.valid_to_rev is null;

    -- Money by business date, terminal and mode. Sales count on the bill's date and terminal;
    -- refunds and collections on the edit's date and the editing terminal (K7, Z-14).
    -- bill_count / void_count are per mode: do not add them up across modes.
    create view sales.daily_mode_totals as
    with m as (
      select p.business_date,
             case when p.direction = 'sale' then b.terminal_id else e.terminal_id end as terminal_id,
             p.mode, p.direction, p.amount_paise, p.bill_id, b.status
        from sales.bill_payments p
        join sales.bills b on b.id = p.bill_id
        left join sales.bill_edits e
          on e.bill_id = p.bill_id and e.to_rev = p.rev and p.direction <> 'sale'
    ), s as (
      select business_date, terminal_id, mode,
             coalesce(sum(amount_paise) filter (where direction = 'sale'), 0)::bigint as sale_paise,
             coalesce(sum(amount_paise) filter (where direction = 'refund'), 0)::bigint
               as refund_paise,
             coalesce(sum(amount_paise) filter (where direction = 'collect'), 0)::bigint
               as collect_paise,
             count(distinct bill_id) filter (where direction = 'sale' and status <> 'voided')::int
               as bill_count,
             count(distinct bill_id) filter (where direction = 'sale' and status = 'voided')::int
               as void_count
        from m
       group by business_date, terminal_id, mode
    )
    select business_date, terminal_id, mode, sale_paise, refund_paise, collect_paise,
           (sale_paise + collect_paise - refund_paise)::bigint as net_paise, bill_count, void_count
      from s;

    -- Live terminals card (Admin Cashiers & POS). "Today" is the business date in India
    -- (OD-10, midnight cutoff), the same rule as @vp/domain businessDate.
    create view sales.terminal_live_status as
    select t.id                                                        as terminal_id,
           s.cashier_id,
           s.started_at                                                as session_started_at,
           d.last_seen_at                                              as device_last_seen_at,
           coalesce(d.last_seen_at > now() - interval '60 seconds', false) as is_online,
           coalesce(bt.bills_today, 0)::int                            as bills_today,
           coalesce(bt.sales_today_paise, 0)::bigint                   as sales_today_paise,
           lb.last_bill_at
      from staff.terminals t
      left join sales.terminal_sessions s on s.terminal_id = t.id and s.ended_at is null
      left join lateral (
            select max(dv.last_seen_at) as last_seen_at
              from sales.terminal_devices dv
             where dv.terminal_id = t.id and dv.revoked_at is null
               and dv.device_epoch_at_pairing = t.device_epoch) d on true
      left join lateral (
            select count(*) filter (where b.status <> 'voided')           as bills_today,
                   sum(b.total_paise) filter (where b.status <> 'voided') as sales_today_paise
              from sales.bills b
             where b.terminal_id = t.id
               and b.business_date = (now() at time zone 'Asia/Kolkata')::date) bt on true
      left join lateral (
            select max(b.created_at) as last_bill_at
              from sales.bills b where b.terminal_id = t.id) lb on true;
  `.execute(db);

  await sql`
    grant select on sales.bill_current_lines, sales.daily_mode_totals, sales.terminal_live_status
      to vp_pos_app, vp_admin_app, vp_readonly;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    drop view sales.terminal_live_status;
    drop view sales.daily_mode_totals;
    drop view sales.bill_current_lines;
  `.execute(db);
}
