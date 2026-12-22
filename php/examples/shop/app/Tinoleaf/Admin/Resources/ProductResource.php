<?php

declare(strict_types=1);

namespace App\Tinoleaf\Admin\Resources;

use App\Models\Category;
use App\Models\Product;
use App\Models\User;
use App\Policies\CategoryPolicy;
use App\Policies\ProductPolicy;
use App\Providers\AdminPanelProvider;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Validation\Rule;
use Tinoleaf\Actions\Action;
use Tinoleaf\Actions\ActionContext;
use Tinoleaf\Actions\ActionOutcome;
use Tinoleaf\Forms\Components\CheckboxList;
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
use Tinoleaf\Infolists\Entries\BooleanEntry;
use Tinoleaf\Infolists\Entries\ImageEntry;
use Tinoleaf\Infolists\Entries\JsonEntry;
use Tinoleaf\Infolists\Entries\MoneyEntry;
use Tinoleaf\Infolists\Entries\NumberEntry;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Infolists\InfolistSection;
use Tinoleaf\Relations\BelongsToManyRelation;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Breakpoint;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\DateColumn;
use Tinoleaf\Tables\Columns\ImageColumn;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\NumberColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Columns\ToggleColumn;
use Tinoleaf\Tables\CsvExport;
use Tinoleaf\Tables\CsvImport;
use Tinoleaf\Tables\Filters\SelectFilter;
use Tinoleaf\Tables\Filters\TernaryFilter;
use Tinoleaf\Tables\SortDirection;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tables\TableTab;

// docs:start product-resource

final class ProductResource extends Resource
{
    protected static string $model = Product::class;

    protected static ?string $slug = 'products';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'sản phẩm';

    protected static string $pluralLabel = 'Sản phẩm';

    protected static bool $conflictCheck = true;

    protected static bool $createAnother = true;

    // docs:start product-access

    public static function query(Authenticatable $user): Builder
    {
        return Product::query();
    }

    // docs:end

    // docs:start product-table

    public static function table(Table $table): Table
    {
        return $table
            ->customizable()
            ->savedViews()
            ->tabs([
                TableTab::all('Tất cả'),
                TableTab::make('active', 'Đang bán')
                    ->query(static fn (Builder $q, Authenticatable $user): Builder => $q->where('products.is_visible', true)),
                TableTab::make('low-stock', 'Sắp hết hàng')
                    ->query(static fn (Builder $q, Authenticatable $user): Builder => $q->where('products.stock', '<=', 5))
                    ->badge()
                    ->badgeColor(Color::Danger),
            ])
            ->column(ImageColumn::make('image_path')->label('Ảnh'))
            ->column(
                TextColumn::make('name')
                    ->label('Sản phẩm')
                    ->searchable()
                    ->sortable(),
            )
            ->column(
                TextColumn::make('sku')
                    ->label('SKU')
                    ->mono()
                    ->searchable()
                    ->sortable()
                    ->hideBelow(Breakpoint::Md),
            )
            ->column(
                TextColumn::make('category_id')
                    ->label('Danh mục')
                    ->belongsTo(Category::class, 'name')
                    ->sortable()
                    ->searchable()
                    ->hideBelow(Breakpoint::Md),
            )
            // docs:start product-inline-edit
            ->column(
                MoneyColumn::make('price')
                    ->label('Giá bán')
                    ->sortable()
                    ->editable()
                    ->avg(),
            )
            ->column(
                NumberColumn::make('stock')
                    ->label('Tồn kho')
                    ->suffix('cái')
                    ->sortable()
                    ->editable()
                    ->sum(),
            )
            // docs:end
            ->column(ToggleColumn::make('is_visible')->label('Hiện'))
            ->column(DateColumn::make('updated_at')->label('Cập nhật')->sortable())
            ->defaultHidden('updated_at')
            ->filter(
                SelectFilter::make('category_id')
                    ->label('Danh mục')
                    ->relationship(Category::class, 'name'),
            )
            ->filter(
                TernaryFilter::make('is_visible')
                    ->label('Trên cửa hàng')
                    ->trueLabel('Đang hiện')
                    ->falseLabel('Đang ẩn'),
            )
            ->advancedFilters()
            ->defaultSort('name', SortDirection::Asc)
            ->viewAction()
            ->editAction()
            ->deleteAction()
            ->restoreAction()
            ->forceDeleteAction()
            ->bulkDeleteAction()
            ->bulkRestoreAction()
            ->bulkForceDeleteAction()
            ->exportCsv(
                CsvExport::make()
                    ->filename('san-pham.csv')
                    ->canExport([ProductPolicy::class, 'viewAny']),
            )
            ->importCsv(
                CsvImport::make()
                    ->canImport([ProductPolicy::class, 'create'])
                    ->column('name', 'Tên', true)
                    ->column('sku', 'SKU', true)
                    ->column('category_id', 'ID danh mục', true)
                    ->column('price', 'Giá bán (VND)', true)
                    ->column('stock', 'Tồn kho', false),
            );
    }

    // docs:end

    // docs:start product-form

    public static function form(Form $form): Form
    {
        return $form->tabs(
            Tab::make('thong-tin', 'Thông tin & Giá')
                ->icon(Icon::Cube)
                ->section(
                    Section::make('Thông tin sản phẩm')
                        ->columns(3)
                        ->field(TextInput::make('name')->label('Tên')->maxLength(120)->columnSpan(2)->required())
                        ->field(TextInput::make('sku')->label('SKU')->mono()->required())
                        ->field(
                            Select::make('category_id')
                                ->label('Danh mục')
                                ->relationship(Category::class, 'name')
                                ->keepOnCreateAnother()
                                ->columnSpanFull()
                                ->required(),
                        )
                        ->fieldset(
                            Fieldset::make('Giá & Tồn kho')
                                ->columns(3)
                                ->field(MoneyInput::make('price')->label('Giá bán')->required())
                                ->field(
                                    MoneyInput::make('compare_price')
                                        ->label('Giá so sánh')
                                        ->hint('Giá gạch ngang, để trống nếu không giảm giá.'),
                                )
                                ->field(NumberInput::make('stock')->label('Tồn kho')->min(0)->suffix('cái'))
                                // docs:start product-disabled-when
                                ->field(Toggle::make('on_sale')->label('Đang khuyến mãi')->default(false))
                                ->field(
                                    MoneyInput::make('sale_price')
                                        ->label('Giá khuyến mãi')
                                        ->hint('Chỉ nhập khi bật Đang khuyến mãi.')
                                        ->disabledWhen(Condition::eq('on_sale', false)),
                                ),
                            // docs:end
                        )
                        ->field(
                            FileUpload::make('image_path')
                                ->label('Ảnh sản phẩm')
                                ->image()
                                ->directory('products')
                                ->maxKb(1024)
                                ->columnSpanFull(),
                        ),
                ),
            Tab::make('mo-ta', 'Mô tả & Tuỳ chọn')
                ->icon(Icon::Sliders)
                ->section(
                    Section::make('Mô tả & tuỳ chọn')
                        ->field(Textarea::make('description')->label('Mô tả'))
                        // docs:start product-json-input
                        ->field(
                            JsonInput::make('specs')
                                ->label('Thuộc tính kỹ thuật')
                                ->hint('Định dạng JSON: khối lượng, đường kính, hướng dẫn bảo quản.')
                                ->rows(8)
                                ->columnSpanFull(),
                        )
                        // docs:end
                        // docs:start product-option-groups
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
                                    Radio::make('display')
                                        ->label('Kiểu hiển thị')
                                        ->required()
                                        ->disabledWhen(Condition::eq('locked', true))
                                        ->default('buttons')
                                        ->buttons()
                                        ->optionButton('buttons', 'Nút chọn', Icon::Blocks, Color::Info)
                                        ->optionButton('dropdown', 'Danh sách thả', Icon::List, Color::Neutral)
                                        ->optionButton('swatch', 'Ô màu', Icon::Tag, Color::Warning),
                                )
                                ->field(
                                    TextInput::make('swatch_note')
                                        ->label('Ghi chú ô màu')
                                        ->visibleWhen(Condition::eq('display', 'swatch'))
                                        ->columnSpanFull(),
                                )
                                // docs:start product-dependent-options
                                ->field(
                                    Select::make('show_if_group')
                                        ->label('Hiện khi chọn nhóm')
                                        ->hint('Chỉ liệt kê các nhóm đứng trước nhóm này trong cùng biểu mẫu.')
                                        ->placeholder('Luôn hiện')
                                        ->optionsUsing(static fn (OptionsContext $oc): array => self::precedingOptionGroups($oc)),
                                )
                                ->field(
                                    Select::make('show_if_value')
                                        ->label('Hiện khi chọn giá trị')
                                        ->visibleWhen(Condition::filled('show_if_group'))
                                        ->placeholder('Chọn giá trị của nhóm trên')
                                        ->searchable()
                                        ->optionsUsing(static fn (OptionsContext $oc): array => self::selectedGroupValues($oc))
                                        ->dependsOn('show_if_group'),
                                )
                                // docs:end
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
                        )
                        // docs:end
                        ->field(
                            TagsInput::make('options')
                                ->label('Tuỳ chọn kèm theo')
                                ->suggestions('Ghi chữ', 'Nến', 'Hộp quà', 'Giao nhanh')
                                ->maxItems(6)
                                ->maxTagLength(32),
                        )
                        ->field(
                            CheckboxList::make('channels')
                                ->label('Kênh mở bán')
                                ->optionWithDescription('web', 'Website cửa hàng', 'Đặt giao tận nơi trong ngày')
                                ->optionWithDescription('pos', 'Quầy tại tiệm', 'Bán trực tiếp tại quầy')
                                ->columns(2)
                                ->bulkToggleable(),
                        ),
                )
                ->section(
                    Section::make('Phân loại & hiển thị')
                        ->aside()
                        ->field(
                            MultiSelect::make('allergens')
                                ->label('Chất gây dị ứng')
                                ->option('milk', 'Sữa')
                                ->option('egg', 'Trứng')
                                ->option('nut', 'Hạt')
                                ->option('gluten', 'Lúa mì')
                                ->searchable()
                                ->maxItems(5),
                        )
                        ->field(
                            MultiSelect::make('tag_ids')
                                ->label('Nhãn')
                                ->belongsToMany('tags', 'name')
                                ->searchable()
                                ->maxItems(5),
                        )
                        // docs:start product-hidden-reason
                        ->field(Toggle::make('is_visible')->label('Hiện trên cửa hàng')->default(true))
                        ->field(
                            Textarea::make('hidden_reason')
                                ->label('Lý do tạm ẩn')
                                ->hint('Chỉ hiện khi tắt Hiện trên cửa hàng.')
                                ->rows(3)
                                ->maxLength(500)
                                ->visibleWhen(Condition::eq('is_visible', false)),
                        ),
                    // docs:end
                ),
        );
    }

    // docs:end

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist
            ->columns(2)
            ->section(
                InfolistSection::make('Thông tin sản phẩm')
                    ->columns(2)
                    ->entry(ImageEntry::make('image_path')->label('Ảnh sản phẩm')->columnSpanFull())
                    ->entry(TextEntry::make('name')->label('Tên'))
                    ->entry(TextEntry::make('sku')->label('SKU')->mono()->copyable())
                    ->entry(
                        TextEntry::make('category_id')
                            ->label('Danh mục')
                            ->relationship(Category::class, 'name'),
                    )
                    ->entry(
                        TextEntry::make('description')
                            ->label('Mô tả')
                            ->placeholder('Chưa có mô tả')
                            ->columnSpanFull(),
                    )
                    // docs:start product-json-entry
                    ->entry(
                        JsonEntry::make('specs')
                            ->label('Thuộc tính kỹ thuật')
                            ->placeholder('Chưa có thuộc tính')
                            ->columnSpanFull(),
                    )
                    // docs:end
                    ->entry(
                        JsonEntry::make('option_groups')
                            ->label('Nhóm lựa chọn')
                            ->placeholder('Chưa có nhóm lựa chọn')
                            ->columnSpanFull(),
                    ),
            )
            ->section(
                InfolistSection::make('Giá & hiển thị')
                    ->aside()
                    ->entry(MoneyEntry::make('price')->label('Giá bán'))
                    ->entry(MoneyEntry::make('compare_price')->label('Giá so sánh'))
                    ->entry(
                        BooleanEntry::make('on_sale')
                            ->label('Đang khuyến mãi')
                            ->trueLabel('Có')
                            ->falseLabel('Không'),
                    )
                    ->entry(MoneyEntry::make('sale_price')->label('Giá khuyến mãi'))
                    ->entry(NumberEntry::make('stock')->label('Tồn kho')->suffix('cái'))
                    ->entry(
                        BooleanEntry::make('is_visible')
                            ->label('Trên cửa hàng')
                            ->trueLabel('Đang hiện')
                            ->falseLabel('Đang ẩn'),
                    )
                    // docs:start product-download-entry
                    ->entry(
                        TextEntry::make('image_path')
                            ->label('Tải ảnh gốc')
                            ->placeholder('Chưa có ảnh')
                            ->url(static fn (Product $product): string => is_string($product->image_path) && $product->image_path !== ''
                                ? AdminPanelProvider::adminPath()."/_files/products/{$product->id}/image_path"
                                : '')
                            ->download(),
                    ),
                // docs:end
            );
    }

    public static function globallySearchableColumns(): array
    {
        return ['name', 'sku'];
    }

    public static function globalSearchSubtitle(Model $record): ?string
    {
        /** @var Product $record */
        return 'Mã '.$record->sku;
    }

    // docs:start product-fill-description

    public static function headerActions(): array
    {
        return [
            Action::make('draft-description', 'Viết mô tả mẫu')
                ->icon(Icon::Doc)
                ->canRun([ProductPolicy::class, 'update'])
                ->handle(static function (ActionContext $ctx, Product $product): ActionOutcome {
                    $category = Category::query()->find($product->category_id);
                    $catName = ($category instanceof Category && $category->name !== '') ? $category->name : 'tiệm bánh';
                    $draft = "{$product->name} thuộc danh mục {$catName} — làm mới mỗi ngày từ nguyên liệu chọn lọc tại Tiệm bánh Lá.";

                    return ActionOutcome::success('Đã điền mô tả mẫu')
                        ->withBody('Kiểm tra nội dung rồi bấm Lưu để áp dụng.')
                        ->fillForm([
                            'description' => $draft,
                        ]);
                }),
            // docs:end
            // docs:start product-link-action
            Action::make('view-category', 'Xem danh mục')
                ->icon(Icon::Tag)
                ->canRun(static fn (Authenticatable $user): bool => $user instanceof User && app(CategoryPolicy::class)->viewAny($user))
                ->url(static fn (Product $product): string => $product->category_id > 0
                    ? AdminPanelProvider::adminPath()."/categories/{$product->category_id}/edit"
                    : ''),
            // docs:end
        ];
    }

    // docs:start product-tags-empty-action

    public static function relations(): array
    {
        return [
            BelongsToManyRelation::make('tags', 'tags', TagResource::class, 'name')
                ->title('Nhãn')
                ->table(static fn (Table $table): Table => $table
                    ->column(TextColumn::make('name')->label('Tên')->searchable()->sortable())
                    ->defaultSort('name', SortDirection::Asc)
                    ->emptyState('Sản phẩm chưa có nhãn', 'Gắn nhãn để lọc sản phẩm nhanh hơn.'))
                ->emptyAction('Xem danh sách nhãn', static fn (): string => AdminPanelProvider::adminPath().'/tags'),
        ];
    }

    // docs:end

    // docs:start product-input
    // docs:start product-update-input

    public static function rules(?Model $record = null): array
    {
        $skuUnique = Rule::unique('products', 'sku');
        if ($record !== null) {
            $skuUnique = $skuUnique->ignore($record->getKey());
        }

        return [
            'category_id' => ['required', 'integer', 'exists:categories,id'],
            'name' => ['required', 'string', 'max:120'],
            'sku' => ['required', 'string', 'max:255', $skuUnique],
            'price' => ['required', 'integer', 'min:0', 'max:9007199254740991'],
            'compare_price' => ['nullable', 'integer', 'min:0', 'max:9007199254740991'],
            'on_sale' => ['boolean'],
            'sale_price' => ['nullable', 'integer', 'min:0', 'max:9007199254740991'],
            'stock' => ['integer', 'min:0', 'max:9007199254740991'],
            'is_visible' => ['boolean'],
            'hidden_reason' => ['nullable', 'string', 'max:500'],
            'image_path' => ['nullable', 'string', 'max:512'],
            'description' => ['nullable', 'string', 'max:10000'],
            'specs' => ['nullable'],
            'option_groups' => ['nullable', 'array'],
            'options' => ['array', 'max:6'],
            'options.*' => ['required', 'string', 'max:32'],
            'allergens' => ['array', 'max:5'],
            'allergens.*' => ['string', Rule::in(['milk', 'egg', 'nut', 'gluten'])],
            'channels' => ['array', 'max:2'],
            'channels.*' => ['string', Rule::in(['web', 'pos'])],
            'tag_ids' => ['array', 'max:5'],
        ];
    }

    // docs:end
    // docs:end

    public static function mutateFormDataBeforeCreate(array $data, Authenticatable $user): array
    {
        $data['is_visible'] ??= true;
        $data['on_sale'] ??= false;
        $data['stock'] ??= 0;
        $data['options'] ??= [];
        $data['allergens'] ??= [];
        $data['channels'] ??= [];

        return self::normalizeJsonFields($data);
    }

    public static function mutateFormDataBeforeSave(Model $record, array $data, Authenticatable $user): array
    {
        return self::normalizeJsonFields($data);
    }

    /**
     * Returns choices for option_groups placed before the current repeater item.
     *
     * @return list<Choice>
     */
    public static function precedingOptionGroups(OptionsContext $oc): array
    {
        $groups = self::parseOptionGroupsForm($oc->form);
        $limit = count($groups);
        if ($oc->itemIndex !== [] && $oc->itemIndex[0] < $limit) {
            $limit = $oc->itemIndex[0];
        }

        $out = [];
        for ($i = 0; $i < $limit; $i++) {
            $code = is_string($groups[$i]['code'] ?? null) ? $groups[$i]['code'] : '';
            $name = is_string($groups[$i]['name'] ?? null) ? $groups[$i]['name'] : '';
            if ($code !== '' && $name !== '') {
                $out[] = new Choice(value: $code, label: $name);
            }
        }

        return $out;
    }

    /**
     * Returns the values of the preceding option group selected in item.show_if_group.
     *
     * @return list<Choice>
     */
    public static function selectedGroupValues(OptionsContext $oc): array
    {
        $wanted = is_array($oc->item) && is_string($oc->item['show_if_group'] ?? null)
            ? $oc->item['show_if_group']
            : '';
        if ($wanted === '') {
            return [];
        }

        $groups = self::parseOptionGroupsForm($oc->form);
        $limit = count($groups);
        if ($oc->itemIndex !== [] && $oc->itemIndex[0] < $limit) {
            $limit = $oc->itemIndex[0];
        }

        for ($i = 0; $i < $limit; $i++) {
            $code = is_string($groups[$i]['code'] ?? null) ? $groups[$i]['code'] : '';
            if ($code !== $wanted) {
                continue;
            }

            $out = [];
            foreach (self::optionGroupValues($groups[$i]) as $value) {
                $vc = is_string($value['code'] ?? null) ? $value['code'] : '';
                $vl = is_string($value['label'] ?? null) ? $value['label'] : '';
                if ($vc !== '' && $vl !== '') {
                    $out[] = new Choice(value: $vc, label: $vl);
                }
            }

            return $out;
        }

        return [];
    }

    // docs:start product-option-group-codes

    /**
     * Stamps incremental g_<n> and v_<n> keys onto new Repeater items that arrived without a code;
     * existing keys stay unchanged, and v_<n> increments across all groups.
     *
     * @return list<array<string, mixed>>|null
     */
    public static function assignOptionGroupCodes(mixed $raw): ?array
    {
        if ($raw === null) {
            return null;
        }
        if (is_string($raw)) {
            $trimmed = trim($raw);
            if ($trimmed === '' || $trimmed === 'null') {
                return null;
            }
            $decoded = json_decode($trimmed, true);
            if (! is_array($decoded)) {
                return null;
            }
            $raw = $decoded;
        }
        if ($raw instanceof \stdClass) {
            $raw = self::stdClassToArray($raw);
        }
        if (! is_array($raw)) {
            return null;
        }

        $normalizedRaw = self::stdClassToArray($raw);
        if (! is_array($normalizedRaw)) {
            return null;
        }

        /** @var list<array<string, mixed>> $groups */
        $groups = array_values(array_filter($normalizedRaw, 'is_array'));
        $nextGroup = self::nextOptionCode($groups, 'g_');
        $nextVal = 1;
        foreach ($groups as $group) {
            $candidate = self::nextOptionCode(self::optionGroupValues($group), 'v_');
            if ($candidate > $nextVal) {
                $nextVal = $candidate;
            }
        }

        foreach ($groups as &$group) {
            if (! is_string($group['code'] ?? null) || $group['code'] === '') {
                $group['code'] = 'g_'.$nextGroup;
                $nextGroup++;
            }
            if (isset($group['values']) && is_array($group['values'])) {
                foreach ($group['values'] as &$value) {
                    if (! is_array($value)) {
                        continue;
                    }
                    if (! is_string($value['code'] ?? null) || $value['code'] === '') {
                        $value['code'] = 'v_'.$nextVal;
                        $nextVal++;
                    }
                }
                unset($value);
            }
        }
        unset($group);

        return $groups;
    }

    /**
     * @param  array<string, mixed>  $group
     * @return list<array<string, mixed>>
     */
    private static function optionGroupValues(array $group): array
    {
        if (! isset($group['values']) || ! is_array($group['values'])) {
            return [];
        }

        /** @var list<array<string, mixed>> */
        return array_values(array_filter($group['values'], 'is_array'));
    }

    /**
     * @param  list<array<string, mixed>>  $items
     */
    private static function nextOptionCode(array $items, string $prefix): int
    {
        $max = 0;
        foreach ($items as $item) {
            $code = is_string($item['code'] ?? null) ? $item['code'] : '';
            if (str_starts_with($code, $prefix)) {
                $rest = substr($code, strlen($prefix));
                if ($rest !== '' && ctype_digit($rest)) {
                    $n = (int) $rest;
                    if ($n > $max) {
                        $max = $n;
                    }
                }
            }
        }

        return $max + 1;
    }

    private static function stdClassToArray(mixed $value): mixed
    {
        if ($value instanceof \stdClass) {
            $value = get_object_vars($value);
        }
        if (is_array($value)) {
            foreach ($value as $key => $item) {
                $value[$key] = self::stdClassToArray($item);
            }
        }

        return $value;
    }

    // docs:end

    /**
     * @param  array<string, mixed>  $form
     * @return list<array<string, mixed>>
     */
    private static function parseOptionGroupsForm(array $form): array
    {
        $raw = $form['option_groups'] ?? null;
        if (is_string($raw)) {
            $decoded = json_decode($raw, true);
            $raw = is_array($decoded) ? $decoded : null;
        }
        if (! is_array($raw)) {
            return [];
        }

        /** @var list<array<string, mixed>> */
        return array_values(array_filter($raw, 'is_array'));
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private static function normalizeJsonFields(array $data): array
    {
        if (array_key_exists('specs', $data) && is_string($data['specs'])) {
            $trimmed = trim($data['specs']);
            if ($trimmed === '') {
                $data['specs'] = null;
            } else {
                $decoded = json_decode($trimmed, true);
                if (json_last_error() === JSON_ERROR_NONE) {
                    $data['specs'] = $decoded;
                }
            }
        }

        if (array_key_exists('option_groups', $data)) {
            $data['option_groups'] = self::assignOptionGroupCodes($data['option_groups']);
        }

        return $data;
    }
}

// docs:end
