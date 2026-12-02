<?php

declare(strict_types=1);

// Run: C:\tools\php84\php.exe mautic\tests\UserSyncTest.php
// Uses in-memory SQLite and a fake Mautic, so it touches no real database or server.

require __DIR__.'/../src/UserSync.php';

use SecureTS\Mautic\UserSync;

$failures = 0;
function check(string $name, bool $ok): void
{
    global $failures;
    echo ($ok ? 'PASS ' : 'FAIL ').$name."\n";
    $failures += $ok ? 0 : 1;
}

function database(): PDO
{
    $db = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    $db->exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, email TEXT)');
    $db->exec('CREATE TABLE subscriptions (id INTEGER PRIMARY KEY, user_id INTEGER, plan TEXT, status TEXT, ends_at TEXT, created_at TEXT)');

    return $db;
}

// 1. Tags each user with their live plan and removes the other plan tags.
$db = database();
$db->exec("INSERT INTO users (id, name, email) VALUES (1, 'Free Person', 'free@example.test'), (2, 'Pro Person', 'Pro@Example.test'), (3, 'Gone Ultra', 'gone@example.test')");
$db->exec("INSERT INTO subscriptions (user_id, plan, status, ends_at, created_at) VALUES (2, 'pro', 'active', NULL, '2026-01-01'), (3, 'ultra', 'canceled', NULL, '2026-01-01')");
$sent = [];
$result = (new UserSync($db, function (string $path, array $body) use (&$sent): array {
    $sent[] = [$path, $body];

    return ['status' => 201, 'body' => []];
}))->run();
$contacts = array_column($sent[0][1], null, 'email');

check('syncs every user', $result === ['synced' => 3, 'failed' => 0]);
check('posts to the batch endpoint', $sent[0][0] === '/api/contacts/batch/new');
check('pro user is tagged plan-pro', in_array('plan-pro', $contacts['pro@example.test']['tags'], true));
check('pro user loses plan-free', in_array('-plan-free', $contacts['pro@example.test']['tags'], true));
check('email is lowercased and name split', $contacts['pro@example.test']['firstname'] === 'Pro' && $contacts['pro@example.test']['lastname'] === 'Person');
check('canceled subscription counts as free', in_array('plan-free', $contacts['gone@example.test']['tags'], true));
check('everyone is tagged securets', count(array_filter($contacts, fn ($c) => in_array('securets', $c['tags'], true))) === 3);

// 2. Expired subscriptions count as free.
$db = database();
$db->exec("INSERT INTO users (id, name, email) VALUES (1, 'Old Pro', 'old@example.test')");
$db->exec("INSERT INTO subscriptions (user_id, plan, status, ends_at, created_at) VALUES (1, 'pro', 'active', '2000-01-01 00:00:00', '1999-01-01')");
$sent = [];
(new UserSync($db, function (string $path, array $body) use (&$sent): array {
    $sent[] = $body;

    return ['status' => 201, 'body' => []];
}))->run();
check('expired subscription counts as free', in_array('plan-free', $sent[0][0]['tags'], true));

// 3. Batches of 100 and rejected batches are counted as failed.
$db = database();
$insert = $db->prepare('INSERT INTO users (id, name, email) VALUES (?, ?, ?)');
foreach (range(1, 150) as $id) {
    $insert->execute([$id, "User {$id}", "user{$id}@example.test"]);
}
$calls = 0;
$result = (new UserSync($db, function (string $path, array $body) use (&$calls): array {
    $calls++;

    return $calls === 1 ? ['status' => 201, 'body' => ['errors' => [['message' => 'bad']]]] : ['status' => 500, 'body' => []];
}))->run();
check('sends 150 users in 2 batches', $calls === 2);
check('counts rejected contacts as failed', $result === ['synced' => 99, 'failed' => 51]);

echo $failures === 0 ? "All tests passed.\n" : "{$failures} test(s) failed.\n";
exit($failures === 0 ? 0 : 1);
