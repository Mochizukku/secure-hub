<?php

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

beforeEach(function (): void {
    config(['admin.emails' => ['admin@example.test']]);

    $this->user = fn (string $name, string $email): User => User::query()->forceCreate(['name' => $name, 'email' => $email, 'password' => Hash::make('test-password')]);
    $this->admin = ($this->user)('Test Admin', 'admin@example.test');
    $this->buyer = ($this->user)('Buyer', 'buyer@example.test');
    $this->bearer = fn (User $user, array $abilities = ['admin']) => $this->withToken($user->createToken('admin-mobile:test', $abilities)->plainTextToken);
    $this->subscribe = fn (User $user, string $plan, array $extra = []) => DB::table('subscriptions')->insert(['user_id' => $user->id, 'plan' => $plan, 'status' => 'active', 'created_at' => now(), 'updated_at' => now(), ...$extra]);
});

it('returns the rows and columns the mobile tables read', function (string $table, array $row, array $filterable): void {
    ($this->subscribe)($this->buyer, 'pro');
    DB::table('sessions')->insert(['id' => 'mobile-test', 'user_id' => $this->buyer->id, 'ip_address' => '203.0.113.9', 'user_agent' => 'Windows Firefox/1', 'payload' => '', 'last_activity' => now()->timestamp]);

    $response = ($this->bearer)($this->admin)->getJson("/admin/api/tables/{$table}")->assertOk()
        ->assertJsonStructure(['columns' => ['*' => ['key', 'label', 'filterable']], 'rows' => ['*' => $row], 'page', 'total', 'last_page', 'from', 'to']);

    expect($response->json('rows'))->not->toBeEmpty()
        ->and(collect($response->json('columns'))->where('filterable', true)->pluck('label')->all())->toBe($filterable);
})->with([
    'users' => ['users', ['id', 'name', 'email', 'plan_key', 'plan', 'apps', 'devices', 'created_at'], ['Account', 'Subscription', 'Connected Apps', 'Paired Devices', 'Joined']],
    'purchases' => ['purchases', ['id', 'user_email', 'user_name', 'month', 'plan', 'price', 'status', 'started', 'expires', 'expiry_state'], ['User', 'Month', 'Tier', 'Status', 'Expiration']],
    'sessions' => ['sessions', ['user', 'device', 'client', 'ip', 'last_seen'], ['User', 'OS / Device', 'Browser / Client', 'IP Address']],
]);

it('filters and searches users for the mobile token', function (): void {
    ($this->subscribe)($this->buyer, 'pro');
    ($this->bearer)($this->admin);

    $this->getJson('/admin/api/tables/users?column=subscription&value=pro')->assertOk()
        ->assertJsonPath('total', 1)->assertJsonPath('rows.0.email', 'buyer@example.test');
    $this->getJson('/admin/api/tables/users?search=BUYER')->assertOk()->assertJsonPath('total', 1);
    $this->getJson('/admin/api/tables/users?search=%25')->assertOk();
    $this->getJson('/admin/api/tables/users?column=subscription&value=ultra')->assertOk()
        ->assertJson(['total' => 0, 'rows' => [], 'from' => 0, 'to' => 0]);
});

it('opens one user\'s purchase history', function (): void {
    ($this->subscribe)($this->buyer, 'pro', ['status' => 'canceled', 'ends_at' => now()->subDay()]);
    ($this->subscribe)($this->admin, 'ultra');

    ($this->bearer)($this->admin)->getJson('/admin/api/tables/purchases?column=user&value=buyer%40example.test')->assertOk()
        ->assertJsonPath('total', 1)->assertJsonPath('rows.0.plan', 'Pro')
        ->assertJsonPath('rows.0.price', '$5 / month')->assertJsonPath('rows.0.expiry_state', 'expired');
});

it('lists filter values with labels, counts, and users without purchases', function (): void {
    ($this->subscribe)($this->buyer, 'pro');

    ($this->bearer)($this->admin)->getJson('/admin/api/tables/purchases/values?column=user')->assertOk()->assertExactJson([
        'column' => 'user',
        'values' => [
            ['value' => 'admin@example.test', 'label' => 'admin@example.test', 'count' => 0],
            ['value' => 'buyer@example.test', 'label' => 'buyer@example.test', 'count' => 1],
        ],
        'truncated' => false,
    ]);
    $this->getJson('/admin/api/tables/users/values?column=subscription')->assertOk()
        ->assertJsonPath('values', [['value' => 'free', 'label' => 'Free', 'count' => 1], ['value' => 'pro', 'label' => 'Pro', 'count' => 1]]);
});

it('cuts long value lists at 200 and searches the rest on the server', function (): void {
    User::query()->insert(array_map(fn (int $i): array => ['name' => "User {$i}", 'email' => sprintf('user%03d@example.test', $i), 'password' => 'x'], range(1, 201)));

    $first = ($this->bearer)($this->admin)->getJson('/admin/api/tables/users/values?column=account')->assertOk()->assertJsonPath('truncated', true);
    expect($first->json('values'))->toHaveCount(200);

    $this->getJson('/admin/api/tables/users/values?column=account&q=user201')->assertOk()
        ->assertJsonPath('truncated', false)->assertJsonPath('values.0.value', 'user201@example.test');
});

it('rejects unknown tables, unknown columns, and oversized searches', function (): void {
    ($this->bearer)($this->admin);

    $this->getJson('/admin/api/tables/passwords')->assertNotFound();
    $this->getJson('/admin/api/tables/users/values?column=password')->assertNotFound();
    $this->getJson('/admin/api/tables/sessions/values?column=last_seen')->assertNotFound();
    $this->getJson('/admin/api/tables/users/values')->assertUnprocessable();
    $this->getJson('/admin/api/tables/users?page=0')->assertUnprocessable();
    $this->getJson('/admin/api/tables/users?search='.str_repeat('a', 101))->assertUnprocessable();
});

it('denies every table and value list without admin access', function (string $path, string $case): void {
    $other = ($this->user)('Other', 'other@example.test');

    match ($case) {
        'no token' => null,
        'wrong ability' => ($this->bearer)($this->admin, ['user']),
        'not allowlisted' => ($this->bearer)($other),
    };

    $this->getJson("/admin/api/tables/{$path}")->assertStatus($case === 'no token' ? 401 : 403);
})->with(['users', 'purchases', 'sessions', 'audit', 'users/values?column=account', 'purchases/values?column=user'])
    ->with(['no token', 'wrong ability', 'not allowlisted']);
