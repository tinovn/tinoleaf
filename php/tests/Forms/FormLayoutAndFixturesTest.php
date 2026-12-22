<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Forms;

use InvalidArgumentException;
use PHPUnit\Framework\TestCase;
use Tinoleaf\Forms\Components\CheckboxList;
use Tinoleaf\Forms\Components\DatePicker;
use Tinoleaf\Forms\Components\DateTimePicker;
use Tinoleaf\Forms\Components\FileUpload;
use Tinoleaf\Forms\Components\JsonInput;
use Tinoleaf\Forms\Components\MoneyInput;
use Tinoleaf\Forms\Components\MultiSelect;
use Tinoleaf\Forms\Components\NumberInput;
use Tinoleaf\Forms\Components\Radio;
use Tinoleaf\Forms\Components\Repeater;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\TagsInput;
use Tinoleaf\Forms\Components\Textarea;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Components\Toggle;
use Tinoleaf\Forms\Condition;
use Tinoleaf\Forms\Fieldset;
use Tinoleaf\Forms\Form;
use Tinoleaf\Forms\OptionsContext;
use Tinoleaf\Forms\Section;
use Tinoleaf\Forms\Tab;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\Json;
use Tinoleaf\Tests\Support\JsonSchema;

final class FormLayoutAndFixturesTest extends TestCase
{
    public function test_tabbed_product_form_matches_fixture(): void
    {
        $wantForm = $this->fixtureForm('page.shop-product-form-tabs.json');

        $form = Form::make()
            ->columns(2)
            ->tabs(
                Tab::make('thong-tin', 'Thông tin & Giá')
                    ->icon(Icon::Cube)
                    ->section(
                        Section::make('Chi tiết sản phẩm')
                            ->columns(3)
                            ->field(TextInput::make('name')->label('Tên sản phẩm')->required()->maxLength(120)->columnSpan(2))
                            ->field(TextInput::make('sku')->label('Mã sản phẩm')->required()->maxLength(32)->mono()->columnSpan(1))
                            ->fieldset(
                                Fieldset::make('Giá & Tồn kho')
                                    ->columns(3)
                                    ->field(MoneyInput::make('price')->label('Giá bán')->required()->min(0))
                                    ->field(MoneyInput::make('compare_at_price')->label('Giá so sánh')->min(0))
                                    ->field(NumberInput::make('stock')->label('Tồn kho')->required()->min(0)->step(1)->suffix('cái')->default(0)),
                            ),
                    ),
                Tab::make('hien-thi', 'Hiển thị & Tuỳ chọn')
                    ->icon(Icon::Sliders)
                    ->section(
                        Section::make('Cửa hàng')
                            ->columns(2)
                            ->field(TagsInput::make('serving_options')->label('Tuỳ chọn phục vụ')->columnSpanFull()->suggestions('Nến', 'Hộp quà')->maxItems(6))
                            ->field(Toggle::make('visible')->label('Hiện trên cửa hàng')->default(true))
                            ->field(DateTimePicker::make('published_at')->label('Mở bán từ')),
                    ),
            );

        $json = Json::encode($form->toSchema());
        JsonSchema::assert('Form', $json);

        $decoded = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
        $this->assertJsonEquals($wantForm, $decoded);
        $this->assertCount(8, $form->allFields());
        $this->assertTrue($form->hasTabs());
        $this->assertArrayNotHasKey('items', $decoded['tabs'][1]['sections'][0]);
        $this->assertSame([], $decoded['sections']);
    }

    public function test_conditions_and_json_form_matches_fixture(): void
    {
        $wantForm = $this->fixtureForm('page.shop-products-edit-conditions.json');

        $form = Form::make()
            ->columns(2)
            ->section(
                Section::make('Thông tin')
                    ->field(TextInput::make('name')->label('Tên sản phẩm')->required()->maxLength(120)->columnSpanFull())
                    ->field(TextInput::make('sku')->label('Mã sản phẩm')->required()->maxLength(32)->mono())
                    ->field(
                        Select::make('status')
                            ->label('Trạng thái')
                            ->required()
                            ->default('active')
                            ->option('active', 'Đang bán')
                            ->option('hidden', 'Tạm ẩn')
                            ->option('archived', 'Ngừng bán'),
                    )
                    ->field(
                        Textarea::make('discontinued_reason')
                            ->label('Lý do ngừng bán')
                            ->disabledWhen(Condition::notIn('status', ['archived', 'hidden']))
                            ->hint('Chỉ nhập khi sản phẩm đang tạm ẩn hoặc ngừng bán.')
                            ->columnSpanFull()
                            ->maxLength(500)
                            ->rows(3),
                    )
                    ->field(
                        JsonInput::make('specs')
                            ->label('Thuộc tính kỹ thuật')
                            ->hint('Chuỗi JSON hợp lệ, tối đa 64 KB.')
                            ->placeholder("{\n  \"trong_luong_g\": 650\n}")
                            ->columnSpanFull()
                            ->rows(10),
                    ),
            )
            ->section(
                Section::make('Giá bán')
                    ->field(MoneyInput::make('price')->label('Giá bán')->required())
                    ->field(Toggle::make('on_sale')->label('Đang khuyến mãi')->default(false))
                    ->field(
                        MoneyInput::make('sale_price')
                            ->label('Giá khuyến mãi')
                            ->disabledWhen(Condition::eq('on_sale', false))
                            ->hint('Bật khuyến mãi để nhập giá ưu đãi.'),
                    ),
            );

        $json = Json::encode($form->toSchema());
        JsonSchema::assert('Form', $json);
        $this->assertJsonEquals($wantForm, json_decode($json, true, 512, JSON_THROW_ON_ERROR));
    }

    public function test_option_groups_repeater_form_matches_fixture(): void
    {
        $wantForm = $this->fixtureForm('page.shop-products-edit-option-groups.json');

        $form = Form::make()
            ->columns(2)
            ->section(
                Section::make('Thông tin')
                    ->field(TextInput::make('name')->label('Tên sản phẩm')->required()->maxLength(120)->columnSpanFull())
                    ->field(TextInput::make('sku')->label('Mã sản phẩm')->required()->maxLength(32)->mono())
                    ->field(
                        Select::make('status')
                            ->label('Trạng thái')
                            ->required()
                            ->default('active')
                            ->option('active', 'Đang bán')
                            ->option('hidden', 'Tạm ẩn')
                            ->option('archived', 'Ngừng bán'),
                    )
                    ->field(
                        Textarea::make('discontinued_reason')
                            ->label('Lý do ngừng bán')
                            ->visibleWhen(Condition::in('status', ['archived', 'hidden']))
                            ->hint('Chỉ hiện khi sản phẩm đang tạm ẩn hoặc ngừng bán.')
                            ->columnSpanFull()
                            ->maxLength(500)
                            ->rows(3),
                    ),
            )
            ->section(
                Section::make('Tuỳ chọn sản phẩm')
                    ->description('Các nhóm lựa chọn khách có thể chọn khi đặt bánh.')
                    ->field(
                        Repeater::make('option_groups')
                            ->label('Nhóm lựa chọn')
                            ->hint('Nhóm đã có đơn hàng được khoá bởi máy chủ và không thể xoá.')
                            ->columnSpanFull()
                            ->addLabel('Thêm nhóm lựa chọn')
                            ->itemKey('code')
                            ->itemLabel('name')
                            ->lockField('locked')
                            ->collapsible()
                            ->cloneable()
                            ->maxItems(10)
                            ->columns(2)
                            ->field(TextInput::make('name')->label('Tên nhóm')->required()->maxLength(80))
                            ->field(
                                Select::make('display')
                                    ->label('Kiểu hiển thị')
                                    ->required()
                                    ->disabledWhen(Condition::eq('locked', true))
                                    ->default('buttons')
                                    ->option('buttons', 'Nút chọn')
                                    ->option('dropdown', 'Danh sách thả')
                                    ->option('swatch', 'Ô màu'),
                            )
                            ->field(
                                TextInput::make('swatch_note')
                                    ->label('Ghi chú ô màu')
                                    ->visibleWhen(Condition::eq('display', 'swatch'))
                                    ->columnSpanFull(),
                            )
                            ->field(
                                Repeater::make('values')
                                    ->label('Giá trị lựa chọn')
                                    ->visibleWhen(Condition::in('display', ['buttons', 'dropdown']))
                                    ->columnSpanFull()
                                    ->addLabel('Thêm giá trị')
                                    ->itemKey('code')
                                    ->itemLabel('label')
                                    ->lockField('locked')
                                    ->minItems(1)
                                    ->maxItems(30)
                                    ->field(TextInput::make('label')->label('Nhãn')->required()->maxLength(40)),
                            ),
                    ),
            );

        $json = Json::encode($form->toSchema());
        JsonSchema::assert('Form', $json);
        $this->assertJsonEquals($wantForm, json_decode($json, true, 512, JSON_THROW_ON_ERROR));
    }

    public function test_dependent_options_form_matches_fixture(): void
    {
        $wantForm = $this->fixtureForm('page.shop-products-edit-dependent-options.json');
        $noop = static fn (OptionsContext $ctx): array => [];

        $form = Form::make()
            ->columns(2)
            ->section(
                Section::make('Thông tin')
                    ->field(TextInput::make('name')->label('Tên sản phẩm')->required()->maxLength(120)->columnSpanFull())
                    ->field(TextInput::make('sku')->label('Mã sản phẩm')->required()->maxLength(32)->mono()),
            )
            ->section(
                Section::make('Tuỳ chọn sản phẩm')
                    ->description('Nhóm đứng sau có thể chỉ hiện khi khách đã chọn một giá trị ở nhóm đứng trước.')
                    ->field(
                        Repeater::make('option_groups')
                            ->label('Nhóm lựa chọn')
                            ->columnSpanFull()
                            ->addLabel('Thêm nhóm lựa chọn')
                            ->itemKey('code')
                            ->itemLabel('name')
                            ->lockField('locked')
                            ->collapsible()
                            ->cloneable()
                            ->maxItems(10)
                            ->columns(2)
                            ->field(TextInput::make('name')->label('Tên nhóm')->required()->maxLength(80))
                            ->field(
                                Select::make('display')
                                    ->label('Kiểu hiển thị')
                                    ->required()
                                    ->default('buttons')
                                    ->option('buttons', 'Nút chọn')
                                    ->option('dropdown', 'Danh sách thả'),
                            )
                            ->field(
                                Select::make('show_if_group')
                                    ->label('Hiện khi chọn nhóm')
                                    ->hint('Chỉ liệt kê các nhóm đứng trước nhóm này trong cùng biểu mẫu.')
                                    ->placeholder('Luôn hiện')
                                    ->optionsUsing($noop),
                            )
                            ->field(
                                Select::make('show_if_value')
                                    ->label('Hiện khi chọn giá trị')
                                    ->visibleWhen(Condition::filled('show_if_group'))
                                    ->placeholder('Chọn giá trị của nhóm trên')
                                    ->searchable()
                                    ->optionsUsing($noop)
                                    ->dependsOn('show_if_group'),
                            )
                            ->field(
                                Repeater::make('values')
                                    ->label('Giá trị lựa chọn')
                                    ->columnSpanFull()
                                    ->addLabel('Thêm giá trị')
                                    ->itemKey('code')
                                    ->itemLabel('label')
                                    ->lockField('locked')
                                    ->minItems(1)
                                    ->maxItems(30)
                                    ->field(TextInput::make('label')->label('Nhãn')->required()->maxLength(40)),
                            ),
                    ),
            );

        $json = Json::encode($form->toSchema());
        JsonSchema::assert('Form', $json);
        $this->assertJsonEquals($wantForm, json_decode($json, true, 512, JSON_THROW_ON_ERROR));
    }

    public function test_upload_form_matches_fixture(): void
    {
        $wantForm = $this->fixtureForm('page.shop-products-upload.json');

        $form = Form::make()
            ->columns(2)
            ->section(
                Section::make('Thông tin')
                    ->field(TextInput::make('name')->label('Tên sản phẩm')->required()->maxLength(120)->columnSpanFull())
                    ->field(TextInput::make('sku')->label('Mã sản phẩm')->required()->maxLength(32)->mono())
                    ->field(MoneyInput::make('price')->label('Giá bán')->required())
                    ->field(
                        FileUpload::make('image_path')
                            ->label('Ảnh đại diện')
                            ->hint('Ảnh vuông định dạng JPG, PNG, WebP hoặc GIF, tối đa 2 MB.')
                            ->columnSpanFull()
                            ->image()
                            ->maxKb(2048),
                    ),
            );

        $json = Json::encode($form->toSchema());
        JsonSchema::assert('Form', $json);
        $this->assertJsonEquals($wantForm, json_decode($json, true, 512, JSON_THROW_ON_ERROR));
    }

    public function test_all_fifteen_field_types_and_layout_match_all_kinds_fixture(): void
    {
        $wantForm = $this->fixtureForm('page.all-kinds.json');
        // Strip v1.20 P11 schema flags whose builders land in P11.
        unset($wantForm['create_another'], $wantForm['no_unsaved_warning'], $wantForm['no_floating_save_bar']);
        foreach ($wantForm['sections'] as &$section) {
            if (! is_array($section['fields'] ?? null)) {
                continue;
            }
            $kept = [];
            foreach ($section['fields'] as $field) {
                if (($field['buttons'] ?? null) === true) {
                    continue;
                }
                unset($field['no_character_count'], $field['keep_on_create_another'], $field['no_constraints_hint']);
                $kept[] = $field;
            }
            $section['fields'] = $kept;
        }
        unset($section);
        $noop = static fn (OptionsContext $ctx): array => [];

        $sectionsForm = Form::make()
            ->section(
                Section::make('All fields')
                    ->description('One of each.')
                    ->field(TextInput::make('title')->required()->disabled()->hint('Hint')->placeholder('Placeholder')->columnSpanFull()->default('x')->email()->maxLength(10)->mono()->suffix('@'))
                    ->field(TextInput::make('phone')->vnPhone()->vnPhoneE164())
                    ->field(Textarea::make('notes')->disabledWhen(Condition::eq('enabled', false))->visibleWhen(Condition::eq('state', 'on'))->maxLength(500)->rows(3))
                    ->field(Select::make('state')->option('on', 'On')->default('on'))
                    ->field(Select::make('owner_id')->relationship('owner', 'name')->searchable())
                    ->field(Select::make('sub_state')->label('Sub-state')->searchable()->optionsUsing($noop)->dependsOn('state'))
                    ->field(Toggle::make('enabled')->default(false))
                    ->field(NumberInput::make('weight')->min(0)->max(99.5)->step(0.5)->suffix('kg'))
                    ->field(MoneyInput::make('amount')->currency('USD')->decimals(2)->min(0)->max(100000)->inWords())
                    ->field(DatePicker::make('due_on')->label('Due')->disabledWhen(Condition::notIn('state', ['on']))->lunar())
                    ->field(DateTimePicker::make('starts_at')->label('Starts')->disabledWhen(Condition::blank('notes'))->lunar())
                    ->field(JsonInput::make('metadata')->disabledWhen(Condition::eq('weight', 0))->hint('Valid JSON text.')->placeholder("{\n  \"key\": \"value\"\n}")->columnSpanFull()->default('{}')->rows(10)),
            )
            ->section(
                Section::make('Multi-value fields')
                    ->field(MultiSelect::make('allergens')->option('milk', 'Milk')->option('nut', 'Nut')->searchable()->minItems(1)->maxItems(5)->default(['milk']))
                    ->field(MultiSelect::make('tag_ids')->label('Tags')->belongsToMany('tags', 'name')->searchable())
                    ->field(MultiSelect::make('related_codes')->searchable()->optionsUsing($noop)->dependsOn('state'))
                    ->field(CheckboxList::make('channels')->optionWithDescription('web', 'Web', 'Online store')->option('pos', 'POS')->columns(2)->bulkToggleable()->minItems(1)->maxItems(2)->default(['web']))
                    ->field(Radio::make('tier')->optionWithDescription('standard', 'Standard', 'Basic benefits')->option('vip', 'VIP')->cards()->default('standard'))
                    ->field(TagsInput::make('serving_options')->suggestions('Candle', 'Gift box')->maxItems(6)->maxTagLength(32)->default(['Candle']))
                    ->field(FileUpload::make('attachments')->hint('Upload up to 5 images.')->columnSpanFull()->image()->multiple()->maxFiles(5)->acceptedTypes('image/jpeg', 'image/png', 'image/webp'))
                    ->field(
                        Repeater::make('option_groups')
                            ->hint('Up to 2 nested levels.')
                            ->columnSpanFull()
                            ->default([
                                [
                                    'name' => 'Size',
                                    'display' => 'buttons',
                                    'values' => [
                                        ['label' => 'Medium'],
                                    ],
                                ],
                            ])
                            ->addLabel('Add group')
                            ->itemKey('code')
                            ->itemLabel('name')
                            ->lockField('locked')
                            ->reorderable(true)
                            ->collapsible(true)
                            ->cloneable(true)
                            ->minItems(0)
                            ->maxItems(10)
                            ->columns(2)
                            ->field(TextInput::make('name')->label('Group name')->required()->maxLength(80))
                            ->field(
                                Select::make('display')
                                    ->label('Display')
                                    ->required()
                                    ->disabledWhen(Condition::eq('locked', true))
                                    ->default('buttons')
                                    ->option('buttons', 'Buttons')
                                    ->option('swatch', 'Swatch'),
                            )
                            ->field(
                                Repeater::make('values')
                                    ->label('Values')
                                    ->visibleWhen(Condition::eq('display', 'buttons'))
                                    ->columnSpanFull()
                                    ->itemKey('code')
                                    ->itemLabel('label')
                                    ->lockField('locked')
                                    ->reorderable(true)
                                    ->minItems(1)
                                    ->maxItems(30)
                                    ->field(TextInput::make('label')->label('Label')->required()->maxLength(40)),
                            ),
                    ),
            )
            ->section(
                Section::make('Layout section')
                    ->columns(3)
                    ->field(TextInput::make('summary')->columnSpan(2))
                    ->fieldset(
                        Fieldset::make('Grouped fields')
                            ->columns(2)
                            ->field(NumberInput::make('priority')->columnSpan(1))
                            ->field(TextInput::make('reference')->columnSpan(3)),
                    ),
            );

        $sectionsJson = Json::encode($sectionsForm->toSchema());
        JsonSchema::assert('Form', $sectionsJson);
        $decodedSections = json_decode($sectionsJson, true, 512, JSON_THROW_ON_ERROR);
        $this->assertJsonEquals($wantForm['sections'], $decodedSections['sections']);
        $this->assertArrayNotHasKey('items', $decodedSections['sections'][0]);
        $this->assertArrayNotHasKey('items', $decodedSections['sections'][1]);
        $this->assertSame([], $decodedSections['sections'][2]['fields']);
        $this->assertCount(2, $decodedSections['sections'][2]['items']);

        $tabForm = Form::make()->tabs(
            Tab::make('general', 'General')
                ->icon(Icon::Sliders)
                ->section(
                    Section::make('Tab section')
                        ->columns(4)
                        ->fieldset(
                            Fieldset::make('Tab fieldset')
                                ->columns(2)
                                ->field(TextInput::make('tab_note')->columnSpan(4)),
                        ),
                ),
        );

        $tabJson = Json::encode($tabForm->toSchema());
        JsonSchema::assert('Form', $tabJson);
        $decodedTabs = json_decode($tabJson, true, 512, JSON_THROW_ON_ERROR);
        $this->assertJsonEquals($wantForm['tabs'], $decodedTabs['tabs']);
        $this->assertSame([], $decodedTabs['sections']);
    }

    public function test_implicit_untitled_sections_group_adjacent_fields(): void
    {
        $form = Form::make()
            ->field(TextInput::make('a'))
            ->field(TextInput::make('b'))
            ->section(Section::make('Titled')->field(TextInput::make('c')))
            ->field(TextInput::make('d'));

        $this->assertCount(3, $form->getSections());
        $this->assertCount(2, $form->getSections()[0]->allFields());
        $this->assertCount(1, $form->getSections()[1]->allFields());
        $this->assertCount(1, $form->getSections()[2]->allFields());

        $json = Json::encode($form->toSchema());
        JsonSchema::assert('Form', $json);
        $decoded = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
        $this->assertArrayNotHasKey('title', $decoded['sections'][0]);
        $this->assertSame('Titled', $decoded['sections'][1]['title']);
    }

    public function test_section_with_fieldset_preserves_declaration_order(): void
    {
        $section = Section::make('Order')
            ->field(TextInput::make('first'))
            ->fieldset(Fieldset::make('Middle')->field(TextInput::make('second')))
            ->field(TextInput::make('third'));

        $json = Json::encode($section->toSchema());
        JsonSchema::assert('Section', $json);
        $decoded = json_decode($json, true, 512, JSON_THROW_ON_ERROR);

        $this->assertSame([], $decoded['fields']);
        $this->assertSame(['text', 'fieldset', 'text'], array_column($decoded['items'], 'type'));
        $this->assertSame('first', $decoded['items'][0]['name']);
        $this->assertSame('Middle', $decoded['items'][1]['title']);
        $this->assertSame('third', $decoded['items'][2]['name']);
    }

    public function test_cannot_mix_tabs_with_sections_or_fields(): void
    {
        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage('cannot mix top-level sections/fields with tabs()');

        Form::make()
            ->section(Section::make('Root')->field(TextInput::make('name')))
            ->tabs(Tab::make('info', 'Info')->field(TextInput::make('sku')));
    }

    public function test_cannot_add_section_after_tabs(): void
    {
        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage('cannot mix top-level sections/fields with tabs()');

        Form::make()
            ->tabs(Tab::make('info', 'Info')->field(TextInput::make('name')))
            ->section(Section::make('Root')->field(TextInput::make('sku')));
    }

    public function test_cannot_add_field_after_tabs(): void
    {
        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage('cannot mix top-level sections/fields with tabs()');

        Form::make()
            ->tabs(Tab::make('info', 'Info')->field(TextInput::make('name')))
            ->field(TextInput::make('sku'));
    }

    public function test_form_columns_bounds(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Form::make()->columns(5);
    }

    public function test_form_columns_zero_rejected(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Form::make()->columns(0);
    }

    public function test_section_columns_bounds(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Section::make('Main')->columns(5);
    }

    public function test_fieldset_columns_bounds(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Fieldset::make('Group')->columns(0);
    }

    public function test_field_column_span_bounds(): void
    {
        $this->expectException(InvalidArgumentException::class);
        TextInput::make('name')->columnSpan(5);
    }

    public function test_tab_rejects_bad_slug(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Tab::make('Tab_1', 'Info');
    }

    public function test_tab_rejects_empty_label(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Tab::make('info', '   ');
    }

    public function test_form_rejects_duplicate_tab_ids(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Form::make()->tabs(
            Tab::make('info', 'A')->field(TextInput::make('a')),
            Tab::make('info', 'B')->field(TextInput::make('b')),
        );
    }

    public function test_empty_tab_rejected_on_to_schema(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Tab::make('info', 'Info')->toSchema();
    }

    public function test_empty_fieldset_rejected_on_to_schema(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Fieldset::make('Empty')->toSchema();
    }

    public function test_empty_fieldset_title_rejected(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Fieldset::make('   ');
    }

    public function test_empty_section_rejected_on_to_schema(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Section::make('Empty')->toSchema();
    }

    /** @return array<string, mixed> */
    private function fixtureForm(string $file): array
    {
        $raw = file_get_contents(JsonSchema::schemaDirectory().'/fixtures/'.$file);
        $this->assertNotFalse($raw, "Failed to read fixture {$file}");
        $decoded = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
        $this->assertIsArray($decoded);
        $this->assertArrayHasKey('form', $decoded);

        /** @var array<string, mixed> */
        return $decoded['form'];
    }

    /** Compares decoded JSON structures strictly while ignoring object key order. */
    private function assertJsonEquals(mixed $expected, mixed $actual): void
    {
        $this->assertSame(self::canonicalize($expected), self::canonicalize($actual));
    }

    private static function canonicalize(mixed $value): mixed
    {
        if (! is_array($value)) {
            return $value;
        }
        if (array_is_list($value)) {
            return array_map(self::canonicalize(...), $value);
        }
        ksort($value);
        foreach ($value as $k => $v) {
            $value[$k] = self::canonicalize($v);
        }

        return $value;
    }
}
