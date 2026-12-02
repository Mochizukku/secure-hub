# Mautic (product marketing)

Local Mautic 7 install for SecureTS. It lives outside the admin and web apps. The admin console only has a **Marketing (Mautic) ↗** link in its sidebar.

`sync.php` copies every SecureTS user into Mautic as a contact. Each contact is tagged `securets` and `plan-free`, `plan-pro`, `plan-ultra` or `plan-ultra_plus`. Build segments, emails and campaigns from those tags in Mautic.

Each PC runs its own copy. Contacts and campaigns are not shared between collaborators.

## Files

| File | Purpose |
|---|---|
| `setup.ps1` | One-time install: database, Mautic installer, API, API user |
| `serve.ps1`, `router.php` | Run Mautic at http://127.0.0.1:8002 |
| `enable-api.php` | Turns on Mautic's API (called by `setup.ps1`) |
| `sync.php`, `src/UserSync.php` | Copy SecureTS users into Mautic |
| `tests/UserSyncTest.php` | Sync tests (in-memory SQLite, fake Mautic) |

Gitignored: `app/` (the Mautic release), the release zip, `.env.local` (passwords) and `.last-sync.json`.

## Requirements

- PHP 8.4 with `intl`, `gd`, `zip`, `mysqli`, `pdo_mysql`, `pdo_pgsql`, `bcmath`, `sodium`, `curl`, `mbstring`. The default path is `C:\tools\php84\php.exe`. Mautic 7 does not run on PHP 8.5.
- MariaDB 10.11+ or MySQL 8.4+ for Mautic's own data. XAMPP's MariaDB works.
- No Docker and no Composer.

## Setup (once per PC)

1. Download `7.2.3.zip` from https://github.com/mautic/mautic/releases and unzip it into `mautic\app`.
2. Start MariaDB (XAMPP Control Panel → MySQL → Start).
3. From the repo root:

   ```powershell
   powershell -ExecutionPolicy Bypass -File mautic\setup.ps1 -AdminEmail you@example.com
   ```

   This creates the `mautic` database and user, runs the Mautic installer, turns on the API, and creates the `securets-sync` API user. Passwords are written to `mautic\.env.local`.
4. Build Mautic's cache once. The first web request times out on Windows without this step, and it can take several minutes:

   ```powershell
   cd mautic\app; C:\tools\php84\php.exe -d memory_limit=2G -d max_execution_time=0 bin\console cache:warmup
   ```

5. To sync real users, add the SecureTS database connection to `mautic\.env.local`. These are the same values as the `DB_*` settings the admin app uses:

   ```
   SECURETS_DB_DRIVER=pgsql
   SECURETS_DB_HOST=...
   SECURETS_DB_PORT=5432
   SECURETS_DB_DATABASE=postgres
   SECURETS_DB_USERNAME=...
   SECURETS_DB_PASSWORD=...
   ```

## Run

```powershell
powershell -File mautic\serve.ps1
```

Always start Mautic with `serve.ps1`, not with a plain `php -S`. The script sets `OPENSSL_CONF`; without it, Windows PHP can't create Mautic's login certificate and pages show "Uh oh! I think I broke it."

Mautic runs at http://127.0.0.1:8002. Sign in as `admin` with `MAUTIC_ADMIN_PASSWORD` from `.env.local`. The admin console's sidebar link opens the same address. If Mautic runs somewhere else, set `MAUTIC_URL` in `admin\web\.env`.

## Sync users

```powershell
C:\tools\php84\php.exe mautic\sync.php
```

- Only reads the SecureTS `users` and `subscriptions` tables. It writes nothing to that database.
- Safe to repeat. Contacts are matched by email, and a user who changes plan loses the old `plan-*` tag.
- The last result is saved in `mautic\.last-sync.json`.

Tests:

```powershell
C:\tools\php84\php.exe mautic\tests\UserSyncTest.php
```

## Sending email

Mautic → Settings → Configuration → Email Settings. Use the same Gmail SMTP account as the admin OTP, or a separate one.
