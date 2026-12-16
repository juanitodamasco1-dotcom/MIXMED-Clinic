# CHAPTER III
# METHODOLOGY AND SYSTEM DESIGN

## 3.1 Development Model

The development of the MixMed Clinic Medical Record and Appointment Management System adopts the Rapid Application Development (RAD) model. This approach organizes the work into requirements planning, user design, construction, and cutover activities. The patient and staff interfaces are developed as working components that can be reviewed and refined as the requirements become clearer. Database design, access controls, and operational preparation are incorporated into these iterations.

The work breakdown structure in this chapter follows the same RAD framework. Its activities and dependencies provide a planning guide for the project. The schedule is an illustrative estimate, rather than a record of the actual number of days spent developing the system. The available project materials do not establish completed stakeholder interviews, user acceptance testing, clinical performance measurements, or an independent security audit. These activities must be documented when conducted.

## 3.2 Phase 1: Requirements Planning

The requirements are organized around patient access and clinic operations. Patients need to create accounts, sign in, maintain their profile, request consultation appointments, view appointment status, review their own medical history, obtain stored attachments, and read clinic announcements. Clinic staff need to review appointment requests, record acceptance or decline decisions, log clinical findings, attach laboratory or medical files, retrieve patient records, and publish announcements. Authorized account managers require additional controls for creating staff accounts and issuing patient recovery codes.

The system is designed for standard clinic workflows. Appointment requests include a preferred date, time, department, and reason. The implemented module supports request processing and status tracking, but does not include individual doctor availability calendars, automatic capacity allocation, or complex hospital scheduling. Notification requirements are met through in-application announcements, status updates, and unread badges; email, SMS, and scheduled appointment reminders are outside the implemented scope.

The non-functional requirements include persistent shared records, patient ownership checks, restricted staff-management actions, bounded input and attachment handling, protected sessions, encrypted database connections, metadata-only audit records, and recoverable backups. Responsiveness on desktop and mobile browsers is a design requirement that remains subject to browser acceptance testing. Faster retrieval and reduced waiting time are intended benefits; their magnitude requires measurements in the target facility.

## 3.3 Phase 2: User and System Design

The interface is divided into two separate web applications: the Patient Portal and the Staff and Admin Console. Each portal uses a responsive dashboard, navigation sections, forms, and modal interfaces suited to its users. The patient dashboard provides appointments, medical history, announcements, and profile controls. The staff dashboard provides appointment management, charting, patient searches, bulletin management, and account-security controls. Staff-management functions are displayed only to authorized managers.

Both applications use Next.js with React and TypeScript. Tailwind CSS and application styles provide the responsive layout and visual presentation. Browser interactions call the API routes of the current portal. The API validates input, checks the authenticated user and applicable permissions, and accesses the shared PostgreSQL database through server-side connections. Patient and clinical records are stored in the database, while browser component state manages the active view and form interaction.

The selected hosted database platform is the Supabase PostgreSQL project identified by `ijzajozmxncqukwglzlw`. The database design places application tables in a private `clinic` schema. The principal entities are users, announcements, appointments, medical records, sessions, rate-limit buckets, audit logs, password-reset tokens, and schema-migration records. Foreign keys link appointments and medical records to their patients and handling staff. Unread tracking uses the patient's last-seen timestamps and the update timestamps of the relevant records.

Database access is designed for the server applications. The `clinic` schema is excluded from exposed browser Data API schemas, and database permissions and row policies authorize the application role. Patient ownership and staff permissions are enforced in the API routes. The deployment design separates the limited runtime database role from the operational account used for schema setup, migration, backup, and recovery. The existing account system uses the application's scrypt hashes and session records rather than Supabase Auth accounts.

## 3.4 Phase 3: Construction

### 3.4.1 Accounts, Profiles, and Recovery

The patient account module implements registration, login, profile updates, and password changes. Age is calculated from the birthdate, and profile details include contact information and relevant health information. New or changed passwords must contain 12 to 128 characters. Passwords are stored as individually salted scrypt hashes. Existing non-default password hashes can be retained during migration.

Sessions use random tokens in HTTP-only, same-site cookies, with the Secure attribute enabled in production. The database stores token digests. Password changes and recovery revoke prior sessions. Authentication and recovery requests are subject to database-backed rate limits. Mutating API requests also require the current portal's origin and bounded request input.

Account recovery requires an authorized manager to verify the patient's identity outside the application and reauthenticate before issuing a recovery code. The patient submits that code and a new password through the recovery interface. Codes expire after 15 minutes and are single-use. A patient's name and birthdate alone do not authorize a password reset. The permission to create staff accounts or issue recovery codes is recorded separately from a staff member's job title.

### 3.4.2 Appointments

The appointment module allows patients to request a department, date, and time and provide a consultation reason. Server validation rejects invalid dates, past selections, and invalid identifiers. Patients can cancel pending requests. Staff can accept or decline requests, supply a decline reason, and mark completed visits as done. When a medical record is linked to an appointment, the API verifies its relationship to the selected patient and performs the relevant writes within a transaction.

### 3.4.3 Medical Records and Attachments

Staff can create clinical record entries containing diagnosis information, clinical notes, prescription text, and vital signs. The patient can review their own record history, search displayed entries, download available attachments, and print a record or prescription summary. The current chart workflow supports creation, retrieval, search, and controlled deletion. Editing an existing chart is outside this implementation.

New attachments are limited to PDF, PNG, JPEG, WebP, and plain-text files within the application's 500 KB limit, equivalent to 500 × 1,024 bytes. Attachment type, encoded content, and decoded size are checked before storage. Existing other file types can be retrieved as forced binary downloads. Base64 is a storage representation and does not encrypt the file. Access checks and protected database connections are therefore required independently of that encoding.

Prescription text is retained as part of the clinical record and can appear in a printable summary. The module does not generate digitally signed prescriptions or transmit prescriptions to pharmacies. These limits also apply to the project activity named Diagnosis and Printable Prescription Summaries in the timetable.

### 3.4.4 Announcements, Unread Updates, and Audit Records

Staff can publish categorized announcements, pin notices, and remove outdated posts. The patient portal retrieves updates periodically and calculates unread badges from database timestamps. Appointment decisions and newly available medical records are reflected in the same in-application update process.

Auditable mutations record the acting user, action, resource type, resource identifier, and time. Clinical narratives, passwords, and raw recovery or session tokens are excluded from the audit metadata. These records support review of application activity but do not constitute a completed independent security audit.

### 3.4.5 Database Migration and Operational Tools

The current implementation migrates the application from MySQL/MariaDB storage to PostgreSQL. A separate read-only exporter prepares an authenticated, encrypted snapshot of the original clinic tables. The import process verifies the snapshot, requires an empty private target schema, and inserts whitelisted values in relationship order. Existing identifiers, password hashes, attachments, and clinical relationships are preserved, and identity sequences are advanced before new records are created. The source timestamp timezone must be specified explicitly when importing legacy timestamps.

Schema setup, authorized manager creation, expired-token cleanup, and encrypted backup and restore are explicit operational commands. They do not run automatically during ordinary web requests. The first PostgreSQL security migration revokes previous sessions and disables passwords matching the known seeded demonstration credentials while preserving clinical records. The source database remains unchanged by the export process.

## 3.5 Phase 4: Verification and Cutover Preparation

Local verification includes lint checks, TypeScript checks, production builds, and automated tests for authentication, authorization, recovery, input validation, request origins, attachments, transaction behavior, database configuration, and backup handling. A recorded local verification checkpoint reported 128 passing automated tests. Test results apply to their specified cases and environments and do not establish clinical acceptance.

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

## 3.6 Work Breakdown Structure, Requirements, and Deliverables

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

## 3.7 Illustrative PERT/CPM Timetable

The timetable retains the original paper's 20 activities, predecessor relationships, and optimistic, most likely, and pessimistic estimates. Activity descriptions have been updated to the implemented PostgreSQL and two-portal scope. The estimates have not been recalibrated from observed effort. They are therefore presented as an illustrative planning model and do not report actual work dates or completed milestones.

The expected duration is calculated as ET = (OT + 4MT + PT) / 6, where OT is optimistic time, MT is most likely time, and PT is pessimistic time. The forward pass starts at day zero and uses EF = ES + ET. An activity begins when all its predecessors have finished. The backward pass determines latest start and finish offsets, and slack is LS − ES. Activities with zero slack are critical in this network.

The model assumes finish-to-start dependencies, zero lag, and sufficient resources for parallel activities. It does not include resource leveling, calendar holidays, observed development effort, or additional RAD rework cycles. The work may therefore be reorganized during implementation and review.

| ID | Activity | PRED | OT | MT | PT | ET | ES | EF | LS | LF | Slack | Critical |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Requirements review and scope definition | — | 4 | 7 | 10 | 7 | 0 | 7 | 0 | 7 | 0 | Yes |
| 2 | Two-portal architecture planning | 1 | 4 | 6 | 8 | 6 | 7 | 13 | 7 | 13 | 0 | Yes |
| 3 | Non-functional and security requirements | 1 | 3 | 5 | 7 | 5 | 7 | 12 | 8 | 13 | 1 | No |
| 4 | Requirements documentation | 2, 3 | 3 | 5 | 7 | 5 | 13 | 18 | 13 | 18 | 0 | Yes |
| 5 | Next.js and server API architecture design | 4 | 5 | 8 | 11 | 8 | 18 | 26 | 19 | 27 | 1 | No |
| 6 | Patient and staff interface design | 4 | 6 | 9 | 12 | 9 | 18 | 27 | 24 | 33 | 6 | No |
| 7 | Private PostgreSQL database design | 4 | 6 | 9 | 12 | 9 | 18 | 27 | 18 | 27 | 0 | Yes |
| 8 | System and data-flow modeling | 5, 7 | 4 | 6 | 8 | 6 | 27 | 33 | 27 | 33 | 0 | Yes |
| 9 | Authentication, sessions and recovery module | 6, 7, 8 | 8 | 12 | 16 | 12 | 33 | 45 | 33 | 45 | 0 | Yes |
| 10 | Patient profile and registry module | 9 | 8 | 11 | 14 | 11 | 45 | 56 | 45 | 56 | 0 | Yes |
| 11 | Medical record and attachment module | 10 | 12 | 15 | 18 | 15 | 56 | 71 | 56 | 71 | 0 | Yes |
| 12 | Appointment request and status module | 10 | 10 | 13 | 16 | 13 | 56 | 69 | 61 | 74 | 5 | No |
| 13 | Diagnosis and printable prescription summaries | 11 | 8 | 11 | 14 | 11 | 71 | 82 | 71 | 82 | 0 | Yes |
| 14 | In-app announcements and unread notifications | 11, 12 | 6 | 8 | 10 | 8 | 71 | 79 | 74 | 82 | 3 | No |
| 15 | Functional and integration verification | 9, 10, 11, 12, 13, 14 | 8 | 10 | 12 | 10 | 82 | 92 | 82 | 92 | 0 | Yes |
| 16 | Performance validation planning and execution | 15 | 4 | 6 | 8 | 6 | 92 | 98 | 92 | 98 | 0 | Yes |
| 17 | Security control verification | 15 | 4 | 6 | 8 | 6 | 92 | 98 | 92 | 98 | 0 | Yes |
| 18 | Hosted environment and migration setup | 16, 17 | 3 | 4 | 5 | 4 | 98 | 102 | 98 | 102 | 0 | Yes |
| 19 | Authorized account and runtime role setup | 18 | 2 | 3 | 4 | 3 | 102 | 105 | 102 | 105 | 0 | Yes |
| 20 | Hosted acceptance and deployment cutover | 19 | 2 | 3 | 4 | 3 | 105 | 108 | 105 | 108 | 0 | Yes |

All times are estimated working-day offsets. The corrected network duration is 108 days. Activities 16 and 17 run in parallel and have equal duration; both must finish before Activity 18. The two critical paths are:

- 1 → 2 → 4 → 7 → 8 → 9 → 10 → 11 → 13 → 15 → 16 → 18 → 19 → 20.
- 1 → 2 → 4 → 7 → 8 → 9 → 10 → 11 → 13 → 15 → 17 → 18 → 19 → 20.

Activity 20 starts at offset 105 and finishes at offset 108. The same day-zero convention is used throughout the table and Gantt chart. The 108-day figure is a planning result and is not evidence that development or deployment has already taken 108 days.
