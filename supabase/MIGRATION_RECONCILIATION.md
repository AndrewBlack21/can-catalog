# CAN Catalog — migration reconciliation

**Checked:** 2026-12-01  
**Remote project:** `dbuyztejngqykgfmmtvr`  
**PostgreSQL:** 17.12  
**Repository branch:** `security/hardening`

## Safety boundary

This review used read-only queries against the remote database. No remote migration was applied, repaired, deleted, or renamed. No production data was exported. All migration experiments run in disposable local PostgreSQL 17 containers with synthetic fixtures.

## Migration ledger comparison

The remote ledger contains four entries:

| Remote version | Remote name | Repository equivalent |
|---|---|---|
| `20261117174505` | `cloudinary_product_media` | Exact local version and name |
| `20261128160716` | `seasonal_theme_settings` | `202611280001_seasonal_theme_settings` |
| `20261128163052` | `seasonal_theme_customization_v2` | `20261128163000_seasonal_theme_customization` |
| `20261128163214` | `allow_custom_seasonal_theme` | `20261128163100_allow_custom_seasonal_theme` |

The three seasonal migrations have different version/name identifiers in Git, but their recorded DDL corresponds to the local definitions. The customization and allow-custom files differ only by explanatory comments. Do not repair or rewrite these remote versions until a complete baseline strategy is approved.

The repository contains 24 migration files. The remote ledger has one exact version match, three semantic seasonal equivalents, and no ledger entries for the other 20 repository migrations. This is a history mismatch, not proof that all 20 SQL files should be replayed: several of their effects already exist remotely.

## Remote schema findings

The remote public schema has 12 application tables, all with RLS enabled. Campaign tables exist and their columns, constraints, and policies match the local reconciliation migration. The campaign migration is therefore intended to make a fresh local reset reproduce the deployed campaign schema; on the current remote database, its `CREATE TABLE IF NOT EXISTS` statements would leave existing rows and definitions in place while refreshing the named policies.

Observed application data counts (counts only; no row contents exported):

- products: 100
- product_images: 154
- product_print_details: 84
- sales: 13
- sale_items: 47
- can_expenses: 29
- filament_types: 8
- campaigns: 1
- campaign_products: 6
- categories: 10
- catalog_admins: 1
- site_seasonal_settings: 1

### Historical migration effects and drift

Most historical table and column changes are present remotely, including filament types, print details/duration, product media metadata, sales, expenses, featured order, sales count, Cloudinary fields, seasonal settings, and the InfinitePay URL column.

The inspection also found specific differences that must not be hidden by a blanket migration repair:

1. The initial migration defines `public.set_updated_at()` and a `products_set_updated_at` trigger. Neither is present remotely.
2. The InfinitePay URL validation migration defines `products_infinitepay_url_host_check`. That constraint is absent remotely. A read-only check found zero existing non-null URLs that violate the intended HTTPS host pattern.
3. The old `product-images` Storage bucket is absent remotely. The old bucket-size/MIME migrations therefore do not describe the current Cloudinary media arrangement and their UPDATE statements would be no-ops against that missing bucket.
4. The sales calculation migration (`202611300001`) is not represented in the remote ledger and its calculation functions/triggers are absent remotely.
5. The audit/authorship migration (`202611300002`) is pending: `audit_logs` and the new authorship/updater columns are absent.
6. The grants hardening and anonymous column restrictions (`202611300003` and `202611300004`) are pending. The current remote table ACLs are broader than the intended least-privilege matrix, although RLS is enabled.
7. The current remote `is_catalog_admin()` is already SECURITY INVOKER with an empty search path. The hardening migration standardizes this definition.

## Safe test environment

The CI workflow now has a dedicated PostgreSQL 17 job that:

1. Applies the existing migration chain through `202611300001`.
2. Inserts synthetic, anonymized records into products, sales, sale_items, expenses, and the admin registry.
3. Applies migrations `202611300002` through `202611300004` only after those records exist.
4. Verifies row preservation, historical authorship values, updater attribution, audit snapshots, and sale totals.
5. Runs the existing database security test suite.

This is a disposable isolated test database, not a byte-for-byte production clone. It intentionally contains no customer or production data.

## Decision still required before remote reconciliation

Do not run `supabase db push`, `supabase migration repair`, or `db pull` against the production project as a shortcut. A safe remote reconciliation still requires:

1. A verified full backup of the remote database and a restore check.
2. A reviewed schema baseline generated from the live remote schema without applying it to production.
3. A sanitized, representative data copy for migration testing (or an explicitly approved staging project).
4. A migration-by-migration plan distinguishing: already-present effects, intentionally retired Storage changes, missing historical objects, and the four new security migrations.
5. A final dry-run and explicit approval before any production DDL or migration-ledger changes.

**Current state:** remote database unchanged; repository tests and local migration experiments only.
