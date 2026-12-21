<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Forms;

use InvalidArgumentException;
use PHPUnit\Framework\TestCase;
use Tinoleaf\Forms\Components\CheckboxList;
use Tinoleaf\Forms\Components\DatePicker;
use Tinoleaf\Forms\Components\DateTimePicker;
use Tinoleaf\Forms\Components\JsonInput;
use Tinoleaf\Forms\Components\MoneyInput;
use Tinoleaf\Forms\Components\NumberInput;
use Tinoleaf\Forms\Components\Radio;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\TagsInput;
use Tinoleaf\Forms\Components\Textarea;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Components\Toggle;
use Tinoleaf\Forms\Condition;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\ChoiceWithDescription;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\TextInputType;
use Tinoleaf\Tests\Support\JsonSchema;

final class FieldsBuilderTest extends TestCase
{
    public function test_minimal_builders_derive_labels_and_omit_unset_optionals(): void
    {
        $cases = [
            'TextField' => [
                TextInput::make('notes'),
                ['type' => 'text', 'name' => 'notes', 'label' => 'Notes'],
            ],
            'TextareaField' => [
                Textarea::make('notes'),
                ['type' => 'textarea', 'name' => 'notes', 'label' => 'Notes'],
            ],
            'SelectField' => [
                Select::make('owner_id'),
                ['type' => 'select', 'name' => 'owner_id', 'label' => 'Owner'],
            ],
            'ToggleField' => [
                Toggle::make('enabled'),
                ['type' => 'toggle', 'name' => 'enabled', 'label' => 'Enabled'],
            ],
            'NumberField' => [
                NumberInput::make('weight'),
                ['type' => 'number', 'name' => 'weight', 'label' => 'Weight'],
            ],
            'DateField' => [
                DatePicker::make('due_on'),
                ['type' => 'date', 'name' => 'due_on', 'label' => 'Due on'],
            ],
            'DatetimeField' => [
                DateTimePicker::make('published_at'),
                ['type' => 'datetime', 'name' => 'published_at', 'label' => 'Published at'],
            ],
            'TagsField' => [
                TagsInput::make('serving_options'),
                ['type' => 'tags', 'name' => 'serving_options', 'label' => 'Serving options'],
            ],
            'JsonField' => [
                JsonInput::make('specs'),
                ['type' => 'json', 'name' => 'specs', 'label' => 'Specs'],
            ],
        ];

        foreach ($cases as $def => [$builder, $want]) {
            $json = Json::encode($builder->toSchema());
            JsonSchema::assert('Field', $json);
            JsonSchema::assert($def, $json);
            $this->assertSame($want, json_decode($json, true, 512, JSON_THROW_ON_ERROR), $def);
        }
    }

    public function test_money_input_defaults_to_vnd_min_zero_and_allows_negative(): void
    {
        $defaultField = MoneyInput::make('compare_at_price');
        $json = Json::encode($defaultField->toSchema());
        JsonSchema::assert('MoneyField', $json);
        $this->assertSame([
            'type' => 'money',
            'name' => 'compare_at_price',
            'label' => 'Compare at price',
            'currency' => 'VND',
            'min' => 0,
        ], json_decode($json, true, 512, JSON_THROW_ON_ERROR));

        $negative = MoneyInput::make('adjustment')->min(-500)->default(0);
        $negJson = Json::encode($negative->toSchema());
        JsonSchema::assert('MoneyField', $negJson);
        $this->assertSame([
            'type' => 'money',
            'name' => 'adjustment',
            'label' => 'Adjustment',
            'currency' => 'VND',
            'default' => 0,
            'min' => -500,
        ], json_decode($negJson, true, 512, JSON_THROW_ON_ERROR));
    }

    public function test_text_input_variants_and_metadata_getters(): void
    {
        $cond = Condition::eq('enabled', true);
        $vis = Condition::filled('category_id');

        $field = TextInput::make('website')
            ->label('Website')
            ->url()
            ->required()
            ->disabled()
            ->disabledWhen($cond)
            ->visibleWhen($vis)
            ->hint('Enter full URL')
            ->placeholder('https://example.com')
            ->columnSpan(2)
            ->maxLength(200)
            ->mono()
            ->suffix('.vn')
            ->default('https://tino.vn')
            ->rules('required|url');

        $this->assertSame('website', $field->getName());
        $this->assertSame('Website', $field->getLabel());
        $this->assertTrue($field->hasCustomLabel());
        $this->assertTrue($field->isRequired());
        $this->assertTrue($field->isDisabled());
        $this->assertSame($cond, $field->getDisabledWhen());
        $this->assertSame($vis, $field->getVisibleWhen());
        $this->assertSame(TextInputType::Url, $field->getInputType());
        $this->assertSame(200, $field->getMaxLength());
        $this->assertTrue($field->isMono());
        $this->assertSame('.vn', $field->getSuffix());
        $this->assertSame('https://tino.vn', $field->getDefault());
        $this->assertSame(['required', 'url'], $field->getRules());

        $tel = TextInput::make('phone')->tel();
        $telJson = Json::encode($tel->toSchema());
        JsonSchema::assert('TextField', $telJson);
        $this->assertSame('tel', json_decode($telJson, true, 512, JSON_THROW_ON_ERROR)['input']);
    }

    public function test_number_input_normalizes_numbers_and_rejects_non_finite(): void
    {
        $bigInt = 9007199254740993;
        $bigJson = Json::encode(NumberInput::make('stock')->default($bigInt)->toSchema());
        JsonSchema::assert('NumberField', $bigJson);
        $this->assertStringContainsString('"default":9007199254740993', $bigJson);

        $whole = NumberInput::make('weight')->min(-0.0)->max(99.5)->step(0.5)->default(1.0);
        $wholeJson = Json::encode($whole->toSchema());
        JsonSchema::assert('NumberField', $wholeJson);
        $this->assertStringContainsString('"min":0', $wholeJson);
        $this->assertStringContainsString('"default":1', $wholeJson);
    }

    public function test_number_input_rejects_nan(): void
    {
        $this->expectException(InvalidArgumentException::class);
        NumberInput::make('weight')->min(NAN);
    }

    public function test_number_input_rejects_positive_infinity(): void
    {
        $this->expectException(InvalidArgumentException::class);
        NumberInput::make('weight')->max(INF);
    }

    public function test_number_input_rejects_negative_infinity(): void
    {
        $this->expectException(InvalidArgumentException::class);
        NumberInput::make('weight')->step(-INF);
    }

    public function test_number_input_rejects_non_positive_step(): void
    {
        $this->expectException(InvalidArgumentException::class);
        NumberInput::make('weight')->step(0);
    }

    public function test_number_input_rejects_default_nan(): void
    {
        $this->expectException(InvalidArgumentException::class);
        NumberInput::make('weight')->default(NAN);
    }

    public function test_checkbox_list_and_radio_options_and_validation(): void
    {
        $cb = CheckboxList::make('channels')
            ->options([
                new ChoiceWithDescription(value: 'web', label: 'Web', description: 'Online'),
                new Choice(value: 'pos', label: 'POS'),
            ])
            ->columns(2)
            ->bulkToggleable()
            ->minItems(1)
            ->maxItems(2)
            ->default(['web']);

        $cbJson = Json::encode($cb->toSchema());
        JsonSchema::assert('CheckboxListField', $cbJson);
        $this->assertSame(['web', 'pos'], $cb->getStaticChoices());

        $radio = Radio::make('tier')
            ->options(['standard' => 'Standard', 'vip' => 'VIP'])
            ->cards()
            ->default('standard');

        $radioJson = Json::encode($radio->toSchema());
        JsonSchema::assert('RadioField', $radioJson);
        $this->assertSame(['standard', 'vip'], $radio->getStaticChoices());
    }

    public function test_checkbox_list_rejects_empty_options(): void
    {
        $this->expectException(InvalidArgumentException::class);
        CheckboxList::make('channels')->toSchema();
    }

    public function test_checkbox_list_rejects_columns_out_of_range(): void
    {
        $this->expectException(InvalidArgumentException::class);
        CheckboxList::make('channels')->option('web', 'Web')->columns(4);
    }

    public function test_radio_rejects_empty_options(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Radio::make('tier')->toSchema();
    }

    public function test_tags_input_rejects_max_items_over_100(): void
    {
        $this->expectException(InvalidArgumentException::class);
        TagsInput::make('options')->maxItems(101);
    }

    public function test_tags_input_rejects_zero_max_tag_length(): void
    {
        $this->expectException(InvalidArgumentException::class);
        TagsInput::make('options')->maxTagLength(0);
    }

    public function test_date_and_datetime_defaults(): void
    {
        $date = DatePicker::make('due_on')->default('2026-12-21');
        $dateJson = Json::encode($date->toSchema());
        JsonSchema::assert('DateField', $dateJson);
        $this->assertSame('2026-12-21', $date->getDefault());

        $dt = DateTimePicker::make('published_at')->default('2026-12-21T09:00:00+07:00');
        $dtJson = Json::encode($dt->toSchema());
        JsonSchema::assert('DatetimeField', $dtJson);
        $this->assertSame('2026-12-21T09:00:00+07:00', $dt->getDefault());
    }
}
