CREATE TABLE IF NOT EXISTS branches (
    id INT PRIMARY KEY, name VARCHAR(100) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS users (
    id INT PRIMARY KEY, branch_id INT NOT NULL, username VARCHAR(60) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL, role ENUM('staff','manager') NOT NULL,
    FOREIGN KEY (branch_id) REFERENCES branches(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS shifts (
    id INT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, starts_at DATETIME NOT NULL,
    ends_at DATETIME NOT NULL, UNIQUE (user_id, starts_at),
    FOREIGN KEY (user_id) REFERENCES users(id), CHECK (ends_at > starts_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS access_points (
    id INT PRIMARY KEY, branch_id INT NOT NULL, ssid VARCHAR(32) NOT NULL,
    bssid CHAR(17) NOT NULL, UNIQUE (branch_id, bssid),
    FOREIGN KEY (branch_id) REFERENCES branches(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS variants (
    id VARCHAR(40) PRIMARY KEY, name VARCHAR(100) NOT NULL, size ENUM('M','L') NOT NULL,
    unit_price INT UNSIGNED NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ingredients (
    id VARCHAR(40) PRIMARY KEY, name VARCHAR(80) NOT NULL, unit ENUM('g','ml') NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS recipes (
    variant_id VARCHAR(40) NOT NULL, ingredient_id VARCHAR(40) NOT NULL,
    base_qty INT UNSIGNED NOT NULL, extra_milk_qty INT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (variant_id, ingredient_id), FOREIGN KEY (variant_id) REFERENCES variants(id),
    FOREIGN KEY (ingredient_id) REFERENCES ingredients(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS stock (
    branch_id INT NOT NULL, ingredient_id VARCHAR(40) NOT NULL,
    opening_qty BIGINT NOT NULL, on_hand BIGINT NOT NULL,
    PRIMARY KEY (branch_id, ingredient_id), FOREIGN KEY (branch_id) REFERENCES branches(id),
    FOREIGN KEY (ingredient_id) REFERENCES ingredients(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS orders (
    id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    branch_id INT NOT NULL, cashier_id INT NOT NULL, request_hash CHAR(64) NOT NULL,
    method ENUM('cash','qr') NOT NULL, status ENUM('pending','paid') NOT NULL,
    total_vnd BIGINT UNSIGNED NOT NULL DEFAULT 0, received_vnd BIGINT UNSIGNED,
    created_at DATETIME(6) NOT NULL, paid_at DATETIME(6),
    INDEX ix_order_report (branch_id, status, paid_at),
    FOREIGN KEY (branch_id) REFERENCES branches(id), FOREIGN KEY (cashier_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS order_items (
    id BIGINT AUTO_INCREMENT PRIMARY KEY, order_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    variant_id VARCHAR(40) NOT NULL, item_name VARCHAR(100) NOT NULL, size ENUM('M','L') NOT NULL,
    extra_milk BOOLEAN NOT NULL, qty INT UNSIGNED NOT NULL, unit_price INT UNSIGNED NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(id), FOREIGN KEY (variant_id) REFERENCES variants(id),
    CHECK (qty > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS item_consumption (
    item_id BIGINT NOT NULL, ingredient_id VARCHAR(40) NOT NULL, qty INT UNSIGNED NOT NULL,
    PRIMARY KEY (item_id, ingredient_id), FOREIGN KEY (item_id) REFERENCES order_items(id),
    FOREIGN KEY (ingredient_id) REFERENCES ingredients(id), CHECK (qty > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS stock_movements (
    item_id BIGINT NOT NULL, ingredient_id VARCHAR(40) NOT NULL, delta BIGINT NOT NULL,
    PRIMARY KEY (item_id, ingredient_id),
    FOREIGN KEY (item_id, ingredient_id) REFERENCES item_consumption(item_id, ingredient_id),
    CHECK (delta < 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS payments (
    order_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    provider_event_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin UNIQUE,
    amount_vnd BIGINT UNSIGNED NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(id)
) ENGINE=InnoDB;
