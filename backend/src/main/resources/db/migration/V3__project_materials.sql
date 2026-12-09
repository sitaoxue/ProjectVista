CREATE TABLE pv_material (
    id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    project_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    uploader_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    name VARCHAR(160) NOT NULL,
    type VARCHAR(8) NOT NULL,
    text MEDIUMTEXT NULL,
    uploaded_at DATETIME(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
    KEY ix_pv_material_project (project_id, uploaded_at),
    CONSTRAINT fk_pv_material_project FOREIGN KEY (project_id) REFERENCES pv_project(id),
    CONSTRAINT fk_pv_material_uploader FOREIGN KEY (uploader_id) REFERENCES pv_user(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
