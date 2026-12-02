# One-time local Mautic install for SecureTS. Run from the repo root:
#   powershell -ExecutionPolicy Bypass -File mautic\setup.ps1
# Needs: mautic\app (unzipped Mautic 7 release), PHP 8.4, and a running MariaDB/MySQL.
param(
    [string]$Php = 'C:\tools\php84\php.exe',
    [string]$Mysql = 'C:\xampp\mysql\bin\mysql.exe',
    [string]$MysqlRootUser = 'root',
    [string]$AdminEmail = ''
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$app = Join-Path $root 'app'
$envFile = Join-Path $root '.env.local'

if (-not (Test-Path (Join-Path $app 'bin\console'))) { throw "Unzip the Mautic release into $app first." }

# Windows PHP can't find OpenSSL's config by itself (Mautic needs it for its login certificate).
$opensslConf = Join-Path (Split-Path $Php) 'extras\ssl\openssl.cnf'
if (Test-Path $opensslConf) { $env:OPENSSL_CONF = $opensslConf }

function New-Secret { -join ((1..24) | ForEach-Object { '{0:x}' -f (Get-Random -Maximum 16) }) }

if (-not (Test-Path $envFile)) {
    @(
        '# Local Mautic secrets. Never commit.',
        'MAUTIC_URL=http://127.0.0.1:8002',
        'MAUTIC_DB_NAME=mautic',
        'MAUTIC_DB_USER=mautic',
        "MAUTIC_DB_PASSWORD=$(New-Secret)",
        'MAUTIC_ADMIN_USER=admin',
        "MAUTIC_ADMIN_PASSWORD=$(New-Secret)",
        'MAUTIC_API_USER=securets-sync',
        "MAUTIC_API_PASSWORD=$(New-Secret)"
    ) | Set-Content -Encoding ascii $envFile
}

$cfg = @{}
Get-Content $envFile | Where-Object { $_ -match '^\s*([A-Z_]+)=(.*)$' } | ForEach-Object {
    $null = $_ -match '^\s*([A-Z_]+)=(.*)$'; $cfg[$Matches[1]] = $Matches[2]
}
if (-not $AdminEmail) { $AdminEmail = Read-Host 'Mautic admin email' }

# 1. Database and its own user.
$sql = "CREATE DATABASE IF NOT EXISTS ``$($cfg.MAUTIC_DB_NAME)`` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; " +
       "CREATE USER IF NOT EXISTS '$($cfg.MAUTIC_DB_USER)'@'localhost' IDENTIFIED BY '$($cfg.MAUTIC_DB_PASSWORD)'; " +
       "GRANT ALL PRIVILEGES ON ``$($cfg.MAUTIC_DB_NAME)``.* TO '$($cfg.MAUTIC_DB_USER)'@'localhost'; FLUSH PRIVILEGES;"
& $Mysql "-u$MysqlRootUser" -e $sql
if ($LASTEXITCODE -ne 0) { throw 'Could not create the Mautic database. Is MariaDB running?' }

# 2. Mautic installer (skipped when already installed).
Push-Location $app
try {
    if (-not (Test-Path 'config\local.php') -or -not (Select-String -Quiet -Path 'config\local.php' -Pattern "'db_driver'")) {
        & $Php -d memory_limit=1G bin\console mautic:install $cfg.MAUTIC_URL --force --no-interaction `
            --db_driver=pdo_mysql --db_host=127.0.0.1 --db_port=3306 `
            --db_name=$($cfg.MAUTIC_DB_NAME) --db_user=$($cfg.MAUTIC_DB_USER) --db_password=$($cfg.MAUTIC_DB_PASSWORD) `
            --db_backup_tables=false `
            --admin_firstname=SecureTS --admin_lastname=Admin --admin_username=$($cfg.MAUTIC_ADMIN_USER) `
            --admin_email=$AdminEmail --admin_password=$($cfg.MAUTIC_ADMIN_PASSWORD)
        if ($LASTEXITCODE -ne 0) { throw 'mautic:install failed.' }
    }

    # 3. Turn on the REST API with basic auth (used by SecureTS to sync contacts).
    & $Php (Join-Path $root 'enable-api.php')
    # cache:clear can hang on Windows; deleting the cache folder is enough.
    if (Test-Path 'var\cache') { Remove-Item -Recurse -Force 'var\cache' }
} finally {
    Pop-Location
}

# 4. API user for SecureTS, created through the API with the admin account.
$server = Start-Process -FilePath $Php -ArgumentList '-d', 'memory_limit=1G', '-S', '127.0.0.1:8002', (Join-Path $root 'router.php') -WorkingDirectory $root -PassThru -WindowStyle Hidden
try {
    Start-Sleep -Seconds 3
    $pair = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("$($cfg.MAUTIC_ADMIN_USER):$($cfg.MAUTIC_ADMIN_PASSWORD)"))
    $headers = @{ Authorization = "Basic $pair" }
    $existing = Invoke-RestMethod -Uri "$($cfg.MAUTIC_URL)/api/users?search=$($cfg.MAUTIC_API_USER)" -Headers $headers
    if ($existing.total -eq 0) {
        $body = @{
            username      = $cfg.MAUTIC_API_USER
            firstName     = 'SecureTS'
            lastName      = 'Sync'
            email         = 'securets-sync@localhost.test'
            role          = 1
            plainPassword = @{ password = $cfg.MAUTIC_API_PASSWORD; confirm = $cfg.MAUTIC_API_PASSWORD }
        } | ConvertTo-Json -Depth 3
        Invoke-RestMethod -Method Post -Uri "$($cfg.MAUTIC_URL)/api/users/new" -Headers $headers -ContentType 'application/json' -Body $body | Out-Null
    }
} finally {
    Stop-Process -Id $server.Id -ErrorAction SilentlyContinue
}

Write-Host 'Mautic is installed. Start it with: powershell -File mautic\serve.ps1'
Write-Host "Build the cache once (see mautic\README.md), add SECURETS_DB_* to $envFile, then sync with: php mautic\sync.php"
