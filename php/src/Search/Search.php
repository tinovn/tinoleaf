<?php

declare(strict_types=1);

namespace Tinoleaf\Search;

use Illuminate\Database\Connection;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\MariaDbConnection;
use Illuminate\Database\MySqlConnection;
use Illuminate\Database\PostgresConnection;
use Illuminate\Database\SQLiteConnection;
use InvalidArgumentException;

/**
 * Applies Vietnamese accent-insensitive, case-insensitive "contains" search across table columns
 * on SQLite, PostgreSQL, and MySQL / MariaDB (schema/v1/http-contract.md §5).
 */
final class Search
{
    private const string IDENTIFIER_PATTERN = '/\A[A-Za-z_][A-Za-z0-9_]*\z/';

    /** @var array{0: string, 1: string}|null */
    private static ?array $postgresTranslateTables = null;

    /**
     * Narrows query to rows where any of columns (on table) contains text.
     *
     * Columns are combined with OR inside a single where() group so outer scopes stay intact.
     * Search text is always bound; table and column names are validated as plain identifiers and
     * quoted through the query grammar. Empty or whitespace-only text leaves the query unchanged.
     *
     * @template TModel of Model
     *
     * @param  Builder<TModel>  $query
     * @param  list<string>  $columns
     * @return Builder<TModel>
     */
    public static function apply(Builder $query, string $table, array $columns, string $text): Builder
    {
        $compiled = self::columnExpressions($query, $table, $columns, $text);
        if ($compiled === null) {
            return $query;
        }

        [$conditions, $pattern] = $compiled;

        $query->where(static function (Builder $group) use ($conditions, $pattern): void {
            foreach ($conditions as $index => $sql) {
                if ($index === 0) {
                    $group->whereRaw($sql, [$pattern]);
                } else {
                    $group->orWhereRaw($sql, [$pattern]);
                }
            }
        });

        return $query;
    }

    /**
     * Compiles accent-folded SQL LIKE expressions and the bound LIKE pattern for `$columns` on `$table`,
     * or returns `null` when `$text` trims to empty or `$columns` is empty.
     *
     * @template TModel of Model
     *
     * @param  Builder<TModel>  $query
     * @param  list<string>  $columns
     * @return array{0: list<string>, 1: string}|null
     */
    public static function columnExpressions(Builder $query, string $table, array $columns, string $text): ?array
    {
        $text = mb_trim($text);
        if ($text === '' || $columns === []) {
            return null;
        }

        self::assertPlainIdentifier($table, 'table');
        foreach ($columns as $column) {
            self::assertPlainIdentifier($column, 'column');
        }

        $connection = $query->getQuery()->getConnection();
        if (! $connection instanceof Connection) {
            throw new InvalidArgumentException('Tinoleaf search requires an Illuminate\\Database\\Connection.');
        }

        $grammar = $query->getGrammar();
        $driver = self::driverName($connection);
        $pattern = Fold::contains(Fold::fold($text));

        $conditions = [];
        foreach ($columns as $column) {
            $wrapped = $grammar->wrap($table.'.'.$column);
            $conditions[] = self::columnCondition($connection, $driver, $wrapped);
        }

        return [$conditions, $pattern];
    }

    /**
     * Returns the `[from, to]` arguments for PostgreSQL `translate(lower(cast(col as text)), from, to)`.
     *
     * Every marked letter in Fold::TABLE maps to its plain ASCII letter; the trailing Vietnamese
     * combining marks past `mb_strlen(to)` are removed by `translate()`.
     *
     * @return array{0: string, 1: string}
     */
    public static function postgresTranslateTables(): array
    {
        if (self::$postgresTranslateTables !== null) {
            return self::$postgresTranslateTables;
        }

        $from = '';
        $to = '';
        foreach (Fold::TABLE as $plain => $marked) {
            foreach (mb_str_split($marked, 1, 'UTF-8') as $letter) {
                $from .= $letter;
                $to .= $plain;
            }
        }
        foreach (Fold::COMBINING_MARKS as $mark) {
            $from .= $mark;
        }

        return self::$postgresTranslateTables = [$from, $to];
    }

    /**
     * Wraps a SQL expression in nested `replace()` calls stripping Vietnamese combining marks and
     * mapping all 134 Vietnamese marked letters to their plain ASCII lower-case letter.
     */
    public static function nestedReplace(string $expression): string
    {
        $sql = $expression;
        foreach (Fold::COMBINING_MARKS as $mark) {
            $sql = "replace({$sql}, '{$mark}', '')";
        }
        foreach (Fold::TABLE as $plain => $marked) {
            foreach (mb_str_split($marked, 1, 'UTF-8') as $letter) {
                $sql = "replace({$sql}, '{$letter}', '{$plain}')";
            }
        }

        return $sql;
    }

    private static function columnCondition(Connection $connection, string $driver, string $wrapped): string
    {
        return match ($driver) {
            'sqlite' => self::sqliteCondition($connection, $wrapped),
            // In a MySQL / MariaDB string literal a backslash escapes: '\\' is one backslash.
            'mysql', 'mariadb' => self::nestedReplace("lower(cast({$wrapped} as char))")." like ? escape '\\\\'",
            default => self::postgresCondition($wrapped),
        };
    }

    private static function sqliteCondition(Connection $connection, string $wrapped): string
    {
        if (SqliteFold::isRegistered($connection)) {
            return SqliteFold::FUNCTION."({$wrapped}) like ? escape '\\'";
        }

        // SQLite's lower() only lowers ASCII letters, so upper-case marked letters stay in TABLE.
        return self::nestedReplace("lower({$wrapped})")." like ? escape '\\'";
    }

    private static function postgresCondition(string $wrapped): string
    {
        [$from, $to] = self::postgresTranslateTables();

        return "translate(lower(cast({$wrapped} as text)), '{$from}', '{$to}') like ? escape '\\'";
    }

    private static function driverName(Connection $connection): string
    {
        $driver = $connection->getDriverName();
        if (in_array($driver, ['sqlite', 'pgsql', 'mysql', 'mariadb'], true)) {
            return $driver;
        }

        return match (true) {
            $connection instanceof SQLiteConnection => 'sqlite',
            $connection instanceof MariaDbConnection => 'mariadb',
            $connection instanceof MySqlConnection => 'mysql',
            $connection instanceof PostgresConnection => 'pgsql',
            default => 'pgsql',
        };
    }

    private static function assertPlainIdentifier(string $name, string $kind): void
    {
        if (preg_match(self::IDENTIFIER_PATTERN, $name) !== 1) {
            throw new InvalidArgumentException("Tinoleaf search: {$kind} `{$name}` is not a plain identifier.");
        }
    }
}
