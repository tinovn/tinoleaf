<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Spike;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Tinoleaf\Tests\Support\JsonSchema;

final class JsonSchemaTest extends TestCase
{
    /** @return iterable<string, array{string}> */
    public static function fixtures(): iterable
    {
        $files = glob(JsonSchema::schemaDirectory().'/fixtures/*.json') ?: [];
        foreach ($files as $file) {
            if (basename($file) === 'vn-validation-vectors.json') {
                continue;
            }
            yield basename($file) => [$file];
        }
    }

    #[DataProvider('fixtures')]
    public function test_every_fixture_passes_the_json_schema(string $file): void
    {
        JsonSchema::assert(JsonSchema::defOf(basename($file)), (string) file_get_contents($file));
    }

    public function test_the_schema_rejects_a_numeric_record_key(): void
    {
        $this->assertNotSame([], JsonSchema::check('Me', '{"id": 1, "name": "A", "email": "a@example.vn"}'));
    }

    public function test_an_empty_php_array_is_not_an_empty_object(): void
    {
        $this->assertSame('[]', json_encode([]));
        $this->assertSame('{}', json_encode(new \stdClass));
        $this->assertSame('{}', json_encode((object) []));
    }
}
