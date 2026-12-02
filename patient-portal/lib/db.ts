import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import mysql, { type Pool, type RowDataPacket } from "mysql2/promise";
import { calculateAgeFromBirthdate, hashPassword } from "@/lib/password";

declare global {
  var __mixmedPatientPool: Pool | undefined;
  var __mixmedPatientInitPromise: Promise<{ pool: Pool; host: string; port: number; database: string }> | undefined;
  var __mixmedPatientDbMeta: { host: string; port: number; database: string } | undefined;
}

function checkTcpOpen(host: string, port: number, timeoutMs = 450): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
    socket.connect(port, host);
  });
}

function readPhidePortHint(): number | null {
  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) return null;
  try {
    const portFile = [localAppData, "phide", "mysql_port.txt"].join(path.sep);
    const raw = fs.readFileSync(portFile, "utf8").trim();
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 && parsed < 65536 ? parsed : null;
  } catch {
    return null;
  }
}

async function tryAutoStartPhideMysql(host: string, targetPort: number): Promise<boolean> {
  if (process.platform !== "win32") return false;
  const progFiles = process.env.ProgramFiles;
  const baseDir =
    process.env.PHIDE_MYSQL_BASEDIR ||
    (progFiles ? [progFiles, "phide", "runtimes", "mysql"].join(path.sep) : "");
  if (!baseDir) return false;
  const mysqldExe = [baseDir, "bin", "mysqld.exe"].join(path.sep);
  const dataDir = [baseDir, "data"].join(path.sep);
  const iniFile = [dataDir, "my.ini"].join(path.sep);

  if (!fs.existsSync(mysqldExe) || !fs.existsSync(dataDir)) {
    return false;
  }

  try {
    const args = [
      ...(fs.existsSync(iniFile) ? [`--defaults-file=${iniFile}`] : []),
      `--basedir=${baseDir}`,
      `--datadir=${dataDir}`,
      `--innodb-data-home-dir=${dataDir}`,
      `--innodb-log-group-home-dir=${dataDir}`,
      `--port=${targetPort}`,
      "--skip-grant-tables",
      "--standalone",
    ];
    const child = spawn(mysqldExe, args, {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    child.unref();

    for (let attempt = 0; attempt < 20; attempt += 1) {
      await new Promise((r) => setTimeout(r, 400));
      if (await checkTcpOpen(host, targetPort, 400)) {
        return true;
      }
    }
  } catch {
    // Fall back to standard connection error reporting
  }
  return false;
}

async function resolveMysqlPort(host: string): Promise<number> {
  const envPort = Number.parseInt(
    process.env.PHIDE_MYSQL_PORT || process.env.MYSQL_PORT || "",
    10
  );
  const hintPort = readPhidePortHint();
  const candidates = Array.from(
    new Set(
      [envPort, hintPort, 3306, 3307].filter(
        (p): p is number => typeof p === "number" && Number.isFinite(p) && p > 0
      )
    )
  );

  for (const port of candidates) {
    if (await checkTcpOpen(host, port)) {
      return port;
    }
  }

  const preferredBootPort =
    (Number.isFinite(envPort) && envPort > 0 ? envPort : null) ?? hintPort ?? 3307;
  if (await tryAutoStartPhideMysql(host, preferredBootPort)) {
    return preferredBootPort;
  }

  return candidates[0] ?? 3306;
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    full_name VARCHAR(120) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('patient', 'admin') NOT NULL DEFAULT 'patient',
    staff_title VARCHAR(80) DEFAULT NULL,
    birthdate DATE DEFAULT NULL,
    age TINYINT UNSIGNED DEFAULT NULL,
    gender VARCHAR(24) DEFAULT NULL,
    phone VARCHAR(32) DEFAULT NULL,
    address TEXT DEFAULT NULL,
    blood_type VARCHAR(8) DEFAULT NULL,
    allergies VARCHAR(255) DEFAULT NULL,
    last_seen_announcements_at DATETIME DEFAULT NULL,
    last_seen_appointments_at DATETIME DEFAULT NULL,
    last_seen_records_at DATETIME DEFAULT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_users_full_name_role (full_name, role),
    KEY idx_users_role (role)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS announcements (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    author_id INT UNSIGNED DEFAULT NULL,
    title VARCHAR(160) NOT NULL DEFAULT 'Clinic Update',
    category ENUM('General', 'Schedule', 'Health Advisory', 'Urgent') NOT NULL DEFAULT 'General',
    is_pinned TINYINT(1) NOT NULL DEFAULT 0,
    body TEXT NOT NULL,
    posted_date DATE NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_announcements_author (author_id),
    KEY idx_announcements_posted (is_pinned, created_at),
    CONSTRAINT fk_announcements_author
      FOREIGN KEY (author_id) REFERENCES users (id)
      ON DELETE SET NULL ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS appointments (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    patient_id INT UNSIGNED NOT NULL,
    handled_by INT UNSIGNED DEFAULT NULL,
    appointment_date DATE NOT NULL,
    appointment_time VARCHAR(10) NOT NULL,
    department VARCHAR(80) NOT NULL DEFAULT 'General Consultation',
    reason VARCHAR(255) DEFAULT NULL,
    status ENUM('Pending', 'Accepted', 'Declined', 'Done', 'Cancelled') NOT NULL DEFAULT 'Pending',
    decline_reason TEXT DEFAULT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_appointments_patient (patient_id),
    KEY idx_appointments_handler (handled_by),
    KEY idx_appointments_schedule (appointment_date, appointment_time),
    KEY idx_appointments_status (status),
    CONSTRAINT fk_appointments_patient
      FOREIGN KEY (patient_id) REFERENCES users (id)
      ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_appointments_handler
      FOREIGN KEY (handled_by) REFERENCES users (id)
      ON DELETE SET NULL ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS medical_records (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    patient_id INT UNSIGNED NOT NULL,
    staff_id INT UNSIGNED DEFAULT NULL,
    appointment_id INT UNSIGNED DEFAULT NULL,
    diagnosis VARCHAR(200) DEFAULT NULL,
    clinical_notes TEXT DEFAULT NULL,
    prescription TEXT DEFAULT NULL,
    vitals_bp VARCHAR(24) DEFAULT NULL,
    vitals_temp VARCHAR(24) DEFAULT NULL,
    vitals_weight VARCHAR(24) DEFAULT NULL,
    attachment_name VARCHAR(255) DEFAULT NULL,
    attachment_mime VARCHAR(100) DEFAULT NULL,
    attachment_data MEDIUMTEXT DEFAULT NULL,
    logged_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_records_patient (patient_id),
    KEY idx_records_staff (staff_id),
    KEY idx_records_appointment (appointment_id),
    CONSTRAINT fk_records_patient
      FOREIGN KEY (patient_id) REFERENCES users (id)
      ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_records_staff
      FOREIGN KEY (staff_id) REFERENCES users (id)
      ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_records_appointment
      FOREIGN KEY (appointment_id) REFERENCES appointments (id)
      ON DELETE SET NULL ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS sessions (
    id VARCHAR(64) NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    portal ENUM('patient', 'admin') NOT NULL,
    expires_at DATETIME NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_sessions_user (user_id),
    KEY idx_sessions_expires (expires_at),
    CONSTRAINT fk_sessions_user
      FOREIGN KEY (user_id) REFERENCES users (id)
      ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

async function seedIfEmpty(pool: Pool) {
  const [adminRows] = await pool.query<RowDataPacket[]>(
    "SELECT id FROM users WHERE role = 'admin' LIMIT 1"
  );
  let adminId: number;
  if (adminRows.length === 0) {
    const [res] = await pool.execute(
      `INSERT INTO users (full_name, password_hash, role, staff_title)
       VALUES (?, ?, 'admin', ?)`,
      ["Admin", hashPassword("admin123"), "Chief Clinic Administrator"]
    );
    adminId = (res as mysql.ResultSetHeader).insertId;
  } else {
    adminId = Number(adminRows[0].id);
  }

  const [patientRows] = await pool.query<RowDataPacket[]>(
    "SELECT id, full_name FROM users WHERE role = 'patient' LIMIT 1"
  );

  if (patientRows.length === 0) {
    const demoAge = calculateAgeFromBirthdate("2000-01-15") ?? 26;
    const [demoRes] = await pool.execute(
      `INSERT INTO users
        (full_name, password_hash, role, birthdate, age, gender, phone, address, blood_type, allergies)
       VALUES (?, ?, 'patient', ?, ?, ?, ?, ?, ?, ?)`,
      [
        "Demo Patient",
        hashPassword("demo123"),
        "2000-01-15",
        demoAge,
        "Male",
        "+63 917 555 0142",
        "Lacson St., Bacolod City",
        "O+",
        "None known",
      ]
    );
    const demoId = (demoRes as mysql.ResultSetHeader).insertId;

    const mariaAge = calculateAgeFromBirthdate("1997-06-22") ?? 29;
    const [mariaRes] = await pool.execute(
      `INSERT INTO users
        (full_name, password_hash, role, birthdate, age, gender, phone, address, blood_type, allergies)
       VALUES (?, ?, 'patient', ?, ?, ?, ?, ?, ?, ?)`,
      [
        "Maria Clara Santos",
        hashPassword("patient123"),
        "1997-06-22",
        mariaAge,
        "Female",
        "+63 918 320 4491",
        "Brgy. Mandalagan, Bacolod City",
        "A+",
        "Penicillin",
      ]
    );
    const mariaId = (mariaRes as mysql.ResultSetHeader).insertId;

    const [annCount] = await pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS cnt FROM announcements"
    );
    if (Number(annCount[0]?.cnt ?? 0) === 0) {
      await pool.execute(
        `INSERT INTO announcements (author_id, title, category, is_pinned, body, posted_date)
         VALUES
           (?, ?, 'Schedule', 1, ?, CURDATE()),
           (?, ?, 'Health Advisory', 0, ?, CURDATE())`,
        [
          adminId,
          "Welcome to MixMed Clinic — Regular Consultation Hours",
          "Welcome to MixMed Clinic! Clinic hours run Monday to Saturday, 8:00 AM – 5:00 PM. Urgent walk-in triage remains open until 7:00 PM.",
          adminId,
          "Annual Preventive Wellness & Vaccination Drive",
          "Quadrivalent flu shots and executive lab wellness packages are available this month. Book your preferred slot through the Patient Portal.",
        ]
      );
    }

    const [apptCount] = await pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS cnt FROM appointments"
    );
    let demoApptId: number | null = null;
    if (Number(apptCount[0]?.cnt ?? 0) === 0) {
      const [a1] = await pool.execute(
        `INSERT INTO appointments
          (patient_id, handled_by, appointment_date, appointment_time, department, reason, status)
         VALUES (?, ?, CURDATE(), '09:00', 'General Consultation', 'Annual physical check-up and vitals review', 'Accepted')`,
        [demoId, adminId]
      );
      demoApptId = (a1 as mysql.ResultSetHeader).insertId;

      await pool.execute(
        `INSERT INTO appointments
          (patient_id, appointment_date, appointment_time, department, reason, status)
         VALUES
           (?, DATE_ADD(CURDATE(), INTERVAL 1 DAY), '14:30', 'Laboratory & Diagnostics', 'Fasting lipid panel follow-up', 'Pending'),
           (?, CURDATE(), '11:00', 'Internal Medicine', 'Recurring migraine assessment', 'Pending')`,
        [demoId, mariaId]
      );
    }

    const [recCount] = await pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS cnt FROM medical_records"
    );
    if (Number(recCount[0]?.cnt ?? 0) === 0) {
      await pool.execute(
        `INSERT INTO medical_records
          (patient_id, staff_id, appointment_id, diagnosis, clinical_notes, prescription, vitals_bp, vitals_temp, vitals_weight)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          demoId,
          adminId,
          demoApptId,
          "Routine Wellness Check-Up",
          "General check-up: normal vitals, clear lungs, steady cardiovascular rhythm. Hydrate well and maintain balanced diet.",
          "Vitamin C 500mg, once daily after breakfast",
          "118/76 mmHg",
          "36.6 °C",
          "68 kg",
        ]
      );
    }
  }
}

export async function getDb(): Promise<{
  pool: Pool;
  host: string;
  port: number;
  database: string;
}> {
  if (globalThis.__mixmedPatientPool && globalThis.__mixmedPatientDbMeta) {
    return {
      pool: globalThis.__mixmedPatientPool,
      ...globalThis.__mixmedPatientDbMeta,
    };
  }

  if (!globalThis.__mixmedPatientInitPromise) {
    globalThis.__mixmedPatientInitPromise = (async () => {
      const host = process.env.MYSQL_HOST || "127.0.0.1";
      const user = process.env.MYSQL_USER || "root";
      const password = process.env.MYSQL_PASSWORD || "";
      const database = process.env.MYSQL_DATABASE || "mixmed_clinic";
      const port = await resolveMysqlPort(host);

      const bootstrap = await mysql.createConnection({
        host,
        port,
        user,
        password,
        dateStrings: true,
      });
      try {
        await bootstrap.query(
          `CREATE DATABASE IF NOT EXISTS \`${database.replace(/`/g, "``")}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
        );
      } finally {
        await bootstrap.end();
      }

      const pool = mysql.createPool({
        host,
        port,
        user,
        password,
        database,
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0,
        dateStrings: true,
      });

      for (const ddl of SCHEMA_STATEMENTS) {
        await pool.query(ddl);
      }
      await seedIfEmpty(pool);

      globalThis.__mixmedPatientPool = pool;
      globalThis.__mixmedPatientDbMeta = { host, port, database };
      return { pool, host, port, database };
    })().catch((err) => {
      globalThis.__mixmedPatientInitPromise = undefined;
      throw err;
    });
  }

  return globalThis.__mixmedPatientInitPromise;
}
