# Postman: Admin API (local)

Every Admin API endpoint built so far, ready to send against your local `admin-api`.

| File                                          | What it is                                         |
| --------------------------------------------- | -------------------------------------------------- |
| `veggie-point-admin.postman_collection.json`  | 70 requests in 12 folders, in the order to run     |
| `veggie-point-local.postman_environment.json` | `baseUrl`, `ownerMobile`, `ownerPin` (you fill in) |

## 1. Start the API

From `code/`, with `apps/admin-api/.env` in place (copy `.env.example`):

```bash
pnpm db:up
pnpm db:migrate
pnpm --filter @vp/database seed:required
# Once: the owner login. It asks for your 6-digit PIN and a 4-digit approval PIN.
pnpm --filter @vp/admin-api cli create-owner --name "Anil Shah" --mobile "+91 98200 12345"
pnpm --filter @vp/admin-api dev   # http://127.0.0.1:4001
```

## 2. Import into Postman

1. **Import** both JSON files.
2. Pick the **Veggie Point · local** environment (top right).
3. Set `ownerMobile` and `ownerPin` to the owner you created.

## 3. Send requests

1. **1 · Sign in → Sign in (owner)** first.
2. Then go folder by folder. Requests save codes and versions for the next ones: see the collection's
   **Variables** tab (`employeeCode`, `expenseCode`, `employeeEtag`, …).
3. **Test Results** shows whether each request got its expected status. Refusals print their error
   code and message in the Postman console.

Money is in paise: ₹1 = 100, so `1200000` is ₹12,000.

The **Collection Runner** can send everything in one go. Untick **Upload bill photo** (it needs a
file picked by hand), **Change owner approval PIN** and **Open next pay month** unless you mean them.

## How the collection talks to the API

- **Client header.** A collection script adds `X-VP-Client: admin-web@postman` to every request:
  the API refuses changes without it (CSRF guard, spec 04 §E.4).
- **Session.** Sign-in sets the `vp_admin_sid` cookie. The API marks it `Secure`, which Postman may
  not send back over `http://`, so **Sign in** saves it in `sessionId` and the script sends it with
  every request. **Sign out** clears it.
- **Idempotency-Key.** Requests that move money send `{{$guid}}`, a new UUID each time. To see the
  protection against double saves, put a fixed UUID in the header and send twice: the second answer
  is the first one again, with `idempotent-replayed: true`, and nothing is saved twice.
- **If-Match.** Changes send the version (ETag) saved by the matching read request. An old version
  gets 412 with the current data (**11 · Refusals to try → Old version → 412**).
- **Manager view.** **3 · Staff & roles → Add a Manager login** saves the new Manager's mobile and PIN,
  so **1 · Sign in → Sign in (Manager)** works straight away. Sign in as the owner again to go back.

## Careful

- 5 wrong PINs within 15 minutes lock sign-in for 15 minutes.
- Everything is saved in your local database. **Open next pay month** moves payroll to the next
  month, and **Change owner approval PIN** really changes that PIN.
- To start fresh: `docker compose -f infra/docker-compose.dev.yml down -v`, then step 1 again.

## Expense categories (for 6 · Expenses & budgets)

The required seed does not add the ten expense categories yet: they wait for the design's colours.
Until then:

- adding an expense answers 400 "Pick a category.";
- the expense list and overview fail once any salary has been paid, because payroll entries need the
  "Salaries & wages" category.

To try the folder now, add the categories to your **local** database with a placeholder colour
(names, groups and flags are from `docs/admin/data-model.md`):

```bash
docker compose -f infra/docker-compose.dev.yml exec -T postgres psql -U postgres -d veggiepoint <<'SQL'
insert into finance.expense_categories
  (id, name, group_name, color, is_payroll, is_recoverable, sort_order)
values
  (1, 'Mandi & suppliers', 'Stock purchases', 'placeholder', false, false, 1),
  (2, 'Salaries & wages', 'Staff', 'placeholder', true, false, 2),
  (3, 'Staff advances', 'Staff', 'placeholder', true, true, 3),
  (4, 'Rent', 'Rent & utilities', 'placeholder', false, false, 4),
  (5, 'Electricity & water', 'Rent & utilities', 'placeholder', false, false, 5),
  (6, 'Transport & fuel', 'Running costs', 'placeholder', false, false, 6),
  (7, 'Packaging & bags', 'Running costs', 'placeholder', false, false, 7),
  (8, 'Repairs & maintenance', 'Running costs', 'placeholder', false, false, 8),
  (9, 'Phone & internet', 'Running costs', 'placeholder', false, false, 9),
  (10, 'Tea, snacks & misc', 'Running costs', 'placeholder', false, false, 10)
on conflict do nothing;
SQL
```

When the real category seed lands, start fresh (above) so the categories get their real colours.

## Product categories (for 8 · Products, prices & stock)

The seven product categories are not seeded yet either (they wait for the design's icons), so adding
a product answers 400 "Pick a category.". To try the folder now, add them **locally** with a
placeholder icon:

```bash
docker compose -f infra/docker-compose.dev.yml exec -T postgres psql -U postgres -d veggiepoint <<'SQL'
insert into catalog.categories (id, name, icon, sort_order) values
  (1, 'Vegetables', 'placeholder', 1),
  (2, 'Leafy', 'placeholder', 2),
  (3, 'Fruits', 'placeholder', 3),
  (4, 'Dairy', 'placeholder', 4),
  (5, 'Staples', 'placeholder', 5),
  (6, 'Oil & Ghee', 'placeholder', 6),
  (7, 'Snacks', 'placeholder', 7)
on conflict do nothing;
SQL
```
