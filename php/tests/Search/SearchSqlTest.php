<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Search;

use Illuminate\Database\Connection;
use Illuminate\Database\Eloquent\Builder as EloquentBuilder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\MariaDbConnection;
use Illuminate\Database\MySqlConnection;
use Illuminate\Database\PostgresConnection;
use Illuminate\Database\SQLiteConnection;
use InvalidArgumentException;
use LogicException;
use Pdo\Sqlite;
use PHPUnit\Framework\TestCase;
use Tinoleaf\Search\Fold;
use Tinoleaf\Search\Search;
use Tinoleaf\Search\SqliteFold;

final class SearchSqlTest extends TestCase
{
    public function test_generated_sql_per_database_driver(): void
    {
        [$from, $to] = Search::postgresTranslateTables();

        $pgQuery = $this->builderFor($this->fakeConnection(PostgresConnection::class, 'pgsql'));
        Search::apply($pgQuery, 'products', ['name'], 'Bánh kem');
        $wantPg = 'select * from "products" where (translate(lower(cast("products"."name" as text)), \''.$from.'\', \''.$to.'\') like ? escape \'\\\')';
        $this->assertSame($wantPg, $pgQuery->toSql());
        $this->assertStringNotContainsString('replace(', $pgQuery->toSql());
        $this->assertSame(['%banh kem%'], $pgQuery->getBindings());

        foreach ([
            [MySqlConnection::class, 'mysql'],
            [MariaDbConnection::class, 'mariadb'],
        ] as [$class, $driver]) {
            $query = $this->builderFor($this->fakeConnection($class, $driver));
            Search::apply($query, 'products', ['name'], '50%_off\\');
            $sql = $query->toSql();

            $this->assertStringContainsString('lower(cast(`products`.`name` as char))', $sql, $driver);
            $this->assertStringNotContainsString('"products"', $sql, $driver);
            $this->assertStringEndsWith(" like ? escape '\\\\')", $sql, $driver);
            $this->assertSame(['%50\%\_off\\\\%'], $query->getBindings(), $driver);
        }

        // SQLite without registered function uses nested replace().
        $sqliteFallback = $this->builderFor($this->fakeConnection(SQLiteConnection::class, 'sqlite'));
        Search::apply($sqliteFallback, 'products', ['name'], 'Đồ uống');
        $fallbackSql = $sqliteFallback->toSql();
        $this->assertStringContainsString('replace(', $fallbackSql);
        $this->assertStringContainsString('lower("products"."name")', $fallbackSql);
        $this->assertStringEndsWith(" like ? escape '\\')", $fallbackSql);
        $this->assertSame(['%do uong%'], $sqliteFallback->getBindings());

        // SQLite with registered tinoleaf_fold uses the scalar function.
        $sqliteConn = new SQLiteConnection(new Sqlite('sqlite::memory:'), ':memory:', '', ['driver' => 'sqlite']);
        SqliteFold::register($sqliteConn);
        $sqliteFast = $this->builderFor($sqliteConn);
        Search::apply($sqliteFast, 'products', ['name'], 'Đồ uống');
        $this->assertSame(
            'select * from "products" where (tinoleaf_fold("products"."name") like ? escape \'\\\')',
            $sqliteFast->toSql(),
        );
        $this->assertSame(['%do uong%'], $sqliteFast->getBindings());
        // Table prefix is respected via Grammar::wrap().
        $prefixedConn = new PostgresConnection(
            static fn (): never => throw new LogicException('No database server should be queried'),
            'tinoleaf',
            'app_',
            ['driver' => 'pgsql'],
        );
        $prefixedQuery = $this->builderFor($prefixedConn);
        Search::apply($prefixedQuery, 'products', ['name'], 'Bánh');
        $this->assertStringContainsString('cast("app_products"."name" as text)', $prefixedQuery->toSql());
    }

    public function test_multiple_columns_are_grouped_with_or_and_keep_outer_scopes(): void
    {
        $sqliteConn = new SQLiteConnection(new Sqlite('sqlite::memory:'), ':memory:', '', ['driver' => 'sqlite']);
        SqliteFold::register($sqliteConn);

        $query = $this->builderFor($sqliteConn)->where('visible', true);
        Search::apply($query, 'products', ['name', 'sku'], '  Bánh KEM  ');

        $this->assertSame(
            'select * from "products" where "visible" = ? and (tinoleaf_fold("products"."name") like ? escape \'\\\' or tinoleaf_fold("products"."sku") like ? escape \'\\\')',
            $query->toSql(),
        );
        $this->assertSame([true, '%banh kem%', '%banh kem%'], $query->getBindings());
    }

    public function test_blank_text_or_empty_columns_leaves_query_unchanged(): void
    {
        $conn = $this->fakeConnection(PostgresConnection::class, 'pgsql');

        foreach (['', '   ', "\t\n ", "\u{00A0}"] as $blank) {
            $query = $this->builderFor($conn);
            Search::apply($query, 'products', ['name'], $blank);
            $this->assertSame('select * from "products"', $query->toSql());
            $this->assertSame([], $query->getBindings());
        }

        $query = $this->builderFor($conn);
        Search::apply($query, 'products', [], 'banh');
        $this->assertSame('select * from "products"', $query->toSql());
        $this->assertSame([], $query->getBindings());
    }

    public function test_invalid_identifiers_are_rejected_across_all_drivers(): void
    {
        $drivers = [
            [SQLiteConnection::class, 'sqlite'],
            [PostgresConnection::class, 'pgsql'],
            [MySqlConnection::class, 'mysql'],
            [MariaDbConnection::class, 'mariadb'],
        ];
        $badNames = [
            'name" or 1=1 --',
            'products` or 1=1 --',
            '1starts_with_digit',
            'products.name',
            '',
            "name\n",
        ];

        foreach ($drivers as [$class, $driver]) {
            foreach ($badNames as $bad) {
                $conn = $this->fakeConnection($class, $driver);

                try {
                    Search::apply($this->builderFor($conn), 'products', [$bad], 'banh');
                    $this->fail("{$driver} accepted bad column `{$bad}`");
                } catch (InvalidArgumentException) {
                    $this->addToAssertionCount(1);
                }

                try {
                    Search::apply($this->builderFor($conn), $bad, ['name'], 'banh');
                    $this->fail("{$driver} accepted bad table `{$bad}`");
                } catch (InvalidArgumentException) {
                    $this->addToAssertionCount(1);
                }
            }
        }
    }

    public function test_translate_tables_match_fold(): void
    {
        [$from, $to] = Search::postgresTranslateTables();
        $fromChars = mb_str_split($from, 1, 'UTF-8');
        $toChars = mb_str_split($to, 1, 'UTF-8');

        $this->assertCount(134, $toChars);
        $this->assertCount(134 + count(Fold::COMBINING_MARKS), $fromChars);
        $this->assertDoesNotMatchRegularExpression("/['\\\\]/", $from.$to);

        $index = [];
        foreach ($fromChars as $i => $char) {
            $this->assertArrayNotHasKey($char, $index, 'Duplicate rune in postgresTranslateFrom: '.$char);
            $index[$char] = $i;
        }

        $simulatePostgres = static function (string $input) use ($index, $toChars): string {
            $out = '';
            foreach (mb_str_split(mb_strtolower($input, 'UTF-8'), 1, 'UTF-8') as $char) {
                if (isset($index[$char])) {
                    $pos = $index[$char];
                    if ($pos < count($toChars)) {
                        $out .= $toChars[$pos];
                    }

                    continue;
                }
                $out .= $char;
            }

            return $out;
        };

        foreach (Fold::TABLE as $marked) {
            foreach (mb_str_split($marked, 1, 'UTF-8') as $letter) {
                $this->assertSame(Fold::fold($letter), $simulatePostgres($letter), "letter {$letter}");
            }
        }

        foreach (Fold::COMBINING_MARKS as $mark) {
            $sample = 'a'.$mark.'b';
            $this->assertSame(Fold::fold($sample), $simulatePostgres($sample));
        }

        foreach ($this->samplePhrases() as $sample) {
            $this->assertSame(Fold::fold($sample), $simulatePostgres($sample), "sample {$sample}");
        }
    }

    public function test_nested_replace_matches_fold_for_all_134_letters_and_marks(): void
    {
        $sql = Search::nestedReplace('lower(col)');
        $steps = $this->parseNestedReplaceSteps($sql);

        // 8 combining marks + 134 Vietnamese marked letters = 142 nested replace() calls.
        $this->assertCount(142, $steps);

        $simulateSqlite = static function (string $input) use ($steps): string {
            // SQLite lower() only lowers ASCII letters.
            $value = strtr($input, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz');
            foreach ($steps as [$search, $replace]) {
                $value = str_replace($search, $replace, $value);
            }

            return $value;
        };

        $simulateMysql = static function (string $input) use ($steps): string {
            $value = mb_strtolower($input, 'UTF-8');
            foreach ($steps as [$search, $replace]) {
                $value = str_replace($search, $replace, $value);
            }

            return $value;
        };

        foreach (Fold::TABLE as $marked) {
            foreach (mb_str_split($marked, 1, 'UTF-8') as $letter) {
                $expected = Fold::fold($letter);
                $this->assertSame($expected, $simulateSqlite($letter), "sqlite nested replace {$letter}");
                $this->assertSame($expected, $simulateMysql($letter), "mysql nested replace {$letter}");
            }
        }

        foreach (Fold::COMBINING_MARKS as $mark) {
            $sample = 'a'.$mark.'b';
            $expected = Fold::fold($sample);
            $this->assertSame($expected, $simulateSqlite($sample));
            $this->assertSame($expected, $simulateMysql($sample));
        }

        foreach ($this->samplePhrases() as $sample) {
            $expected = Fold::fold($sample);
            $this->assertSame($expected, $simulateSqlite($sample), "sqlite sample {$sample}");
            $this->assertSame($expected, $simulateMysql($sample), "mysql sample {$sample}");
        }
    }

    /** @return list<string> */
    private function samplePhrases(): array
    {
        return [
            'Bánh mì Đắk Lắk',
            'Sữa đặc Ông Thọ',
            "Ba\u{0301}nh mi\u{0300}",
            "Đo\u{0302}\u{0300}",
            "Tie\u{0302}\u{0301}ng Vie\u{0323}\u{0302}t",
            'ĐỒ UỐNG',
            '100%',
            'SKU_01',
            'a\\b',
        ];
    }

    /**
     * Unwraps `replace(replace(inner, 'a', 'b'), 'c', 'd')` into ordered `[search, replace]` pairs
     * from innermost to outermost so PHP can verify the generated SQL expression directly.
     *
     * @return list<array{0: string, 1: string}>
     */
    private function parseNestedReplaceSteps(string $sql): array
    {
        $steps = [];
        $current = $sql;
        while (str_starts_with($current, 'replace(')) {
            $matched = preg_match("/\Areplace\((.*), '([^']*)', '([^']*)'\)\z/su", $current, $matches);
            $this->assertSame(1, $matched, "Failed to parse replace expression: {$current}");
            $steps[] = [$matches[2], $matches[3]];
            $current = $matches[1];
        }
        $this->assertSame('lower(col)', $current);

        return array_reverse($steps);
    }

    /** @param class-string<Connection> $class */
    private function fakeConnection(string $class, string $driver): Connection
    {
        $pdo = static fn (): never => throw new LogicException('No database server should be queried');

        return new $class($pdo, 'tinoleaf', '', ['driver' => $driver]);
    }

    /** @return EloquentBuilder<Model> */
    private function builderFor(Connection $connection): EloquentBuilder
    {
        $model = new class extends Model
        {
            protected $table = 'products';

            public ?Connection $fakeConnection = null;

            public function getConnection(): Connection
            {
                return $this->fakeConnection ?? parent::getConnection();
            }
        };
        $model->fakeConnection = $connection;

        return $model->newQuery();
    }
}
