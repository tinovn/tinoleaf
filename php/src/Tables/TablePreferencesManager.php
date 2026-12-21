<?php

declare(strict_types=1);

namespace Tinoleaf\Tables;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Tinoleaf\Database\TinoleafMigrations;
use Tinoleaf\Schema\TableDensity;
use Tinoleaf\Schema\TablePreferencePayload;

/**
 * Persistence and deploy-drift sanitization for per-user table customization preferences
 * (`tinoleaf_table_preferences`, schema/v1 1.15).
 */
final class TablePreferencesManager
{
    public const string TABLE = TinoleafMigrations::TABLE_PREFERENCES_TABLE;

    public const int MAX_BODY_BYTES = 16 * 1024;

    public const int MAX_COLUMNS = 64;

    public static function defaultPayload(Table $table): TablePreferencePayload
    {
        return new TablePreferencePayload(
            column_order: $table->declaredColumnNames(),
            hidden_columns: $table->getDefaultHidden(),
            density: $table->getDefaultDensity(),
        );
    }

    /**
     * @param  list<string>  $storedOrder
     * @param  list<string>  $storedHidden
     */
    public static function sanitizeStored(
        Table $table,
        array $storedOrder,
        array $storedHidden,
        string $storedDensity,
    ): TablePreferencePayload {
        $declared = $table->declaredColumnNames();
        $declaredSet = array_fill_keys($declared, true);
        $lockedSet = array_fill_keys($table->resolvedLockedColumns(), true);

        $seenOrder = [];
        /** @var list<string> $columnOrder */
        $columnOrder = [];
        foreach ($storedOrder as $name) {
            if (isset($declaredSet[$name]) && ! isset($seenOrder[$name])) {
                $seenOrder[$name] = true;
                $columnOrder[] = $name;
            }
        }
        foreach ($declared as $name) {
            if (! isset($seenOrder[$name])) {
                $seenOrder[$name] = true;
                $columnOrder[] = $name;
            }
        }

        $seenHidden = [];
        /** @var list<string> $hiddenColumns */
        $hiddenColumns = [];
        foreach ($storedHidden as $name) {
            if (isset($declaredSet[$name]) && ! isset($lockedSet[$name]) && ! isset($seenHidden[$name])) {
                $seenHidden[$name] = true;
                $hiddenColumns[] = $name;
            }
        }

        $density = TableDensity::tryFrom($storedDensity) ?? $table->getDefaultDensity();

        return new TablePreferencePayload(
            column_order: $columnOrder,
            hidden_columns: $hiddenColumns,
            density: $density,
        );
    }

    public static function load(string $panelId, string $userId, string $tableKey, Table $table): TablePreferencePayload
    {
        $row = DB::table(self::TABLE)
            ->where('panel_id', $panelId)
            ->where('user_id', $userId)
            ->where('table_key', $tableKey)
            ->first();

        if ($row === null) {
            return self::defaultPayload($table);
        }

        $rawOrder = isset($row->column_order) && is_string($row->column_order)
            ? json_decode($row->column_order, true)
            : [];
        $rawHidden = isset($row->hidden_columns) && is_string($row->hidden_columns)
            ? json_decode($row->hidden_columns, true)
            : [];
        $storedDensity = isset($row->density) && is_string($row->density) ? $row->density : '';

        return self::sanitizeStored(
            $table,
            self::stringList($rawOrder),
            self::stringList($rawHidden),
            $storedDensity,
        );
    }

    public static function save(string $panelId, string $userId, string $tableKey, TablePreferencePayload $payload): void
    {
        $orderJson = json_encode($payload->column_order, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
        $hiddenJson = json_encode($payload->hidden_columns, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
        $now = CarbonImmutable::now('UTC')->toDateTimeString();

        $existing = DB::table(self::TABLE)
            ->where('panel_id', $panelId)
            ->where('user_id', $userId)
            ->where('table_key', $tableKey)
            ->first();

        if ($existing !== null) {
            DB::table(self::TABLE)
                ->where('id', $existing->id)
                ->update([
                    'column_order' => $orderJson,
                    'hidden_columns' => $hiddenJson,
                    'density' => $payload->density->value,
                    'updated_at' => $now,
                ]);

            return;
        }

        DB::table(self::TABLE)->insert([
            'panel_id' => $panelId,
            'user_id' => $userId,
            'table_key' => $tableKey,
            'column_order' => $orderJson,
            'hidden_columns' => $hiddenJson,
            'density' => $payload->density->value,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    public static function delete(string $panelId, string $userId, string $tableKey): void
    {
        DB::table(self::TABLE)
            ->where('panel_id', $panelId)
            ->where('user_id', $userId)
            ->where('table_key', $tableKey)
            ->delete();
    }

    /** @return list<string> */
    private static function stringList(mixed $raw): array
    {
        if (! is_array($raw)) {
            return [];
        }
        $out = [];
        foreach ($raw as $item) {
            if (is_string($item)) {
                $out[] = $item;
            }
        }

        return $out;
    }
}
