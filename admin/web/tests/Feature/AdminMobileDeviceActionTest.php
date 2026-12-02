<?php

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

beforeEach(function (): void {
    config(['admin.emails' => ['admin@example.test']]);
    // CSRF checks are skipped in the "testing" environment, so leave it.
    app()->detectEnvironment(fn (): string => 'local');

    $this->user = fn (string $email): User => User::query()->forceCreate(['name' => 'Test', 'email' => $email, 'password' => Hash::make('test-password')]);
    $this->admin = ($this->user)('admin@example.test');
    $this->owner = ($this->user)('owner@example.test');
    $this->bearer = fn (User $user, array $abilities = ['admin']) => $this->withToken($user->createToken('admin-mobile:test', $abilities)->plainTextToken);
    $this->device = DB::table('devices')->insertGetId(['user_id' => $this->owner->id, 'device_name' => 'Lost phone', 'expo_push_token' => 'lost', 'created_at' => now(), 'updated_at' => now()]);
    $this->path = "/admin/api/token/devices/{$this->device}/action";
});

it('applies each device action and records it', function (string $action, string $status, string $audit, string $severity): void {
    ($this->bearer)($this->admin)->postJson($this->path, ['action' => $action])->assertOk()
        ->assertExactJson(['message' => 'Device action completed.', 'status' => $status]);

    $this->assertDatabaseHas('admin_device_states', ['device_id' => $this->device, 'status' => $status, 'acted_by' => 'admin@example.test']);
    $this->assertDatabaseHas('admin_audit_events', ['action' => $audit, 'target' => 'Lost phone', 'severity' => $severity]);
})->with([
    ['remote_lock', 'remotely_locked', 'Remote Lock', 'warning'],
    ['revoke_tokens', 'tokens_revoked', 'Revoke Tokens', 'warning'],
    ['mark_recovered', 'recovered', 'Mark Recovered', 'info'],
]);

it('revokes only the device owner\'s tokens', function (): void {
    $this->owner->createToken('phone');
    $this->owner->createToken('tablet');

    ($this->bearer)($this->admin)->postJson($this->path, ['action' => 'revoke_tokens'])->assertOk();

    expect($this->owner->tokens()->count())->toBe(0)->and($this->admin->tokens()->count())->toBe(1);
});

it('keeps tokens when locking or recovering', function (string $action): void {
    $this->owner->createToken('phone');
    ($this->bearer)($this->admin)->postJson($this->path, ['action' => $action])->assertOk();

    expect($this->owner->tokens()->count())->toBe(1);
})->with(['remote_lock', 'mark_recovered']);

it('removes a recovered device from the queue', function (): void {
    ($this->bearer)($this->admin)->getJson('/admin/api/tables/devices')->assertJsonPath('total', 1);
    $this->postJson($this->path, ['action' => 'mark_recovered'])->assertOk();
    $this->getJson('/admin/api/tables/devices')->assertJsonPath('total', 0);
});

it('rejects an unknown action or device', function (): void {
    ($this->bearer)($this->admin)->postJson($this->path, ['action' => 'wipe'])->assertUnprocessable();
    $this->postJson($this->path)->assertUnprocessable();
    $this->postJson('/admin/api/token/devices/999/action', ['action' => 'remote_lock'])->assertNotFound();

    $this->assertDatabaseCount('admin_device_states', 0);
});

it('denies device actions without admin access', function (string $case, int $status): void {
    match ($case) {
        'no token' => null,
        'bad token' => $this->withToken('1|not-a-token'),
        'expired token' => $this->withToken($this->admin->createToken('old', ['admin'], now()->subMinute())->plainTextToken),
        'wrong ability' => ($this->bearer)($this->admin, ['user']),
        'not allowlisted' => ($this->bearer)($this->owner),
    };

    $this->postJson($this->path, ['action' => 'remote_lock'])->assertStatus($status);
    $this->assertDatabaseCount('admin_device_states', 0);
})->with([['no token', 401], ['bad token', 401], ['expired token', 401], ['wrong ability', 403], ['not allowlisted', 403]]);

it('refuses a web session on the token route, even with a bearer header', function (bool $withBearer): void {
    $this->actingAs($this->admin, 'web');

    if ($withBearer) {
        ($this->bearer)($this->admin);
    }

    $this->postJson($this->path, ['action' => 'revoke_tokens'])->assertForbidden();
    $this->assertDatabaseCount('admin_device_states', 0);
})->with(['session only' => false, 'session and bearer' => true]);

it('keeps CSRF protection on the web route', function (): void {
    $web = "/admin/api/devices/{$this->device}/action";

    $this->actingAs($this->admin, 'web')->postJson($web, ['action' => 'remote_lock'])->assertStatus(419);
    ($this->bearer)($this->admin)->postJson($web, ['action' => 'remote_lock'])->assertStatus(419);
    $this->assertDatabaseCount('admin_device_states', 0);

    $this->withSession(['_token' => 'csrf'])->postJson($web, ['action' => 'remote_lock'], ['X-CSRF-TOKEN' => 'csrf'])->assertOk();
});
