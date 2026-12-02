import type { Database } from '../../src/client';

/**
 * The product and expense categories (04 §D.7, 14 §8). Names, order, groups, flags and budgets are
 * the design's.
 *
 * TEMPORARY: the icons and colours. They use the design's icon names and palette, but which one
 * belongs to which category is not known until ui-refrence/vp-store-v2.js (S5–6, S143–154) is at
 * hand. Change them here: the next seed run updates existing rows, nothing else about them.
 */
const PRODUCT_CATEGORIES = [
  { name: 'Vegetables', icon: 'tomato' },
  { name: 'Leafy', icon: 'leaf' },
  { name: 'Fruits', icon: 'apple' },
  { name: 'Dairy', icon: 'milk' },
  { name: 'Staples', icon: 'sack' },
  { name: 'Oil & Ghee', icon: 'oil' },
  { name: 'Snacks', icon: 'cookie' },
] as const;

interface ExpenseCategory {
  name: string;
  group: string;
  color: string;
  /** Per month; none for staff advances, which are recovered from salary. */
  budgetRupees?: number;
  /** Filled by salary payments only, not in the expense form. */
  payroll?: true;
  recoverable?: true;
}

const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  {
    name: 'Mandi & suppliers',
    group: 'Stock purchases',
    color: '#0f3d30',
    budgetRupees: 90_000,
  },
  {
    name: 'Salaries & wages',
    group: 'Staff',
    color: '#5b8def',
    budgetRupees: 86_000,
    payroll: true,
  },
  { name: 'Staff advances', group: 'Staff', color: '#8e6cc4', payroll: true, recoverable: true },
  { name: 'Rent', group: 'Rent & utilities', color: '#d9825b', budgetRupees: 35_000 },
  {
    name: 'Electricity & water',
    group: 'Rent & utilities',
    color: '#f2b600',
    budgetRupees: 7_000,
  },
  { name: 'Transport & fuel', group: 'Running costs', color: '#2459c7', budgetRupees: 5_000 },
  { name: 'Packaging & bags', group: 'Running costs', color: '#3a9468', budgetRupees: 2_500 },
  { name: 'Repairs & maintenance', group: 'Running costs', color: '#2e7a55', budgetRupees: 3_000 },
  { name: 'Phone & internet', group: 'Running costs', color: '#66726b', budgetRupees: 1_500 },
  { name: 'Tea, snacks & misc', group: 'Running costs', color: '#c2ccc6', budgetRupees: 1_500 },
];

/** Nobody can edit a category in the apps, so the seed may renew its icon or colour. */
export async function seedCategories(db: Database): Promise<void> {
  await db
    .insertInto('catalog.categories')
    .values(
      PRODUCT_CATEGORIES.map(({ name, icon }, index) => ({
        id: index + 1,
        name,
        icon,
        sort_order: index + 1,
      })),
    )
    .onConflict((oc) =>
      oc
        .column('id')
        .doUpdateSet((eb) => ({ icon: eb.ref('excluded.icon') }))
        .whereRef('catalog.categories.icon', 'is distinct from', 'excluded.icon'),
    )
    .execute();

  await db
    .insertInto('finance.expense_categories')
    .values(
      EXPENSE_CATEGORIES.map((category, index) => ({
        id: index + 1,
        name: category.name,
        group_name: category.group,
        color: category.color,
        is_payroll: category.payroll ?? false,
        is_recoverable: category.recoverable ?? false,
        sort_order: index + 1,
      })),
    )
    .onConflict((oc) =>
      oc
        .column('id')
        .doUpdateSet((eb) => ({ color: eb.ref('excluded.color') }))
        .whereRef('finance.expense_categories.color', 'is distinct from', 'excluded.color'),
    )
    .execute();

  // The owner changes budgets in the app, so a budget that exists is left as it is.
  await db
    .insertInto('finance.expense_budgets')
    .values(
      EXPENSE_CATEGORIES.flatMap(({ budgetRupees }, index) =>
        budgetRupees === undefined
          ? []
          : [{ category_id: index + 1, monthly_budget_paise: budgetRupees * 100 }],
      ),
    )
    .onConflict((oc) => oc.column('category_id').doNothing())
    .execute();
}
