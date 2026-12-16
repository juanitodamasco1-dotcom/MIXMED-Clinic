# Deploying MixMed Clinic to Vercel and Supabase

Both portals are independent Next.js applications sharing the private `clinic` PostgreSQL schema in the selected Supabase project `ijzajozmxncqukwglzlw`. Runtime data access uses server-side `pg` connections; browsers continue using the existing portal API routes and cookie sessions.

The supplied API URL, `https://ijzajozmxncqukwglzlw.supabase.co`, identifies the project. It is not a PostgreSQL connection string and contains no database credentials. Obtain connection strings from that project's **Connect** panel. Do not paste credentials into chat or source control. No connection, remote migration or deployment is implied by the presence of these files.

## 1. Configure server connections

Use the transaction pooler for Vercel runtime connections and a direct or session-pooler connection for operational commands. Session-dependent migrations, snapshots and restores must not use the transaction pooler; the operational connector rejects its usual port `6543`. The application uses unnamed parameterized statements for compatibility with transaction pooling. See [Supabase database connections](https://supabase.com/docs/guides/database/connecting-to-postgres).

Enter these settings separately in each portal's `.env.local` for development and Vercel environment settings for deployments:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | PostgreSQL transaction-pooler URL from the selected project; server only |
| `DATABASE_SSL_CA` | Provider CA certificate in PEM format when required; escaped newlines are accepted |
| `DATABASE_CONNECTION_LIMIT` | Start with `3`; tune within the Supabase connection budget |
| `APP_ORIGIN` | Exact origin of this portal; production requires its HTTPS origin |
| `RATE_LIMIT_SECRET` | Random secret of at least 32 characters; same value in both portals |
| `NEXT_PUBLIC_ADMIN_PORTAL_URL` | Staff project's HTTPS URL, patient project only |
| `NEXT_PUBLIC_PATIENT_PORTAL_URL` | Patient project's HTTPS URL, staff project only |

Operational commands additionally require `DATABASE_MIGRATION_URL`, a direct/session URL with schema-owner permissions. Keep it out of deployed web environment variables. Copy the provider's actual hostname, port and username format, including any project-ref suffix required by the pooler. Percent-encode reserved characters in passwords.

If a connected Supabase tool is unavailable, the optional local PowerShell helper lets you enter the direct/session URL in a masked prompt, rather than chat. From the repository root run `pwsh -File scripts/connect-supabase.ps1`. It accepts only this selected project's direct hostname or pooler username suffix, checks the application's actual PostgreSQL configuration and saves only `DATABASE_MIGRATION_URL` (plus an optional public CA certificate) to the ignored `admin-console/.env.local`. Other environment values are preserved. Safe `sslmode=require`/`verify-full` hints are removed so the application's verified TLS configuration remains authoritative; insecure overrides are rejected. The helper makes no network connection and performs no migration. Runtime `DATABASE_URL` and Vercel settings are configured separately.

TLS certificate verification is always enabled. Remove `sslmode`, `ssl`, `sslcert`, `sslkey`, `sslrootcert` and `options` URL query parameters; they are rejected because `pg` URL parameters can override the verified TLS configuration. Supply a trusted provider CA using `DATABASE_SSL_CA`; do not disable certificate checks to work around a certificate error.

`APP_ORIGIN` is the current portal's scheme and hostname, optionally with a port, without a path. Configure it separately for both projects. `NEXT_PUBLIC_*` variables are visible to visitors and embedded at build time; they may contain public navigation links only. Database URLs, backup keys and recovery/session tokens must never be public.

## 2. Preserve existing MySQL records before importing

Skip this section for a fresh installation without old records. The isolated exporter is the only component retaining a MySQL dependency; the web applications use PostgreSQL.

1. Stop writes from both old portals during the migration window. Preserve an original encrypted MySQL native dump/provider snapshot and prove it can be restored into a separate MySQL database. This remains your source-system rollback copy.
2. In `database/legacy-mysql`, run `npm ci`, copy `.env.example` to `.env.local`, and set the explicit `LEGACY_MYSQL_HOST`, `LEGACY_MYSQL_PORT`, `LEGACY_MYSQL_USER`, `LEGACY_MYSQL_PASSWORD`, `LEGACY_MYSQL_DATABASE` source values. Use a read-only source account where possible. Remote sources require `LEGACY_MYSQL_SSL=true` with verified TLS; local plaintext access requires explicitly setting it to `false`.
3. Set `BACKUP_ENCRYPTION_KEY` to a cryptographically random 32-byte key encoded as canonical base64. Keep the key in a secret manager separately from the snapshot. Optionally set `BACKUP_OUTPUT` to the destination encrypted file.
4. Record the timezone in which the original MySQL application stored timestamps. Set `LEGACY_SOURCE_TIMEZONE` to an unambiguous PostgreSQL timezone name or offset for import; for example, use `Asia/Manila` only if that was the original source timezone. Do not infer it from the user's current timezone. The snapshot includes MySQL timezone metadata to help investigation, but values such as `SYSTEM` or `CST` can be ambiguous.
5. Run the read-only exporter:

   ```powershell
   npm run export
   ```

The exporter takes a consistent InnoDB snapshot of the four core clinic tables plus existing audit/migration tables. It preserves IDs, hashes, attachments and timestamp text, excludes sessions/reset tokens/rate-limit buckets, and never alters the source database. Its encrypted output is compatible with `db:restore` below. Large databases need a planned streaming migration; the bundled logical export limits its plaintext payload to 128 MiB.

## 3. Initialize or import the shared Supabase schema

Commands exist in both portal directories but operate on one shared database. Run setup once from either directory, not once per portal. Use Node.js 24.x and securely configure `DATABASE_MIGRATION_URL` for the intended project before running them.

**If importing old records**, the private `clinic` schema must be absent or empty. Do not run `db:migrate` first, since it would create tables and cause the guarded restore to refuse the target. Other Supabase-managed schemas are left alone.

Set `BACKUP_INPUT` to the encrypted legacy file, `BACKUP_ENCRYPTION_KEY` to its separately held key, `BACKUP_RESTORE_CONFIRM` to the literal `restore-empty-clinic-schema`, and `LEGACY_SOURCE_TIMEZONE` to the verified source timezone. From `admin-console` or `patient-portal`:

```powershell
npm run db:restore
npm run db:migrate
```

Restore authenticates/decrypts and validates the complete snapshot before connecting, rejects an occupied `clinic` schema, creates the checked-in PostgreSQL schema and imports whitelisted parameterized rows in dependency order. It preserves original IDs and advances identity sequences. Archived MySQL SQL is never executed. Legacy timestamps are interpreted in the explicitly supplied source timezone. PostgreSQL schema/data operations are transactional; failures roll back instead of overwriting existing objects. The source MySQL database is untouched.

**For a fresh installation without a snapshot**, run only:

```powershell
npm run db:migrate
```

The first PostgreSQL security migration disables passwords matching the known seeded demo credentials, preserves patient/clinical records and revokes old sessions. It records its migration version, so a later successful rerun does not repeat that credential reset. Imported names differing only by case for the same role violate the new uniqueness constraint and must be reconciled deliberately at the source rather than silently merged.

Set `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_NAME` and `BOOTSTRAP_ADMIN_PASSWORD` securely, then run:

```powershell
npm run admin:create
```

This creates the named clinic manager or **resets the password and revokes sessions of the existing named administrator**, granting staff-management permission. Use a 12–128 character password. Remove the bootstrap variables afterwards. No default account is seeded.

Compare source and target record counts, patient relationships, clinical text, appointment states, attachment bytes and timestamps before changing runtime connections. Test the original non-default patient hashes, new manager login, patient isolation and both portals' workflows. Keep the old system read-only until cutover validation and the source rollback plan are accepted.

## 4. Restrict database access

The schema creates a `mixmed_runtime` NOLOGIN permission group. Create a dedicated database login using the provider's secure role-management controls and grant it membership in `mixmed_runtime`. Use its provider-formatted connection string as `DATABASE_URL` in both portals. Keep migration-owner credentials separate. The runtime group has the required table/sequence privileges, does not own the schema, and cannot alter it. Operational backup/migration commands use their separately configured owner/session connection.

Apply the query timeout to the actual runtime login, rather than only the permission group: PostgreSQL role configuration settings are not inherited through group membership. For a login named `clinic_app`, run this administrative SQL through the provider's secure SQL console (replace the identifier with the actual login):

```sql
GRANT mixmed_runtime TO clinic_app;
ALTER ROLE clinic_app SET statement_timeout = '15s';
```

Recycle existing runtime connections after changing login defaults. Transaction pooling may discard connection-startup settings, so the application also sets a local statement timeout inside explicit transactions. Keep the operational owner account separate; do not apply the runtime timeout blindly to large maintenance operations.

The schema revokes public/anon/authenticated access and enables row-level security with a server-role policy. Existing server API authorization separates patients and staff. Do not add `clinic` to Supabase's exposed Data API schemas or give browser roles access. This application uses the existing scrypt/session login system, not Supabase Auth, so its user accounts are imported into `clinic.users`, not `auth.users`. See [Supabase API security](https://supabase.com/docs/guides/api/securing-your-api).

## 5. Create the two Vercel projects

| Setting | Patient project | Staff project |
| --- | --- | --- |
| Repository | MIXMED-Clinic | MIXMED-Clinic |
| Root Directory | `patient-portal` | `admin-console` |
| Framework | Next.js | Next.js |
| Install command | `npm ci` | `npm ci` |
| Build command | `npm run build` | `npm run build` |
| Output directory | Next.js default | Next.js default |
| Node.js version | 24.x | 24.x |

Each directory contains its own `vercel.json`. Set Root Directory in Vercel Project Settings, not inside `vercel.json`. Keep database-backed routes on the Node.js runtime and locate both projects' functions near the Supabase database region. Add the final HTTPS domains, then configure each project's `APP_ORIGIN` and cross-portal navigation link.

Vercel supports multiple projects from one repository and Node.js 24.x. See [Vercel monorepos](https://vercel.com/docs/monorepos) and [Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions).

Use an isolated Supabase branch/project for Preview deployments and sample data. Set `APP_ORIGIN` to the exact Preview origin being tested, or use a stable preview domain. Avoid connecting Preview builds to production patient records. Redeploy after changing build-time variables. The database pool is per function instance, so watch total connections as Vercel scales; start with a small pool. See [Vercel database connection pooling](https://vercel.com/kb/guide/connection-pooling-with-functions).

## 6. Verify a Preview before cutover

Run lint, type checks, regression tests and production builds in both portal directories. Builds use device fonts and do not download Google Fonts. Test with isolated sample accounts:

1. Registration, login, logout, profile changes and password changes; earlier sessions must become invalid after a password change.
2. Manager staff provisioning and recovery-code issuance, ordinary staff rejection, code expiry/single use and rejection of name/birthdate-only recovery.
3. Appointment requests, invalid/past-date rejection, cancellation, acceptance/decline reasons and completion.
4. Chart creation, linked appointment ownership, record searches, supported/legacy attachment downloads, uploads, printed summaries and existing deletion behavior.
5. Announcements, pinning/removal and unread status updates appearing across portals.
6. Patient isolation, origin rejection, rate-limit responses, Secure/HttpOnly cookies, private cache headers and responsive desktop/mobile layouts.
7. Imported date/time display, original ID relationships and creation of new records after identity-sequence advancement.

Release only the validated build and monitor database connections, failed logins/recovery attempts and application write errors after rollout. Do not include patient data in deployment diagnostics.

## Backups, restores and cleanup

Use provider backups as well as tested application exports. Set the operational direct/session `DATABASE_MIGRATION_URL`, a 32-byte base64 `BACKUP_ENCRYPTION_KEY`, and optional `BACKUP_OUTPUT`, then run from either portal:

```powershell
npm run db:backup
npm run db:cleanup
```

Native backups use authenticated AES-256-GCM format v3 and include private clinic records, audit data and migration markers. They exclude sessions, reset codes and rate-limit buckets. They retain timezone-qualified PostgreSQL timestamps. The default output is `backups/mixmed-<timestamp>.enc`; files are never overwritten. Keep the key separate from the files, enforce restricted OS permissions/Windows ACLs, and retain a key reference with the clinic's backup policy. Losing the key prevents recovery; possession of both key and file permits reading the records.

For a restore drill, select a separate project/database with an absent or empty `clinic` schema. Set `BACKUP_INPUT`, the matching key, `BACKUP_RESTORE_CONFIRM=restore-empty-clinic-schema` and that isolated target's `DATABASE_MIGRATION_URL`, then run:

```powershell
npm run db:restore
npm run db:migrate
```

The current checked-in schema is used; archived SQL is not executed. Confirm counts, relationships, attachments, timestamps and logins. Remove restore-specific variables afterwards. Cleanup deletes expired operational tokens/buckets, while retaining clinical records and audit logs. Schedule operational commands through your approved job runner only after configuring its secrets and retention policy; no schedule is created by these files.

TLS protects traffic in transit. Supabase encryption at rest, backup retention, access to environment settings and operational restore drills remain provider/clinic responsibilities. Logical backup/import tests use mocks and do not replace a live restore drill.

## Browser security notes

Both portals send CSP, HSTS, frame protection, no-sniff and private API cache headers. The CSP allows inline scripts for Next.js hydration and inline UI styles; third-party scripts, frames and external connections are blocked. A future nonce-based policy can remove inline-script permission when per-request rendering/hydration is coordinated. New recovery codes must be delivered privately after staff identity checks, never in announcements or logs.
