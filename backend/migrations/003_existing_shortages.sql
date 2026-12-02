INSERT INTO stock_alerts (branch_id, ingredient_id, detected_at)
SELECT branch_id, ingredient_id, UTC_TIMESTAMP(6) FROM stock WHERE on_hand < 0
ON DUPLICATE KEY UPDATE detected_at=stock_alerts.detected_at;
