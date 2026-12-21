<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Forms;

use InvalidArgumentException;
use PHPUnit\Framework\TestCase;
use Tinoleaf\Forms\Components\FileUpload;
use Tinoleaf\Forms\Components\JsonInput;
use Tinoleaf\Forms\Components\MultiSelect;
use Tinoleaf\Forms\Components\Repeater;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Components\Toggle;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\RepeaterItem;
use Tinoleaf\Tests\Support\JsonSchema;

final class RepeaterBuilderTest extends TestCase
{
    public function test_repeater_defaults_reorderable_true_and_omits_when_false(): void
    {
        $rep = Repeater::make('items')
            ->placeholder('ignored')
            ->field(TextInput::make('name')->required());

        $this->assertTrue($rep->isReorderable());
        $json = Json::encode($rep->toSchema());
        JsonSchema::assert('RepeaterField', $json);
        $decoded = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
        $this->assertTrue($decoded['reorderable']);
        $this->assertArrayNotHasKey('placeholder', $decoded);

        $fixed = Repeater::make('items')
            ->reorderable(false)
            ->field(TextInput::make('name'));

        $fixedJson = Json::encode($fixed->toSchema());
        JsonSchema::assert('RepeaterField', $fixedJson);
        $this->assertArrayNotHasKey('reorderable', json_decode($fixedJson, true, 512, JSON_THROW_ON_ERROR));
    }

    public function test_two_level_repeater_and_default_items_validate_against_schema(): void
    {
        $rep = Repeater::make('option_groups')
            ->itemKey('code')
            ->itemLabel('name')
            ->lockField('locked')
            ->collapsible()
            ->cloneable()
            ->minItems(0)
            ->maxItems(200)
            ->columns(2)
            ->default([
                new RepeaterItem([
                    'name' => 'Size',
                    'values' => [
                        new RepeaterItem(['label' => 'Large']),
                    ],
                ]),
            ])
            ->field(TextInput::make('name')->required())
            ->field(
                Repeater::make('values')
                    ->columnSpanFull()
                    ->minItems(1)
                    ->maxItems(30)
                    ->field(TextInput::make('label')->required()),
            );

        $json = Json::encode($rep->toSchema());
        JsonSchema::assert('RepeaterField', $json);
        $this->assertSame(2, $rep->nestingDepth());
    }

    public function test_depth_three_repeater_rejected_inner_first(): void
    {
        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage('maximum nesting depth of 2');

        $lvl3 = Repeater::make('lvl3')->field(TextInput::make('a'));
        $lvl2 = Repeater::make('lvl2')->field($lvl3);
        Repeater::make('lvl1')->field($lvl2);
    }

    public function test_depth_three_repeater_rejected_outer_first_on_to_schema(): void
    {
        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage('maximum nesting depth of 2');

        $lvl2 = Repeater::make('lvl2')->field(TextInput::make('x'));
        $lvl1 = Repeater::make('lvl1')->field($lvl2);
        $lvl2->field(Repeater::make('lvl3')->field(TextInput::make('a')));
        $lvl1->toSchema();
    }

    public function test_zero_sub_fields_rejected(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Repeater::make('items')->toSchema();
    }

    public function test_thirty_one_sub_fields_rejected(): void
    {
        $rep = Repeater::make('items');
        for ($i = 0; $i < 31; $i++) {
            $rep->field(TextInput::make("f{$i}"));
        }

        $this->expectException(InvalidArgumentException::class);
        $rep->toSchema();
    }

    public function test_lock_field_without_item_key_rejected(): void
    {
        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage('requires itemKey()');

        Repeater::make('items')
            ->lockField('locked')
            ->field(TextInput::make('name'))
            ->toSchema();
    }

    public function test_same_item_key_and_lock_field_rejected(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Repeater::make('items')
            ->itemKey('same')
            ->lockField('same')
            ->field(TextInput::make('name'))
            ->toSchema();
    }

    public function test_sub_field_colliding_with_item_key_rejected(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Repeater::make('items')
            ->itemKey('code')
            ->field(TextInput::make('code'))
            ->toSchema();
    }

    public function test_sub_field_colliding_with_lock_field_rejected(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Repeater::make('items')
            ->itemKey('code')
            ->lockField('locked')
            ->field(Toggle::make('locked'))
            ->toSchema();
    }

    public function test_duplicate_sub_field_rejected(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Repeater::make('items')
            ->field(TextInput::make('a'))
            ->field(TextInput::make('a'))
            ->toSchema();
    }

    public function test_file_upload_sub_field_rejected(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Repeater::make('items')
            ->field(FileUpload::make('cover')->image())
            ->toSchema();
    }

    public function test_json_input_sub_field_rejected(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Repeater::make('items')
            ->field(JsonInput::make('meta'))
            ->toSchema();
    }

    public function test_relationship_select_sub_field_rejected(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Repeater::make('items')
            ->field(Select::make('cat_id')->relationship('Category', 'name'))
            ->toSchema();
    }

    public function test_belongs_to_many_multi_select_sub_field_rejected(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Repeater::make('items')
            ->field(MultiSelect::make('tag_ids')->belongsToMany('tags', 'name'))
            ->toSchema();
    }

    public function test_item_label_must_reference_declared_non_repeater_sub_field(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Repeater::make('items')
            ->itemLabel('missing')
            ->field(TextInput::make('name'))
            ->toSchema();
    }

    public function test_item_label_cannot_reference_nested_repeater(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Repeater::make('items')
            ->itemLabel('sub')
            ->field(Repeater::make('sub')->field(TextInput::make('a')))
            ->toSchema();
    }

    public function test_min_and_max_items_bounds(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Repeater::make('items')->minItems(5)->maxItems(2)->field(TextInput::make('a'))->toSchema();
    }

    public function test_sub_field_span_cannot_exceed_repeater_columns(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Repeater::make('items')
            ->columns(2)
            ->field(TextInput::make('name')->columnSpan(3))
            ->toSchema();
    }
}
