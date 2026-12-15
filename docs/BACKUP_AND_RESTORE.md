# Backup, Restore & Disaster Recovery — RasoiOS

## 1. Tenant Self-Service Backup Archive Format (Version `1.0.0`)
Each restaurant owner can generate, inspect, download, and restore a tenant-isolated `.zip` archive (`rasoios-backup-<slug>-<timestamp>.zip`):
- `manifest.json`: Schema version (`1.0.0`), `restaurantId`, `restaurantSlug`, `createdAtUtc`, entity record counts, `excludedFields` (`passwordHash`, `sessionTokens`, `verificationTokens`).
- `checksums.sha256`: SHA-256 hashes of every JSON/CSV file inside the archive for tamper/corruption verification.
- `data/*.json`: Structured JSON snapshots for `restaurant`, `settings`, `branches`, `staffMemberships`, `categories`, `menuItems`, `diningAreas`, `tables`, `tableQrTokens`, `customers`, `offers`, `orders`, `bills`, `payments`.
- `csv/*.csv`: Spreadsheet-friendly exports for `menu_items.csv`, `orders.csv`, `bills.csv`, `payments.csv`.
- `media/manifest.json`: References and inline data URIs for uploaded restaurant logo and UPI QR assets.

## 2. Safe Restore Workflow
1. Owner uploads `.zip` backup file.
2. Backend parses archive, validates `manifest.version === '1.0.0'`, verifies every SHA-256 checksum, and confirms `manifest.restaurantId === activeRestaurantId` (cross-tenant archives are rejected with `403`).
3. Backend returns a non-destructive **Restore Preview** (counts by entity + backup timestamp).
4. Upon explicit owner confirmation, backend automatically creates a **Pre-Restore Snapshot** backup of the current workspace first, then restores all tenant records inside an atomic transaction and logs the action in `audit_logs`.
5. Arbitrary user-supplied SQL is never accepted or executed.

## 3. Platform Infrastructure Disaster Recovery (Separate from Tenant Exports)
- **PostgreSQL Point-in-Time Recovery (PITR)**: Automated daily base backups + continuous WAL archiving in managed PostgreSQL (separate from free-tier hosting assumptions).
- **Object Storage Replication**: Bucket versioning and cross-region replication for uploaded logos, dish photos, and UPI QR assets.
- **RPO / RTO Targets**: RPO $\le 15$ minutes via WAL archiving; RTO $\le 2$ hours for full cluster restoration drills conducted monthly.
