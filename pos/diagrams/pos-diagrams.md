# POS v3 — Key Diagrams

This file collects the key diagrams for POS v3 in one place: the screen navigation map, the counter sale sequence, the bill edit/refund sequence (including the concurrent-edit conflict), the session state machine and the weight capture state machine. All diagrams are derived from `pos-v3.html` and `vp-store-v2.js`; storage and transport shown are prototype behaviour unless stated.

## 1. Screen navigation map

```mermaid
flowchart TD
    Login["Sign in to a counter"] -- "Sign in" --> Billing["Billing screen"]
    Billing -- "Counter button" --> Menu["Cashier menu"]
    Menu -- "Sign out · switch cashier" --> Login
    Billing -- "Scale chip or printer chip" --> Devices["Counter devices"]
    Billing -- "Tap kg or g tile" --> Weight["Weight entry"]
    Weight -- "Add to bill or Esc" --> Billing
    Billing -- "Customer button or F4" --> Cust["Customer mobile"]
    Cust -- "Add to bill or Cancel" --> Billing
    Billing -- "Pay or F12 without customer" --> CustPay["Customer mobile, pay mode"]
    CustPay -- "Continue to payment" --> Pay["Payment"]
    Billing -- "Pay or F12 with customer" --> Pay
    Pay -- "Back or Esc" --> Billing
    Pay -- "Complete" --> Done["Sale complete"]
    Done -- "Add number and send" --> CustSend["Send bill on WhatsApp"]
    CustSend --> Done
    Done -- "New bill, any key, 3 s" --> Billing
    Billing -- "Bill history or F6" --> Hist["Bill history"]
    Hist -- "Billing or Esc" --> Billing
    Hist -- "Edit bill or E" --> Edit["Edit mode"]
    Edit -- "Save or Cancel" --> Hist
    Hist -- "WhatsApp, no mobile" --> CustHist["Send bill on WhatsApp"]
    CustHist --> Hist
    Billing -. "Store change invalidates session" .-> Login
```

## 2. Counter sale sequence

```mermaid
sequenceDiagram
    actor C as Cashier
    participant UI as POS screen
    participant S as Shared store
    participant A as Admin Panel
    C->>UI: Tap tiles, weigh items
    C->>UI: Customer mobile
    C->>UI: Pay or F12
    UI->>UI: Generate txn id, open Payment
    C->>UI: Choose mode and delivery, Complete
    UI->>S: posSale lines, pays, cashier, terminal, txn, cust, mobile
    alt txn already used
        S-->>UI: existing bill number
    else new sale
        S->>S: Next VP-C-2627 number
        S->>S: Decrement tracked stock, set mismatch if negative
        S->>S: Add to sales and hourly, set terminal lastBill
        S->>S: Insert bill status Completed rev 1, add sale event
        S-->>UI: bill number
    end
    UI->>S: saveCustomer
    S-->>A: Broadcast change
    UI-->>C: Sale complete overlay, print and WhatsApp status
    UI->>UI: New bill after 3.2 s
```

## 3. Bill edit, refund and conflict sequence

```mermaid
sequenceDiagram
    actor C as Cashier
    actor M as Manager or Owner
    participant UI as POS Bill history
    participant S as Shared store
    C->>UI: Select bill, Edit bill
    UI->>UI: Copy lines, remember rev
    C->>UI: Change quantities, mode, reason
    UI->>UI: Compute delta and PIN need
    opt PIN needed
        M->>UI: Type 4-digit PIN
        UI->>UI: Match owner PIN or active Manager PIN
    end
    C->>UI: Save
    UI->>S: editBill lines, by, terminal, reason, mode, expectRev, approvedBy
    alt bill rev changed meanwhile
        S-->>UI: conflict
        UI-->>C: This bill changed on another counter. Showing the latest.
    else ok
        S->>S: Adjust stock, pays, sales, hourly
        S->>S: Credit note number if refund, Udhaar ledger if credit mode
        S->>S: Append log, rev plus 1, status Edited or Voided
        S-->>UI: delta, cn, voided
        UI-->>C: Toast with refund or collect amount, print animation
    end
```

## 4. Session state machine

```mermaid
stateDiagram-v2
    [*] --> CheckSaved : app load
    CheckSaved --> SignedIn : saved session valid
    CheckSaved --> SignedOut : no or invalid session
    SignedOut --> SignedIn : correct PIN on unlocked counter
    SignedOut --> SignedOut : validation error
    SignedIn --> SignedOut : Sign out switch cashier
    SignedIn --> ForcedOut : terminal locked, cashier inactive or replaced
    ForcedOut --> SignedOut : message pill shown
    SignedIn --> SignedIn : store change still valid
```

## 5. Weight capture state machine

```mermaid
stateDiagram-v2
    [*] --> FromScale : tap weighed tile, scale on
    [*] --> TypeWeight : tap weighed tile, scale off
    FromScale --> Empty : net weight 0
    Empty --> Settling : item placed
    Settling --> Steady : stable reading
    Steady --> Settling : weight changes
    Steady --> Added : Enter or Add
    FromScale --> TypeWeight : digit typed or tab
    TypeWeight --> FromScale : tab, scale on
    TypeWeight --> Added : quantity above 0 and Enter
    Added --> [*]
```

## 6. Overlay stacking

```mermaid
flowchart LR
    Z0["Billing base"] --> Z5["5 Payment"] --> Z6["6 Sale complete"] --> Z15["15 Bill history"] --> Z20["20 Weight entry"] --> Z24["24 Menu and Devices"] --> Z26["26 Customer mobile"] --> Z30["30 Toast"] --> Z40["40 Sign in"]
```

Related: [../workflows.md](../workflows.md), [../user-flows.md](../user-flows.md), [../pages/README.md](../pages/README.md).
