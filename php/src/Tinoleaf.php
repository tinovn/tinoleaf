<?php

declare(strict_types=1);

namespace Tinoleaf;

/**
 * Static package entry point: schema constants, panel lookup, and static panel checks.
 */
final class Tinoleaf
{
    public const int SCHEMA_VERSION = 1;

    public const string ASSET_NAMESPACE = 'tinoleaf';

    public const string NOTIFICATIONS_TABLE = 'tinoleaf_notifications';

    public const string TWO_FACTOR_TABLE = 'tinoleaf_two_factor';

    /** @return list<Panel> */
    public static function panels(): array
    {
        return app(TinoleafManager::class)->panels();
    }

    public static function panel(string $id): ?Panel
    {
        return app(TinoleafManager::class)->panel($id);
    }

    public static function check(): void
    {
        app(TinoleafManager::class)->check();
    }
}
