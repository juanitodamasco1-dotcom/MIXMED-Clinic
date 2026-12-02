<div align="center">

# MixMed Clinic — Dual Healthcare Portals

**Two standalone Next.js 16 + TypeScript web applications sharing a normalized MySQL / MariaDB database, built for PHIDE.**

[![Next.js](https://img.shields.io/badge/Next.js-16.4-black?style=for-the-badge&logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![MySQL / MariaDB](https://img.shields.io/badge/MySQL_%2F_MariaDB-10.4-4479A1?style=for-the-badge&logo=mysql&logoColor=white)](https://mariadb.org/)

</div>

---

## Architecture Overview

MixMed Clinic separates **patient-facing services** and **clinic staff operations** into two independent Next.js applications that communicate exclusively through a shared **MySQL / MariaDB** database (`mixmed_clinic`).

```text
MIXMED CLINIC/
├── patient-portal/          # Next.js 16 App (Port 3000) — Patient Portal
├── admin-console/           # Next.js 16 App (Port 3001) — Staff & Admin Console
└── database/
    └── mixmed_clinic.sql    # Normalized MySQL / MariaDB schema (5 tables)
```

| System | Directory | Dev URL | Default Credentials |
|---|---|---|---|
| **Patient Portal** | [`patient-portal/`](./patient-portal) | `http://localhost:3000` | `Demo Patient` / `demo123` |
| **Staff & Admin Console** | [`admin-console/`](./admin-console) | `http://localhost:3001` | `Admin` / `admin123` |
| **Database Schema** | [`database/mixmed_clinic.sql`](./database/mixmed_clinic.sql) | `127.0.0.1` (`3306` / `3307`) | `root` (no password) |

---

## Key Features

### Patient Portal (`:3000`)
- **Authentication & Recovery**: Patient registration with automatic age calculation, salted `scrypt` password hashing, and 2-step birthdate-verified password reset.
- **Appointments**: Book appointments by department, date, and quick time slots; cancel pending requests; view live status updates (`Pending`, `Accepted`, `Declined` with reason, `Done`).
- **Medical Records & Rx**: View clinical findings, vitals (`BP`, `Temp`, `Weight`), prescriptions, printable Rx summaries, and download lab/record attachments.
- **Clinic Bulletin & Badges**: Searchable, categorized announcements with pinned notices and timestamp-based unread notification badges.
- **Health Profile**: Manage contact info, blood type, known allergies, and account password.

### Staff & Admin Console (`:3001`)
- **Live KPI Strip**: Real-time counts for pending queue, today's confirmed visits, registered patients, medical charts, and announcements.
- **Appointment Triage**: Accept, decline (with custom reason shown to the patient), mark done, or jump straight into charting a visit.
- **Electronic Medical Charting**: Log diagnoses, vitals, clinical notes, prescriptions, and upload attachments (up to 500 KB), optionally marking the linked appointment `Done`.
- **Bulletin Management**: Publish categorized announcements, pin/unpin urgent notices, and remove outdated posts.
- **Patient Registry & Staff Access**: Searchable patient directory with history shortcuts, plus staff account provisioning.

---

## Database Schema (`mixmed_clinic`)

Defined in [`database/mixmed_clinic.sql`](./database/mixmed_clinic.sql) with foreign-key constraints compatible with **PHIDE's ERD Viewer**, **SQL Console**, and **phpMyAdmin**:

- `users` — Patient & staff accounts, demographics, health info, and `last_seen_*` badge timestamps.
- `announcements` — Clinic bulletin posts with categories and pinning.
- `appointments` — Patient visit requests, departments, status, and staff handler references.
- `medical_records` — Clinical findings, vitals, prescriptions, and file attachments.
- `sessions` — Portal-isolated (`patient` / `admin`) HTTP-only session tokens.

---

## Quick Start

### 1. Prerequisites
- **Node.js 20+** and **npm**
- **PHIDE** (or local **MySQL / MariaDB** running on port `3306` or `3307`)

> Both apps automatically detect PHIDE's active MySQL/MariaDB port (`PHIDE_MYSQL_PORT`, `%LOCALAPPDATA%\phide\mysql_port.txt`, `3306`, or `3307`), create the `mixmed_clinic` database if missing, and seed demo accounts on first launch.

### 2. Install & Run Both Apps

```powershell
# Terminal 1 — Patient Portal (Port 3000)
cd patient-portal
npm install
npm run dev

# Terminal 2 — Staff & Admin Console (Port 3001)
cd admin-console
npm install
npm run dev
```
