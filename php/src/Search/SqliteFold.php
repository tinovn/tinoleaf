<?php

declare(strict_types=1);

namespace Tinoleaf\Search;

use Closure;
use Illuminate\Contracts\Events\Dispatcher;
use Illuminate\Database\Connection;
use Illuminate\Database\DatabaseManager;
use Illuminate\Database\Events\ConnectionEstablished;
use Illuminate\Database\SQLiteConnection;
use PDO;
use Pdo\Sqlite;
use WeakMap;

/**
 * Registers the deterministic SQLite scalar function `tinoleaf_fold` on SQLite connections so
 * Vietnamese accent-insensitive search avoids nested replace() calls.
 */
final class SqliteFold
{
    public const string FUNCTION = 'tinoleaf_fold';

    /** @var WeakMap<PDO, true>|null */
    private static ?WeakMap $registered = null;

    /** @var WeakMap<Closure, true>|null Lazy PDO resolvers that register the function once they connect. */
    private static ?WeakMap $wrapped = null;

    /**
     * Registers `tinoleaf_fold` on a SQLite connection. Non-SQLite connections are ignored. A connection that has not
     * connected yet stays lazy: its PDO resolver is wrapped so the function is registered when it connects (building
     * a relation or a query at boot must not open the database).
     */
    public static function register(Connection $connection): void
    {
        if (! self::isSqlite($connection)) {
            return;
        }

        $pdo = $connection->getRawPdo();
        if ($pdo instanceof Closure) {
            $connection->setPdo(self::wrap($pdo));
        } elseif ($pdo instanceof PDO) {
            self::registerOnPdo($pdo);
        }

        $readPdo = $connection->getRawReadPdo();
        if ($readPdo instanceof Closure) {
            $connection->setReadPdo(self::wrap($readPdo));
        } elseif ($readPdo instanceof PDO) {
            self::registerOnPdo($readPdo);
        }
    }

    /**
     * Listens for ConnectionEstablished events to register `tinoleaf_fold` on future SQLite
     * connections (including reconnects), and registers it immediately on any already-open SQLite
     * connections managed by DatabaseManager.
     */
    public static function listen(Dispatcher $events, DatabaseManager $db): void
    {
        $events->listen(ConnectionEstablished::class, static function (ConnectionEstablished $event): void {
            self::register($event->connection);
        });

        foreach ($db->getConnections() as $connection) {
            self::register($connection);
        }
    }

    /**
     * Reports whether `tinoleaf_fold` has been registered on the connection's active PDO handle(s).
     */
    public static function isRegistered(Connection $connection): bool
    {
        if (! self::isSqlite($connection)) {
            return false;
        }

        if (! self::covers($connection->getRawPdo())) {
            return false;
        }

        $readPdo = $connection->getRawReadPdo();
        if ($readPdo !== null) {
            return self::covers($readPdo);
        }

        return true;
    }

    /** Whether a raw PDO handle has the function, or is a lazy resolver that will register it on connect. */
    private static function covers(mixed $pdo): bool
    {
        return ($pdo instanceof PDO && isset(self::registry()[$pdo]))
            || ($pdo instanceof Closure && isset(self::wrappedResolvers()[$pdo]));
    }

    private static function wrap(Closure $resolver): Closure
    {
        if (isset(self::wrappedResolvers()[$resolver])) {
            return $resolver;
        }
        $wrapped = static function () use ($resolver): mixed {
            $pdo = $resolver();
            if ($pdo instanceof PDO) {
                self::registerOnPdo($pdo);
            }

            return $pdo;
        };
        self::wrappedResolvers()[$wrapped] = true;

        return $wrapped;
    }

    /** @return WeakMap<Closure, true> */
    private static function wrappedResolvers(): WeakMap
    {
        return self::$wrapped ??= new WeakMap;
    }

    private static function isSqlite(Connection $connection): bool
    {
        return $connection->getDriverName() === 'sqlite' || $connection instanceof SQLiteConnection;
    }

    private static function registerOnPdo(PDO $pdo): void
    {
        if (! $pdo instanceof Sqlite) {
            return;
        }

        $pdo->createFunction(
            self::FUNCTION,
            static function (mixed $value): mixed {
                if ($value === null) {
                    return null;
                }

                return is_scalar($value) ? Fold::fold((string) $value) : $value;
            },
            1,
            Sqlite::DETERMINISTIC,
        );

        self::registry()[$pdo] = true;
    }

    /** @return WeakMap<PDO, true> */
    private static function registry(): WeakMap
    {
        return self::$registered ??= new WeakMap;
    }
}
