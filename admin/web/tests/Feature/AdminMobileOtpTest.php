<?php

use App\Admin\AdminMobileChallenge;
use App\Models\User;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Route;

beforeEach(function (): void {
    config(['admin.emails' => ['admin@example.test']]);

    $this->admin = User::query()->forceCreate([
        'name' => 'Test Admin',
        'email' => 'admin@example.test',
        'password' => Hash::make('test-password'),
    ]);

    // The real code is random and only its hash is stored; read it from the view data.
    $this->codes = [];
    view()->composer('admin.emails.otp', function ($view): void {
        $this->codes[] = $view->getData()['code'];
    });

    $this->signIn = fn (array $overrides = []) => $this->postJson('/admin/api/login', array_merge([
        'email' => 'admin@example.test',
        'password' => 'test-password',
        'device_name' => 'test phone',
    ], $overrides));

    $this->verify = fn (?string $challenge, string $code) => $this->postJson('/admin/api/login/verify', compact('challenge', 'code'));
    $this->resend = fn (?string $challenge) => $this->postJson('/admin/api/login/resend', compact('challenge'));
    $this->code = fn (): string => end($this->codes);
    $this->wrongCode = fn (): string => end($this->codes) === '111111' ? '222222' : '111111';
});

it('emails a code and issues no token from the password alone', function (): void {
    ($this->signIn)()
        ->assertOk()
        ->assertJsonMissingPath('token')
        ->assertJsonStructure(['challenge', 'masked_email', 'expires_in', 'resend_wait']);

    expect($this->codes)->toHaveCount(1)
        ->and(DB::table('personal_access_tokens')->count())->toBe(0);
});

it('rejects a wrong password and a non-allowlisted account without sending a code', function (): void {
    User::query()->forceCreate(['name' => 'Other', 'email' => 'other@example.test', 'password' => Hash::make('test-password')]);

    ($this->signIn)(['password' => 'nope'])->assertUnprocessable();
    ($this->signIn)(['email' => 'other@example.test'])->assertUnprocessable();

    expect(DB::table('admin_login_otps')->count())->toBe(0);
});

it('issues an expiring admin token that works, for the right code, once', function (): void {
    $challenge = ($this->signIn)()->json('challenge');
    $token = ($this->verify)($challenge, ($this->code)())->assertOk()->json('token');

    $row = DB::table('personal_access_tokens')->sole();
    expect($row->abilities)->toBe('["admin"]')
        ->and($row->expires_at)->not->toBeNull()
        ->and(DB::table('admin_audit_events')->where('action', 'Admin Signed In')->count())->toBe(1);

    ($this->verify)($challenge, ($this->code)())->assertUnprocessable()->assertJsonMissingPath('token');

    $this->withToken($token)->postJson('/admin/api/logout')->assertOk();
    expect(DB::table('personal_access_tokens')->count())->toBe(0);
});

it('does not accept the challenge as a token', function (): void {
    $challenge = ($this->signIn)()->json('challenge');

    $this->withToken($challenge)->getJson('/admin/api/summary')->assertUnauthorized();
});

it('rejects a wrong code and an expired code', function (): void {
    $challenge = ($this->signIn)()->json('challenge');

    ($this->verify)($challenge, ($this->wrongCode)())
        ->assertUnprocessable()
        ->assertJson(['message' => 'That code is incorrect. 4 attempts left.', 'restart' => false]);

    $this->travel(31)->minutes();
    ($this->verify)($challenge, ($this->code)())->assertUnprocessable()->assertJsonPath('restart', false);

    expect(DB::table('personal_access_tokens')->count())->toBe(0);
});

it('locks after five wrong codes and cannot be renewed without the password', function (): void {
    $first = ($this->signIn)()->json('challenge');
    $this->travel(61)->seconds();
    $second = ($this->resend)($first)->assertOk()->json('challenge');

    foreach (range(1, 5) as $attempt) {
        $response = ($this->verify)($second, ($this->wrongCode)())->assertUnprocessable();
    }
    $response->assertJsonPath('restart', true);

    $this->travel(61)->seconds();
    ($this->resend)($first)->assertUnprocessable()->assertJsonPath('restart', true);
    ($this->resend)($second)->assertUnprocessable()->assertJsonPath('restart', true);
    ($this->verify)($second, ($this->code)())->assertUnprocessable();
});

it('enforces the resend wait and cancels the older code', function (): void {
    $challenge = ($this->signIn)()->json('challenge');
    $oldCode = ($this->code)();

    ($this->resend)($challenge)->assertTooManyRequests()->assertJsonStructure(['resend_wait']);

    $this->travel(61)->seconds();
    $next = ($this->resend)($challenge)->assertOk()->json('challenge');

    ($this->verify)($challenge, $oldCode)->assertUnprocessable();
    ($this->verify)($next, ($this->code)())->assertOk();
});

it('rejects tampered and expired challenges, and resend does not extend the expiry', function (): void {
    $challenges = app(AdminMobileChallenge::class);
    $challenge = ($this->signIn)()->json('challenge');
    $expires = $challenges->read($challenge)['expires'];

    ($this->verify)('tampered', '123456')->assertUnprocessable()->assertJsonPath('restart', true);

    $this->travel(61)->seconds();
    $next = ($this->resend)($challenge)->json('challenge');
    expect($challenges->read($next)['expires'])->toBe($expires);

    $this->travel(35)->minutes();
    ($this->resend)($next)->assertUnprocessable()->assertJsonPath('restart', true);
});

it('issues no token when the admin is removed from the allowlist or archived meanwhile', function (): void {
    $challenge = ($this->signIn)()->json('challenge');
    config(['admin.emails' => []]);
    ($this->verify)($challenge, ($this->code)())->assertUnprocessable()->assertJsonPath('restart', true);

    config(['admin.emails' => ['admin@example.test']]);
    $challenge = ($this->signIn)()->json('challenge');
    $this->admin->forceFill(['archived_at' => now()])->save();
    ($this->verify)($challenge, ($this->code)())->assertUnprocessable()->assertJsonPath('restart', true);

    expect(DB::table('personal_access_tokens')->count())->toBe(0);
});

it('throttles repeated code attempts', function (): void {
    foreach (range(1, 10) as $attempt) {
        ($this->verify)('tampered', '123456')->assertUnprocessable();
    }

    ($this->verify)('tampered', '123456')->assertTooManyRequests();
});

it('reports a mail failure without leaving a usable code', function (): void {
    Mail::shouldReceive('send')->andThrow(new RuntimeException('smtp down'));

    ($this->signIn)()->assertStatus(503)->assertJsonMissingPath('challenge');

    expect(DB::table('admin_login_otps')->count())->toBe(0);
});

it('still signs in on the web with password then code', function (): void {
    expect(Route::has('admin.otp.verify'))->toBeTrue();

    $this->post('/admin/login', ['email' => 'admin@example.test', 'password' => 'test-password'])->assertRedirect('/admin/login/verify');
    $this->post('/admin/login/verify', ['code' => ($this->code)()])->assertRedirect('/admin');

    expect(Auth::guard('web')->id())->toBe($this->admin->id)
        ->and(DB::table('admin_audit_events')->where('target', 'Verified with email code')->count())->toBe(1);
});
