import type { Database } from '@vp/database';
import { type CustomerLookupResponse, lookupCustomers } from '@vp/pos-contracts';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { sql } from 'kysely';

import { rateLimitBucket } from '@/plugins/rate-limit';
import { routePath } from '@/shared/route-path';

/**
 * Up to 3 customers whose mobile contains the typed digits anywhere, exact match first (06 §C.6).
 * Read-only: the customer is saved only when a sale completes. `digits` holds digits only, so
 * it needs no LIKE escaping; the URL (and so the digits) is never logged (06 §F.4).
 */
export async function lookupByDigits(
  db: Database,
  digits: string,
): Promise<CustomerLookupResponse> {
  const rows = await db
    .selectFrom('customers.customers')
    .select(['id', 'mobile', 'name', 'name_is_placeholder', 'udhaar_due_paise'])
    .select(sql<boolean>`mobile = ${digits}`.as('exact'))
    .where('mobile', 'like', `%${digits}%`)
    .orderBy(sql`mobile = ${digits}`, 'desc')
    .orderBy('last_seen_at', 'desc')
    .limit(3)
    .execute();
  return {
    items: rows.map((r) => ({
      id: r.id,
      mobile: r.mobile,
      name: r.name,
      nameIsPlaceholder: r.name_is_placeholder,
      udhaarDuePaise: r.udhaar_due_paise,
      exact: r.exact,
    })),
  };
}

/** #10. */
export const customersRoutes =
  (deps: { db: Database }): FastifyPluginCallbackZod =>
  (app, _opts, done) => {
    app.get(
      routePath(lookupCustomers),
      {
        schema: { querystring: lookupCustomers.request.query, response: lookupCustomers.response },
        config: { auth: 'session', rateLimit: rateLimitBucket('lookup') },
      },
      async (req) => lookupByDigits(deps.db, req.query.digits),
    );
    done();
  };
