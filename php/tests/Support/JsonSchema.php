<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Support;

use Opis\JsonSchema\Errors\ErrorFormatter;
use Opis\JsonSchema\Validator;
use PHPUnit\Framework\Assert;

/** Checks JSON against schema/v1/tinoleaf.schema.json, the contract every Tinoleaf server shares. */
final class JsonSchema
{
    public const string ID = 'urn:tinoleaf:schema:v1';

    private static ?Validator $validator = null;

    public static function schemaDirectory(): string
    {
        return dirname(__DIR__, 3).'/schema/v1';
    }

    /** The $defs name a fixture file is checked against, as in go/internal/schematest. */
    public static function defOf(string $file): string
    {
        if (str_starts_with($file, 'widget-data.chart-')) {
            return 'ChartWidgetData';
        }
        if (str_starts_with($file, 'global-search.')) {
            return 'GlobalSearchResponse';
        }
        if (str_starts_with($file, 'notifications-list.')) {
            return 'NotificationsListResponse';
        }
        if (str_starts_with($file, 'table-preference.')) {
            return 'TablePreferencePayload';
        }
        if (str_starts_with($file, 'saved-views-list.')) {
            return 'SavedViewsListResponse';
        }
        if (str_starts_with($file, 'tab-counts.')) {
            return 'TabCountsResponse';
        }
        if ($file === 'error.record-conflict.json') {
            return 'RecordConflictError';
        }
        $kebab = explode('.', basename($file, '.json'), 2)[0];

        return implode('', array_map(ucfirst(...), explode('-', $kebab)));
    }

    /** Error messages of $json against $defs/$def, empty when it passes. */
    public static function check(string $def, string $json): array
    {
        $data = json_decode($json, false, 512, JSON_THROW_ON_ERROR);
        $result = self::validator()->validate($data, self::ID.'#/$defs/'.$def);
        if ($result->isValid()) {
            return [];
        }

        return array_map(
            fn (mixed $messages, string $path): string => $path.': '.implode('; ', (array) $messages),
            (new ErrorFormatter)->format($result->error()),
            array_keys((new ErrorFormatter)->format($result->error())),
        );
    }

    public static function assert(string $def, string $json): void
    {
        $errors = self::check($def, $json);
        Assert::assertSame([], $errors, "JSON does not match \$defs/{$def}:\n".implode("\n", $errors)."\n".$json);
    }

    private static function validator(): Validator
    {
        if (self::$validator === null) {
            self::$validator = new Validator;
            self::$validator->setMaxErrors(20);
            self::$validator->resolver()->registerFile(self::ID, self::schemaDirectory().'/tinoleaf.schema.json');
        }

        return self::$validator;
    }
}
