# POS v3 — User Flows

This document describes how each user type defined by the POS v3 design moves through the application: entry point, navigation path, actions, decision points, outcomes and alternative paths. The design defines two POS login roles — **Cashier** and **Manager** (both Cashier records, `role` "Cashier" / "Manager") — plus the **Owner** (Anil Shah), who never signs in to POS but approves restricted edits with the owner PIN, and the **Customer**, who interacts only through the cashier.

Evidence tags: **[Confirmed]**, **[Inferred]**, **[Proposed]**, **[Unknown]**. See [roles-permissions.md](roles-permissions.md) for the permission matrix and [diagrams/pos-diagrams.md](diagrams/pos-diagrams.md) for the screen navigation map.

## 1. Cashier (role "Cashier")

Sample users: Ramesh (`CSH-001`), Pooja (`CSH-002`), Imran (`CSH-003`) **[Confirmed]** S104–107.

### Entry
"Sign in to a counter" → pick counter → pick own name → 4-digit PIN → billing screen **[Confirmed]**.

### Main path — sell
1. Billing screen: tap tiles from "Favourites" or a category, or F2 search ("aloo").
2. Weighed item → weight modal → add. Counted item → +1.
3. F4 / customer button → mobile number.
4. F12 "Pay ₹X" → choose "Cash" / "UPI" / "Cash + UPI" → choose bill delivery → complete.
5. Success overlay → auto new bill.

### Decision points
| Decision | Options | Outcome |
|---|---|---|
| Scale reading unreliable? | "Type weight" or type a digit | Manual entry (kg / grams / ₹ amount) |
| Stock warning shown? | Add anyway (Enter) or close | Sale allowed; product flagged "mismatch" if stock goes negative |
| Customer known? | Pick match / "Use Asha" | Stored name used |
| Customer new? | Type optional name / leave blank | New customer "Customer" or typed name created at sale |
| Customer wants paper? | "Print + WhatsApp" / "WhatsApp only" / "Print only" | Print and/or WhatsApp simulated |
| Cash short? | Collect more or change mode | Complete blocked until tendered ≥ total |

### After-sale path — correct a bill
1. F6 "Bill history" → "My bills" (default) → select bill → "Edit bill" (E).
2. Own bill, partial refund ≤ ₹500 or collect → save directly.
3. Own bill, refund > ₹500, or removing all items (void), or another cashier's bill ("Edit bill · manager PIN") → "Manager PIN needed" → ask Sunita or Anil to type their PIN → save.

### Alternatives
- Wrong item in cart → select line → × or Delete. Start over → "Clear" / Esc.
- Customer asks for a copy → Bill history → "Reprint" (DUPLICATE) or "WhatsApp".
- Shift ends → menu → "Sign out · switch cashier".
- Forced out by owner → sign-in screen with "Counter locked from the back office" / "You were signed out from the back office".

```mermaid
flowchart TD
    A["Sign in to a counter"] --> B["Billing screen"]
    B --> C["Add items"]
    C --> D["Customer mobile"]
    D --> E["Payment"]
    E --> F["Sale complete"]
    F --> B
    B --> G["Bill history"]
    G --> H{"Edit needed?"}
    H -- No --> I["Reprint or WhatsApp"]
    I --> G
    H -- Yes --> J{"Own bill and refund within limit and not void?"}
    J -- Yes --> K["Save edit"]
    J -- No --> L["Manager PIN from Sunita or owner"]
    L --> K
    K --> G
    G --> B
    B --> M["Cashier menu"]
    M --> N["Sign out"]
    N --> A
```

## 2. Manager (Cashier record with role "Manager")

Sample user: Sunita (`CSH-004`, Store manager, employee `EMP-001`) **[Confirmed]** S108.

### Entry
Same sign-in screen; her card has a green avatar and "CSH-004 · Manager" **[Confirmed]** L476.

### Path
- Bills exactly like a cashier.
- In Bill history, every bill shows "Edit bill" (never "· manager PIN") **[Confirmed]** L510.
- Edits never require a PIN, including voids, refunds above ₹500 and other cashiers' bills; the edit log records `by: CSH-004` and `approvedBy: null` **[Confirmed]** L311, L321.
- Approver role: when a cashier's edit needs approval, Sunita types her 4-digit PIN on the cashier's screen → "Approved · Sunita Rao"; her name is stored as `approvedBy` **[Confirmed]** L312–313.

### Decision points
| Decision | Outcome |
|---|---|
| Approve a cashier's restricted edit? | Type PIN on that counter; or decline by not typing it (cashier must "Cancel") |
| Sign in on an occupied counter? | Ends that cashier's session there |

## 3. Owner (approver only)

Anil Shah — not a POS user; there is no Cashier record for him in sample data **[Confirmed]** S104–109.

- **Entry**: none on POS. He appears when a cashier's edit shows "Manager PIN needed … Ask Sunita or Anil." **[Confirmed]** L527.
- **Action**: types the owner PIN (`settings.mgrPin`, "1234" in sample data) → "Approved · Anil Shah (owner)" **[Confirmed]** L313.
- **Indirect control (from Admin)**: locking a counter, deactivating a cashier or reassigning a terminal signs the POS user out immediately (W3 in [workflows.md](workflows.md#w3--forced-sign-out-from-the-back-office)).

## 4. Customer (passive)

- Gives a 10-digit mobile number at every bill (mandatory) **[Confirmed]** L294.
- Pays by cash, UPI QR (any UPI app: "GPay PhonePe Paytm BHIM"), or both.
- Receives the bill printed and/or on WhatsApp (sender "+91 98200 12345 (Veggie Point)").
- Returns goods → cashier edits the bill → refund in cash/UPI (or Udhaar reduction for credit bills) with a credit note number.
- Has no self-service screen in POS **[Confirmed]**.

```mermaid
sequenceDiagram
    participant Cu as Customer
    participant Ca as Cashier
    participant P as POS
    participant St as Store
    Cu->>Ca: Brings items
    Ca->>P: Tap tiles and weigh items
    Ca->>Cu: Asks mobile number
    Cu->>Ca: 10-digit number
    Ca->>P: Enter number and Pay
    P->>Cu: Shows UPI QR or cash return
    Cu->>Ca: Pays
    Ca->>P: Confirm payment
    P->>St: posSale and saveCustomer
    St-->>P: Bill number
    P-->>Cu: Printed and or WhatsApp bill
```

## 5. Back-office user (indirect)

Admin Panel users never see the POS screen, but their actions reach POS live: price flash on tiles, "OUT" tiles, new cashiers on the sign-in grid, counter "Locked" status, forced sign-out messages **[Confirmed]**. See [integrations.md](integrations.md) and [../admin/README.md](../admin/README.md).

## Unknown or not defined

- Whether a Manager can override stock warnings differently from a cashier — no difference in design **[Confirmed]**.
- Whether the Owner can sign in to POS as a cashier — no Cashier record exists for him in sample data; Admin could create one **[Unknown]**.
- Delivery riders, packers and helpers have no POS role **[Confirmed]** (no Cashier records).
