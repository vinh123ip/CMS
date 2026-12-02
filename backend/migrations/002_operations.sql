CREATE TABLE IF NOT EXISTS attendance_events (
    shift_id INT NOT NULL, action ENUM('check_in','check_out') NOT NULL,
    actual_time DATETIME(6) NOT NULL, recorded_at DATETIME(6) NOT NULL,
    recorded_by INT NOT NULL, source ENUM('wifi','manual') NOT NULL, reason VARCHAR(512),
    request_id CHAR(36) CHARACTER SET ascii UNIQUE, access_point_id INT,
    PRIMARY KEY (shift_id, action), FOREIGN KEY (shift_id) REFERENCES shifts(id),
    FOREIGN KEY (recorded_by) REFERENCES users(id), FOREIGN KEY (access_point_id) REFERENCES access_points(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS attendance_denials (
    id BIGINT AUTO_INCREMENT PRIMARY KEY, recorded_by INT NOT NULL, requested_shift_id BIGINT NOT NULL,
    code VARCHAR(50) NOT NULL, recorded_at DATETIME(6) NOT NULL, FOREIGN KEY (recorded_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS offline_imports (
    order_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    imported_at DATETIME(6) NOT NULL, FOREIGN KEY (order_id) REFERENCES orders(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS stock_alerts (
    branch_id INT NOT NULL, ingredient_id VARCHAR(40) NOT NULL, detected_at DATETIME(6) NOT NULL,
    PRIMARY KEY (branch_id, ingredient_id),
    FOREIGN KEY (branch_id, ingredient_id) REFERENCES stock(branch_id, ingredient_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS stock_adjustments (
    request_id CHAR(36) CHARACTER SET ascii PRIMARY KEY, branch_id INT NOT NULL,
    ingredient_id VARCHAR(40) NOT NULL, before_qty BIGINT NOT NULL, after_qty BIGINT NOT NULL,
    reason VARCHAR(512) NOT NULL, recorded_by INT NOT NULL, recorded_at DATETIME(6) NOT NULL,
    FOREIGN KEY (branch_id,ingredient_id) REFERENCES stock(branch_id,ingredient_id),
    FOREIGN KEY (recorded_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ai_requests (
    request_id CHAR(36) CHARACTER SET ascii PRIMARY KEY, user_id INT NOT NULL, branch_id INT NOT NULL,
    feature VARCHAR(32) NOT NULL, status VARCHAR(32) NOT NULL, model_version VARCHAR(100),
    recorded_at DATETIME(6) NOT NULL, FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (branch_id) REFERENCES branches(id)
) ENGINE=InnoDB;
