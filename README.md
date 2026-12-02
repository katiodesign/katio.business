# Katio Business

Katio Business is a self-hosted operations app for freelancers, design studios, and service teams. It brings client records, quotes, internal invoices, project delivery, recurring contracts, and payment tracking into one workspace. The interface is in Spanish and uses Colombian pesos (COP) and the `America/Bogota` time zone.

## Features

- **Sales and client management** — Maintain a catalog of services and bundles, build quotes with discounts and price adjustments, and export quotes and internal invoices as PDFs.
- **Work planning and delivery** — Schedule jobs on a calendar, assign team members, and track deadlines, checklists, and notes.
- **Recurring services** — Track subscription renewals, onboarding tasks, and client credentials.
- **Payments and expenses** — Record customer deposits and balances, collaborator payments, and operating expenses.
- **Administration** — Manage user roles, review activity, and create encrypted backups of PostgreSQL data and private attachments.

Electronic tax invoicing, including Colombia's DIAN integration, and online payment processing are outside the current scope.

## Stack and requirements

| Component | Version or requirement |
| --- | --- |
| Application | Next.js App Router, React, and TypeScript |
| Runtime | Node.js 24 LTS, as used by the Docker image |
| Package manager | pnpm 11.25.0, pinned in `package.json` |
| Database | PostgreSQL 16, with Prisma migrations |
| Storage | A private, writable directory that persists across restarts and releases |
| Backup tools | Compatible `pg_dump` and `pg_restore` binaries on `PATH` for host installs. The Docker image includes PostgreSQL 16 client tools. |

## Quick start

Run the commands from the root of a clean checkout.

1. Copy [`.env.example`](.env.example) to `.env`. Set your database credentials, authentication secret, and encryption key using the [configuration reference](#configuration).
2. Start PostgreSQL, or point `DATABASE_URL` at an existing instance. The included Compose file starts a development database on `127.0.0.1:5432`.

   ```sh
   docker compose up -d --wait db
   ```

3. Install dependencies, generate the Prisma client, and initialize the database.

   ```sh
   pnpm install --frozen-lockfile
   pnpm db:generate
   pnpm exec prisma migrate deploy
   pnpm db:seed
   ```

4. Create the [first administrator](#first-administrator), then run the development server.

   ```sh
   pnpm dev
   ```

5. Open [http://localhost:3000/acceso](http://localhost:3000/acceso).

For build or type-check failures in this checkout, see [Build status](#build-status).

### First administrator

Katio Business uses administrator-managed accounts. On Linux or macOS, run the interactive bootstrap script after the database is initialized.

```sh
sh scripts/crear-administrador.sh
```

On Windows, supply the same values in a PowerShell session.

```powershell
$env:BOOTSTRAP_NAME = 'Site Administrator'
$env:BOOTSTRAP_EMAIL = 'admin@example.com'
$password = Read-Host 'Password (at least 14 characters)' -AsSecureString
try {
    $env:BOOTSTRAP_PASSWORD = [System.Net.NetworkCredential]::new('', $password).Password
    pnpm bootstrap
} finally {
    Remove-Item Env:BOOTSTRAP_NAME, Env:BOOTSTRAP_EMAIL, Env:BOOTSTRAP_PASSWORD -ErrorAction SilentlyContinue
    Remove-Variable password
}
```

The bootstrap command creates the initial superadministrator only when one does not already exist. Use the app's user administration screen to create subsequent accounts.

## Configuration

Use `.env` for local development. In production, inject environment variables through the process manager or hosting platform and keep secrets out of source control.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string. Use an address reachable from the application. URL-encode special characters in the database username or password. |
| `NEXTAUTH_URL` | Public application origin, such as `https://katio.example.com`. Use `http://localhost:3000` for local development. The production startup script requires HTTPS. |
| `NEXTAUTH_SECRET` | Random session secret. The production startup script requires at least 32 characters. |
| `MASTER_KEY` | A Base64-encoded, random 32-byte key for encrypted credentials and backups. Keep this key stable across releases and store a protected copy separately from the backups. |
| `STORAGE_PATH` | Private directory for attachments and backups. Use an absolute, writable, persistent path in production. The container example uses `/data`. |
| `MAX_ATTACHMENT_MB` | Attachment size limit in megabytes. The example configuration uses `10`. |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Settings for the bundled development database. Keep them consistent with `DATABASE_URL` when using that service. |
| `KATIO_CALENDAR_REMINDERS` | Set to `1` on the running application to enable the in-app calendar reminder worker. |

Generate each secret separately. Run the following command once for `NEXTAUTH_SECRET` and again for `MASTER_KEY`.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

## Production deployment

Use a dedicated PostgreSQL database, persistent private file storage, and an HTTPS reverse proxy or platform ingress. The app listens on port `3000` by default. Configure the proxy's request body limit to accommodate uploads.

### Docker

The [Dockerfile](Dockerfile) builds the application image. [`docker-compose.yml`](docker-compose.yml) provides PostgreSQL only. For production, provision PostgreSQL separately and give the app a reachable connection string.

Build from a clean checkout before adding environment files, backups, uploads, or local dependencies. The Dockerfile copies the build context into the image.

```sh
docker build -t katio-business:local .
```

Create a private environment file outside the build context with the production values from the configuration table. For `docker run --env-file`, use unquoted `KEY=value` lines. Set `STORAGE_PATH=/data`. If PostgreSQL runs in another container, connect both containers to the same Docker network and use the database service name in `DATABASE_URL`.

```sh
docker run -d --name katio-business --restart unless-stopped \
  --env-file /secure/path/katio-production.env \
  --mount type=volume,source=katio-storage,target=/data \
  --publish 127.0.0.1:3000:3000 \
  katio-business:local
```

This example publishes the app on loopback for a reverse proxy running on the same host. Keep the same storage volume when replacing the container. The image starts as a non-root user, so any bind-mounted storage directory must be writable by that user.

The container validates the production configuration, applies database migrations, and seeds the required roles, permissions, and payment methods before starting Next.js. On the first deployment, create the administrator after startup.

```sh
docker logs katio-business
docker exec -it katio-business sh scripts/crear-administrador.sh
```

### Node.js host

On a host with Node.js, pnpm, and PostgreSQL access, build the application from the project root.

```sh
pnpm install --frozen-lockfile
pnpm db:generate
pnpm build
```

Export the production environment variables and have your process manager run the startup script from the project root. It validates the environment, applies pending migrations, seeds reference data, and starts the production server.

```sh
sh scripts/start-production.sh
```

On the first deployment, run the [administrator bootstrap](#first-administrator) on the host with the same production database configuration.

On platforms with separate build, release, and runtime steps, run `pnpm exec prisma migrate deploy` and `pnpm db:seed` in the release step, then start the application with `pnpm start` using the same production configuration.

### Verify the deployment

```sh
curl --fail https://katio.example.com/api/health
```

The endpoint returns HTTP `200` when the application can query PostgreSQL and `503` when the database check fails. Then sign in at `/acceso` to verify the administrator account and end-to-end HTTPS configuration.

## Backups and recovery

A superadministrator can create and download a `.katio` backup from **Configuración → Copias de seguridad**. The archive includes PostgreSQL data and attachments and is encrypted using `MASTER_KEY`.

Before an upgrade, keep a backup outside the deployment host and verify recovery in a separate environment. To restore, stop the application and run the command from the project root with the target database, storage path, and matching key configured.

```sh
pnpm restore "/absolute/path/backup.katio" --confirmar-reemplazo
```

**Restoring overwrites database objects and copies the archived attachments into the target storage directory.** The restore command takes a precautionary backup first. Restart the application and sign in again once the restore completes.

## Development checks

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

### Build status

The current checkout imports `nodemailer` and `yauzl`, but TypeScript cannot resolve them from the declared dependencies. Resolve the runtime packages and their type declarations in the manifest and lockfile before building a production release.

## Operational references

- [Next.js self-hosting guide](https://nextjs.org/docs/app/guides/self-hosting)
- [Prisma migration commands](https://www.prisma.io/docs/orm/reference/prisma-cli-reference#migrate-deploy)
- [Docker container configuration](https://docs.docker.com/reference/cli/docker/container/run/)
