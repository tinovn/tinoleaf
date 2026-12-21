<?php

declare(strict_types=1);

namespace Tinoleaf\Auth;

/**
 * Inspects the effective cache store backing Laravel's `RateLimiter` (`cache.limiter ?: cache.default`),
 * recursively expanding `failover` stores to check leaf drivers and database connections.
 */
final class LimiterCacheStore
{
    public static function effectiveStoreName(): string
    {
        $limiter = config('cache.limiter');
        if (is_string($limiter) && $limiter !== '') {
            return $limiter;
        }

        $default = config('cache.default');

        return is_string($default) ? $default : '';
    }

    /**
     * Resolves all leaf stores of `$storeName` (defaulting to the effective `RateLimiter` store),
     * flattening `failover` stores in declaration order while guarding against configuration cycles.
     *
     * @return list<array{name: string, driver: string, connection: ?string}>
     */
    public static function leafStores(?string $storeName = null): array
    {
        $root = $storeName ?? self::effectiveStoreName();
        if ($root === '') {
            return [];
        }

        $leaves = [];
        $visited = [];
        self::collectLeafStores($root, $visited, $leaves);

        return $leaves;
    }

    /**
     * Returns the database connection names (`null` for the default connection) used by any `database`
     * cache store backing the effective `RateLimiter` store (including `failover` children).
     *
     * @return list<string|null>
     */
    public static function databaseConnections(?string $storeName = null): array
    {
        $connections = [];
        foreach (self::leafStores($storeName) as $leaf) {
            if ($leaf['driver'] !== 'database') {
                continue;
            }
            if (! in_array($leaf['connection'], $connections, true)) {
                $connections[] = $leaf['connection'];
            }
        }

        return $connections;
    }

    /**
     * @param  array<string, bool>  $visited
     * @param  list<array{name: string, driver: string, connection: ?string}>  $leaves
     */
    private static function collectLeafStores(string $storeName, array &$visited, array &$leaves): void
    {
        if ($storeName === '' || isset($visited[$storeName])) {
            return;
        }
        $visited[$storeName] = true;

        $rawDriver = config("cache.stores.{$storeName}.driver", $storeName);
        $driver = is_string($rawDriver) ? $rawDriver : '';

        if ($driver === 'failover') {
            $children = config("cache.stores.{$storeName}.stores", []);
            if (is_array($children)) {
                foreach ($children as $child) {
                    if (is_string($child) && $child !== '') {
                        self::collectLeafStores($child, $visited, $leaves);
                    }
                }
            }

            return;
        }

        $rawConn = config("cache.stores.{$storeName}.connection");
        $connection = is_string($rawConn) && $rawConn !== '' ? $rawConn : null;

        $leaves[] = [
            'name' => $storeName,
            'driver' => $driver,
            'connection' => $connection,
        ];
    }
}
