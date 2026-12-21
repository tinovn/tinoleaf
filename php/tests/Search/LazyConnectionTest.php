<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Search;

use Closure;
use Illuminate\Support\Facades\DB;
use Tinoleaf\Search\SqliteFold;
use Tinoleaf\Tests\TestCase;

/** Building connections, relations and queries at boot (Panel::check) must not open the SQLite database. */
final class LazyConnectionTest extends TestCase
{
    protected function defineEnvironment($app): void
    {
        parent::defineEnvironment($app);
        $app['config']->set('database.connections.missing', [
            'driver' => 'sqlite',
            'database' => '/nonexistent-tinoleaf-dir/shop.sqlite',
            'prefix' => '',
        ]);
        $app['config']->set('database.connections.lazy', [
            'driver' => 'sqlite',
            'database' => ':memory:',
            'prefix' => '',
        ]);
    }

    public function test_a_connection_that_has_not_connected_stays_lazy(): void
    {
        $connection = DB::connection('missing');
        $this->assertInstanceOf(Closure::class, $connection->getRawPdo());
        $this->assertTrue(SqliteFold::isRegistered($connection));

        $connection->table('products')->where('id', 1)->toRawSql();
        $this->assertInstanceOf(Closure::class, $connection->getRawPdo());
    }

    public function test_the_function_is_registered_when_a_lazy_connection_connects(): void
    {
        $connection = DB::connection('lazy');
        $this->assertInstanceOf(Closure::class, $connection->getRawPdo());
        $this->assertSame('do uong', $connection->selectOne("select tinoleaf_fold('Đồ uống') as f")->f);
        $this->assertTrue(SqliteFold::isRegistered($connection));
    }
}
