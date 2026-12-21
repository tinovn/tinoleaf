<?php

declare(strict_types=1);

namespace Tinoleaf\Database;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Schema helpers for Tinoleaf's persistent package tables (`tinoleaf_two_factor`, `tinoleaf_notifications`,
 * `tinoleaf_table_preferences`).
 */
final class TinoleafMigrations
{
    public const string TWO_FACTOR_TABLE = 'tinoleaf_two_factor';

    public const string NOTIFICATIONS_TABLE = 'tinoleaf_notifications';

    public const string TABLE_PREFERENCES_TABLE = 'tinoleaf_table_preferences';

    public static function createTwoFactorTable(?string $connection = null): void
    {
        Schema::connection($connection)->create(self::TWO_FACTOR_TABLE, static function (Blueprint $table): void {
            $table->id();
            $table->string('user_id')->unique();
            $table->text('secret');
            $table->text('recovery_codes')->nullable();
            $table->bigInteger('last_step')->default(0);
            $table->timestamp('confirmed_at')->nullable();
            $table->timestamps();
        });
    }

    public static function dropTwoFactorTable(?string $connection = null): void
    {
        Schema::connection($connection)->dropIfExists(self::TWO_FACTOR_TABLE);
    }

    public static function createNotificationsTable(?string $connection = null): void
    {
        Schema::connection($connection)->create(self::NOTIFICATIONS_TABLE, static function (Blueprint $table): void {
            $table->id();
            $table->string('panel_id');
            $table->string('recipient_id');
            $table->string('status');
            $table->text('title');
            $table->text('body')->nullable();
            $table->text('href')->nullable();
            $table->timestamp('read_at')->nullable();
            $table->timestamps();

            $table->index(['panel_id', 'recipient_id', 'read_at']);
        });
    }

    public static function dropNotificationsTable(?string $connection = null): void
    {
        Schema::connection($connection)->dropIfExists(self::NOTIFICATIONS_TABLE);
    }

    public static function createTablePreferencesTable(?string $connection = null): void
    {
        Schema::connection($connection)->create(self::TABLE_PREFERENCES_TABLE, static function (Blueprint $table): void {
            $table->id();
            $table->string('panel_id', 64);
            $table->string('user_id', 191);
            $table->string('table_key', 191);
            $table->text('column_order');
            $table->text('hidden_columns');
            $table->string('density', 16)->default('default');
            $table->timestamps();

            $table->unique(['panel_id', 'user_id', 'table_key']);
        });
    }

    public static function dropTablePreferencesTable(?string $connection = null): void
    {
        Schema::connection($connection)->dropIfExists(self::TABLE_PREFERENCES_TABLE);
    }
}
