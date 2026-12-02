<?php

namespace Tests;

use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Support\Facades\Artisan;
use RuntimeException;

abstract class TestCase extends BaseTestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $connection = config('database.connections.'.config('database.default'));

        // Admin work must never touch the shared Supabase database.
        if (config('database.default') !== 'sqlite' || $connection['database'] !== ':memory:' || ! empty($connection['url'])) {
            throw new RuntimeException('Admin tests may only run on in-memory SQLite.');
        }

        Artisan::call('migrate', [
            '--path' => [base_path('../../web/database/migrations'), database_path('migrations')],
            '--realpath' => true,
            '--force' => true,
        ]);
    }

    public function createApplication()
    {
        $app = require __DIR__.'/../bootstrap/app.php';
        $app->make(Kernel::class)->bootstrap();

        return $app;
    }
}
