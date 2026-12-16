# MixMed Clinic

Two independent Next.js portals share a private PostgreSQL database in the selected Supabase project (`ijzajozmxncqukwglzlw`). The public project URL is `https://ijzajozmxncqukwglzlw.supabase.co`; server-side PostgreSQL connection strings must be configured separately.

| Application | Directory | Development address |
| --- | --- | --- |
| Patient portal | `patient-portal` | `http://localhost:3000` |
| Staff console | `admin-console` | `http://localhost:3001` |

Patients can register, manage their profile, request/cancel appointments, view medical history and prescriptions, print summaries, download attachments, read announcements and track unread updates. Clinic staff can manage appointments, chart visits with vitals and attachments, search patients and records, and publish announcements. Authorized account managers can provision staff and issue patient recovery codes.

## Setup

Use Node.js 24.x. Both applications now use PostgreSQL through `pg`; the old MySQL schema is retained only as a migration reference. Neither application starts a database service, creates tables during requests or seeds default accounts.

1. Copy each portal's `.env.example` to its own `.env.local`. Configure `DATABASE_URL` with a Supabase transaction-pooler connection for the shared project, an exact `APP_ORIGIN` for each portal and a shared random `RATE_LIMIT_SECRET`. Database TLS certificate verification remains enabled. Never put database credentials in `NEXT_PUBLIC_*` variables.
2. Run `npm ci` in each portal directory.
3. For existing MySQL records, export an encrypted snapshot with the isolated tool in `database/legacy-mysql`, then import it into an empty private `clinic` schema using `npm run db:restore`. **Do not run `db:migrate` first when importing: restore creates the schema.** Record the original MySQL timestamp timezone and set `LEGACY_SOURCE_TIMEZONE` during import. No source records are changed.
4. Set a direct/session connection as `DATABASE_MIGRATION_URL` in the operational environment. From either portal, run `npm run db:migrate` once for the shared database. For a fresh installation without imported records, this command creates the schema. It disables known seeded demo passwords, preserves records and revokes old sessions on the first security migration.
5. Set `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_NAME` and `BOOTSTRAP_ADMIN_PASSWORD` securely, then run `npm run admin:create`. This creates an authorized clinic manager, or resets the existing named administrator's password and grants staff-management permission. Remove these bootstrap variables afterwards. There is no default login.
6. Create a limited database login and grant it the schema's `mixmed_runtime` role; use that login in both runtime `DATABASE_URL` values. Keep the schema-owner connection out of the deployed web environment. Run `npm run dev` in each portal directory.

Follow the [deployment and migration guide](docs/DEPLOYMENT.md) for the exact sequence, environment variables, data validation and restore testing. Adding the configuration files does not by itself connect to Supabase, migrate existing data or deploy either portal.

## Security and recovery

- Passwords use salted scrypt hashes. New or changed passwords require 12–128 characters. Imported non-default hashes remain usable.
- Session cookies are HTTP-only, same-site and Secure in production. Only SHA-256 token digests are persisted. Changing/recovering a password revokes previous sessions.
- Authentication and recovery use database-backed rate limits. API writes require the current portal's origin and bounded JSON input. API responses are private and uncached.
- Ordinary clinic staff cannot create staff accounts or issue recovery codes. `can_manage_staff` is an explicit permission, separate from a job title.
- A manager verifies the patient's identity outside the application, then opens **Staff Access & Security → Patient Account Recovery**, enters the patient's ID and reauthenticates. The patient enters the resulting single-use code and a new password in **Account Recovery**. Codes expire in 15 minutes. Name and birthdate alone cannot reset an account.
- Metadata-only audit events exclude clinical content, passwords and raw reset/session tokens.
- New attachments support PDF, PNG, JPEG, WebP and plain text up to 500 KB. Existing other file types remain downloadable as forced binary attachments.
- Data lives in the private `clinic` schema. Keep it out of Supabase's exposed Data API schemas. Schema privileges and row policies authorize the server database role; the existing server APIs enforce patient and staff access. Browser Supabase API keys and Supabase Auth are not used for portal login.

The PostgreSQL schema is in `database/postgres/schema.sql`, with operational copies in each portal's `scripts` directory. Existing chart editing and doctor availability scheduling are separate features not added by this security update.

## Verification

From either portal directory:

```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

The regression suite covers authentication, authorization, sessions, recovery, validation, transaction rollback, headers, origin checks, database configuration, backup encryption and guarded imports. Mocks verify query behavior; live database and browser acceptance checks remain necessary before using a deployment with patient data.

## Vercel

Create two projects from this repository with Root Directories `patient-portal` and `admin-console`. Both connect to the same Supabase PostgreSQL project using server-only `DATABASE_URL` values. Set public cross-portal links to the deployed HTTPS domains.

Use the [deployment guide](docs/DEPLOYMENT.md) to configure production and preview environments, import records safely, create a manager and perform backup/restore drills.

## Appointment schedule suggestions

Staff can accept the original request or suggest an alternative date and time. A suggestion remains pending until the patient approves it. Approval confirms the suggested schedule; declining the suggestion clears it and leaves the request pending for another staff suggestion. Existing declined appointment history is preserved.

After updating either portal, run `npm run db:migrate` from a portal directory before starting the updated apps. This adds the nullable `suggested_date` and `suggested_time` columns without changing existing appointments.

## Email sign-in

Both portals sign in using an email address and the existing password. Registration and staff creation require an email; display names remain on clinical records. This does not add Google OAuth, OTP, or email verification. Addresses are normalized to lowercase and unique within each portal role. Existing imported accounts can keep a null email until the clinic assigns the correct address; such accounts cannot sign in by name. Apply the updated PostgreSQL schema before deploying the email-login UI, and assign existing accounts their real login emails using an authorized database operator. No password change is required.
