ALTER TABLE pv_user
    ADD COLUMN phone VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NULL,
    ADD COLUMN phone_generated BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN account VARCHAR(64) CHARACTER SET ascii COLLATE ascii_general_ci NULL,
    ADD COLUMN department VARCHAR(100) NOT NULL DEFAULT '',
    ADD COLUMN role VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'user',
    ADD CONSTRAINT ck_pv_user_role CHECK (role IN ('admin','user')),
    ADD UNIQUE KEY uq_pv_user_account (account),
    ADD UNIQUE KEY uq_pv_user_phone (phone);

-- The reserved SYS- namespace is outside the mobile validation range.
-- The existing primary key uniquely identifies each historical account.
UPDATE pv_user
SET phone = CONCAT('SYS-', id), phone_generated = TRUE
WHERE phone IS NULL OR phone = '';

ALTER TABLE pv_project
    ADD COLUMN project_type VARCHAR(16) NOT NULL DEFAULT 'other',
    ADD COLUMN stage VARCHAR(16) NOT NULL DEFAULT 'planning',
    ADD COLUMN status VARCHAR(16) NOT NULL DEFAULT 'active';

CREATE TABLE pv_audit (
    id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    actor VARCHAR(100) NOT NULL,
    action VARCHAR(32) NOT NULL,
    target VARCHAR(254) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
