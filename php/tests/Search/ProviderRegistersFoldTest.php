<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Search;

use Illuminate\Support\Facades\DB;
use Tinoleaf\Search\SqliteFold;
use Tinoleaf\Tests\TestCase;

final class ProviderRegistersFoldTest extends TestCase
{
    public function test_the_package_registers_tinoleaf_fold_on_the_application_sqlite_connection(): void
    {
        $this->requireSqlite();

        $this->assertSame('banh kem dau', DB::selectOne("select tinoleaf_fold('Bánh Kem Dâu') as f")->f);
        $this->assertTrue(SqliteFold::isRegistered(DB::connection()));
    }
}
