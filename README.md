# Cloud Microservices

A containerized microservices project demonstrating service development,
API gateway routing, observability, scaling, caching, API security,
relational database design, SQL optimization, and Infrastructure as
Code.

## Contents

-   [Overview](#overview)
-   [Architecture](#architecture)
-   [Technology stack](#technology-stack)
-   [Prerequisites](#prerequisites)
-   [Repository layout](#repository-layout)
-   [Configuration](#configuration)
-   [Run locally](#run-locally)
-   [API](#api)
-   [Monitoring](#monitoring)
-   [Scaling and caching](#scaling-and-caching)
-   [Security](#security)
-   [Database design and performance](#database-design-and-performance)
-   [Terraform bonus](#terraform-bonus)
-   [Validation](#validation)
-   [Troubleshooting](#troubleshooting)
-   [Publishing safely](#publishing-safely)

## Overview

This project implements a small microservices environment using Docker
Compose.

-   **Users service:** user API, Prometheus instrumentation, Redis
    cache, validation and rate limiting.
-   **Products service:** product CRUD API.
-   **NGINX:** reverse proxy/API gateway for `/users` and `/products`.
-   **PostgreSQL:** shared relational database.
-   **Redis:** cache for the users list.
-   **Prometheus:** scrapes application metrics.
-   **Grafana:** dashboards for metrics visualization.
-   **Terraform:** bonus example provisioning a Docker-managed NGINX
    container.

## Architecture

``` text
Client
  |
  v
NGINX gateway :8080
  |                         |
  +-- /users --------------> users-service :3000 (3 replicas)
  |                              |       |
  |                              v       v
  |                           PostgreSQL Redis
  |
  +-- /products ------------> products-service :3001
                                 |
                                 v
                              PostgreSQL

Prometheus :9090 ---> users-service /metrics
Grafana :3001 ------> Prometheus
```

The services communicate over the Docker Compose network. The users
service is scalable and Prometheus discovers its replicas using Docker
DNS service discovery.

**Port clarification:** Products listens on port `3001` inside the
Compose network. Grafana is exposed on host port `3001` and listens on
container port `3000`; these are separate network contexts.

## Technology stack

  Technology                Role
  ------------------------- ------------------------------
  Node.js / Express         Backend APIs
  PostgreSQL 16             Relational database
  Redis 7                   In-memory cache
  NGINX                     API gateway / reverse proxy
  Prometheus                Metrics collection
  Grafana                   Metrics visualization
  Docker / Docker Compose   Containers and orchestration
  Terraform                 Infrastructure as Code
  `prom-client`             Prometheus instrumentation
  `express-rate-limit`      Rate limiting
  `validator`               Input validation

## Prerequisites

-   Docker Desktop with Docker Compose
-   Git
-   Terraform (only for the bonus)

Verify installations in PowerShell:

``` powershell
docker --version
docker compose version
git --version
terraform --version
```

Start Docker Desktop before launching the application.

## Repository layout

The following is the intended high-level layout. Some scripts, report
files, screenshots, or supporting source files may be stored in
additional folders.

``` text
cloud-microservices/
├── users-service/
│   ├── Dockerfile
│   ├── package.json
│   └── ... application source
├── products-service/
│   ├── Dockerfile
│   ├── package.json
│   └── ... application source
├── nginx/
│   └── gateway.conf
├── prometheus/
│   └── prometheus.yml
├── terraform/
│   ├── main.tf
│   └── .terraform.lock.hcl
├── docker-compose.yml
├── .env.example
├── .gitignore
├── module7_tables.sql
├── module8_orders.sql
└── module8_indexes.sql
```

The SQL filenames above reflect the scripts created during the project;
keep them in the locations used by your actual repository.

## Configuration

Create a local `.env` from the committed example:

``` powershell
Copy-Item .env.example .env
```

Edit `.env` and set strong local passwords. The application
configuration uses variables such as:

``` dotenv
POSTGRES_USER=admin
POSTGRES_PASSWORD=REPLACE_WITH_A_STRONG_PASSWORD
POSTGRES_DB=users_db

DB_HOST=postgres
DB_PORT=5432
DB_USER=app_user
DB_PASSWORD=REPLACE_WITH_A_STRONG_PASSWORD
DB_NAME=users_db

REDIS_HOST=redis
REDIS_PORT=6379
```

These are variable-name examples and placeholders, not working
credentials. Confirm the exact variables against `docker-compose.yml`
and the service code.

The administrative database account is used for initialization. The
application services connect with the restricted `app_user` account.

**Never commit `.env` or real credentials.** Commit `.env.example` only
with placeholder values.

## Run locally

Run commands from the repository root.

### Build and start

``` powershell
docker compose up -d --build
```

### Check containers

``` powershell
docker compose ps
```

### Follow logs

``` powershell
docker compose logs -f
```

For a specific service:

``` powershell
docker compose logs -f users-service
docker compose logs -f products-service
docker compose logs -f nginx
```

### Stop the stack

``` powershell
docker compose down
```

To remove named volumes as well (this deletes persisted database and
Grafana data), use only when you intentionally want a reset:

``` powershell
docker compose down -v
```

## API

The gateway is exposed at `http://localhost:8080`.

### Users

The users API is routed under `/users`.

  Method   Endpoint     Purpose
  -------- ------------ --------------------------------------------------
  GET      `/users`     Retrieve the users list
  GET      `/metrics`   Prometheus metrics endpoint on the users service

The service also includes user-input validation and cache invalidation
on relevant write operations. Check the actual users-service routes for
the complete supported method list.

Example:

``` powershell
Invoke-WebRequest http://localhost:8080/users
```

### Products

The products API is routed under `/products`.

  Method   Endpoint          Purpose
  -------- ----------------- ----------------------
  GET      `/products`       List products
  GET      `/products/:id`   Retrieve one product
  POST     `/products`       Create a product
  DELETE   `/products/:id`   Delete a product

Example:

``` powershell
Invoke-WebRequest http://localhost:8080/products
```

Example create request:

``` powershell
$body = @{
    name  = "Keyboard"
    price = 49.99
} | ConvertTo-Json

Invoke-RestMethod `
    -Uri http://localhost:8080/products `
    -Method Post `
    -ContentType "application/json" `
    -Body $body
```

Check the products service implementation for its exact request schema.

## Monitoring

### Prometheus

Open <http://localhost:9090>.

The users service exposes `/metrics`. Instrumentation includes:

-   `http_requests_total` --- HTTP request counter.
-   `http_request_duration_seconds` --- HTTP request-duration histogram.

Prometheus uses Docker DNS service discovery for `users-service`. Open
**Status → Targets** in Prometheus and verify that discovered replicas
are `UP`.

### Grafana

Open <http://localhost:3001>.

Configure Prometheus as a Grafana data source using the Compose-network
address:

``` text
http://prometheus:9090
```

Use the configured Grafana credentials from your local
Compose/environment configuration; do not assume default credentials.

## Scaling and caching

### Users service scaling

Scale to three replicas:

``` powershell
docker compose up -d --scale users-service=3
docker compose ps
```

NGINX distributes requests to the users service. The service adds an
`X-Instance` response header to identify the replica handling a request.
A test of 30 requests verified distribution across the three replicas.

Prometheus discovers the replicas through Docker DNS service discovery.

### Redis cache

The users list is cached in Redis with:

-   Cache key: `users:all`
-   TTL: 60 seconds
-   Cache miss: read from PostgreSQL and populate Redis.
-   Cache hit: return the cached result.
-   User create/delete: invalidate the cached list.

A 100-request warm-cache test measured an average response time of
approximately **16.64 ms** in the test environment. This is an observed
result, not a performance guarantee.

**Rate-limiter scope:** `express-rate-limit` uses an in-memory counter
per service instance in this project. With multiple replicas, each
replica has its own counter; the limit is therefore not global across
all replicas. A shared rate-limit store would be needed for a global
limit.

## Security

Implemented controls include:

  -----------------------------------------------------------------------
  Risk                                Mitigation / validation
  ----------------------------------- -----------------------------------
  Secrets in source control           `.env` file and `.gitignore`;
                                      publish `.env.example` only

  Excessive database privileges       Restricted PostgreSQL `app_user`

  Invalid user input                  Required-field, email, length and
                                      ID validation

  SQL injection                       Parameterized SQL queries

  Oversized request bodies            JSON body limit of 10 KB

  Excessive requests                  `express-rate-limit`; HTTP 429 when
                                      the per-instance limit is exceeded

  Poor request traceability           Logs include timestamp, client IP,
                                      method, route and HTTP status

  Untrusted browser origins           Explicit CORS origin/method
                                      configuration
  -----------------------------------------------------------------------

Additional behavior tested:

-   Invalid input returns HTTP `400`.
-   Duplicate email returns HTTP `409`.
-   Rate-limit excess returns HTTP `429`.
-   CORS allows the configured origin `http://localhost:3000` and
    configured methods.

CORS is not authentication or authorization. It controls browser
cross-origin access; it does not prevent direct API calls from other
clients.

## Database design and performance

### Schema

The database includes:

-   `users`
-   `products`
-   `roles`
-   `categories`
-   `orders`

Relationships:

-   `users.role_id` references `roles.id`.
-   `products.category_id` references `categories.id`.
-   `orders.user_id` references `users.id`.

Foreign keys enforce referential integrity. The role and category
references are nullable to support existing records without an assigned
role or category.

The schema was reviewed against Third Normal Form (3NF), based on the
implemented attributes and functional dependencies. A fuller e-commerce
design could add an `order_items` table to represent the products and
quantities within each order.

### Performance exercise

The `orders` table was populated to **100,000 rows**. Three query
patterns were analyzed with `EXPLAIN ANALYZE`:

1.  Filter orders by `user_id`.
2.  Filter orders by `status`.
3.  Retrieve the 20 most recent orders by `order_date`.

Indexes created:

``` sql
CREATE INDEX idx_orders_user_id
    ON orders(user_id);

CREATE INDEX idx_orders_status
    ON orders(status);

CREATE INDEX idx_orders_order_date
    ON orders(order_date DESC);

ANALYZE orders;
```

### Measured execution times

  Query                      Before (ms)   After (ms)   Observed change
  ------------------------ ------------- ------------ -----------------
  `user_id = 3`                    6.117        6.424       \~5% slower
  `status = 'completed'`           8.947        3.765    \~57.9% faster
  Latest 20 orders                10.763        0.104    \~99.0% faster

These figures are from the recorded test run and may vary across
machines and executions. The `user_id` query returned a large share of
the table, so the index did not improve that measurement. The status
query used an index-assisted bitmap scan, while the latest-orders query
benefited from an index scan matching the sort order and limit.

## Terraform bonus

The `terraform/` directory contains a separate Docker deployment using
the `kreuzwerker/docker` provider.

Resources:

-   `docker_image.nginx` --- manages the `nginx:alpine` image.
-   `docker_container.terraform_nginx` --- creates a container named
    `terraform-nginx`.

The container maps host port `8081` to container port `80`.

Run from the Terraform directory:

``` powershell
cd terraform
terraform init
terraform fmt
terraform validate
terraform plan
terraform apply
```

Review the plan and enter `yes` when prompted to approve the deployment.

Verify:

``` powershell
docker ps --filter "name=terraform-nginx"
Invoke-WebRequest http://localhost:8081
terraform state list
terraform show
```

The completed test returned **HTTP 200 OK** and the default NGINX
welcome page. Terraform state listed:

``` text
docker_container.terraform_nginx
docker_image.nginx
```

To remove the Terraform-managed resources after collecting any required
screenshots:

``` powershell
terraform destroy
```

Review the destruction plan before confirming. The image is configured
with `keep_locally = true`, so it remains on the local Docker host.

## Testing and validation

The project work included these checks:

-   Docker Compose startup and inter-service connectivity.
-   Users and products API access through NGINX.
-   Products CRUD operations.
-   Prometheus scraping and Grafana visualization.
-   Three users-service replicas and load distribution.
-   Redis cache hit, miss, TTL and invalidation behavior.
-   Input validation, database privileges, security logging, rate
    limiting and CORS.
-   Database foreign-key verification and relational joins.
-   100,000 orders and query-plan comparisons before/after indexes.
-   Terraform provisioning, state inspection and HTTP verification of
    NGINX.

## Troubleshooting

### Docker Engine is unavailable

Start Docker Desktop and check:

``` powershell
docker info
```

### A service is unhealthy or exits

``` powershell
docker compose ps
docker compose logs <service-name>
```

### A port is already in use

Check for another process or container using the host port. Stop the
conflicting process or change the host-port mapping in the Compose
configuration.

### Database connection fails

Check that PostgreSQL is healthy, `.env` values match the configured
database, the application uses `postgres` as its Compose-network
hostname, and `app_user` has the required database/schema/table/sequence
permissions.

### Terraform cannot connect to Docker

Make sure Docker Desktop is running and the Docker Engine named pipe
configured in `terraform/main.tf` is available.

## Publishing safely

Before pushing this repository to a public Git host:

1.  Ensure `.env` is ignored by Git.
2.  Commit `.env.example` only with placeholder values.
3.  Ignore `node_modules/`, Terraform state and local generated data.
4.  Do not commit passwords, tokens, API keys or private connection
    details.
5.  If a secret was previously committed, rotate it. Adding it to
    `.gitignore` does not remove it from Git history.

Suggested `.gitignore` entries:

``` gitignore
# Environment secrets
.env
.env.*
!.env.example

# Node dependencies and logs
node_modules/
npm-debug.log*
*.log

# Terraform local data and state
**/.terraform/*
*.tfstate
*.tfstate.*
*.tfplan

# Local/editor files
.vscode/
.DS_Store
Thumbs.db
```

Keep `terraform/.terraform.lock.hcl` in version control so provider
selections are reproducible.

## Author

**Project:** Cloud Microservices\
**Topics:** Microservices, Docker, API gateway, observability, caching,
API security, PostgreSQL, SQL optimization and Terraform.

------------------------------------------------------------------------

This README describes the implementation and test results recorded
during the project. Keep endpoint details and configuration examples
synchronized with the actual source code as the repository changes.
