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

### Local Literature

In the Philippines, many healthcare facilities still use manual record-keeping, which leads to inefficiencies. Dela Cruz et al. (2022) reported that manual systems result in lost records, delays in retrieving information, and inaccuracies in patient documentation, which can affect healthcare quality.

Patient information systems have been introduced to improve access to records. Santos et al. (2021) observed that digital systems allow patients to view their medical history and monitor their health conditions, supporting better communication between patients and healthcare providers.

The use of appointment scheduling systems in local healthcare institutions is also crucial. Reyes et al. (2023) found that integrating online appointment booking reduces waiting time, organizes patient flow, and enhances overall service efficiency in clinics and hospitals.

Local studies also show that digital record management improves healthcare decision-making. Garcia et al. (2020) emphasized that storing patient information digitally allows providers to quickly access accurate data, which helps in making faster and more reliable decisions.

But, some local healthcare facilities face limitations in adopting advanced systems. Torres et al. (2019) reported that lack of technical knowledge, inadequate hardware, and resistance to change are major obstacles, highlighting the need for user-friendly and accessible systems tailored to local needs.

### Local Systems

#### Electronic Medical Record System of Philippine General Hospital (PGH)

The Philippine General Hospital (PGH) utilizes an Electronic Medical Record (EMR) system to improve the management of patient information. The system allows healthcare professionals to store, retrieve, and update patient records electronically. It helps reduce paperwork, improve record accuracy, and provide faster access to patient information during consultations. The system also supports better coordination among healthcare providers. However, its implementation is mainly limited to the hospital's internal operations and may not provide direct patient access to records.

#### Community Health Information Tracking System (CHITS)

The Community Health Information Tracking System (CHITS) is a locally developed electronic health record system designed for government health centers in the Philippines. It was developed by the University of the Philippines Manila to help healthcare workers manage patient information more efficiently. The system enables electronic recording of patient data, health services, and medical histories. CHITS improves the accuracy and accessibility of health information while reducing the dependence on paper-based records. However, its features are primarily focused on community health centers and public health services.

#### KonsultaMD

KonsultaMD is a Philippine healthcare platform that provides patients with access to medical consultations and healthcare services through digital technology. The system allows users to connect with healthcare professionals and manage health-related information online. It improves accessibility to healthcare services, especially for individuals who cannot easily visit healthcare facilities. The platform demonstrates the growing adoption of digital healthcare solutions in the country. However, its primary focus is teleconsultation rather than comprehensive medical record management.

#### SeriousMD

SeriousMD is a clinic management system used by many healthcare professionals in the Philippines. It provides features such as patient record management, appointment scheduling, and clinic administration tools. The system helps doctors organize patient information and improve clinic operations. Through its digital platform, healthcare providers can access patient records and schedules more efficiently. However, some advanced features may require subscription plans that may not be accessible to all healthcare facilities.

#### RxBox Telehealth System

The RxBox Telehealth System is a local healthcare technology project developed by the University of the Philippines. It is designed to support healthcare delivery in remote areas through digital communication and patient monitoring. The system allows healthcare workers to collect and transmit patient data for medical assessment. It demonstrates the use of technology in improving healthcare accessibility and patient care. However, its primary purpose is remote health monitoring rather than complete medical record management.

### Synthesis for the MixMed Implementation

The related literature and systems provide context for organizing records and improving access. MixMed's implemented boundary is narrower than a hospital information system or a telehealth platform: it connects patient access, staff charting, appointment requests, bulletin updates, and account administration. The architecture uses server-controlled records and sessions, so records can be shared between authorized portals instead of being tied to a single browser's storage.

This design also separates system capability from observed benefit. Search and filtering are implemented, but their speed at production scale has not been benchmarked. Online requests are implemented, but reductions in waiting time have not been measured. Security mechanisms are implemented and tested locally, but live configuration and operational controls must still be verified. The diagrams and data dictionary in Chapter III describe the current code and PostgreSQL schema.

## CHAPTER III
### Model

The development of the MixMed Clinic Medical Record and Appointment Management System adopts the Rapid Application Development (RAD) model. This approach organizes the work into requirements planning, user design, construction, and cutover activities. The patient and staff interfaces are developed as working components that can be reviewed and refined as the requirements become clearer. Database design, access controls, and operational preparation are incorporated into these iterations.

The work breakdown structure in this chapter follows the same RAD framework. Its activities and dependencies provide a planning guide for the project. The schedule is an illustrative estimate, rather than a record of the actual number of days spent developing the system. The available project materials do not establish completed stakeholder interviews, user acceptance testing, clinical performance measurements, or an independent security audit. These activities must be documented when conducted.

#### Phase 1: Requirements Planning

The requirements are organized around patient access and clinic operations. Patients need to create accounts, sign in, maintain their profile, request consultation appointments, view appointment status, review their own medical history, obtain stored attachments, and read clinic announcements. Clinic staff need to review appointment requests, record acceptance or decline decisions, log clinical findings, attach laboratory or medical files, retrieve patient records, and publish announcements. Authorized account managers require additional controls for creating staff accounts and issuing patient recovery codes.

The system is designed for standard clinic workflows. Appointment requests include a preferred date, time, department, and reason. The implemented module supports request processing and status tracking, but does not include individual doctor availability calendars, automatic capacity allocation, or complex hospital scheduling. Notification requirements are met through in-application announcements, status updates, and unread badges; email, SMS, and scheduled appointment reminders are outside the implemented scope.

The non-functional requirements include persistent shared records, patient ownership checks, restricted staff-management actions, bounded input and attachment handling, protected sessions, encrypted database connections, metadata-only audit records, and recoverable backups. Responsiveness on desktop and mobile browsers is a design requirement that remains subject to browser acceptance testing. Faster retrieval and reduced waiting time are intended benefits; their magnitude requires measurements in the target facility.

#### Phase 2: User and System Design

The interface is divided into two separate web applications: the Patient Portal and the Staff and Admin Console. Each portal uses a responsive dashboard, navigation sections, forms, and modal interfaces suited to its users. The patient dashboard provides appointments, medical history, announcements, and profile controls. The staff dashboard provides appointment management, charting, patient searches, bulletin management, and account-security controls. Staff-management functions are displayed only to authorized managers.

Both applications use Next.js with React and TypeScript. Tailwind CSS and application styles provide the responsive layout and visual presentation. Browser interactions call the API routes of the current portal. The API validates input, checks the authenticated user and applicable permissions, and accesses the shared PostgreSQL database through server-side connections. Patient and clinical records are stored in the database, while browser component state manages the active view and form interaction.

The selected hosted database platform is the Supabase PostgreSQL project identified by `ijzajozmxncqukwglzlw`. The database design places application tables in a private `clinic` schema. The principal entities are users, announcements, appointments, medical records, sessions, rate-limit buckets, audit logs, password-reset tokens, and schema-migration records. Foreign keys link appointments and medical records to their patients and handling staff. Unread tracking uses the patient's last-seen timestamps and the update timestamps of the relevant records.

Database access is designed for the server applications. The `clinic` schema is excluded from exposed browser Data API schemas, and database permissions and row policies authorize the application role. Patient ownership and staff permissions are enforced in the API routes. The deployment design separates the limited runtime database role from the operational account used for schema setup, migration, backup, and recovery. The existing account system uses the application's scrypt hashes and session records rather than Supabase Auth accounts.

#### Phase 3: Construction

The construction phase implements the patient and staff interfaces, authenticated API routes, relational queries and operational tools. Iterations bring together appointment decisions, charting, attachments, announcements, unread tracking and account controls. Transactions preserve related writes and audit metadata. The following sections describe these components and their data flows.

#### Phase 4: Verification and Cutover Preparation

Code-quality checks, automated tests, isolated PostgreSQL execution and production-build checks support refinement of the implementation. Hosted configuration, source-data transfer, facility acceptance and operational handover remain activities to complete and verify before release.

{{rad}}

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

| WBS | RAD activity | Requirements and work | Expected output deliverables |
| --- | --- | --- | --- |
| 1.0 | Requirements planning | Define patient and staff workflows, scope, limitations, roles, and intended outcomes from the project materials. | Requirements specification and scope statement; stakeholder consultation records when conducted. |
| 1.1 | Requirements planning | Specify authentication, recovery, patient ownership, input limits, persistence, backup, and deployment needs. | Functional and non-functional requirements, access matrix, and acceptance criteria. |
| 2.0 | User design | Model the separate portals, API boundaries, private database, entities, and data movement. | System architecture, context and data-flow diagrams, use cases, ERD, and data dictionary. |
| 2.1 | User design | Refine responsive registration, dashboard, charting, appointment, announcement, profile, and manager interfaces. | Screen designs and working interface prototypes for review. |
| 3.0 | Construction | Implement registration, profiles, scrypt authentication, digest-backed sessions, password changes, and manager-issued recovery. | Patient account APIs, account-security interfaces, and authorization checks. |
| 3.1 | Construction | Implement appointment requests, validation, cancellation, staff decisions, reasons, and completion. | Appointment module and patient/staff status views. |
| 3.2 | Construction | Implement chart entry, patient history, search, attachments, diagnosis information, and printable stored-prescription summaries. | Medical record module, attachment endpoints, and printable summaries. |
| 3.3 | Construction | Implement clinic announcements, pinning, unread tracking, rate limits, and metadata-only audit events. | Bulletin module, unread badges, and tested security-control components. |
| 3.4 | Construction | Prepare PostgreSQL schema, read-only legacy export, guarded import, manager setup, cleanup, and encrypted backups. | Versioned schema and operational tools with migration and restore instructions. |
| 4.0 | Verification and refinement | Execute code-quality, type, functional, integration, authorization, and migration checks; resolve identified defects. | Test cases, local execution results, and corrected software components. |
| 4.1 | Verification and refinement | Measure performance, conduct browser and facility acceptance, and rehearse live backup/restore. | Performance observations, acceptance records, and restore-test evidence when completed. |
| 5.0 | Cutover preparation | Configure Supabase roles and TLS, separate Vercel environments, production domains, and operational access. | Deployment configuration and verified hosted acceptance results before release. |
| 5.1 | Cutover and handover | Validate migrated records, approve release, train authorized users, and document support and retention procedures. | Approved cutover record, user guidance, training records, and operational handover when conducted. |

The deliverables identify the work required by the study. Entries that depend on facility participation, hosted credentials, measured workloads, or production operations remain planned until their corresponding evidence is recorded.

### Time Table (Scheduling)

The timetable retains the original paper's 20 activities, predecessor relationships, and optimistic, most likely, and pessimistic estimates. Activity descriptions have been updated to the implemented PostgreSQL and two-portal scope. The estimates have not been recalibrated from observed effort. They are therefore presented as an illustrative planning model and do not report actual work dates or completed milestones.

The expected duration is calculated as ET = (OT + 4MT + PT) / 6, where OT is optimistic time, MT is most likely time, and PT is pessimistic time. The forward pass starts at day zero and uses EF = ES + ET. An activity begins when all its predecessors have finished. The backward pass determines latest start and finish offsets, and slack is LS − ES. Activities with zero slack are critical in this network.

The model assumes finish-to-start dependencies, zero lag, and sufficient resources for parallel activities. It does not include resource leveling, calendar holidays, observed development effort, or additional RAD rework cycles. The work may therefore be reorganized during implementation and review.

The resulting network has a duration of 108 estimated working days. Its two critical paths differ only at the parallel performance and security activities, 16 and 17. Both must finish before Activity 18. Activity 20 spans offsets 105–108. These values are planning estimates and are not actual completion dates.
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

Local verification includes lint checks, TypeScript checks, production builds, and automated tests for authentication, authorization, recovery, input validation, request origins, attachments, transaction behavior, database configuration, and backup handling. The local verification run on 15 December 2026 passed all 129 automated tests, with no skipped tests. Test results apply to their specified cases and environments and do not establish clinical acceptance.

PostgreSQL integration checks use a local PostgreSQL-compatible engine to execute the schema, permissions, policies, transactions, and migration queries. These checks include preservation of legacy identifiers and records, explicit timestamp interpretation, and identity-sequence advancement. They supplement mocked database tests. They do not demonstrate successful connectivity, permissions, or operational behavior in the selected live Supabase project.

Production builds were checked locally using Node.js 26, while the deployment configuration targets Node.js 24.x. The target runtime must therefore also be verified in the hosted environment. The local code and deployment configuration have been prepared for two Vercel projects. A completed live Supabase migration, public deployment, production restore drill, and clinical user acceptance have not been established at this stage.

Before cutover, the following acceptance activities remain necessary:

1. Verify the selected Supabase project, trusted TLS connection, runtime role, operational role, private-schema permissions, and deployment environment variables.
2. Compare source and target record counts, identifiers, patient relationships, clinical text, appointment states, attachment bytes, and timestamps after an isolated migration rehearsal.
3. Test both portals with representative patient, staff, and manager accounts, including cross-patient denial, restricted staff provisioning, recovery expiry, single use, and session revocation.
4. Verify booking and status workflows, unread updates, record searches, attachment handling, printable summaries, and profile changes in desktop and mobile browsers.
5. Measure retrieval and request response under a defined workload and network condition; record the equipment, dataset, procedure, and observed results.
6. Conduct user acceptance with the target facility, record findings, resolve material issues, and verify a backup restoration and source-system rollback plan before release.

Implementation of technical controls does not establish certified privacy compliance. Retention rules, authorized staff procedures, deployment access, patient-data handling, and institutional or regulatory review require separate assessment. Claims of reduced waiting time, improved clinical outcomes, complete security, or compliance certification should be made only when supported by appropriate evidence.

## REFERENCES

**Bibliographic note.** The related-literature entries are retained from the source manuscript and require verification against the cited publications before final submission. Torres et al. (2019), cited in the retained review, has no complete entry in that manuscript. The implementation references below identify the technical sources used for the revised system description.

Boonstra, A., et al. (2010). Barriers to the acceptance of electronic medical records by physicians. BMC Health Services Research, 10(231). https://doi.org/10.1186/1472-6963-10-231
Campanella, P., et al. (2016). The impact of electronic health records on healthcare quality: A systematic review and meta-analysis. European Journal of Public Health, 26(1), 60–64. https://doi.org/10.1093/eurpub/ckv122
Dela Cruz, J. M., et al. (2022). Development of a medical record management system for local healthcare facilities. International Journal of Information Systems and Technology, 6(2), 45–52.
Garcia, M. T., et al. (2020). Implementation of information systems in Philippine healthcare institutions. Philippine Journal of Information Technology, 13(1), 25–33.
Kruse, C. S., et al. (2018). The use of electronic health records to support population health: A systematic review of the literature. Journal of Medical Systems, 42(11), 214. https://doi.org/10.1007/s10916-018-1075-6
Menachemi, N., et al. (2011). Benefits and drawbacks of electronic health record systems. Risk Management and Healthcare Policy, 4, 47–55. https://doi.org/10.2147/RMHP.S12985
Reyes, P. A., et al. (2023). Appointment scheduling system for improving healthcare service efficiency. Asian Journal of Health Informatics, 8(1), 15–22.
Santos, R. L., et al. (2021). Patient information systems and healthcare accessibility in the Philippines. Philippine Journal of Health Informatics, 5(2), 30–38.
Zhao, P., et al. (2017). Web-based medical appointment systems: A systematic review. Journal of Medical Internet Research, 19(4), e134. https://doi.org/10.2196/jmir.6747

#### Implementation References

MixMed Clinic. (2026). Local source-code working tree and PostgreSQL schema, documentation revision dated 15 December 2026. Repository origin: https://github.com/juanitodamasco1-dotcom/MIXMED-Clinic. The local security and PostgreSQL revisions are the implementation baseline; publication to the repository and deployment are not asserted.

Next.js. (n.d.). App Router documentation. https://nextjs.org/docs/app

Supabase. (n.d.). Connecting to PostgreSQL. https://supabase.com/docs/guides/database/connecting-to-postgres

Supabase. (n.d.). Row level security. https://supabase.com/docs/guides/database/postgres/row-level-security

Vercel. (n.d.). Using monorepos. https://vercel.com/docs/monorepos
