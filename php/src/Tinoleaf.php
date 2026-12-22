<?php

declare(strict_types=1);

namespace Tinoleaf;

use Illuminate\Contracts\Auth\Authenticatable;
use Tinoleaf\Auth\TotpResult;
use Tinoleaf\Auth\TotpVerifier;
use Tinoleaf\Contracts\TotpSecretCipher;

/**
 * Static package entry point: schema constants, application-wide `TotpSecretCipher` and step-up
 * `verifyTotp` hooks, panel lookup, and static panel checks.
 */
final class Tinoleaf
{
    public const int SCHEMA_VERSION = 1;

    public const string ASSET_NAMESPACE = 'tinoleaf';

    public const string NOTIFICATIONS_TABLE = 'tinoleaf_notifications';

    public const string TWO_FACTOR_TABLE = 'tinoleaf_two_factor';

    public const string TABLE_PREFERENCES_TABLE = 'tinoleaf_table_preferences';

    public const string SAVED_VIEWS_TABLE = 'tinoleaf_saved_views';

    /**
     * Registers an application-wide cipher used to encrypt and decrypt TOTP secrets across all panels.
     */
    public static function useTotpCipher(?TotpSecretCipher $cipher): void
    {
        self::manager()->useTotpCipher($cipher);
    }

    /**
     * Step-up TOTP verification for the signed-in user of the active panel request.
     */
    public static function verifyTotp(Authenticatable $user, string $code): TotpResult
    {
        return (new TotpVerifier)->verify($user, $code);
    }

    /** @return list<Panel> */
    public static function panels(): array
    {
        return self::manager()->panels();
    }

    public static function panel(string $id): ?Panel
    {
        return self::manager()->panel($id);
    }

    public static function check(): void
    {
        self::manager()->check();
    }

    private static function manager(): TinoleafManager
    {
        $app = app();
        if (! $app->bound(TinoleafManager::class)) {
            $app->singleton(TinoleafManager::class);
        }

        return $app->make(TinoleafManager::class);
    }
}
