
require('dotenv').config();

const client = require('prom-client');
const express = require('express');
const { Pool } = require('pg');
const { createClient } = require('redis');
const os = require('os');
const validator = require('validator');
const cors = require('cors');
const app = express();

// Origines autorisées
const allowedOrigins = [
    'http://localhost:3000'
];

// Configuration CORS restrictive
app.use(cors({
    origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
            return callback(null, true);
        }

        return callback(null, false);
    },
    methods: ['GET', 'POST', 'DELETE'],
    allowedHeaders: ['Content-Type'],
    optionsSuccessStatus: 204
}));

// Configuration du proxy NGINX pour récupérer l'IP du client
app.set('trust proxy', 1);

// Middleware de logs de sécurité
app.use((req, res, next) => {
    const timestamp = new Date().toISOString();
    const ip = req.ip;

    res.on('finish', () => {
        const securityLog = {
            timestamp,
            ip,
            method: req.method,
            route: req.path,
            statusCode: res.statusCode
        };

        console.log('[SECURITY]', JSON.stringify(securityLog));
    });

    next();
});

const rateLimit = require('express-rate-limit');
// Limitation du nombre de requêtes HTTP
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // Fenêtre de 15 minutes
    limit: 100,               // Maximum 100 requêtes par IP
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
        error: 'Trop de requêtes. Réessayez dans 15 minutes.'
    }
});

app.use(limiter);

app.use(express.json({ limit: '10kb' }));

// Identification de l'instance
app.use((req, res, next) => {
    res.setHeader('X-Instance', os.hostname());
    next();
});

// Connexion à PostgreSQL
const pool = new Pool({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME
});

// Connexion à Redis
const redisClient = createClient({
    socket: {
        host: process.env.REDIS_HOST || 'localhost',
        port: Number(process.env.REDIS_PORT) || 6379
    }
});

redisClient.on('error', (err) => {
    console.error('Erreur Redis :', err.message);
});

const PORT = process.env.PORT || 3000;
const USERS_CACHE_KEY = 'users:all';
const CACHE_TTL = 60;

// Configuration Prometheus
const register = new client.Registry();

client.collectDefaultMetrics({ register });

const httpRequestsTotal = new client.Counter({
    name: 'http_requests_total',
    help: 'Nombre total de requêtes HTTP',
    labelNames: ['method', 'route', 'status_code'],
    registers: [register]
});

const httpRequestDuration = new client.Histogram({
    name: 'http_request_duration_seconds',
    help: 'Durée des requêtes HTTP en secondes',
    labelNames: ['method', 'route', 'status_code'],
    buckets: [0.1, 0.3, 0.5, 1, 2, 5],
    registers: [register]
});

// Endpoint Prometheus
app.get('/metrics', async (req, res) => {
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
});

// Middleware métriques HTTP
app.use((req, res, next) => {
    const start = process.hrtime.bigint();

    res.on('finish', () => {
        const duration =
            Number(process.hrtime.bigint() - start) / 1e9;

        const labels = {
            method: req.method,
            route: req.route?.path
                ? req.baseUrl + req.route.path
                : req.path,
            status_code: String(res.statusCode)
        };

        httpRequestsTotal.inc(labels);
        httpRequestDuration.observe(labels, duration);
    });

    next();
});

// Vérification PostgreSQL
pool.query('SELECT NOW()')
    .then(() => console.log('Connexion PostgreSQL réussie'))
    .catch(err => console.error('Erreur PostgreSQL :', err.message));


// ==========================================
// POST /users - Création avec validation
// ==========================================

app.post('/users', async (req, res) => {
    try {
        const { name, email } = req.body || {};

        // Vérification des champs obligatoires
        if (
            typeof name !== 'string' ||
            typeof email !== 'string' ||
            !name.trim() ||
            !email.trim()
        ) {
            return res.status(400).json({
                error: 'Le nom et l email sont obligatoires'
            });
        }

        const cleanName = name.trim();
        const cleanEmail = email.trim().toLowerCase();

        // Validation du nom
        if (cleanName.length < 2 || cleanName.length > 100) {
            return res.status(400).json({
                error: 'Le nom doit contenir entre 2 et 100 caractères'
            });
        }

        // Validation de l'adresse email
        if (!validator.isEmail(cleanEmail)) {
            return res.status(400).json({
                error: 'Adresse email invalide'
            });
        }

        // Insertion sécurisée avec paramètres SQL
        const result = await pool.query(
            'INSERT INTO users (name, email) VALUES ($1, $2) RETURNING *',
            [cleanName, cleanEmail]
        );

        // Invalidation du cache Redis
        await redisClient.del(USERS_CACHE_KEY);

        return res.status(201).json(result.rows[0]);

    } catch (err) {
        if (err.code === '23505') {
            return res.status(409).json({
                error: 'Cet email existe déjà'
            });
        }

        console.error('Erreur POST /users :', err.message);

        return res.status(500).json({
            error: 'Erreur serveur'
        });
    }
});


// ==========================================
// GET /users - Liste des utilisateurs
// ==========================================

app.get('/users', async (req, res) => {
    try {
        const cachedUsers = await redisClient.get(USERS_CACHE_KEY);

        if (cachedUsers) {
            console.log('Cache HIT : données récupérées depuis Redis');
            return res.status(200).json(JSON.parse(cachedUsers));
        }

        console.log('Cache MISS : récupération depuis PostgreSQL');

        const result = await pool.query(
            'SELECT * FROM users ORDER BY id'
        );

        await redisClient.set(
            USERS_CACHE_KEY,
            JSON.stringify(result.rows),
            { EX: CACHE_TTL }
        );

        return res.status(200).json(result.rows);

    } catch (err) {
        console.error('Erreur GET /users :', err.message);

        return res.status(500).json({
            error: 'Erreur serveur'
        });
    }
});


// ==========================================
// GET /users/:id - Détail utilisateur
// ==========================================

app.get('/users/:id', async (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isSafeInteger(id) || id <= 0) {
            return res.status(400).json({
                error: 'Identifiant invalide'
            });
        }

        const result = await pool.query(
            'SELECT * FROM users WHERE id = $1',
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                error: 'Utilisateur introuvable'
            });
        }

        return res.status(200).json(result.rows[0]);

    } catch (err) {
        console.error('Erreur GET /users/:id :', err.message);

        return res.status(500).json({
            error: 'Erreur serveur'
        });
    }
});


// ==========================================
// DELETE /users/:id - Suppression utilisateur
// ==========================================

app.delete('/users/:id', async (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isSafeInteger(id) || id <= 0) {
            return res.status(400).json({
                error: 'Identifiant invalide'
            });
        }

        const result = await pool.query(
            'DELETE FROM users WHERE id = $1 RETURNING id',
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                error: 'Utilisateur introuvable'
            });
        }

        // Invalidation du cache Redis
        await redisClient.del(USERS_CACHE_KEY);

        return res.status(204).send();

    } catch (err) {
        console.error('Erreur DELETE /users/:id :', err.message);

        return res.status(500).json({
            error: 'Erreur serveur'
        });
    }
});


// ==========================================
// Démarrage du serveur
// ==========================================

async function startServer() {
    try {
        await redisClient.connect();

        console.log('Connexion Redis réussie');

        app.listen(PORT, () => {
            console.log(`Users-Service démarré sur le port ${PORT}`);
        });

    } catch (err) {
        console.error('Impossible de démarrer le serveur :', err);
        process.exit(1);
    }
}

startServer();
