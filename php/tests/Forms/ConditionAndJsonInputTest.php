<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Forms;

use InvalidArgumentException;
use PHPUnit\Framework\TestCase;
use Tinoleaf\Forms\Components\JsonInput;
use Tinoleaf\Forms\Condition;
use Tinoleaf\Schema\Json;
use Tinoleaf\Tests\Support\JsonSchema;

final class ConditionAndJsonInputTest extends TestCase
{
    public function test_all_condition_operators_emit_valid_schema_json(): void
    {
        $cases = [
            [Condition::eq('on_sale', false), ['field' => 'on_sale', 'op' => 'eq', 'value' => false]],
            [Condition::neq('status', 'active'), ['field' => 'status', 'op' => 'neq', 'value' => 'active']],
            [Condition::eq('weight', 0.0), ['field' => 'weight', 'op' => 'eq', 'value' => 0]],
            [Condition::in('status', ['archived', 'hidden']), ['field' => 'status', 'op' => 'in', 'values' => ['archived', 'hidden']]],
            [Condition::notIn('status', ['active']), ['field' => 'status', 'op' => 'not_in', 'values' => ['active']]],
            [Condition::filled('show_if_group'), ['field' => 'show_if_group', 'op' => 'filled']],
            [Condition::blank('notes'), ['field' => 'notes', 'op' => 'blank']],
        ];

        foreach ($cases as [$condition, $want]) {
            $json = Json::encode($condition->toSchema());
            JsonSchema::assert('FieldCondition', $json);
            $this->assertSame($want, json_decode($json, true, 512, JSON_THROW_ON_ERROR));
        }
    }

    public function test_condition_evaluation_rules(): void
    {
        $this->assertTrue(Condition::eq('on_sale', false)->evaluate(['on_sale' => false]));
        $this->assertFalse(Condition::eq('on_sale', false)->evaluate(['on_sale' => 0]));
        $this->assertFalse(Condition::eq('weight', 0)->evaluate(['weight' => '0']));
        $this->assertTrue(Condition::eq('weight', 0)->evaluate(['weight' => 0.0]));

        $this->assertTrue(Condition::neq('status', 'active')->evaluate([]));
        $this->assertFalse(Condition::neq('status', 'active')->evaluate(['status' => 'active']));

        $this->assertTrue(Condition::in('status', ['a', 'b'])->evaluate(['status' => 'b']));
        $this->assertFalse(Condition::in('status', ['a', 'b'])->evaluate(['status' => 'c']));
        $this->assertTrue(Condition::notIn('status', ['a', 'b'])->evaluate([]));

        $this->assertTrue(Condition::blank('x')->evaluate([]));
        $this->assertTrue(Condition::blank('x')->evaluate(['x' => null]));
        $this->assertTrue(Condition::blank('x')->evaluate(['x' => '   ']));
        $this->assertTrue(Condition::blank('x')->evaluate(['x' => []]));
        $this->assertFalse(Condition::blank('x')->evaluate(['x' => false]));
        $this->assertFalse(Condition::blank('x')->evaluate(['x' => 0]));
        $this->assertTrue(Condition::filled('x')->evaluate(['x' => false]));
        $this->assertTrue(Condition::filled('x')->evaluate(['x' => 0]));
        $this->assertTrue(Condition::filled('x')->evaluate(['x' => ['a']]));
    }

    public function test_condition_rejects_empty_in_values(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Condition::in('status', []);
    }

    public function test_condition_rejects_over_fifty_in_values(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Condition::in('status', array_map(strval(...), range(1, 51)));
    }

    public function test_condition_rejects_non_finite_float(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Condition::eq('weight', NAN);
    }

    public function test_json_input_rows_and_helpers(): void
    {
        $defaultField = JsonInput::make('specs');
        $this->assertSame(8, $defaultField->getRows());
        $this->assertNull($defaultField->getConfiguredRows());

        $configured = JsonInput::make('specs')->rows(12)->default('{"weight":650}');
        $json = Json::encode($configured->toSchema());
        JsonSchema::assert('JsonField', $json);
        $this->assertSame(12, json_decode($json, true, 512, JSON_THROW_ON_ERROR)['rows']);

        $this->assertTrue(JsonInput::isValidJson('{"a":1}'));
        $this->assertTrue(JsonInput::isValidJson('[]'));
        $this->assertFalse(JsonInput::isValidJson('{bad'));
        $this->assertFalse(JsonInput::isValidJson('{}{}'));
        $this->assertFalse(JsonInput::isValidJson(''));
        $this->assertFalse(JsonInput::isValidJson('"'.str_repeat('a', JsonInput::MAX_BYTES).'"'));

        $this->assertSame('{"a":1,"emptyObj":{},"emptyArr":[]}', JsonInput::compact("{\n  \"a\": 1,\n  \"emptyObj\": {},\n  \"emptyArr\": []\n}"));

        $formatted = JsonInput::format('{"note":"    four spaces","empty":{},"list":[1,{"ok":true}]}');
        $wantFormatted = implode("\n", [
            '{',
            '  "note": "    four spaces",',
            '  "empty": {},',
            '  "list": [',
            '    1,',
            '    {',
            '      "ok": true',
            '    }',
            '  ]',
            '}',
        ]);
        $this->assertSame($wantFormatted, $formatted);
    }

    public function test_json_input_rejects_rows_below_4(): void
    {
        $this->expectException(InvalidArgumentException::class);
        JsonInput::make('specs')->rows(3);
    }

    public function test_json_input_rejects_rows_above_30(): void
    {
        $this->expectException(InvalidArgumentException::class);
        JsonInput::make('specs')->rows(31);
    }

    public function test_json_input_rejects_invalid_default_json(): void
    {
        $this->expectException(InvalidArgumentException::class);
        JsonInput::make('specs')->default('{bad');
    }

    public function test_json_input_rejects_oversized_default(): void
    {
        $this->expectException(InvalidArgumentException::class);
        JsonInput::make('specs')->default('"'.str_repeat('a', JsonInput::MAX_BYTES).'"');
    }
}
