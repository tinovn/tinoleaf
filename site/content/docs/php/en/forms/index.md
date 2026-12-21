---
title: Forms
navTitle: Overview
sectionTitle: Forms
description: Declare sectioned create and edit forms in fluent PHP while keeping validation authoritative on Laravel Validator via Resource::rules().
order: 40
---

In Tinoleaf for PHP, `Resource::form(Form $form)` describes how the create and edit screens arrange fields, hints, defaults, and relationship pickers, while `Resource::rules()`, `mutateFormDataBeforeCreate()`, `mutateFormDataBeforeSave()`, `createRecord()`, and `updateRecord()` enforce server-side validation and Eloquent persistence on every write.

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="Form,Tab,Section,Fieldset,TextInput,Select,MoneyInput,NumberInput,Toggle,FileUpload,Textarea,JsonInput,TagsInput,CheckboxList,MultiSelect,Condition,Icon"
public static function form(Form $form): Form
{
    return $form->tabs(
        Tab::make('details', 'Details & pricing')
            ->icon(Icon::Cube)
            ->section(
                Section::make('Product details')
                    ->columns(3)
                    ->field(TextInput::make('name')->label('Name')->columnSpan(2)->required())
                    ->field(TextInput::make('sku')->label('SKU')->mono()->required())
                    ->field(Select::make('category_id')->label('Category')->relationship(Category::class, 'name')->columnSpanFull()->required())
                    ->fieldset(
                        Fieldset::make('Pricing & stock')
                            ->columns(3)
                            ->field(MoneyInput::make('price')->label('Price')->required())
                            ->field(MoneyInput::make('compare_price')->label('Compare-at price')->hint('Strikethrough price; leave blank if not discounted.'))
                            ->field(NumberInput::make('stock')->label('Stock')->min(0)->suffix('pcs'))
                            ->field(Toggle::make('on_sale')->label('On sale')->default(false))
                            ->field(
                                MoneyInput::make('sale_price')
                                    ->label('Sale price')
                                    ->hint('Enabled only when On sale is turned on.')
                                    ->disabledWhen(Condition::eq('on_sale', false)),
                            ),
                    )
                    ->field(FileUpload::make('image_path')->label('Product image')->image()->directory('products')->maxKb(1024)->columnSpanFull()),
            ),
        Tab::make('description', 'Description & options')
            ->icon(Icon::Sliders)
            ->section(
                Section::make('Description & options')
                    ->field(Textarea::make('description')->label('Description'))
                    ->field(JsonInput::make('specs')->label('Technical specs')->rows(8)->columnSpanFull())
                    ->field(TagsInput::make('options')->label('Add-ons')->suggestions('Message card', 'Candles', 'Gift box')->maxItems(6)->maxTagLength(32))
                    ->field(
                        CheckboxList::make('channels')
                            ->label('Sales channels')
                            ->optionWithDescription('web', 'Online store', 'Same-day local delivery')
                            ->optionWithDescription('pos', 'Bakery counter', 'In-store point of sale')
                            ->columns(2)
                            ->bulkToggleable(),
                    ),
            )
            ->section(
                Section::make('Classification & visibility')
                    ->aside()
                    ->field(MultiSelect::make('tag_ids')->label('Tags')->belongsToMany('tags', 'name')->searchable()->maxItems(5))
                    ->field(Toggle::make('is_visible')->label('Visible in the shop')->default(true))
                    ->field(
                        Textarea::make('hidden_reason')
                            ->label('Hidden reason')
                            ->rows(3)
                            ->maxLength(500)
                            ->visibleWhen(Condition::eq('is_visible', false)),
                    ),
            ),
    );
}
```

:::preview form

## Form component library {#component-library}

:::gallery forms

## How declarative forms work {#how-forms-work}

- **Shared layout for create and edit:** one `Resource::form(Form $form): Form` powers both `{path}/{slug}/create` and `{path}/{slug}/{key}/edit`.
- **Boot checks and live table verification:** every field builder takes a column name string (`TextInput::make('name')`, `MoneyInput::make('price')`), validated structurally at boot by `Panel::check()` and checked against real database columns by `php artisan tinoleaf:check`.
- **Minimal network writes:** creates omit empty fields; edits (`PATCH`) send only modified fields, automatically prepending `'sometimes'` to top-level rules via `Resource::updateRules($record)`.
- **Field-level validation errors:** `422` validation errors map directly back to their matching controls in the panel's language.

:::cards
- forms/sections-and-layout | Sections and layout | Configure 1–4 column grids, `Section`, `Tab`, `Fieldset`, `->aside()` panels, and full-width spans.
- forms/fields | Fields | Reference all fifteen PHP field builders, shared options, `Condition`, and relationship selects.
- forms/validation | Validation | Write `Resource::rules()`, partial `PATCH` updates, and unique checks.
:::
