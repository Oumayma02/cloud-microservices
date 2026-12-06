
const express = require('express');
const { Pool } = require('pg');

const app = express();
app.use(express.json());

const pool = new Pool({
  host: process.env.DB_HOST || 'postgres',
  port: process.env.DB_PORT || 5432,
  user: process.env.DB_USER || 'admin',
  password: process.env.DB_PASSWORD || 'admin123',
  database: process.env.DB_NAME || 'users_db'
});

app.get('/products', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM products ORDER BY id');
    res.json(result.rows);
  } catch (error) {
    console.error('Erreur GET /products:', error.message);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

app.get('/products/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID invalide' });
    }

    const result = await pool.query(
      'SELECT * FROM products WHERE id = $1',
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Produit introuvable' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Erreur GET /products/:id:', error.message);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

const PORT = process.env.PORT || 3001;

app.listen(PORT, () => {
  console.log(`Products-Service démarré sur le port ${PORT}`);
});


app.post('/products', async (req, res) => {
  try {
    const { name, price } = req.body;

    if (
      typeof name !== 'string' ||
      name.trim().length === 0 ||
      !Number.isFinite(Number(price)) ||
      Number(price) <= 0
    ) {
      return res.status(400).json({
        error: 'Nom et prix valide (> 0) obligatoires'
      });
    }

    const result = await pool.query(
      'INSERT INTO products (name, price) VALUES ($1, $2) RETURNING *',
      [name.trim(), Number(price)]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Erreur POST /products:', error.message);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});


app.delete('/products/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID invalide' });
    }

    const result = await pool.query(
      'DELETE FROM products WHERE id = $1 RETURNING *',
      [id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Produit introuvable' });
    }

    res.json({
      message: 'Produit supprimé',
      product: result.rows[0]
    });
  } catch (error) {
    console.error('Erreur DELETE /products:', error.message);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});
