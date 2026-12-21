<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Schema;

use PHPUnit\Framework\TestCase;
use stdClass;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\ChoiceWithDescription;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Schema\RepeaterItem;
use Tinoleaf\Schema\SchemaException;
use Tinoleaf\Tests\Support\JsonSchema;

final class CodecTest extends TestCase
{
    public function test_choice_and_choice_with_description_round_trip(): void
    {
        $plain = new ChoiceWithDescription(value: 'pos', label: 'POS');
        $plainJson = Json::encode($plain);
        $this->assertSame('{"value":"pos","label":"POS"}', $plainJson);
        JsonSchema::assert('ChoiceWithDescription', $plainJson);

        $decodedPlain = Json::decode(ChoiceWithDescription::class, $plainJson);
        $this->assertSame('pos', $decodedPlain->value);
        $this->assertNull($decodedPlain->description);

        $withDesc = new ChoiceWithDescription(value: 'web', label: 'Web', description: 'Online store');
        $withDescJson = Json::encode($withDesc);
        JsonSchema::assert('ChoiceWithDescription', $withDescJson);
        $this->assertSame($withDescJson, Json::encode(Json::decode('ChoiceWithDescription', $withDescJson)));

        $choice = new Choice(value: '1', label: 'Bánh kem');
        $this->assertSame('{"value":"1","label":"Bánh kem"}', json_encode($choice, JSON_UNESCAPED_UNICODE));
    }

    public function test_repeater_item_empty_and_nested_round_trip(): void
    {
        $empty = new RepeaterItem;
        $this->assertSame('{}', Json::encode($empty));
        JsonSchema::assert('RepeaterItem', Json::encode($empty));

        $item = new RepeaterItem([
            'code' => 'size',
            'locked' => true,
            'values' => [
                new RepeaterItem(['label' => '20 cm']),
                (object) [],
            ],
        ]);
        $json = Json::encode($item);
        JsonSchema::assert('RepeaterItem', $json);

        $decoded = Json::decode(RepeaterItem::class, $json);
        $this->assertIsArray($decoded->values['values']);
        $this->assertInstanceOf(stdClass::class, $decoded->values['values'][1]);
        $this->assertSame($json, Json::encode($decoded));
    }

    public function test_icons_colors_and_locales_match_json_schema(): void
    {
        $schemaPath = JsonSchema::schemaDirectory().'/tinoleaf.schema.json';
        /** @var array{'$defs': array<string, array{enum: list<string>}>} $doc */
        $doc = json_decode((string) file_get_contents($schemaPath), true, 512, JSON_THROW_ON_ERROR);

        $this->assertSame(
            $doc['$defs']['Icon']['enum'],
            array_map(static fn (Icon $i): string => $i->value, Icon::cases()),
        );
        $this->assertSame(
            $doc['$defs']['Color']['enum'],
            array_map(static fn (Color $c): string => $c->value, Color::cases()),
        );
        $this->assertSame(
            $doc['$defs']['Locale']['enum'],
            array_map(static fn (Locale $l): string => $l->value, Locale::cases()),
        );

        foreach (Icon::cases() as $icon) {
            $raw = Json::encode($icon);
            $this->assertSame($icon, Json::decode(Icon::class, $raw));
        }
    }

    public function test_codec_rejects_unknown_property_and_null_on_non_nullable_optional(): void
    {
        $this->expectException(SchemaException::class);
        Json::decode(Choice::class, '{"value":"a","label":"A","extra":1}');
    }

    public function test_codec_rejects_explicit_null_on_non_nullable_optional(): void
    {
        $this->expectException(SchemaException::class);
        Json::decode(ChoiceWithDescription::class, '{"value":"a","label":"A","description":null}');
    }
}
