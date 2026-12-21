<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Search;

use Illuminate\Database\Eloquent\Builder as EloquentBuilder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\PostgresConnection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use LogicException;
use Normalizer;
use Tinoleaf\Search\Search;
use Tinoleaf\Search\SqliteFold;
use Tinoleaf\Tests\TestCase;

final class SqliteSearchTest extends TestCase
{
    private string $nfdDoUong;

    private string $nfdBanhMi;

    /** The package provider registers tinoleaf_fold on its own; these tests register it by hand. */
    protected function getPackageProviders($app): array
    {
        return [];
    }

    protected function setUp(): void
    {
        parent::setUp();

        $this->nfdDoUong = (string) Normalizer::normalize('ĐỒ UỐNG', Normalizer::FORM_D);
        $this->nfdBanhMi = "Ba\u{0301}nh mi\u{0300} que";

        Schema::create('products', function ($table): void {
            $table->id();
            $table->string('name')->nullable();
            $table->string('sku');
            $table->boolean('visible')->default(true);
        });

        DB::table('products')->insert([
            ['name' => 'Bánh kem dâu', 'sku' => 'BK-0142', 'visible' => true],
            ['name' => 'BÁNH KEM ĐẶC BIỆT', 'sku' => 'BK-0199', 'visible' => true],
            ['name' => 'Đồ uống', 'sku' => 'DU-0010', 'visible' => true],
            ['name' => $this->nfdDoUong, 'sku' => 'DU-0011', 'visible' => true],
            ['name' => 'Bánh mì bơ tỏi', 'sku' => 'BM-0200', 'visible' => true],
            ['name' => $this->nfdBanhMi, 'sku' => 'BM-0300', 'visible' => true],
            ['name' => 'Giảm 50%_off', 'sku' => 'KM-0001', 'visible' => true],
            ['name' => 'Cáp a\\b', 'sku' => 'CP-0002', 'visible' => true],
            ['name' => null, 'sku' => 'NULL-01', 'visible' => true],
            ['name' => 'Bánh kem ẩn đi', 'sku' => 'BK-9999', 'visible' => false],
        ]);
    }

    public function test_search_returns_identical_results_with_nested_replace_and_tinoleaf_fold(): void
    {
        $this->requireSqlite();

        $connection = DB::connection();

        // Phase 1: tinoleaf_fold is not registered yet -> fallback nested replace().
        $this->assertFalse(SqliteFold::isRegistered($connection));
        $fallbackResults = $this->runSearchMatrix($usesFunction = false);

        // Phase 2: register tinoleaf_fold on the same SQLite connection.
        SqliteFold::register($connection);
        $this->assertTrue(SqliteFold::isRegistered($connection));
        $functionResults = $this->runSearchMatrix($usesFunction = true);

        $this->assertSame($fallbackResults, $functionResults);
    }

    public function test_listen_registers_open_connections_and_reregisters_after_reconnect(): void
    {
        $this->requireSqlite();

        $connection = DB::connection();
        // Force the SQLite connection open before listen() is attached.
        $connection->selectOne('select 1');
        $this->assertFalse(SqliteFold::isRegistered($connection));

        SqliteFold::listen($this->app['events'], $this->app['db']);

        $this->assertTrue(SqliteFold::isRegistered($connection));
        $this->assertSame('banh kem dau', DB::selectOne("select tinoleaf_fold('Bánh Kem Dâu') as f")->f);
        $this->assertNull(DB::selectOne('select tinoleaf_fold(null) as f')->f);
        $this->assertSame('12345', DB::selectOne('select tinoleaf_fold(12345) as f')->f);

        // Reconnect creates a fresh Pdo\Sqlite instance and fires ConnectionEstablished.
        DB::reconnect();
        $reconnected = DB::connection();
        $this->assertTrue(SqliteFold::isRegistered($reconnected));
        $this->assertSame('do uong', DB::selectOne('select tinoleaf_fold(?) as f', [$this->nfdDoUong])->f);

        // Purging and opening a brand-new connection also triggers ConnectionEstablished.
        DB::purge();
        $fresh = DB::connection();
        $this->assertTrue(SqliteFold::isRegistered($fresh));
        $this->assertSame('banh mi', DB::selectOne("select tinoleaf_fold('Bánh mì') as f")->f);
    }

    public function test_register_ignores_non_sqlite_connections(): void
    {
        $pg = new PostgresConnection(
            static fn (): never => throw new LogicException('Must not open non-SQLite connection'),
            'tinoleaf',
            '',
            ['driver' => 'pgsql'],
        );

        SqliteFold::register($pg);
        $this->assertFalse(SqliteFold::isRegistered($pg));
    }

    /** @return array<string, list<string>> */
    private function runSearchMatrix(bool $usesFunction): array
    {
        $cases = [
            'banh kem' => ['Bánh kem dâu', 'BÁNH KEM ĐẶC BIỆT'],
            'do uong' => ['Đồ uống', $this->nfdDoUong],
            $this->nfdDoUong => ['Đồ uống', $this->nfdDoUong],
            'DAC biet' => ['BÁNH KEM ĐẶC BIỆT'],
            'bánh MÌ' => ['Bánh mì bơ tỏi', $this->nfdBanhMi],
            '50%_' => ['Giảm 50%_off'],
            '0%' => ['Giảm 50%_off'],
            '%' => ['Giảm 50%_off'],
            '_' => ['Giảm 50%_off'],
            'a\\b' => ['Cáp a\\b'],
            'ẩn đi' => [],
            'BK-0142' => ['Bánh kem dâu'],
            '   ' => [
                'Bánh kem dâu',
                'BÁNH KEM ĐẶC BIỆT',
                'Đồ uống',
                $this->nfdDoUong,
                'Bánh mì bơ tỏi',
                $this->nfdBanhMi,
                'Giảm 50%_off',
                'Cáp a\\b',
                '(null)',
            ],
        ];

        $collected = [];
        foreach ($cases as $term => $expected) {
            $query = $this->productQuery()->where('visible', true)->orderBy('id');
            Search::apply($query, 'products', ['name', 'sku'], $term);

            if (mb_trim($term) !== '') {
                if ($usesFunction) {
                    $this->assertStringContainsString('tinoleaf_fold(', $query->toSql());
                    $this->assertStringNotContainsString('replace(', $query->toSql());
                } else {
                    $this->assertStringContainsString('replace(', $query->toSql());
                    $this->assertStringNotContainsString('tinoleaf_fold(', $query->toSql());
                }
            }

            $names = $query->get()
                ->map(static fn (Model $row): string => $row->getAttribute('name') ?? '(null)')
                ->values()
                ->all();

            $this->assertSame($expected, $names, sprintf('mode=%s term=%s', $usesFunction ? 'fn' : 'replace', $term));
            $collected[$term] = $names;
        }

        return $collected;
    }

    /** @return EloquentBuilder<Model> */
    private function productQuery(): EloquentBuilder
    {
        $model = new class extends Model
        {
            protected $table = 'products';

            public $timestamps = false;
        };

        return $model->newQuery();
    }
}
