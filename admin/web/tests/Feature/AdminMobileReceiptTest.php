<?php

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

beforeEach(function (): void {
    config(['admin.emails' => ['admin@example.test'], 'admin.stripe_secret' => '', 'app.timezone' => 'UTC']);
    app()->detectEnvironment(fn (): string => 'local');

    $this->user = fn (string $email, string $name = 'Test'): User => User::query()->forceCreate(['name' => $name, 'email' => $email, 'password' => Hash::make('test-password')]);
    $this->admin = ($this->user)('admin@example.test');
    $this->buyer = ($this->user)('buyer@example.test', 'Ana Buyer');
    $this->bearer = fn (User $user, array $abilities = ['admin']) => $this->withToken($user->createToken('admin-mobile:test', $abilities)->plainTextToken);
    $this->purchase = fn (string $plan, array $extra = []): int => DB::table('subscriptions')->insertGetId([
        'user_id' => $this->buyer->id, 'plan' => $plan, 'status' => 'active',
        'created_at' => '2026-11-02 09:05:07', 'updated_at' => now(), ...$extra,
    ]);
});

it('returns the same receipt the web page prints', function (): void {
    $id = ($this->purchase)('pro', ['ends_at' => '2026-12-02 00:00:00']);

    $response = ($this->bearer)($this->admin)->getJson("/admin/api/token/purchases/{$id}/receipt")->assertOk()
        ->assertHeader('Cache-Control', 'no-store, private')
        ->assertJson([
            'number' => sprintf('STS-%06d', $id),
            'purchased_at' => 'November 2, 2026 at 9:05:07 AM UTC',
            'plan' => 'Pro',
            'price' => '$5 / month',
            'status' => 'Active',
            'ends_at' => 'December 2, 2026',
            'buyer' => ['name' => 'Ana Buyer', 'email' => 'buyer@example.test', 'id' => $this->buyer->id],
            'card' => null,
            'card_note' => 'Card details unavailable: Stripe is not configured for the admin console.',
        ]);

    expect($response->json('generated_at'))->toBeString();
});

it('explains why no card is shown', function (string $plan, ?string $secret, string $note): void {
    config(['admin.stripe_secret' => $secret]);
    $id = ($this->purchase)($plan);

    ($this->bearer)($this->admin)->getJson("/admin/api/token/purchases/{$id}/receipt")->assertOk()
        ->assertJson(['card' => null, 'card_note' => $note]);
})->with([
    'free plan' => ['free', 'sk_test_unused', 'No payment method. This is a free plan.'],
    'no Stripe customer' => ['ultra', 'sk_test_unused', 'Card details unavailable: this purchase has no Stripe customer.'],
]);

it('returns 404 for a missing or non-numeric purchase', function (): void {
    ($this->bearer)($this->admin)->getJson('/admin/api/token/purchases/999/receipt')->assertNotFound();
    $this->getJson('/admin/api/token/purchases/abc/receipt')->assertNotFound();
});

it('denies receipts without admin access', function (string $case, int $status): void {
    $id = ($this->purchase)('pro');

    match ($case) {
        'no token' => null,
        'wrong ability' => ($this->bearer)($this->admin, ['user']),
        'not allowlisted' => ($this->bearer)($this->buyer),
    };

    $this->getJson("/admin/api/token/purchases/{$id}/receipt")->assertStatus($status)->assertJsonMissing(['email' => 'buyer@example.test']);
})->with([['no token', 401], ['wrong ability', 403], ['not allowlisted', 403]]);

it('refuses a web session on the token route', function (): void {
    $id = ($this->purchase)('pro');

    $this->actingAs($this->admin, 'web')->getJson("/admin/api/token/purchases/{$id}/receipt")->assertForbidden();
});
