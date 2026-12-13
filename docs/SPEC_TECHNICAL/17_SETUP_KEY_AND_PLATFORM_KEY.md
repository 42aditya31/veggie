# 17 — Owner setup key and platform key

**Status:** built on the local branch `feat/product-photos/self-hosted` (13 December 2026). Tests are written but **not run yet**.

This document explains two security features, how they work inside, and how to set them up on the server:

1. **Owner setup key**: the owner can reset their own forgotten PIN from the sign-in page with a one-time key.
2. **Platform key**: the two APIs only answer requests that came through our nginx.

They come from the ideas in the `kabra-security-learning` project, made stricter for Veggie Point (§4).

---

## 1. In one minute

|                             | Owner setup key                                                                  | Platform key                                                                          |
| --------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| **Problem it solves**       | The owner forgets their PIN. Nobody in the back office can reset the owner's PIN | Someone reaches an API directly (open port, other container, scanner), skipping nginx |
| **Who uses it**             | The owner, on the sign-in page ("Owner? Use the setup key")                      | Nobody by hand. nginx adds it to every API request                                    |
| **Where the secret lives**  | On paper with the owner. The server keeps only its **hash**                      | In the API env files and in one root-only nginx file. Never in Git or the browser     |
| **Environment variable**    | `OWNER_RECOVERY_KEY_HASH` (admin-api only)                                       | `PLATFORM_KEYS` (admin-api and pos-api)                                               |
| **Empty value means**       | The reset page answers "PIN reset with a setup key is off on this server."       | The check is off (local development). Production refuses to start                     |
| **How long a secret lasts** | **One use.** Then make a new key                                                 | Until you change it (§3.5 shows how, with no downtime)                                |
| **Wrong secret**            | 400 "Wrong setup key." Counted; 10 wrong tries switch the key off                | 403 "You don't have access to this." before any other work                            |

---

## 2. Owner setup key (PIN reset)

### 2.1 Why

The owner signs in with a mobile number and a 6-digit PIN. The owner can reset a Manager's PIN, but nobody can reset the owner's PIN in the back office. Until now the only way was on the server: `cli reset-owner-pin`, which needs SSH access. The setup key lets the owner do it from the sign-in page, safely.

### 2.2 Making a key (on the server)

```bash
# production
node dist/cli.js recovery-key
# local
pnpm --filter @vp/admin-api cli recovery-key
```

It prints something like this, once:

```text
New owner setup key. It is shown only now: write it on paper and keep it off this server.

  vpsk_3J0q9...(43 characters)

Put this line in the admin-api environment file (replace any old one), then restart:

  OWNER_RECOVERY_KEY_HASH=5f2c...(64 characters)
```

Then:

1. Write the `vpsk_…` key on paper and keep it somewhere safe, away from the shop counter. Do not save it on the server, in WhatsApp, or in a photo.
2. Put the `OWNER_RECOVERY_KEY_HASH=…` line in `/etc/veggiepoint/admin-api.env`.
3. Restart admin-api.

The key itself is never stored anywhere. The command needs no database. Running it again makes a new key, and the old one stops working as soon as admin-api restarts with the new hash.

### 2.3 Using it (the owner)

1. Sign-in page → **Owner? Use the setup key**.
2. Type the **New PIN**, the same PIN again in **Confirm new PIN**, and paste the **Setup key**.
3. **Reset PIN**. The page goes back to sign-in with "Your PIN was reset. Sign in with the new PIN."
4. Sign in with the new PIN. **Then make a new key** (§2.2), because this one is used up.

There is no mobile number on the form: there is only one owner, and the key can only reset the owner's PIN.

### 2.4 What the server does, step by step

`POST /api/admin/v1/auth/owner-recovery` with `{ newPin, confirmPin, setupKey }`:

```text
Browser ──► nginx ──► admin-api
                       │
                       ├─ 0. Platform key header present?            no → 403   (§3)
                       ├─ 1. X-VP-Client header + Admin origin?        no → 403   (CSRF, same as sign-in)
                       ├─ 2. Rate limit: 3 tries an hour per address   4th → 429 "Wait an hour"
                       ├─ 3. Form: 6-digit PINs, PINs match, key given  no → 400 on the field
                       ├─ 4. OWNER_RECOVERY_KEY_HASH set?               no → 403 recovery_off
                       ├─ 5. sha256(key) = stored hash? (constant time)
                       │      right key → Argon2id hash of the new PIN, made now
                       │
                       ├─ BEGIN transaction
                       │   6. advisory lock 7102  (two resets run one after the other)
                       │   7. audit log: key already used?           yes → 403 key_used
                       │   8. audit log: 10 wrong tries already?     yes → 403 key_switched_off
                       │   9. wrong key → write "owner_recovery.failed" row, COMMIT → 400 setupKey
                       │  10. find and lock the active owner         none → 403 no_owner
                       │  11. set the new PIN, clear failed tries and the sign-in lock
                       │  12. end every owner session (all devices are signed out)
                       │  13. audit rows: "owner_recovery.used" + "admin_user.reset_pin"
                       ├─ COMMIT
                       └─ 14. log a warning with the key's short name and the address → 204
```

**How "used once" and "10 wrong tries" are counted.** The audit log already exists and only grows (nobody can edit or delete its rows), so it is the counter. Each key has a short name: the first 16 characters of `sha256("vp-setup-key-id:" + hash)`. Wrong tries are rows with action `owner_recovery.failed` and that short name; a used key has an `owner_recovery.used` row. A new key has a new short name, so it starts with zero tries. No new table and no migration were needed.

**Why the advisory lock.** Without it, two requests with the same key at the same moment could both see "not used" and both reset. Lock 7102 makes the second one wait, and then it sees the key as used. The race test in `races.test.ts` sends the key three times at once and expects exactly one reset.

### 2.5 Safeguards

| Risk                                          | What stops it                                                                                              |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Someone reads the env file or a backup        | It holds only the sha256 hash. The key is 256 random bits, so the hash cannot be turned back into the key  |
| Guessing the key                              | 2²⁵⁶ possibilities, 3 tries an hour per address, and the key is switched off after 10 wrong tries in total |
| A key that leaks after it was used            | It works **once**; after that it is refused with `key_used`                                                |
| Two resets at the same moment                 | Advisory lock 7102 (§2.4)                                                                                  |
| A stolen session on another device            | Every owner session is ended by the reset                                                                  |
| A locked account                              | The reset clears the failed tries and the 15-minute lock                                                   |
| Timing attacks                                | Both sides are 32-byte sha256 digests compared with `timingSafeEqual`                                      |
| Wasting server CPU with wrong keys            | Argon2id (slow, on purpose) runs only after the key is right                                               |
| A forged request from another website         | Same CSRF check as sign-in: `X-VP-Client` header and the Admin origin                                      |
| Not noticing it happened                      | Audit rows with the address, a `warn` log line, and an `error` line when a key is switched off             |
| The key or PIN ending up in logs or the audit | Neither is ever written. The audit has only the key's short name, the address and the owner id             |
| Using the key for something else              | It can only reset the **owner** PIN. It cannot create users or touch Managers or cashiers                  |

**Why sha256 and not Argon2 for the key.** Argon2 is slow on purpose, to protect short secrets like a 6-digit PIN that could be guessed. The setup key is 32 random bytes, which cannot be guessed, so a fast hash is just as safe. It also has no `$` signs, which some `.env` loaders would try to expand. The new **PIN** is still stored with Argon2id, like every PIN.

### 2.6 Answers the page shows

| Status | `details`                           | Message                                                             |
| ------ | ----------------------------------- | ------------------------------------------------------------------- |
| 204    |                                     | (back to sign-in) "Your PIN was reset. Sign in with the new PIN."   |
| 400    | `fieldErrors.newPin` / `confirmPin` | "Enter a 6-digit PIN." / "The PINs don't match."                    |
| 400    | `fieldErrors.setupKey`              | "Enter the setup key." / "Wrong setup key. Check it and try again." |
| 403    | `reason: recovery_off`              | "PIN reset with a setup key is off on this server."                 |
| 403    | `reason: key_used`                  | "This setup key was already used. Make a new one on the server."    |
| 403    | `reason: key_switched_off`          | "Too many wrong setup keys. Make a new one on the server."          |
| 403    | `reason: no_owner`                  | "There is no owner yet. Create one on the server."                  |
| 429    |                                     | "Too many tries. Wait an hour and try again."                       |

### 2.7 Where it is in the code

| Part                         | File                                                                                           |
| ---------------------------- | ---------------------------------------------------------------------------------------------- |
| Contract (`recoverOwnerPin`) | `code/packages/admin-contracts/src/auth.ts`                                                    |
| Key making and checking      | `code/apps/admin-api/src/shared/setup-key.ts`                                                  |
| Service (steps 4–14)         | `code/apps/admin-api/src/modules/staff/owner-recovery.service.ts`                              |
| Lock and counts              | `code/apps/admin-api/src/modules/staff/owner-recovery.repository.ts`                           |
| Route and rate limit         | `code/apps/admin-api/src/modules/staff/owner-recovery.routes.ts`                               |
| CLI `recovery-key`           | `code/apps/admin-api/src/cli/recovery-key.ts`                                                  |
| Env variable                 | `code/apps/admin-api/src/config/env.ts`, `.env.example`                                        |
| Reset page                   | `code/apps/admin-web/src/features/auth/routes/ResetPinPage.tsx`, `components/ResetPinCard.tsx` |
| Link on sign-in              | `code/apps/admin-web/src/features/auth/components/LoginCard.tsx`                               |

The old server command `cli reset-owner-pin` still works, for when the owner has also lost the key.

---

## 3. Platform key (origin lock)

### 3.1 The idea

Only nginx should talk to the APIs. nginx adds a secret header, `X-VP-Platform-Key`, to every request it passes on. The API refuses any request without the right value, before it does anything else.

```text
                     ┌──────────── VPS ────────────────────────────────────────┐
Browser ──HTTPS──►   │ nginx ── adds X-VP-Platform-Key ──► admin-api :4001  ✔  │
                     │                                 └─► pos-api   :4002  ✔  │
Scanner / other ──►  │ ─────────── no key ───────────────► admin-api :4001  ✘ 403
container            └─────────────────────────────────────────────────────────┘
```

The browser never sees the key. nginx **sets** the header, so a value a visitor sends is overwritten.

### 3.2 What it protects, and what it does not

It is a **second wall**, not a sign-in. Everyone who uses the website goes through nginx, so their requests carry the key. The real checks stay the same: session cookie, PIN, permissions (RBAC), CSRF.

It protects against:

- an API port opened to the internet by mistake (a wrong Docker `ports:` line, a firewall change);
- another container or process on the server calling the API directly;
- requests that skip nginx and so skip its TLS, body-size limit and the trusted client address (`X-Forwarded-For`), which the rate limits rely on.

It does not protect against someone who uses the website normally. That is what sign-in and permissions are for.

### 3.3 Where the check sits

In both APIs it is the first `onRequest` hook on the whole server, right after the request id and the request log, so a refused request is still logged with its id:

```text
request ─► request id ─► request log ─► PLATFORM KEY ─► CSRF ─► session ─► rate limit ─► RBAC ─► route
```

- `/healthz` and `/readyz` are left open: Docker checks them on the container directly, never through nginx.
- Both the sent value and each stored key are hashed with sha256 first, then compared with `timingSafeEqual`. Equal lengths, and the time taken says nothing about the key. Every stored key is compared, so a match on the second key takes as long as one on the first.
- The header is hidden in logs (`[REDACTED]`).
- A refusal is `403 FORBIDDEN` "You don't have access to this." It does not say why.

### 3.4 Setting it up on the server

1. Make a key: `openssl rand -base64 32` (44 characters; at least 32 are required).
2. Put it in **both** API env files:
   ```bash
   # /etc/veggiepoint/admin-api.env and /etc/veggiepoint/pos-api.env
   PLATFORM_KEYS=<key>
   ```
3. Make the nginx file, readable by root only. Use an editor, so the key does not stay in the shell history:
   ```bash
   sudo nano /etc/veggiepoint/nginx-platform-key.conf
   #   proxy_set_header X-VP-Platform-Key "<key>";
   sudo chmod 600 /etc/veggiepoint/nginx-platform-key.conf
   ```
4. Add `include /etc/veggiepoint/nginx-platform-key.conf;` to **every** API `location` block. The full example is `code/infra/nginx/veggiepoint.conf.example`. Watch the nginx rule: a `location` that sets any `proxy_set_header` loses all the ones from the `server` block, so each API location sets all its headers itself.
5. `sudo nginx -t && sudo nginx -s reload`, then restart both APIs.
6. Check: a request straight to an API, not through nginx (for example `curl -i http://admin-api:4001/api/admin/v1/auth/me` from another container), must answer **403**. The website must work as before.

With `NODE_ENV=production` and no `PLATFORM_KEYS`, the API **does not start** and prints `PLATFORM_KEYS: is required in production`.

### 3.5 Changing the key without downtime

`PLATFORM_KEYS` takes up to two keys, comma-separated: the current one and the next one.

1. `PLATFORM_KEYS=<old>,<new>` in both API env files → restart the APIs. Both keys work.
2. Put `<new>` in the nginx file → `nginx -s reload`.
3. `PLATFORM_KEYS=<new>` → restart the APIs. The old key no longer works.

Change it if the key may have leaked, or if someone who had server access leaves.

### 3.6 On a developer's computer

`PLATFORM_KEYS` is empty in `.env.example`, so the check is off and nothing changes. To try it locally:

- set `PLATFORM_KEYS=<key>` in `apps/admin-api/.env` (and `apps/pos-api/.env`);
- set `VP_PLATFORM_KEY=<same key>` in `apps/admin-web/.env` (and `apps/pos-web/.env`).

The Vite dev proxy then adds the header, as nginx does. `VP_PLATFORM_KEY` is deliberately **not** a `VITE_` variable, so it is never put in the browser bundle.

### 3.7 Where it is in the code

| Part                                           | File                                                                     |
| ---------------------------------------------- | ------------------------------------------------------------------------ |
| Check, production rule                         | `code/packages/server-core/src/platform-key.ts`                          |
| `PLATFORM_KEYS` parsing (≥ 32 chars, ≤ 2 keys) | `code/packages/server-core/src/env.ts`                                   |
| Log redaction                                  | `code/packages/server-core/src/logger.ts`                                |
| Registered in the APIs                         | `code/apps/admin-api/src/app.ts`, `code/apps/pos-api/src/app.ts`         |
| Start refused in production                    | `code/apps/admin-api/src/main.ts`, `code/apps/pos-api/src/main.ts`       |
| Dev proxy header                               | `code/apps/admin-web/vite.config.ts`, `code/apps/pos-web/vite.config.ts` |
| nginx example                                  | `code/infra/nginx/veggiepoint.conf.example`                              |

---

## 4. What changed compared with the kabra example

| kabra-security-learning                                           | Veggie Point                                                                    |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Setup key stored as plain text in `.env`                          | Only its sha256 hash is stored; the key is on paper                             |
| Same key works forever                                            | One use, then a new key is needed                                               |
| No limit on wrong keys                                            | 3 tries an hour per address, key switched off after 10 wrong tries              |
| Key can also **create** a new admin                               | Key can only reset the **owner** PIN                                            |
| No record of a reset                                              | Audit rows (address, key short name, owner), warning in the log                 |
| Old sessions stay signed in after a reset                         | Every owner session is ended                                                    |
| `timingSafeEqual` on raw strings (length leaks)                   | sha256 on both sides first, so lengths are always equal                         |
| Platform key added by the website's proxy and called "protection" | Same idea, but named for what it is: an origin lock behind nginx, not a sign-in |
| One platform key, changing it means downtime                      | Two keys at once, so it can change with no downtime                             |
| Rate limits keyed on the proxy's address                          | One trusted hop: limits use the real client address nginx passes on             |

---

## 5. Before going live

- [ ] `cli recovery-key` run on the server; key on paper with the owner; hash in `admin-api.env`.
- [ ] `PLATFORM_KEYS` in both API env files; `nginx-platform-key.conf` is `chmod 600`.
- [ ] Every API `location` in nginx has the `include` line (§3.4 step 4).
- [ ] A request straight to `:4001` / `:4002`, not through nginx, answers 403; the website works.
- [ ] Owner tried the reset once on a test install, then made a new key.

## 6. Tests

Written, **not run yet** (as asked). To run them later, from `code/`:

```bash
pnpm --filter @vp/server-core test          # platform-key.test.ts
pnpm --filter @vp/admin-contracts test      # recovery request and fixtures
pnpm --filter @vp/admin-api test            # owner-recovery.int.test.ts, setup-key.test.ts,
                                            # recovery-key.test.ts, races.test.ts, rbac matrix
pnpm --filter @vp/admin-web test            # ResetPinPage.test.tsx
```

The admin-api integration tests need a test database. Use a scratch one so the demo data in the local database is not touched.
