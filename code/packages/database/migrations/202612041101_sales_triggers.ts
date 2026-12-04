import { type Kysely, sql } from 'kysely';

/**
 * `sales.check_sale_payments` (14 §5.1, 02 §9 F6): at COMMIT, the sale payments of a new bill
 * (direction `sale`, rev 1) add up to its total. The POS Backend guarantees this; the trigger is
 * the last guard, and reaching it is a bug (06 §B.6: 23514 → 500).
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    create function sales.check_sale_payments() returns trigger language plpgsql as $$
    declare
      paid bigint;
      total bigint;
    begin
      select b.total_paise into total from sales.bills b where b.id = new.id;
      if total is null then
        return null;
      end if;
      select coalesce(sum(p.amount_paise), 0) into paid
        from sales.bill_payments p
       where p.bill_id = new.id and p.direction = 'sale' and p.rev = 1;
      -- A bill edited in the same transaction no longer carries its sale total.
      if exists (select 1 from sales.bill_edits e where e.bill_id = new.id) then
        return null;
      end if;
      if paid <> total then
        raise exception 'sale payments % do not add up to bill total %', paid, total
          using errcode = '23514', constraint = 'check_sale_payments';
      end if;
      return null;
    end;
    $$;

    create constraint trigger check_sale_payments after insert on sales.bills
      deferrable initially deferred
      for each row execute function sales.check_sale_payments();
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    drop trigger check_sale_payments on sales.bills;
    drop function sales.check_sale_payments();
  `.execute(db);
}
