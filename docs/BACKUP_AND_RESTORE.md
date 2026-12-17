# Backup & Restore - RasoiOS

## Restaurant backups (self-service)
An owner can create, download, preview and restore a `.zip` for their own restaurant only (`rasoios-backup-<slug>-<date>.zip`):
- `manifest.json` - version `1.0.0`, restaurant id/slug, time, record counts, excluded fields
- `checksums.sha256` - SHA-256 of every file
- `data/*.json` - restaurant, settings, branches, staff memberships, categories, menu items, dining areas, tables, QR tokens, customers, offers, orders, bills, payments
- `csv/*.csv` - spreadsheet exports (menu items, orders, bills, payments)

**Where the file is kept:** Supabase Storage bucket `rasoios-backups` at `<restaurantId>/<backupId>.zip` (or `data/backups/` on your PC without Supabase). The app state only stores the backup's id, time and checksum.

## Safe restore
1. Upload the ZIP -> server verifies version, every checksum, and that the archive belongs to this restaurant.
2. Server shows a preview (counts per table).
3. On confirmation it first saves a **pre-restore snapshot** of the current data, then replaces that restaurant's records in a single state update (all-or-nothing) and writes an audit log entry.
4. No user-supplied SQL is ever executed.

## Platform-level backup (you, the operator)
The whole platform lives in Supabase. Use Supabase's own project backups (Dashboard -> Database -> Backups; daily backups and point-in-time recovery depend on your Supabase plan) and, for the free plan, occasionally export the `rasoios_app_state` row.
