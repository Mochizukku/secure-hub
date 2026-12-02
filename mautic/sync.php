<?php

declare(strict_types=1);

// Push SecureTS users to Mautic. Run from the repo root:
//   C:\tools\php84\php.exe mautic\sync.php
// Reads MAUTIC_* and SECURETS_DB_* from mautic/.env.local. Only reads the SecureTS database.

require __DIR__.'/src/UserSync.php';

use SecureTS\Mautic\UserSync;

$envFile = $argv[1] ?? __DIR__.'/.env.local';
if (! is_file($envFile)) {
    fwrite(STDERR, "Missing mautic/.env.local. Run mautic/setup.ps1 first.\n");
    exit(1);
}

$env = [];
foreach (file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
    if (preg_match('/^\s*([A-Z_]+)=(.*)$/', $line, $match)) {
        $env[$match[1]] = trim($match[2], " \t\"'");
    }
}

$driver = $env['SECURETS_DB_DRIVER'] ?? 'pgsql';
$required = ['MAUTIC_URL', 'MAUTIC_API_USER', 'MAUTIC_API_PASSWORD', 'SECURETS_DB_DATABASE'];
if ($driver !== 'sqlite') {
    array_push($required, 'SECURETS_DB_HOST', 'SECURETS_DB_USERNAME', 'SECURETS_DB_PASSWORD');
}
$missing = array_filter($required, fn (string $key): bool => ($env[$key] ?? '') === '');
if ($missing !== []) {
    fwrite(STDERR, 'Set these in mautic/.env.local: '.implode(', ', $missing)."\n");
    exit(1);
}

$dsn = $driver === 'sqlite'
    ? 'sqlite:'.$env['SECURETS_DB_DATABASE']
    : ($driver === 'pgsql'
    ? sprintf('pgsql:host=%s;port=%s;dbname=%s;sslmode=%s', $env['SECURETS_DB_HOST'], $env['SECURETS_DB_PORT'] ?? '5432', $env['SECURETS_DB_DATABASE'], $env['SECURETS_DB_SSLMODE'] ?? 'require')
    : sprintf('%s:host=%s;port=%s;dbname=%s', $driver, $env['SECURETS_DB_HOST'], $env['SECURETS_DB_PORT'] ?? '3306', $env['SECURETS_DB_DATABASE']));

try {
    $db = new PDO($dsn, $env['SECURETS_DB_USERNAME'] ?? null, $env['SECURETS_DB_PASSWORD'] ?? null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
} catch (PDOException) {
    fwrite(STDERR, "Could not connect to the SecureTS database. Check SECURETS_DB_* in mautic/.env.local.\n");
    exit(1);
}

$baseUrl = rtrim($env['MAUTIC_URL'], '/');
$post = function (string $path, array $body) use ($baseUrl, $env): array {
    $curl = curl_init($baseUrl.$path);
    curl_setopt_array($curl, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode($body),
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Accept: application/json'],
        CURLOPT_USERPWD => $env['MAUTIC_API_USER'].':'.$env['MAUTIC_API_PASSWORD'],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 120,
    ]);
    $response = curl_exec($curl);
    $status = (int) curl_getinfo($curl, CURLINFO_HTTP_CODE);

    return ['status' => $status, 'body' => is_string($response) ? (array) json_decode($response, true) : []];
};

$result = (new UserSync($db, $post))->run();

file_put_contents(__DIR__.'/.last-sync.json', json_encode($result + ['synced_at' => gmdate('c')], JSON_PRETTY_PRINT));
echo "Synced {$result['synced']} contacts, {$result['failed']} failed.\n";
exit($result['failed'] === 0 ? 0 : 1);
