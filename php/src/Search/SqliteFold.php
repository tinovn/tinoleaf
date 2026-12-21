<?php

declare(strict_types=1);

namespace Tinoleaf\Search;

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

    /**
     * Registers `tinoleaf_fold` on a SQLite connection. Non-SQLite connections are ignored.
     */
    public static function register(Connection $connection): void
    {
        if (! self::isSqlite($connection)) {
            return;
        }

        self::registerOnPdo($connection->getPdo());

        if ($connection->getRawReadPdo() !== null) {
            self::registerOnPdo($connection->getReadPdo());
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

        $pdo = $connection->getRawPdo();
        if (! $pdo instanceof PDO || ! isset(self::registry()[$pdo])) {
            return false;
        }

        $readPdo = $connection->getRawReadPdo();
        if ($readPdo !== null) {
            return $readPdo instanceof PDO && isset(self::registry()[$readPdo]);
        }

        return true;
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
