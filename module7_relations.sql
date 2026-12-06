ALTER TABLE users
ADD COLUMN role_id INTEGER REFERENCES roles(id);

ALTER TABLE products
ADD COLUMN category_id INTEGER REFERENCES categories(id);
