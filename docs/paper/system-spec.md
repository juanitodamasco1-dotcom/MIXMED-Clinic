# MixMed Clinic: Verified System Specification

Prepared for the revised academic paper, based on the checked-in implementation reviewed on 15 December 2026 (Asia/Manila).

Original authors, retained from the source paper: **Bello, Sherelyn B.; Damasco, Juanito; Malata, Julia Michelle.**

The original paper title is **Medical Record and Appointment Management System**. The implemented application name is **MixMed Clinic**. This specification is an implementation reference for revising that paper and its models; it does not attest to clinical outcomes, a production release or completed user-acceptance research.

## 1. Verified implementation and deployment status

The repository implements two independent Next.js 16.4.6 applications written in TypeScript with React 19.3.0 and Tailwind CSS. The patient portal is in `patient-portal`, normally served on development port 3000. The staff console is in `admin-console`, normally served on development port 3001. Both provide browser interfaces and their own server API routes. They share the same PostgreSQL `clinic` schema. The selected hosting design is two Vercel projects connected to a Supabase PostgreSQL database. Node.js 24.x is the configured runtime.

The browser sends same-origin HTTPS requests to its portal's server routes. Server code accesses PostgreSQL through `pg` and a parameter-binding adapter. Browsers do not connect directly to the database. The old MySQL database is a legacy import source only; the current web applications no longer use MySQL. The checked-in system is not a browser-only localStorage application. Clinical records, accounts, appointments, bulletins, sessions and notification acknowledgement timestamps persist in PostgreSQL.

The Supabase project API URL identifies the selected project; it is not a PostgreSQL connection string. Server database credentials must be configured separately and are excluded from this paper. Portal authentication uses the existing scrypt-and-session implementation, not Supabase Auth. Supabase browser API keys are not used for portal login or direct clinical-data access.

Implementation, migration/backup tools and Vercel configuration files exist locally. As of this review there is no verified live connection, completed schema migration or data import into the selected Supabase project, and no verified Vercel deployment. These remain operational steps rather than completed study results. Do not describe the system as already deployed, live or clinically accepted.

## 2. Study objective, scope and limitations

The general objective is to provide a clinic information system that stores patient medical records centrally and supports online consultation requests, controlled staff access and patient viewing of their own information. Specific implemented objectives are account registration/authentication, patient profile management, appointment request processing, chart entry and retrieval, clinic bulletin publication, unread update tracking, and security controls around sensitive operations.

The intended benefits include easier record retrieval, less dependence on paper copies and more convenient appointment requests. The code review does not establish measured reductions in waiting time, overcrowding, medical errors, treatment delays or data loss. Such outcomes require a defined evaluation method and evidence from the target clinic.

The scope is standard single-clinic workflows using modern desktop or mobile web browsers with internet access. Responsive classes are implemented, but this does not substitute for recorded device/browser acceptance testing. The system does not provide offline clinical storage, telemedicine video, insurance or external hospital integrations, automated email/SMS reminders, formal electronic prescribing or advanced personal health monitoring.

Existing medical records can be created, viewed, searched and deleted through the staff interface. Editing an existing medical record is not implemented. Provider availability schedules and cross-patient/doctor slot-capacity management are not implemented. The booking conflict check is limited to the same patient and exact date/time among Pending or Accepted requests. Full name is used as the account identifier and is case-insensitively unique within each role; separate patients with the same full name cannot currently register under the same patient role without a deliberate naming/account redesign.

Free-text prescriptions and printable consultation summaries are implemented. These are not a digitally signed prescription service, pharmacy transmission or an external e-prescribing platform. This distinction resolves the original paper's contradictory statements about prescriptions.

## 3. Roles and access boundaries

| Actor | Implemented authority | Boundary |
| --- | --- | --- |
| Visitor / prospective patient | Register an account; attempt portal sign-in; submit a clinic-issued recovery code | Cannot read patient dashboards or clinical records without a patient session |
| Patient (`users.role='patient'`) | Maintain own profile/password; request or cancel own pending appointments; view own chart entries, prescription text and attachments; read clinic bulletins; acknowledge unread sections | Server routes scope patient data and attachment access by the authenticated patient's ID |
| Clinic staff (`users.role='admin'`, manager flag 0) | Search patient registry and records; manage clinic appointments; create/delete chart entries; upload/download supported attachments; publish/pin/remove bulletins; change own password | Cannot provision staff accounts or issue patient recovery codes |
| Authorized account manager (`users.role='admin'`, `can_manage_staff=1`) | All staff functions plus ordinary-staff provisioning and patient recovery-code issuance | Issuing a recovery code requires the manager's current password; patient identity verification outside the application is a clinic responsibility |
| System/database operator | Configure hosting and secrets; migrate/import; bootstrap/reset a named manager; execute backups, guarded restores and cleanup | Uses separately held owner credentials and operational scripts, not browser admin privileges |

A staff job title is display data, not an authorization rule. Doctors and other clinical employees share the staff application role; no separate doctor-role permission matrix or assigned-patient restriction is implemented. Managers are distinguished by an explicit permission flag, not by a separate database role string. The web staff-creation endpoint creates ordinary staff and does not grant the manager flag.

The database permission group `mixmed_runtime` is a NOLOGIN group for the server's dedicated database login. It is distinct from application patient/admin roles. Its row policies authorize server access; server API checks enforce patient and staff separation. Supabase `anon` and ordinary `authenticated` browser roles have no intended clinic schema access. The `clinic` schema must remain outside the exposed Data API schema list.

## 4. Functional requirements supported by the code

| ID | Requirement and implemented behavior | Implementation evidence |
| --- | --- | --- |
| FR-01 | Register a patient with required name, birthdate, address and password, with optional health/contact fields; reject duplicate names within patient role | `patient-portal/app/api/auth/register/route.ts`; `clinic.users` |
| FR-02 | Authenticate patients and staff with full name and password; create portal-partitioned cookie sessions; support logout | Each portal's `app/api/auth/login`, `logout` and `lib/auth.ts` |
| FR-03 | Recover a patient account using a manager-issued, single-use code expiring after fifteen minutes; revoke previous sessions and outstanding codes after success | `admin-console/app/api/recovery/route.ts`; `patient-portal/app/api/auth/recover/route.ts` |
| FR-04 | Allow the patient to update own demographics, contact information, blood type, allergies and account password | Patient `app/api/profile` and `profile/password` |
| FR-05 | Submit a future consultation request by department, date, time and optional reason; serialize same-patient duplicate checks | Patient `app/api/appointments`; `lib/validation.ts` |
| FR-06 | Cancel only the authenticated patient's own Pending appointment | Patient appointment PATCH endpoint |
| FR-07 | Allow authenticated staff to manage appointment status and decline explanations and record the handler | Staff `app/api/appointments/[id]/route.ts` |
| FR-08 | Create a chart entry containing optional diagnosis, clinical notes, prescription text, vitals and one attachment; validate a linked appointment's patient; optionally complete the linked active visit atomically | Staff `app/api/records/route.ts` |
| FR-09 | Allow staff to search patients and medical records and delete a chart entry with an audit event | Staff overview/record routes and `AdminConsoleApp.tsx` |
| FR-10 | Allow patients to view/search their own history and print a consultation summary; authorize attachment downloads | Patient dashboard and attachment routes; `PatientPortalApp.tsx` |
| FR-11 | Publish categorized clinic announcements, pin/unpin and remove them; show searchable/categorized patient bulletins | Staff announcement routes; patient dashboard |
| FR-12 | Compute unread counts from record-update instants compared with per-patient last-seen instants; acknowledge sections and refresh in-app data | Patient dashboard/seen routes; `clinic.users` last-seen fields |
| FR-13 | Display staff operational counts for pending appointments, accepted visits today, patients, records and announcements | Staff overview endpoint |
| FR-14 | Restrict staff provisioning and recovery-code issuance to authorized managers | Staff provisioning/recovery routes; `can_manage_staff` checks |
| FR-15 | Provide controlled database migrations, encrypted logical exports, guarded empty-target restore/import and expired operational-data cleanup | Each portal's operational scripts; `database/legacy-mysql` exporter |

The configured department list is General Consultation, Internal Medicine, Pediatrics & Family Care, Laboratory & Diagnostics, Cardiology & Vitals, Dental & Oral Care, and Follow-Up Consultation. Date/time validation treats appointment values as Asia/Manila clinic time. Date/time text is distinct from the timezone-aware timestamps used for record creation, updates and security expiry.

Both signed-in interfaces refresh data approximately every five seconds and when the window regains focus. This is periodic in-app polling, not a websocket/Supabase Realtime subscription, push notification service or scheduled reminder mechanism.

## 5. Security controls and accurate claims

Passwords are salted with random bytes and hashed with scrypt. New/changed passwords must contain 12–128 characters and cannot be entirely whitespace. Existing non-default imported password hashes remain usable; the system does not claim that every old account has already adopted the new length rule. No default account is seeded by web requests. The first security migration disables known seeded demo passwords, and operators create or reset a named manager explicitly.

Session tokens are random 32-byte values represented in hexadecimal. Only SHA-256 digests are stored in `clinic.sessions`. Cookies are HTTP-only and same-site, and are Secure in production. Patient sessions expire after seven days; staff sessions after eight hours. Session issuance and credential changes lock the relevant user row. Password changes invalidate old sessions and unused recovery tokens within the same transaction, with an audit event. Patient recovery does not rely on name and birthdate and does not send an email/SMS code automatically.

Authentication/recovery and sensitive account operations use database-backed fixed-window limits. The helper derives separate HMAC keys for the action/window and trusted IP or normalized identifier, without storing the plaintext identity in the rate-limit table. Standard actions allow ten attempts per fifteen-minute window; registration allows five per hour and recovery actions five per fifteen minutes. Vercel-controlled forwarding information is trusted only on Vercel; elsewhere a shared fallback bucket is used unless the deployment policy is deliberately adapted. These limits mitigate abuse but do not establish complete denial-of-service protection.

API writes require the configured same origin and bounded JSON input; production origin misconfiguration fails closed. Ordinary JSON bodies are limited to 32 KiB, and attachment/chart writes have a larger bounded path. The proxy checks declared body length at 750 KiB, and handlers also enforce streamed body limits. APIs mark responses private and uncached. IDs, field lengths, dates, department values, appointment ownership and attachment types are checked on the server. Parameter values remain bound independently of SQL text.

New attachments are limited to 500 KiB and support PDF, PNG, JPEG, WebP or UTF-8 plain text with signature/encoding checks. Older supported-size files of other types can be served as inert binary downloads for compatibility. Download responses force attachment disposition and include restrictive headers. Base64 storage is an encoding choice, not encryption.

Clinical mutations and security operations use transactions and metadata-only audit events. The runtime database role can insert audit events but has no audit-read/update/delete grant. Audit entries contain actor/action/resource identifiers and creation time; they do not include clinical note content, passwords or raw session/recovery tokens. This is an application audit trail, not a claim of cryptographically tamper-proof records against a database owner.

Verified TLS is required for configured PostgreSQL connections. The application does not encrypt individual chart fields. Encrypted logical backups use authenticated AES-256-GCM with a separately held key. Provider encryption at rest, provider backup retention, secret access control, operator scheduling and live recovery drills remain deployment/clinic responsibilities. The existence of backup tools does not prove scheduled backups or successful restoration of live clinic data. No formal privacy-law, clinical-safety or compliance certification is established by the repository tests.

## 6. Data flows for corrected diagrams

Use the following model boundaries rather than the original localStorage/JSON-store diagrams. Context diagrams should represent one MixMed Clinic system boundary containing both portals, server processes and their shared database. Vercel and Supabase are infrastructure hosts, not fictitious hospital-system integration actors.

### Context-level external flows

- Patient → system: registration/sign-in credentials, own profile changes, consultation requests/cancellations, recovery code/new password and section acknowledgements. System → patient: authentication outcomes, own profile/appointment statuses, clinical history/prescriptions/attachments, clinic notices and unread counts.
- Clinic staff → system: sign-in/current-password changes, appointment decisions/decline notes, chart content/attachments, chart deletion and bulletin publication/pin/removal. System → staff: patient registry, appointments, charts, bulletin records, operational counts and mutation confirmations.
- Authorized manager → system: ordinary-staff account details and patient-ID/current-password recovery request. System → manager: provisioning result or a one-time recovery code with its expiry. The clinic conveys the code after external identity verification; there is no automated messaging integration.
- Operator → system through operational tools: target configuration, approved schema/import/bootstrap requests and backup/restore/cleanup commands. System → operator: operation results and encrypted logical exports. These operational flows should be shown separately from routine browser workflows.

### Level-one process decomposition

1. Account and session management reads/writes `users`, `sessions` and `password_reset_tokens`; rate-limit checks use `rate_limits`; relevant security changes append `audit_logs`. It returns authentication/account outcomes without returning password hashes or stored token digests.
2. Appointment request management verifies the session and patient/staff authority, reads/writes `appointments`, updates the patient's appointment acknowledgement timestamp where appropriate and appends audit metadata.
3. Clinical record management verifies staff/patient authority, reads `users` and linked `appointments`, reads/inserts/deletes `medical_records`, optionally updates a linked appointment and appends audit metadata. Attachment content is a field of the chart entry, not a separate file-table relationship.
4. Bulletin management reads/inserts/pins/deletes `announcements` and appends audit metadata for staff mutations. Patient queries expose bulletin content with author display names.
5. Notification acknowledgement and dashboard retrieval reads the last-seen fields in `users` and the update timestamps in the three content tables, computes unread counts and advances selected last-seen fields. There is no standalone notification tracker table.
6. Operational maintenance applies the checked-in schema/migration ledger and performs guarded imports/exports/cleanup with owner credentials. Backup output is an encrypted external artifact, not a new live database table.

### Detailed behavior to preserve in flowcharts/use cases

Login performs bounded input validation and rate limiting, retrieves the appropriate role's hash, verifies scrypt and issues a new portal-specific hashed session under a user-row lock. Failure returns an authentication error; plaintext credentials are not persisted.

Recovery separates manager issuance from patient use. A manager's authority and current password are checked; the selected patient's row is locked; previous codes are invalidated; a new code digest and fifteen-minute expiry are stored and audited. A patient supplies the raw code and new password; the server looks up the digest, locks the patient and token, rechecks expiry/unused state, changes the hash and invalidates sessions/codes atomically. Successful recovery returns to sign-in.

Booking validates future Manila date/time and department, locks the patient's row, checks the same patient's Pending/Accepted requests at that exact date/time, inserts Pending on success and writes an audit event. Do not insert an unimplemented doctor-availability lookup into the diagram.

Charting validates the target patient and optional appointment, checks appointment ownership and eligible status, inserts the chart and optional Base64 attachment, optionally marks the active linked appointment Done, appends audit events and commits. Any failure rolls back the compound operation. No existing-record update process should appear as an implemented path.

## 7. Database model and relationships

The current schema contains **nine tables, 74 columns and eight declared foreign keys**. The four principal clinical entities are `users`, `appointments`, `medical_records` and `announcements`; security/operational support consists of `sessions`, `rate_limits`, `audit_logs`, `password_reset_tokens` and `schema_migrations`.

All application-facing identity PKs in the four principal entities are BIGINT identity columns with an explicit 1–4294967295 range check. `audit_logs.id` is BIGINT identity without that particular range check. Identity generation is BY DEFAULT, so controlled imports can preserve existing IDs. Foreign-key account references enforce existence, not the referenced account's patient/admin role. The server implements those semantic checks.

All eight FKs use PostgreSQL's default ON UPDATE NO ACTION. Required patient references in appointments/medical records and required account references in sessions/reset tokens use ON DELETE CASCADE. Optional author/handler/staff/appointment references use ON DELETE SET NULL. `audit_logs.actor_id` and `resource_id` are logical references without FK constraints; no solid FK ERD line should be invented for them. `rate_limits` and `schema_migrations` have no FK relationship.

`users` has a unique index over `(LOWER(full_name), role)`. Other indexes support common role, patient, handler, schedule, status, author, unread listing, expiry and audit lookups. The indexes do not enforce global appointment capacity or a one-chart-per-appointment constraint. An appointment may be linked to zero or many chart entries. BEFORE UPDATE triggers set `updated_at=clock_timestamp()` on users, announcements, appointments and medical_records.

The dictionary below reproduces declared SQL types, nullability, defaults, keys and CHECK constraints. A dash in Default means no explicit SQL DEFAULT clause; it does not mean a field is required. Primary keys imply NOT NULL. TIMESTAMPTZ values represent instants; browser/clinic display timezone is a separate concern. The JSON counterpart is `docs/paper/data-dictionary.json`.

### clinic.users

Patient and clinic staff accounts, profile data, credentials and per-section notification timestamps.

| Field | PostgreSQL type | Null? | Default | Key | Description and declared constraints |
| --- | --- | --- | --- | --- | --- |
| id | BIGINT | No | GENERATED BY DEFAULT AS IDENTITY | PK | Account identifier. Application-facing identity values are limited to the unsigned 32-bit range. CHECK (id BETWEEN 1 AND 4294967295) |
| full_name | VARCHAR(120) | No | — | — | Registered full name used for sign-in. Unique case-insensitively within each role. |
| password_hash | VARCHAR(255) | No | — | — | Salted scrypt password hash; plaintext passwords are not stored. |
| role | VARCHAR(16) | No | 'patient' | — | Account role: patient or admin. All clinical staff use admin; manager authority is a separate flag. CHECK (role IN ('patient','admin')) |
| staff_title | VARCHAR(80) | Yes | — | — | Optional displayed staff job title; it grants no permission. |
| can_manage_staff | SMALLINT | No | 0 | — | Explicit account-manager permission: 0 ordinary account, 1 authorized manager. CHECK (can_manage_staff IN (0,1)) |
| birthdate | DATE | Yes | — | — | Patient date of birth. The database allows null; new patient registration requires a valid past or current date. |
| age | SMALLINT | Yes | — | — | Stored age calculated on registration/profile save; not a continuously recomputed field. CHECK (age BETWEEN 0 AND 255) |
| gender | VARCHAR(24) | Yes | — | — | Optional self-reported gender label. |
| phone | VARCHAR(32) | Yes | — | — | Optional contact telephone number. |
| address | TEXT | Yes | — | — | Optional residential address in the schema; the registration form requires an address. |
| blood_type | VARCHAR(8) | Yes | — | — | Optional blood group label. |
| allergies | VARCHAR(255) | Yes | — | — | Optional known-allergy description. |
| last_seen_announcements_at | TIMESTAMPTZ | Yes | — | — | Last time this patient acknowledged the announcements section; null means no recorded acknowledgement. |
| last_seen_appointments_at | TIMESTAMPTZ | Yes | — | — | Last time this patient acknowledged the appointment section, also advanced by their own booking/cancellation. |
| last_seen_records_at | TIMESTAMPTZ | Yes | — | — | Last time this patient acknowledged the medical-record section. |
| created_at | TIMESTAMPTZ | No | NOW() | — | Account creation instant. |
| updated_at | TIMESTAMPTZ | No | NOW() | — | Most recent account-row update instant, maintained by the PostgreSQL update trigger. |

Indexes: uq_users_name_role (LOWER(full_name), role) UNIQUE; idx_users_role (role).

### clinic.announcements

Clinic bulletin posts visible to signed-in patients.

| Field | PostgreSQL type | Null? | Default | Key | Description and declared constraints |
| --- | --- | --- | --- | --- | --- |
| id | BIGINT | No | GENERATED BY DEFAULT AS IDENTITY | PK | Announcement identifier. CHECK (id BETWEEN 1 AND 4294967295) |
| author_id | BIGINT | Yes | — | FK | Optional staff author reference. The API checks staff authority; the FK itself does not restrict the referenced role. |
| title | VARCHAR(160) | No | 'Clinic Update' | — | Bulletin headline. |
| category | VARCHAR(32) | No | 'General' | — | Bulletin category: General, Schedule, Health Advisory or Urgent. CHECK (category IN ('General','Schedule','Health Advisory','Urgent')) |
| is_pinned | SMALLINT | No | 0 | — | Pin flag: 0 unpinned, 1 pinned. CHECK (is_pinned IN (0,1)) |
| body | TEXT | No | — | — | Announcement message text. |
| posted_date | DATE | No | — | — | Display posting date. |
| created_at | TIMESTAMPTZ | No | NOW() | — | Creation instant. |
| updated_at | TIMESTAMPTZ | No | NOW() | — | Last row-change instant; updated by trigger and used for unread comparisons. |

Indexes: idx_announcements_author (author_id); idx_announcements_posted (is_pinned,created_at).

### clinic.appointments

Patient consultation requests and staff handling decisions.

| Field | PostgreSQL type | Null? | Default | Key | Description and declared constraints |
| --- | --- | --- | --- | --- | --- |
| id | BIGINT | No | GENERATED BY DEFAULT AS IDENTITY | PK | Appointment identifier. CHECK (id BETWEEN 1 AND 4294967295) |
| patient_id | BIGINT | No | — | FK | Required account reference to the requesting patient; patient role is checked by APIs. |
| handled_by | BIGINT | Yes | — | FK | Optional account reference to the staff member handling the request; staff role is checked by APIs. |
| appointment_date | DATE | No | — | — | Requested clinic consultation date. |
| appointment_time | VARCHAR(10) | No | — | — | Requested local clinic time stored as text; the API validates HH:mm and future Manila date/time. |
| department | VARCHAR(80) | No | 'General Consultation' | — | Requested clinic department. APIs validate the configured department list. |
| reason | VARCHAR(255) | Yes | — | — | Optional patient reason for requesting consultation. |
| status | VARCHAR(16) | No | 'Pending' | — | Request state: Pending, Accepted, Declined, Done or Cancelled. CHECK (status IN ('Pending','Accepted','Declined','Done','Cancelled')) |
| decline_reason | TEXT | Yes | — | — | Optional explanation displayed to the patient when declined. |
| created_at | TIMESTAMPTZ | No | NOW() | — | Request creation instant. |
| updated_at | TIMESTAMPTZ | No | NOW() | — | Last row-change instant, maintained by trigger and used for unread comparisons. |

Indexes: idx_appointments_patient (patient_id); idx_appointments_handler (handled_by); idx_appointments_schedule (appointment_date,appointment_time); idx_appointments_status (status).

### clinic.medical_records

Clinical chart entries, free-text prescriptions, vital signs and one optional attachment per entry.

| Field | PostgreSQL type | Null? | Default | Key | Description and declared constraints |
| --- | --- | --- | --- | --- | --- |
| id | BIGINT | No | GENERATED BY DEFAULT AS IDENTITY | PK | Medical-record identifier. CHECK (id BETWEEN 1 AND 4294967295) |
| patient_id | BIGINT | No | — | FK | Required patient-account reference; patient role is checked by the server. |
| staff_id | BIGINT | Yes | — | FK | Optional charting staff-account reference; staff role is checked by the server. |
| appointment_id | BIGINT | Yes | — | FK | Optional linked appointment. APIs ensure it belongs to the selected patient. |
| diagnosis | VARCHAR(200) | Yes | — | — | Optional diagnosis or consultation heading. |
| clinical_notes | TEXT | Yes | — | — | Optional clinical findings and treatment notes. |
| prescription | TEXT | Yes | — | — | Optional free-text medication/dosage notes, viewable and printable with the summary; no formal e-prescribing integration. |
| vitals_bp | VARCHAR(24) | Yes | — | — | Optional blood-pressure text. |
| vitals_temp | VARCHAR(24) | Yes | — | — | Optional temperature text. |
| vitals_weight | VARCHAR(24) | Yes | — | — | Optional body-weight text. |
| attachment_name | VARCHAR(255) | Yes | — | — | Optional original filename retained for attachment download. |
| attachment_mime | VARCHAR(100) | Yes | — | — | Optional MIME type retained for attachment validation/download. |
| attachment_data | TEXT | Yes | — | — | Optional Base64 text or a Base64 data URL; Base64 is encoding, not encryption. |
| logged_at | TIMESTAMPTZ | No | NOW() | — | Chart-entry creation/logging instant. |
| updated_at | TIMESTAMPTZ | No | NOW() | — | Last row-change instant maintained by trigger. The web application has no existing-record edit endpoint. |

Indexes: idx_records_patient (patient_id); idx_records_staff (staff_id); idx_records_appointment (appointment_id).

### clinic.sessions

Portal-specific server session records; raw bearer tokens remain only in secure browser cookies.

| Field | PostgreSQL type | Null? | Default | Key | Description and declared constraints |
| --- | --- | --- | --- | --- | --- |
| id | VARCHAR(64) | No | — | PK | SHA-256 hex digest of the random browser session token. The application enforces token format. |
| user_id | BIGINT | No | — | FK | Required owning account reference. |
| portal | VARCHAR(16) | No | — | — | Portal partition: patient or admin. CHECK (portal IN ('patient','admin')) |
| expires_at | TIMESTAMPTZ | No | — | — | Expiry instant: new patient sessions last seven days and staff sessions eight hours. |
| created_at | TIMESTAMPTZ | No | NOW() | — | Session creation instant. |

Indexes: idx_sessions_user (user_id); idx_sessions_expires (expires_at).

### clinic.rate_limits

Expiring database-backed request counters, with no foreign key to patient accounts.

| Field | PostgreSQL type | Null? | Default | Key | Description and declared constraints |
| --- | --- | --- | --- | --- | --- |
| bucket_key | CHAR(64) | No | — | PK | HMAC-SHA-256 digest over action, fixed window and either trusted IP or normalized identifier; no plaintext identity is stored. |
| attempts | INTEGER | No | — | — | Positive attempt counter incremented atomically by PostgreSQL upsert. CHECK (attempts > 0) |
| expires_at | TIMESTAMPTZ | No | — | — | Operational cleanup expiry instant; not a patient notification or clinical date. |

Indexes: idx_rate_expiry (expires_at).

### clinic.audit_logs

Append-only application audit metadata. Actor/resource identifiers intentionally have no foreign keys.

| Field | PostgreSQL type | Null? | Default | Key | Description and declared constraints |
| --- | --- | --- | --- | --- | --- |
| id | BIGINT | No | GENERATED BY DEFAULT AS IDENTITY | PK | Generated audit-event identifier; unlike core entity IDs, no unsigned-32-bit CHECK is declared. |
| actor_id | BIGINT | No | — | — | Logical acting account identifier, intentionally without a foreign key so audit evidence can outlive an account. |
| action | VARCHAR(80) | No | — | — | Server-selected operation name, such as record.create or password.change. |
| resource_type | VARCHAR(40) | No | — | — | Server-selected affected resource category. |
| resource_id | VARCHAR(80) | Yes | — | — | Optional logical resource identifier as text; polymorphic metadata, not a foreign key. |
| created_at | TIMESTAMPTZ | No | NOW() | — | Audit-event creation instant. Clinical notes, passwords and raw tokens are excluded from audit payloads. |

Indexes: idx_audit_actor (actor_id,created_at); idx_audit_created (created_at).

### clinic.password_reset_tokens

Short-lived single-use patient recovery-code digests issued by an authorized manager.

| Field | PostgreSQL type | Null? | Default | Key | Description and declared constraints |
| --- | --- | --- | --- | --- | --- |
| token_hash | CHAR(64) | No | — | PK | SHA-256 hex digest of the random single-use recovery code; raw codes are not stored. |
| user_id | BIGINT | No | — | FK | Required patient-account reference; the issuing API verifies the patient role. |
| expires_at | TIMESTAMPTZ | No | — | — | Recovery-code expiry instant; newly issued codes expire after fifteen minutes. |
| used_at | TIMESTAMPTZ | Yes | — | — | Consumption or invalidation instant. Null indicates not yet consumed, but does not itself prove the token has not expired. |
| created_at | TIMESTAMPTZ | No | NOW() | — | Recovery-code creation instant. |

Indexes: idx_reset_user (user_id); idx_reset_expiry (expires_at).

### clinic.schema_migrations

Operational migration ledger, maintained by deployment/migration commands rather than web requests.

| Field | PostgreSQL type | Null? | Default | Key | Description and declared constraints |
| --- | --- | --- | --- | --- | --- |
| version | VARCHAR(80) | No | — | PK | Unique applied migration identifier. |
| applied_at | TIMESTAMPTZ | No | NOW() | — | Migration application instant. |

### Declared foreign-key relationships

| Child field | Referenced field | Child reference | Parent has | ON DELETE | ON UPDATE |
| --- | --- | --- | --- | --- | --- |
| announcements.author_id | users.id | 0..1 | 0..many | SET NULL | NO ACTION |
| appointments.patient_id | users.id | 1 | 0..many | CASCADE | NO ACTION |
| appointments.handled_by | users.id | 0..1 | 0..many | SET NULL | NO ACTION |
| medical_records.patient_id | users.id | 1 | 0..many | CASCADE | NO ACTION |
| medical_records.staff_id | users.id | 0..1 | 0..many | SET NULL | NO ACTION |
| medical_records.appointment_id | appointments.id | 0..1 | 0..many | SET NULL | NO ACTION |
| sessions.user_id | users.id | 1 | 0..many | CASCADE | NO ACTION |
| password_reset_tokens.user_id | users.id | 1 | 0..many | CASCADE | NO ACTION |

## 8. Verification evidence and limits

A fresh local run of `node --test tests/*.test.cjs` during this review reported **129 tests passed, zero failed and zero skipped**. This is a current repository result, not the older 128-test count from an earlier review. The tests include mocked route/security checks and actual PostgreSQL WASM (PGlite) schema/transaction/privilege checks. They cover login compatibility, hashed sessions, password/recovery-code invalidation, permissions, input handling, origin/cache headers, attachment validation, transaction rollback, database configuration, logical backup encryption/import guards, migration behavior and connection-helper guards.

PGlite runs PostgreSQL locally in memory and can validate SQL, triggers, roles and row-level policies. It does not establish reachability, TLS configuration, role grants, data import success, load capacity or uptime in the selected remote Supabase project. Test fixtures contain synthetic accounts and data. The local test count does not represent recruited patients or healthcare providers.

Full clinic user-acceptance testing, responsive browser/device checks, live Supabase migration/restore drills, Vercel preview acceptance, performance benchmarking and clinical-outcome evaluation remain separate work. A formal paper must state the method, participants, instruments, test conditions and actual results before claiming those evaluations were performed. There is no evidence in this repository supporting invented survey percentages, response-time averages or clinical error-reduction statistics.

Use RAD as the consistent development framework if retaining the original paper's stated methodology: requirements planning; user/interface design; iterative construction and verification; and cutover planning. The repository supports iterative implementation and automated verification, but it does not prove that interviews, user feedback sessions or final handover already occurred. Remove the contradictory Waterfall label from the WBS if RAD is retained. Present a WBS and PERT/Gantt schedule as a plan unless dated execution records support completed-task claims; do not retain inconsistent 108-day arithmetic as a verified result.

## 9. Screen purposes for the revised screen-layout section

| Screen or area | Purpose and scope |
| --- | --- |
| Patient sign-in / registration / account recovery | Register required patient details, authenticate with name/password, or submit a clinic-issued recovery code and new password |
| Patient overview | Summarize own visits, clinical-history counts, profile health information and unread updates |
| Patient appointments | Request a department/date/time, inspect status and decline reasons, filter history and cancel a Pending request |
| Patient medical records | Search/view own diagnoses, notes, vitals and prescription text; download permitted attachments and open a printable summary |
| Patient announcements | Search/filter categorized bulletins and inspect pinned clinic notices |
| Patient profile and password controls | Edit own demographic/contact/health fields and update credentials through the implemented forms/dialogs |
| Staff sign-in | Authenticate clinical staff independently of the patient portal session |
| Staff appointments and operational counts | Triage requests, enter decline notes, mark visits complete and navigate to charting |
| Staff medical records | Create chart entries, optionally link/complete an active appointment, upload one supported file, search existing entries and delete a record |
| Staff patient registry | Search demographic summaries and navigate to that patient's chart history or chart composer |
| Staff announcements | Publish notices with category/pinning and pin/unpin/remove existing bulletins |
| Staff Access & Security | Change own staff password; authorized managers can provision ordinary staff and issue a patient recovery code after reauthentication |

Actual screenshots should be captured from the current implementation using synthetic data and should be labelled as prototype/local screens until a live deployment is verified. Screens showing a doctor availability calendar, record-edit form or automatic SMS reminder would misrepresent the current implementation.

## 10. Source traceability for the revised paper

Implementation facts above come from `README.md`, `docs/DEPLOYMENT.md`, both portal package manifests, server API routes and libraries, the two main React interface components, and the exact `database/postgres/schema.sql`. The dictionary was derived from that SQL and cross-checked for nine tables, 74 fields, eight declared foreign keys and eighteen declared secondary indexes (including the case-insensitive unique account-name index).

The source paper's literature references and claims about other healthcare systems are not implementation evidence for MixMed. Preserve the original author names, and verify the bibliographic existence, year, author list and relevance of each cited publication before treating it as a validated research reference. No new patient data, source keys, passwords, connection credentials or tokens belong in the revised paper.
