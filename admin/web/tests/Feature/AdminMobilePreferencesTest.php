<?php

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

beforeEach(function (): void {
    config(['admin.emails' => ['admin@example.test', 'second@example.test']]);
    // CSRF checks are skipped in the "testing" environment, so leave it.
    app()->detectEnvironment(fn (): string => 'local');

    $this->user = fn (string $email): User => User::query()->forceCreate(['name' => 'Test', 'email' => $email, 'password' => Hash::make('test-password')]);
    $this->admin = ($this->user)('admin@example.test');
    $this->bearer = fn (User $user, array $abilities = ['admin']) => $this->withToken($user->createToken('admin-mobile:test', $abilities)->plainTextToken);
    $this->choice = ['theme' => 'light', 'accent' => 'emerald', 'density' => 'compact', 'start_page' => 'status'];
});

it('gives the app the saved choices, the allowed options, and the defaults', function (): void {
    $defaults = ['theme' => 'dark', 'accent' => 'blue', 'density' => 'comfortable', 'start_page' => 'dashboard'];

    ($this->bearer)($this->admin)->getJson('/admin/api/token/preferences')->assertOk()->assertExactJson([
        'preferences' => $defaults,
        'options' => [
            'theme' => ['dark', 'light', 'system'],
            'accent' => ['blue', 'violet', 'emerald', 'amber', 'rose'],
            'density' => ['comfortable', 'compact'],
            'start_page' => ['dashboard', 'users', 'purchases', 'sessions', 'recovery', 'audit', 'status'],
        ],
        'defaults' => $defaults,
    ]);
});

it('saves the choices for this admin only, shared with the web console', function (): void {
    $second = ($this->user)('second@example.test');

    ($this->bearer)($this->admin)->postJson('/admin/api/token/preferences', $this->choice)->assertOk()
        ->assertExactJson(['message' => 'Your display preferences were saved.', 'preferences' => $this->choice]);
    $this->getJson('/admin/api/token/preferences')->assertJsonPath('preferences', $this->choice);

    expect(json_decode(DB::table('system_controls')->where('key', "admin.preferences.{$this->admin->id}")->value('value'), true))->toBe($this->choice);
    // Tests reuse one app, so forget the first admin before signing in as the second.
    app('auth')->forgetGuards();
    ($this->bearer)($second)->getJson('/admin/api/token/preferences')->assertJsonPath('preferences.theme', 'dark');
});

it('rejects values the web does not offer', function (string $key, mixed $value): void {
    ($this->bearer)($this->admin)->postJson('/admin/api/token/preferences', [...$this->choice, $key => $value])
        ->assertUnprocessable()->assertJsonValidationErrors($key);

    $this->assertDatabaseCount('system_controls', 0);
})->with([
    ['theme', 'neon'], ['accent', '#FF0000'], ['density', 'tiny'], ['start_page', 'personalize'], ['start_page', null],
]);

it('denies preferences without admin access', function (string $case, int $status): void {
    match ($case) {
        'no token' => null,
        'wrong ability' => ($this->bearer)($this->admin, ['user']),
        'not allowlisted' => ($this->bearer)(($this->user)('other@example.test')),
    };

    $this->getJson('/admin/api/token/preferences')->assertStatus($status);
    $this->postJson('/admin/api/token/preferences', $this->choice)->assertStatus($status);
    $this->assertDatabaseCount('system_controls', 0);
})->with([['no token', 401], ['wrong ability', 403], ['not allowlisted', 403]]);

it('refuses a web session on the token routes and keeps CSRF on the web route', function (): void {
    $this->actingAs($this->admin, 'web');

    $this->getJson('/admin/api/token/preferences')->assertForbidden();
    $this->postJson('/admin/api/token/preferences', $this->choice)->assertForbidden();
    $this->postJson('/admin/api/preferences', $this->choice)->assertStatus(419);
    $this->assertDatabaseCount('system_controls', 0);
});

it('reports database latency and driver for System Status', function (): void {
    ($this->bearer)($this->admin)->getJson('/admin/api/summary')->assertOk()
        ->assertJsonPath('system.database.status', 'Operational')
        ->assertJsonPath('system.database.driver', 'sqlite')
        ->assertJsonStructure(['system' => ['database' => ['latency_ms']]]);
});
