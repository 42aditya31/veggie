# Admin Panel v3 — Diagrams

This file collects the Admin Panel v3 diagrams in one place: the navigation map, key workflow sequences (daily cost to POS price, POS control from Admin, expense entry), the entity relationship diagram, and the salary and advance logic. Each diagram reflects the design as built; prototype-only details are labelled. Narrative versions are in [../workflows.md](../workflows.md) and [../data-model.md](../data-model.md).

Sources: `ui-refrence/Admin v3.dc.html` (L = line), `ui-refrence/vp-store-v2.js` (S = line), `ui-refrence/POS v3.dc.html` (POS L).

## 1. Navigation map

The sidebar shows all 13 pages to every role; the Cashier preview gets a lock card on three of them (L1330–1332, L303–305).

```mermaid
flowchart LR
    LOGIN["Sign in to the back office"] --> DASH["Dashboard"]
    subgraph NAV["Sidebar - 13 pages"]
        DASH
        PRICES["Prices and stock"]
        PROD["Products"]
        STOCK["Stock and wastage"]
        CUST["Customers"]
        INV["Invoices"]
        PAY["Payments and day close"]
        REP["Reports"]
        EMP["Employees and salary"]
        EXP["Expenses and advances"]
        POS["Cashiers and POS"]
        STAFF["Staff and roles"]
        SET["Settings"]
    end
    DASH -- "Enter today's costs" --> PRICES
    DASH -- "Add an expense" --> EXP
    DASH -- "Close the day" --> PAY
    DASH -- "Stock tiles and mismatches" --> STOCK
    DASH -- "Udhaar tiles" --> CUST
    DASH -- "Average bill" --> INV
    DASH -- "Salary still to pay" --> EMP
    PRICES -- "Edit margins - owner" --> PROD
    EXP -- "Payroll row or advance row" --> EMPD["Employee drawer"]
    EMP --> EMPD
    POS -- "Billing history row" --> INV
    SET --> WIZ["Setup wizard - placeholder"]
    STAFF -- "View the panel as" --> ROLE{"Role"}
    ROLE -- "Cashier" --> LOCK["Lock card on Employees, Expenses, Cashiers and POS"]
```

## 2. Daily cost to live POS price

```mermaid
sequenceDiagram
    actor Owner
    participant Prices as Admin Prices and stock
    participant Store as Shared store
    participant POS as POS counters
    Owner->>Prices: type today's cost, Enter to next row
    Prices->>Prices: preview price = max 1, round cost x 1 plus margin
    Owner->>Prices: Review and save
    Prices-->>Owner: modal, big change warning above 50 percent
    Owner->>Prices: Save and update prices
    Prices->>Store: setDailyCosts map
    Store->>Store: cost, price, onPrice, priceAt, event price
    Store-->>POS: change broadcast
    POS->>POS: tile shows new price, flashes under 2.5 s
    Note over POS: cart lines keep the price captured when added
    Prices-->>Owner: toast n costs saved, new prices live on the POS
```

Source: L938–962; S336–341; POS L335, L612.

## 3. POS control from Admin (Cashiers and POS)

```mermaid
sequenceDiagram
    actor Admin as Owner or Manager
    participant Page as Admin Cashiers and POS
    participant Store as Shared store
    participant POS as POS on the counter
    Admin->>Page: Sign out
    Page->>Store: posSignOut terminal, admin
    Store-->>POS: terminal.cashier is null
    POS->>POS: end session, You were signed out from the back office
    Admin->>Page: Lock
    Page->>Store: updateTerminal locked true
    Store-->>POS: terminal.locked
    POS->>POS: end session, Counter locked from the back office
    Note over Store: cashier field is not cleared on lock
    Admin->>Page: Assigned cashier select
    Page->>Store: updateTerminal cashier and online true
    Store-->>POS: other sessions of that counter or cashier end
    Admin->>Page: Active toggle off
    Page->>Store: updateCashier active false
    Store-->>POS: cashier removed from terminals, hidden at sign-in
    Admin->>Page: Reset PIN
    Page->>Store: updateCashier pin
    Note over POS: running session continues, new PIN needed at next sign-in
```

Source: L1273–1285; S386–390; POS L264–292.

## 4. Salary and advance logic

How net payable, recovery and status are worked out (`empPay`, S394) and what each payment kind writes (`paySalary`, S397–400; `giveAdv`, S196–202).

```mermaid
flowchart TD
    A["Employee for pay month Oct 2026"] --> B{"status Active"}
    B -- "No" --> Z["Pay status Inactive"]
    B -- "Yes" --> C["paid = sum of Salary payments for the month"]
    C --> D{"Recovery already booked this month"}
    D -- "Yes" --> E["recovery = booked Recovery"]
    D -- "No" --> F{"paid below gross salary"}
    F -- "Yes" --> G["recovery = min of emi, advance, gross minus paid"]
    F -- "No" --> H["recovery = 0"]
    E --> I["net payable = gross minus recovery"]
    G --> I
    H --> I
    I --> J["left = max 0, net minus paid"]
    J --> K{"paid at least net"}
    K -- "Yes" --> P["Paid"]
    K -- "No" --> L{"paid above 0"}
    L -- "Yes" --> Q["Partial"]
    L -- "No" --> R["Pending"]
```

```mermaid
flowchart TD
    S["paySalary"] --> T{"kind"}
    T -- "Advance" --> U["New ADV id, status Paid, by Anil Shah"]
    U --> V["Staff Payment kind Advance, month Nov 2026"]
    V --> W["advance plus amount, emi plus ceil of amount over months"]
    T -- "Salary" --> X{"Recovery exists for this month"}
    X -- "No" --> Y{"min of emi and advance above 0"}
    Y -- "Yes" --> AA["Staff Payment kind Recovery, mode Deducted"]
    AA --> AB["advance minus recovery, emi 0 when advance reaches 0"]
    AB --> AC["Staff Payment kind Salary"]
    Y -- "No" --> AC
    X -- "Yes" --> AC
    T -- "Bonus" --> AD["Staff Payment kind Bonus, no recovery"]
    AC --> AE["Expenses: Salaries and wages payroll row"]
    AD --> AE
    V --> AF["Expenses: Staff advances payroll row"]
```

Worked example (sample data, **[Confirmed by calculation]**): Pooja Kadam EMP-003, salary ₹13,000, advance ₹2,000, EMI ₹1,000, Oct salary paid ₹8,000 → recovery ₹1,000 (planned), net payable ₹12,000, left ₹4,000, status "Partial". Paying ₹4,000 books Recovery ₹1,000 (advance → ₹1,000) and Salary ₹4,000 → "Paid".

## 5. Entity relationships

```mermaid
erDiagram
    EMPLOYEE ||--o{ STAFF_PAYMENT : "paid via"
    EMPLOYEE ||--o{ ADVANCE_REQUEST : "receives"
    ADVANCE_REQUEST ||--|| STAFF_PAYMENT : "paid as"
    EMPLOYEE |o--o| CASHIER : "has POS login"
    CASHIER |o--o| TERMINAL : "signed in on"
    CASHIER ||--o{ COUNTER_BILL : "bills"
    TERMINAL ||--o{ COUNTER_BILL : "billed on"
    COUNTER_BILL ||--|{ BILL_LINE : "contains"
    COUNTER_BILL ||--o{ BILL_EDIT_LOG : "has"
    BILL_EDIT_LOG |o--o| CREDIT_NOTE : "issues"
    PRODUCT ||--o{ BILL_LINE : "sold as"
    CATEGORY ||--o{ PRODUCT : "groups"
    PRODUCT ||--o{ WASTAGE_ENTRY : "wasted as"
    CUSTOMER ||--o{ UDHAAR_LEDGER_ENTRY : "has"
    EXPENSE_CATEGORY ||--o{ EXPENSE : "classifies"
    EXPENSE_CATEGORY |o--o| EXPENSE_BUDGET : "limited by"
    STAFF_PAYMENT ||--o| PAYROLL_EXPENSE_ROW : "appears as"
    STORE_SETTINGS ||--o{ COUNTER_BILL : "gst title and edit limit"
```

Field-level version: [../data-model.md](../data-model.md#relationships).

## 6. Expense entry and payment

```mermaid
stateDiagram-v2
    [*] --> Draft : Add expense
    Draft --> Paid : Save expense - Already paid
    Draft --> Unpaid : Save bill - Bill to pay later
    Draft --> [*] : Cancel
    Unpaid --> Paid : Mark paid
    Paid --> Unpaid : edit to Bill to pay later
    Paid --> [*] : owner two-tap Delete
    Unpaid --> [*] : owner two-tap Delete
```

Source: L1153–1173; S410–412.

## 7. Day close (screen state only)

```mermaid
stateDiagram-v2
    [*] --> Counting
    Counting --> Balanced : counted equals 20530
    Counting --> Different : counted differs
    Different --> ReasonGiven : pick reason chip
    Balanced --> Closed : Approve day close
    ReasonGiven --> Closed : Approve day close
    Closed --> Counting : Reopen - not role checked
    Closed --> [*] : page reload loses state
```

Source: L840–856.
