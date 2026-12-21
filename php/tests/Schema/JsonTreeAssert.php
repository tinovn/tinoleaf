<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Schema;

use PHPUnit\Framework\TestCase;
use stdClass;

/** Strict JSON tree comparator that normalizes object key order while preserving int vs float and {} vs []. */
final class JsonTreeAssert
{
    public static function assertSameJson(TestCase $test, string $expectedJson, string $actualJson, string $context = ''): void
    {
        $expected = self::canonicalize(json_decode($expectedJson, false, 512, JSON_THROW_ON_ERROR));
        $actual = self::canonicalize(json_decode($actualJson, false, 512, JSON_THROW_ON_ERROR));

        $test->assertEquals($expected, $actual, $context);
        self::assertExactTypes($test, $expected, $actual, $context !== '' ? $context : '$');
    }

    public static function canonicalize(mixed $node): mixed
    {
        if ($node instanceof stdClass) {
            $vars = get_object_vars($node);
            ksort($vars, SORT_STRING);
            $sorted = new stdClass;
            foreach ($vars as $k => $v) {
                $key = (string) $k;
                $sorted->{$key} = self::canonicalize($v);
            }

            return $sorted;
        }

        if (is_array($node)) {
            $out = [];
            foreach ($node as $item) {
                $out[] = self::canonicalize($item);
            }

            return $out;
        }

        return $node;
    }

    private static function assertExactTypes(TestCase $test, mixed $expected, mixed $actual, string $path): void
    {
        $test->assertSame(
            get_debug_type($expected),
            get_debug_type($actual),
            "JSON value type mismatch at {$path}",
        );

        if ($expected instanceof stdClass && $actual instanceof stdClass) {
            $expVars = get_object_vars($expected);
            $actVars = get_object_vars($actual);
            $test->assertSame(
                array_map(strval(...), array_keys($expVars)),
                array_map(strval(...), array_keys($actVars)),
                "JSON object keys mismatch at {$path}",
            );
            foreach ($expVars as $k => $v) {
                $key = (string) $k;
                self::assertExactTypes($test, $v, $actVars[$k], "{$path}.{$key}");
            }

            return;
        }

        if (is_array($expected) && is_array($actual)) {
            $test->assertCount(count($expected), $actual, "JSON array length mismatch at {$path}");
            foreach ($expected as $idx => $item) {
                self::assertExactTypes($test, $item, $actual[$idx], "{$path}[{$idx}]");
            }

            return;
        }

        $test->assertSame($expected, $actual, "JSON scalar mismatch at {$path}");
    }
}
