<?php

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

beforeEach(function (): void {
    config(['admin.emails' => ['admin@example.test']]);

    $this->admin = User::query()->forceCreate(['name' => 'Test Admin', 'email' => 'admin@example.test', 'password' => Hash::make('test-password')]);
    $this->bearer = fn (User $user, array $abilities = ['admin']) => $this->withToken($user->createToken('admin-mobile:test', $abilities)->plainTextToken);
});

it('gives the mobile token the same dashboard summary shape the app reads', function (): void {
    ($this->bearer)($this->admin)->getJson('/admin/api/summary')->assertOk()->assertJsonStructure([
        'adminName',
        'metrics' => ['users', 'sessions', 'devices', 'health'],
        'system' => ['database' => ['status']],
        'subscriptions' => [
            'tiers' => ['*' => ['key', 'label', 'price', 'subscribers', 'trialing', 'share', 'revenue']],
            'totals' => ['subscribers', 'paid_subscribers', 'revenue'],
            'paid_tiers' => ['*' => ['key', 'label']],
            'monthly' => ['*' => ['month', 'tiers', 'new', 'revenue']],
            'note',
        ],
    ]);
});

it('pages flagged devices and the audit log for the mobile token', function (): void {
    foreach (range(1, 21) as $index) {
        DB::table('devices')->insert(['user_id' => $this->admin->id, 'device_name' => "Phone {$index}", 'expo_push_token' => "device-{$index}", 'created_at' => now(), 'updated_at' => now()]);
    }

    ($this->bearer)($this->admin)->getJson('/admin/api/tables/devices?page=2')->assertOk()
        ->assertJson(['page' => 2, 'total' => 21, 'last_page' => 2, 'from' => 21, 'to' => 21])
        ->assertJsonStructure(['rows' => ['*' => ['id', 'name', 'owner', 'ip', 'location', 'status', 'state']]]);

    DB::table('admin_audit_events')->insert(['actor' => 'a', 'action' => 'Test', 'target' => 't', 'severity' => 'info', 'created_at' => now(), 'updated_at' => now()]);
    $this->getJson('/admin/api/tables/audit')->assertOk()
        ->assertJsonStructure(['rows' => ['*' => ['time', 'actor', 'action', 'target', 'severity']]]);
});

it('denies the dashboard without a token, without the admin ability, or off the allowlist', function (string $case): void {
    $other = User::query()->forceCreate(['name' => 'Other', 'email' => 'other@example.test', 'password' => Hash::make('test-password')]);

    match ($case) {
        'no token' => null,
        'wrong ability' => ($this->bearer)($this->admin, ['user']),
        'not allowlisted' => ($this->bearer)($other),
    };

    $status = $case === 'no token' ? 401 : 403;
    $this->getJson('/admin/api/summary')->assertStatus($status);
    $this->getJson('/admin/api/tables/devices')->assertStatus($status);
})->with(['no token', 'wrong ability', 'not allowlisted']);
