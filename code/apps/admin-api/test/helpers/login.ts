import type { FastifyInstance } from 'fastify';

/** Every mutating request carries the client header (04 §E.4). */
export const CLIENT_HEADERS = { 'x-vp-client': 'admin-web@test' } as const;

export const LOGIN_URL = '/api/admin/v1/auth/login';

/** Signs in and returns the `cookie` request header for later requests. */
export async function loginCookie(
  app: FastifyInstance,
  mobile: string,
  pin = '123456',
): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: LOGIN_URL,
    headers: CLIENT_HEADERS,
    payload: { mobile, pin },
  });
  const session = res.cookies.find((c) => c.name === 'vp_admin_sid');
  if (res.statusCode !== 200 || !session) {
    throw new Error(`login failed: ${res.statusCode} ${res.body}`);
  }
  return `vp_admin_sid=${session.value}`;
}
