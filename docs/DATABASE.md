# Database Design & ER Diagram — RasoiOS

## 1. Core Design Principles
- **Shared PostgreSQL + Explicit Tenant Ownership**: Every tenant-owned table includes `restaurant_id UUID NOT NULL` (plus `branch_id` where branch-scoped for V2 multi-outlet expansion).
- **Monetary Precision**: All prices, taxes, discounts, and totals use `DECIMAL(12, 2)` and are computed server-side via `decimal.js`.
- **Timestamps**: Stored in UTC (`TIMESTAMPTZ`) and formatted in the restaurant's configured timezone (`Asia/Kolkata` by default).
- **Database-Driven Entitlements**: Plan limits reside in `plan_entitlements`, never hardcoded.

## 2. Entity-Relationship Overview

```
users ──< restaurant_memberships >── restaurants ──1 restaurant_settings
  │                                       │
  │                                       ├──< branches
  └──1 platform_admins                    ├──1 subscriptions >── subscription_plans ──< plan_entitlements
                                          ├──< menu_categories ──< menu_items ──< item_variants / item_addons
trial_eligibility (email_hash)            ├──< dining_areas ──< tables ──< table_qr_tokens
                                          ├──< customers
                                          ├──< discounts_offers
                                          ├──< orders ──< order_items & order_status_history
                                          ├──< bills ──< bill_tax_breakdowns & payments
                                          ├──< backup_jobs / backup_metadata
                                          └──< audit_logs / notifications / support_requests
```

## 3. Key Tables & Constraints
- `users`: `id`, `normalized_email` (UNIQUE), `name`, `mobile`, `password_hash`, `email_verified_at`, `verification_token`.
- `trial_eligibility`: `normalized_email_hash` (PK), `trial_used_at`, `first_restaurant_id`, `retention_until` — survives restaurant deletion to prevent free-trial cycling.
- `restaurants`: `id`, `slug` (UNIQUE), `name`, `business_email`, `contact_number`, `address`, `city`, `state`, `postal_code`, `country`, `gstin`, `currency` (`INR`), `timezone` (`Asia/Kolkata`), `status` (`ACTIVE`, `SUSPENDED`, `PENDING_DELETION`, `DELETED`).
- `table_qr_tokens`: `id`, `restaurant_id`, `table_id`, `token` (UNIQUE opaque cryptographic string), `is_active`, `revoked_at`.
- `orders`: `id`, `restaurant_id`, `branch_id`, `table_id`, `order_number`, `idempotency_key` (UNIQUE per restaurant), `source` (`QR`, `WAITER`), `status`, `notes`, `created_at`.
- `bills` & `payments`: `bills` stores server-computed `subtotal`, `discount_amount`, `cgst_amount`, `sgst_amount`, `service_charge_amount`, `total_payable`, `payment_status`; `payments` tracks individual cash/UPI/card split tenders (`payment_method`, `amount`, `reference_id`, `status`, `verified_by_user_id`).

Full Prisma schema and SQL RLS policies are maintained in `/database/prisma/schema.prisma` and `/database/migrations/0001_rls_and_policies.sql`.
