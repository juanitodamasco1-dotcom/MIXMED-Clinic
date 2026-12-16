# Medical Record and Appointment Management System

## CHAPTER I
### INTRODUCTION

Medical record and appointment management systems organize patient information and consultation requests in one platform. Electronic records can support access to clinical histories, while online appointment requests can help a clinic organize its incoming workload. The literature cited in the original manuscript discusses benefits and barriers associated with electronic records and web-based scheduling (Boonstra & Broekhuis, 2010; Campanella et al., 2016; Kruse et al., 2018; Menachemi & Collum, 2011; Zhao et al., 2017). These benefits provide a rationale for the project; reductions in waiting time, medical errors, or treatment delays are not treated as measured outcomes of the present implementation.

MixMed Clinic addresses the need for a patient portal and a staff console that share the same records. Patients require a way to request consultations, monitor appointment decisions, review their own medical history, and receive clinic bulletin updates. Clinic personnel require a patient directory, appointment triage, clinical chart entry, and controlled account administration. The system supports these activities through two independent Next.js applications and server-side application programming interfaces (APIs) connected to a shared PostgreSQL database.

The current implementation has migrated its application code from the earlier MySQL/MariaDB design to PostgreSQL for the selected Supabase project. Patient and clinical data are modeled in a private schema named clinic. Persistent records and account sessions are stored on the server, rather than in browser localStorage. The planned hosting arrangement uses separate Vercel projects for the patient portal and staff console. Live database configuration, transfer of the original records, and production deployment remain separate operational activities requiring verification.

### Objectives of the Study

The general objective is to develop a medical record and appointment management system that organizes patient records, provides patients with controlled access to their histories, and supports standard clinic appointment requests through connected patient and staff portals.

The specific objectives are:

- To store patient demographics, clinical findings, prescriptions, and attachments in a shared relational database with defined keys and relationships.
- To provide patient registration, authentication, profile maintenance, password changes, and a recovery process requiring a clinic-issued, expiring code.
- To allow patients to request consultation dates and times and review acceptance, decline reasons, completion, and cancellation states.
- To allow authorized staff to search patients and medical records, create clinical entries, manage appointment decisions, and publish categorized announcements.
- To distinguish ordinary clinic staff from account managers who may create staff accounts and issue patient recovery codes.
- To track unread appointments, announcements, and clinical records using stored last-seen timestamps and periodic in-app refresh.
- To enforce server-side authorization, password hashing, session protection, input validation, request throttling, and metadata-only audit recording.
- To verify the implementation using automated checks, isolated PostgreSQL tests, and documented live acceptance checks before production use.

### Significance of the Study

**Patients.** The patient portal brings appointment requests, status decisions, clinic announcements, and personal medical history into one account. Patients can review clinical notes, recorded prescriptions and vital signs, download available attachments, and print a record summary. These features are intended to make information easier to obtain; the study does not claim a measured improvement in clinical outcomes.

**Doctors and other clinic staff.** The staff console provides a searchable patient directory and a charting form for diagnoses, clinical notes, prescriptions, vital signs, and attachments. Staff can link a chart to a patient's appointment and complete that visit in the same transaction. Clinical interpretation and prescribing decisions remain the responsibility of qualified personnel.

**Account managers and clinic operations.** Account managers have additional permission to provision staff accounts and issue recovery codes after verifying a patient's identity through clinic procedures. Staff can accept or decline appointment requests, record decline reasons, mark visits done, and maintain a bulletin. Audit events identify the actor, action, and affected resource without copying clinical content into the audit log.

### Scope and Limitations

The implemented patient scope includes registration and login; profile and password maintenance; manager-assisted account recovery; appointment requests and cancellation of pending requests; viewing personal clinical histories, prescriptions, vital signs and attachments; printable summaries; clinic announcements; and unread badges. The implemented staff scope includes appointment triage, clinical entry creation, record and patient search, record deletion, announcements, and staff password changes. Manager-only actions add staff provisioning and patient recovery-code issuance.

The software uses Next.js, React, TypeScript, Tailwind CSS, Node.js APIs, and the pg PostgreSQL driver. Both portals use the same private PostgreSQL schema. Supabase is the selected database platform, and two Vercel projects are the deployment design. The browser is a user interface; it is not the authoritative record store. Clinical files are stored as Base64 text with attachment metadata. New uploads are limited to PDF, PNG, JPEG, WebP and plain text, with a maximum decoded size of 500 KB.

The system is limited to standard clinic workflows. It does not implement provider availability calendars, appointment capacity allocation, or hospital-scale conflict resolution. It rejects duplicate active requests by the same patient for the same date and time, but does not reserve a time slot exclusively across all patients. Server-side validation rejects invalid and past appointment times using Asia/Manila time.

Existing clinical records can be created, searched, viewed, downloaded and deleted through the implemented interfaces; editing an existing clinical entry is not currently implemented. Prescription text and printable summaries are supported, but a regulated electronic prescribing or digital-signature workflow is not implemented. The system does not integrate telemedicine video, insurance databases, third-party hospital systems, wearable monitoring, SMS, email reminders, or push notifications. The in-app portals refresh periodically, approximately every five seconds while active, and refresh on focus.

Live Supabase access, source-data migration, production credential setup, target-clinic user acceptance, and a production Vercel release have not been established by the local automated tests. Database-provider encryption at rest, backup retention, restore operations, and operational access management require configuration outside the web application. The implementation is not presented as a compliance certification, clinical effectiveness study, penetration-test report, or measured performance benchmark.

## CHAPTER II
### REVIEW OF RELATED LITERATURE AND SYSTEMS

{{original-literature}}

### Synthesis for the MixMed Implementation

The related literature and systems provide context for organizing records and improving access. MixMed's implemented boundary is narrower than a hospital information system or a telehealth platform: it connects patient access, staff charting, appointment requests, bulletin updates, and account administration. The architecture uses server-controlled records and sessions, so records can be shared between authorized portals instead of being tied to a single browser's storage.

This design also separates system capability from observed benefit. Search and filtering are implemented, but their speed at production scale has not been benchmarked. Online requests are implemented, but reductions in waiting time have not been measured. Security mechanisms are implemented and tested locally, but live configuration and operational controls must still be verified. The diagrams and data dictionary in Chapter III describe the current code and PostgreSQL schema.

## CHAPTER III
### Model

{{methodology}}

### System Architecture

The patient portal and staff console are separate Next.js applications with their own navigation and same-origin API routes. Each protected API authenticates the current cookie session and applies patient ownership or staff permission checks before accessing records. Registration, login and recovery-code redemption use public endpoints with their own validation and request limits. The applications share PostgreSQL tables in the private clinic schema through verified TLS database connections. Unnamed parameterized queries and small connection pools support the intended Supabase transaction-pooler runtime arrangement. Operational migrations and backups use a separate direct or session connection.

{{architecture}}

### Context Diagram

The context diagram represents MixMed as one process with three user roles: patient, clinic staff, and account manager. An account manager is a staff member with additional account-administration permission. Level 1 decomposes the system into its implemented processes and internal stores. The following diagrams refine appointment management through Levels 2 and 3.

{{context}}

### Data Flow Diagram (Level 1)

{{dfd-level1}}

### DFD Explosion (Level 2)

{{dfd-appointment}}

### DFD Explosion (Level 3)

The decomposition of process 2.2 makes explicit the appointment-store read used for its duplicate check, along with the patient identity read, pending appointment write, and audit metadata write shown or implied in Level 2.

{{dfd-level3}}

### UML Use Case Diagram

Patients use their own records and appointment functions. Staff use the clinic-wide operational functions. Account managers inherit staff operations and add staff provisioning and recovery-code issuance. Both portals authenticate through the application's own scrypt-password and database-session system. Supabase Auth user accounts and browser API keys are not used for portal login.

{{usecase}}

### Entity Relationship Diagrams

The database contains nine tables. The four core tables are users, appointments, medical_records and announcements. Five supporting tables are sessions, password_reset_tokens, rate_limits, audit_logs and schema_migrations. The diagrams separate the core clinical relationships from access and operational data to keep the relationships readable.

The users table holds both patients and staff. The role column contains patient or admin; can_manage_staff is a separate 0/1 permission flag for account managers. An appointment has one required patient and an optional handling staff member. A medical record has one required patient, an optional staff author and an optional linked appointment. An announcement may reference its staff author. Sessions and recovery tokens reference a user. Audit actor and resource identifiers are logical metadata references rather than declared foreign keys; rate-limit buckets and migration versions have no user foreign key.

{{erd-core}}
{{erd-support}}

### Data Dictionary

Table definitions below follow database/postgres/schema.sql. All application tables belong to the clinic schema. BIGINT identity identifiers preserve the original MySQL unsigned identifier range for the core entities; audit identifiers are BIGINT without that range check. TIMESTAMPTZ stores timezone-aware timestamps. Nullable fields are explicitly distinguished from required fields. Password and token columns contain hashes or digests, not plaintext credentials.

Unread state is stored in users.last_seen_announcements_at, users.last_seen_appointments_at and users.last_seen_records_at. Queries compare these values with the corresponding updated_at timestamps. There is no separate notification-tracker table and no count-based authoritative badge store. PostgreSQL triggers update updated_at when users, appointments, announcements or clinical entries change.

{{dictionary}}

### Security and Transaction Design

The application hashes passwords using scrypt with a random salt and constant-time comparison. New or changed passwords must contain 12–128 characters and cannot consist entirely of whitespace. Existing non-default password hashes can be retained during data import. Session cookies are HTTP-only, same-site and Secure in production. The database stores SHA-256 session-token digests, with a seven-day patient lifetime and an eight-hour staff lifetime. Login rotates the current session; password changes and recovery revoke previous sessions and invalidate unused recovery codes.

Recovery requires an authorized manager to re-enter the current password and issue a single-use code after the patient's identity has been checked through clinic procedures. Codes are valid for 15 minutes, are stored as SHA-256 digests, and are revalidated under row locks before a reset is committed. Name and birthdate alone cannot reset an account. Row-lock ordering and conditional updates protect password changes and recovery against concurrent stale verification.

Database-backed request limits use separate HMAC-derived IP and account buckets. Production configuration requires a server-only rate-limit secret. API mutations enforce the configured portal origin and bounded JSON input. Identifiers, dates, text lengths, Base64 encoding, attachment size and file signatures are validated on the server. Patient attachment downloads check record ownership; legacy file types are forced to binary downloads with restrictive headers.

Appointment changes, chart creation and linked completion, profile edits, bulletin mutations, account provisioning and password recovery use transactions with audit metadata. A failed audit write rolls back the associated protected mutation. Transaction-local query and lock timeouts limit stalled writes. The private schema revokes browser-role access and enables row-level security with a server-role policy. The dedicated runtime login receives limited privileges through mixmed_runtime; patient-versus-staff authorization remains the responsibility of the server APIs.

### Work Breakdown Structure and Deliverables

{{wbs}}

### Time Table (Scheduling)

{{schedule-intro}}
{{schedule-table}}
### PERT/CPM

{{schedule-network}}
### Gantt Chart

{{schedule-gantt}}

### Screen Layouts and Interface Functions

The interface uses responsive cards, forms, filters and tabbed views. The following layouts are illustrative wireframes of the implemented modules, not captured production screens or sample patient records. They describe placement and purpose without implying that a live deployment has been completed.

{{wireframes}}

**Patient interface.** The authentication area offers login, registration and account recovery. Once authenticated, patients navigate overview, announcements, appointments, medical records and profile sections. The appointment form collects department, future date and time, and reason; the history lists staff decisions and decline notes. Medical history displays clinical information, prescriptions, vital signs, attachment links and a printable summary. Profile and password controls update account details.

**Staff interface.** The console presents operational counts, appointment filters and triage controls, a clinical record composer and archive, an announcement editor, and the patient directory. Staff can open a patient's history or begin a chart from the directory or appointment queue. Staff Access and Security provides password changes. Account-manager permission additionally exposes staff provisioning and recovery-code issuance. Clinical job titles do not by themselves grant manager permission.

### Verification Results and Remaining Acceptance Work

{{verification}}

## REFERENCES

**Bibliographic note.** The related-literature entries are retained from the source manuscript and require verification against the cited publications before final submission. Torres et al. (2019), cited in the retained review, has no complete entry in that manuscript. The implementation references below identify the technical sources used for the revised system description.

{{references}}
