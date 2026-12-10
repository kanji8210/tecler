# TECLER: users, departments and access rights

10 December 2026 · Dennis

TECLER's access model follows Odoo's idea of **access rights per app**: every module (POS, Inventory, Settings, and later Procurement, CRM...) has its own access levels, a **role** is just a preset of those levels, and the owner can change any one app for any one person. On top of that, every person is tied to **branches** and a **department**, and every sensitive change goes to an **audit log** nobody can edit.

This is built (December 2026): see `packages/platform/src/access.ts`, `modules/settings` and the screens under Settings.

## Roles

The owner is the admin. A shop can have several owners (for example business partners), and it can never be left without one.

| Role | Who it's for | Branches | Till limits (default) |
| --- | --- | --- | --- |
| Owner | Full control: KRA/eTIMS, billing, payment keys, staff | All | No limit |
| Manager | Runs one or more branches: staff, prices, stock, reports, approvals | Assigned | 50% discount, KES 50,000 refund |
| Supervisor | Floor lead: approves voids, refunds and big discounts; opens and closes shifts | Assigned | 20%, KES 10,000 |
| Cashier | Sells, takes payments, small discounts | Assigned | 5%, no refunds |
| Stock clerk | Receives deliveries, stock takes, transfers. No selling | Assigned | None |
| Accountant | Read-only sales, tax, eTIMS invoices and exports. No till | All | None |

## Access levels per app

Every app has the same five levels: **No access < View only < User < Manager < Administrator**. Each module says what each level means and which role gets which level by default.

| App | View only | User | Manager | Administrator |
| --- | --- | --- | --- | --- |
| POS | See sales and reports | Sell, take payments, discounts within limit | Void, refund, change prices at the till, approve over-limit actions | Till and receipt settings |
| Inventory | See products and stock (no costs) | Receive, stock take, transfer | Create products, edit prices and costs, adjust stock | Inventory settings |
| Settings | — | — | Manage staff and departments in their own branches | Everything, incl. eTIMS, payment keys, billing |

Default levels by role:

| App | Manager | Supervisor | Cashier | Stock clerk | Accountant |
| --- | --- | --- | --- | --- | --- |
| Dashboard | User | User | View | View | View |
| POS | Manager | Manager | User | No access | View |
| Inventory | Manager | User | View | User | View |
| Settings | Manager | No access | No access | No access | No access |

Example: to let a cashier also receive deliveries, open their user page and set Inventory to "User". No new role needed.

## Who may grant what

- Owners can do anything, except remove or downgrade the last active owner.
- Managers can add and edit staff, but only below themselves: they can't create owners or managers, can't edit an owner, can't give more access in an app than they have, and can only assign the branches they work in.
- Nobody can change their own role.

## Departments

Departments form a tree (e.g. Sales floor / Night shift) with an optional manager. New shops start with Management, Sales floor, Stores and Accounts. The owner can add more.

## Till PIN and limits

Each person can have a 4 to 6 digit till PIN (stored hashed with scrypt) for quick switching on a shared till, and personal discount and refund limits that override the role default. Supervisor approval at the till uses these PINs and limits (next step for the POS module).

## Plans

| Plan | Staff (excluding owners) | Branches | Custom roles |
| --- | --- | --- | --- |
| Duka | 3 | 1 | No |
| Biashara | 25 | 5 | No |
| Supermarket | Unlimited | Unlimited | Yes (later) |

## Audit log

Shop creation, users added, access changes, departments, integration changes and connection tests are logged with who, when and what. A database trigger refuses updates and deletes on the log.

## Integrations

Owners connect their own accounts under Settings > Integrations: M-Pesa (Daraja), Pesapal (cards, Airtel Money, M-Pesa), card terminal (PDQ), KRA eTIMS (OSCU) and SMS (Africa's Talking). WhatsApp and Airtel Money direct are listed as coming soon. Keys are encrypted with AES-256-GCM before they are saved, are shown only as the last 4 characters, and "Test connection" checks them by requesting an access token from the provider (nothing is charged).
