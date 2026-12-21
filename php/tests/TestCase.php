<?php

declare(strict_types=1);

namespace Tinoleaf\Tests;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Orchestra\Testbench\TestCase as Orchestra;
use Tinoleaf\TinoleafServiceProvider;

abstract class TestCase extends Orchestra
{
    /**
     * A PostgreSQL or MySQL URL (postgres://… or mysql://…) runs the suite on that database instead of SQLite in
     * memory, as ci-php does with the servers of scripts/ci-services.sh. Each test starts on an empty database.
     */
    public const string DATABASE_URL_ENV = 'TINOLEAF_TEST_DATABASE_URL';

    private static bool $externalDatabaseCleared = false;

    public static function externalDatabaseUrl(): ?string
    {
        $url = getenv(self::DATABASE_URL_ENV);

        return is_string($url) && $url !== '' ? $url : null;
    }

    /** @return list<class-string> */
    protected function getPackageProviders($app): array
    {
        return [TinoleafServiceProvider::class];
    }

    protected function defineEnvironment($app): void
    {
        $app['config']->set('app.key', 'base64:'.base64_encode(str_repeat('k', 32)));
        $app['config']->set('app.debug', false);

        $url = self::externalDatabaseUrl();
        if ($url !== null) {
            $connection = str_starts_with($url, 'mysql') ? 'mysql' : 'pgsql';
            $app['config']->set("database.connections.{$connection}.url", $url);
            $app['config']->set('database.default', $connection);
        }
    }

    protected function setUp(): void
    {
        parent::setUp();

        if (self::externalDatabaseUrl() !== null) {
            if (! self::$externalDatabaseCleared) {
                Schema::dropAllTables();
                self::$externalDatabaseCleared = true;
            }
            $this->beforeApplicationDestroyed(static function (): void {
                Schema::dropAllTables();
            });
        }
    }

    /** Skips a test that checks behaviour only SQLite has (the tinoleaf_fold function, in-memory databases). */
    protected function requireSqlite(): void
    {
        if (DB::connection()->getDriverName() !== 'sqlite') {
            $this->markTestSkipped('SQLite only.');
        }
    }
}
