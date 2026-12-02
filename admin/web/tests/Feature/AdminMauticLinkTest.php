<?php

use App\Models\User;
use Illuminate\Support\Facades\Hash;

it('links the separate Mautic install from the admin sidebar', function (): void {
    config(['admin.emails' => ['admin@example.test'], 'admin.mautic_url' => 'http://mautic.example.test']);
    $admin = User::query()->forceCreate(['name' => 'Test Admin', 'email' => 'admin@example.test', 'password' => Hash::make('test-password')]);

    $this->actingAs($admin)->get('/admin')->assertOk()
        ->assertSee('href="http://mautic.example.test"', false)
        ->assertSee('Marketing (Mautic)');
});

it('does not show the admin console or the Mautic link to non-admins', function (): void {
    config(['admin.emails' => ['admin@example.test']]);
    $user = User::query()->forceCreate(['name' => 'Someone', 'email' => 'someone@example.test', 'password' => Hash::make('x')]);

    $this->actingAs($user)->get('/admin')->assertDontSee('Marketing (Mautic)');
});
