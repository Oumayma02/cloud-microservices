INSERT INTO roles (name)
VALUES
    ('admin'),
    ('customer'),
    ('manager')
ON CONFLICT (name) DO NOTHING;

INSERT INTO categories (name, description)
VALUES
    ('Electronics', 'Electronic devices and accessories'),
    ('Clothing', 'Clothes and fashion accessories'),
    ('Books', 'Books and educational materials')
ON CONFLICT (name) DO NOTHING;
