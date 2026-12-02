<?php

declare(strict_types=1);

namespace SecureTS\Mautic;

use PDO;

/**
 * Pushes SecureTS users to Mautic as contacts tagged "securets" and "plan-{key}".
 * Standalone: it only needs a PDO connection to the SecureTS database and a
 * function that POSTs JSON to Mautic, so it runs outside the admin and web apps.
 */
final class UserSync
{
    public const PLANS = ['free', 'pro', 'ultra', 'ultra_plus'];

    private const BATCH_SIZE = 100;

    /** Subscription statuses that count as the user's current plan. */
    private const LIVE = ['active', 'trialing'];

    /**
     * @param  callable(string $path, array<int, array<string, mixed>> $body): array{status: int, body: array<string, mixed>}  $post
     */
    public function __construct(private PDO $db, private $post) {}

    /**
     * @return array{synced: int, failed: int}
     */
    public function run(): array
    {
        $plans = $this->currentPlans();
        $synced = 0;
        $failed = 0;
        $lastId = 0;

        do {
            $statement = $this->db->prepare('SELECT id, name, email FROM users WHERE email IS NOT NULL AND id > ? ORDER BY id LIMIT '.self::BATCH_SIZE);
            $statement->execute([$lastId]);
            $users = $statement->fetchAll(PDO::FETCH_ASSOC);

            if ($users === []) {
                break;
            }

            $lastId = (int) end($users)['id'];
            $contacts = array_map(fn (array $user): array => $this->contact($user, $plans[(int) $user['id']] ?? 'free'), $users);

            $response = ($this->post)('/api/contacts/batch/new', $contacts);

            if ($response['status'] < 200 || $response['status'] >= 300) {
                $failed += count($contacts);

                continue;
            }

            $errors = count((array) ($response['body']['errors'] ?? []));
            $failed += $errors;
            $synced += count($contacts) - $errors;
        } while (count($users) === self::BATCH_SIZE);

        return ['synced' => $synced, 'failed' => $failed];
    }

    /**
     * @param  array{id: int|string, name: string|null, email: string}  $user
     * @return array<string, mixed>
     */
    private function contact(array $user, string $plan): array
    {
        [$first, $last] = array_pad(explode(' ', trim((string) $user['name']), 2), 2, '');

        // A leading "-" removes a tag, so a user who changes tier loses the old plan tag.
        $tags = ['securets', "plan-{$plan}"];
        foreach (self::PLANS as $key) {
            if ($key !== $plan) {
                $tags[] = "-plan-{$key}";
            }
        }

        return [
            'email' => strtolower($user['email']),
            'firstname' => $first,
            'lastname' => $last,
            'tags' => $tags,
        ];
    }

    /**
     * Current plan per user id: the newest live, unexpired subscription.
     *
     * @return array<int, string>
     */
    private function currentPlans(): array
    {
        $placeholders = implode(',', array_fill(0, count(self::LIVE), '?'));
        $statement = $this->db->prepare(
            "SELECT user_id, plan FROM subscriptions WHERE status IN ({$placeholders}) AND (ends_at IS NULL OR ends_at > ?) ORDER BY created_at"
        );
        $statement->execute([...self::LIVE, gmdate('Y-m-d H:i:s')]);

        $plans = [];
        foreach ($statement->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $plans[(int) $row['user_id']] = (string) $row['plan'];
        }

        return $plans;
    }
}
