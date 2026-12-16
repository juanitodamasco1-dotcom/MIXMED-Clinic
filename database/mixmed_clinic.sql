-- ============================================================================
-- MixMed Clinic — Shared Relational MySQL / MariaDB Schema
-- Compatible with PHIDE SQL Console, ERD Viewer, and phpMyAdmin
-- ============================================================================

CREATE DATABASE IF NOT EXISTS `mixmed_clinic`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `mixmed_clinic`;

-- ----------------------------------------------------------------------------
-- 1. Users (Patients & Clinic Staff/Admins)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `users` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `full_name` VARCHAR(120) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` ENUM('patient', 'admin') NOT NULL DEFAULT 'patient',
  `staff_title` VARCHAR(80) DEFAULT NULL,
  `can_manage_staff` TINYINT(1) NOT NULL DEFAULT 0,
  `birthdate` DATE DEFAULT NULL,
  `age` TINYINT UNSIGNED DEFAULT NULL,
  `gender` VARCHAR(24) DEFAULT NULL,
  `phone` VARCHAR(32) DEFAULT NULL,
  `address` TEXT DEFAULT NULL,
  `blood_type` VARCHAR(8) DEFAULT NULL,
  `allergies` VARCHAR(255) DEFAULT NULL,
  `last_seen_announcements_at` DATETIME DEFAULT NULL,
  `last_seen_appointments_at` DATETIME DEFAULT NULL,
  `last_seen_records_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_full_name_role` (`full_name`, `role`),
  KEY `idx_users_role` (`role`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 2. Clinic Announcements (Bulletin Board)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `announcements` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `author_id` INT UNSIGNED DEFAULT NULL,
  `title` VARCHAR(160) NOT NULL DEFAULT 'Clinic Update',
  `category` ENUM('General', 'Schedule', 'Health Advisory', 'Urgent') NOT NULL DEFAULT 'General',
  `is_pinned` TINYINT(1) NOT NULL DEFAULT 0,
  `body` TEXT NOT NULL,
  `posted_date` DATE NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_announcements_author` (`author_id`),
  KEY `idx_announcements_posted` (`is_pinned`, `created_at`),
  CONSTRAINT `fk_announcements_author`
    FOREIGN KEY (`author_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 3. Appointments
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `appointments` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `patient_id` INT UNSIGNED NOT NULL,
  `handled_by` INT UNSIGNED DEFAULT NULL,
  `appointment_date` DATE NOT NULL,
  `appointment_time` VARCHAR(10) NOT NULL,
  `department` VARCHAR(80) NOT NULL DEFAULT 'General Consultation',
  `reason` VARCHAR(255) DEFAULT NULL,
  `status` ENUM('Pending', 'Accepted', 'Declined', 'Done', 'Cancelled') NOT NULL DEFAULT 'Pending',
  `decline_reason` TEXT DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_appointments_patient` (`patient_id`),
  KEY `idx_appointments_handler` (`handled_by`),
  KEY `idx_appointments_schedule` (`appointment_date`, `appointment_time`),
  KEY `idx_appointments_status` (`status`),
  CONSTRAINT `fk_appointments_patient`
    FOREIGN KEY (`patient_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_appointments_handler`
    FOREIGN KEY (`handled_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 4. Medical Records & Charts
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `medical_records` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `patient_id` INT UNSIGNED NOT NULL,
  `staff_id` INT UNSIGNED DEFAULT NULL,
  `appointment_id` INT UNSIGNED DEFAULT NULL,
  `diagnosis` VARCHAR(200) DEFAULT NULL,
  `clinical_notes` TEXT DEFAULT NULL,
  `prescription` TEXT DEFAULT NULL,
  `vitals_bp` VARCHAR(24) DEFAULT NULL,
  `vitals_temp` VARCHAR(24) DEFAULT NULL,
  `vitals_weight` VARCHAR(24) DEFAULT NULL,
  `attachment_name` VARCHAR(255) DEFAULT NULL,
  `attachment_mime` VARCHAR(100) DEFAULT NULL,
  `attachment_data` MEDIUMTEXT DEFAULT NULL,
  `logged_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_records_patient` (`patient_id`),
  KEY `idx_records_staff` (`staff_id`),
  KEY `idx_records_appointment` (`appointment_id`),
  CONSTRAINT `fk_records_patient`
    FOREIGN KEY (`patient_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_records_staff`
    FOREIGN KEY (`staff_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_records_appointment`
    FOREIGN KEY (`appointment_id`) REFERENCES `appointments` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 5. Sessions (Isolated per portal: patient vs admin)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `sessions` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  `portal` ENUM('patient', 'admin') NOT NULL,
  `expires_at` DATETIME NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_sessions_user` (`user_id`),
  KEY `idx_sessions_expires` (`expires_at`),
  CONSTRAINT `fk_sessions_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
