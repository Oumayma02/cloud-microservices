INSERT INTO orders (user_id, order_date, status, total)
SELECT
    CASE
        WHEN gs % 3 = 0 THEN 3
        WHEN gs % 3 = 1 THEN 6
        ELSE 10
    END,
    CURRENT_TIMESTAMP - (gs * INTERVAL '1 second'),
    CASE
        WHEN gs % 4 = 0 THEN 'completed'
        WHEN gs % 4 = 1 THEN 'pending'
        WHEN gs % 4 = 2 THEN 'cancelled'
        ELSE 'processing'
    END,
    ROUND((10 + RANDOM() * 4990)::numeric, 2)
FROM generate_series(1, 99997) AS gs;
