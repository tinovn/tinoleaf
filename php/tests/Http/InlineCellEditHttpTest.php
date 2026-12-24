<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Http;

use Closure;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Testing\TestResponse;
use Illuminate\Validation\Rule;
use Tinoleaf\Check\PanelChecker;
use Tinoleaf\Exceptions\PanelConfigurationException;
use Tinoleaf\Forms\Components\MoneyInput;
use Tinoleaf\Forms\Components\MultiSelect;
use Tinoleaf\Forms\Components\NumberInput;
use Tinoleaf\Forms\Components\Repeater;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Components\Toggle;
use Tinoleaf\Forms\Condition;
use Tinoleaf\Forms\Form;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Pages\CustomPage;
use Tinoleaf\Pages\PageTable;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Relations\BelongsToManyRelation;
use Tinoleaf\Relations\HasManyRelation;
use Tinoleaf\Relations\RelationManager;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Tables\Columns\BadgeColumn;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\NumberColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Columns\ToggleColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;
use Tinoleaf\Widgets\TableWidget;

/**
 * Boot-check and HTTP integration tests for inline cell editing (`schema/v1` `1.15`):
 *  1. `PanelChecker` rules on `->editable()` and `->editableOptions(..)`.
 *  2. `_schema` `Column.editable` enrichment (and stripping on inherited `RelationManager` tables).
 *  3. `_rows` `RowCan.editable_columns` per-row evaluation (`canUpdate`, `!trashed`, `disabledWhen`, `visibleWhen`).
 *  4. `PATCH {path}/_records/{resource}/{key}/_cell` security ordering (`401`, CSRF `403`, `403` before `400`/`422`,
 *     `404` out-of-scope & trashed, `422` non-editable / condition-locked / form & `Resource::rules($record)`,
 *     `403` + transaction rollback when update leaves `Resource::query($user)`, and preservation of `belongsToMany` & `Repeater`).
 */
final class InlineCellEditHttpTest extends TestCase
{
    public const string ADMIN_EMAIL = 'cell-admin@example.vn';

    public const string STAFF_EMAIL = 'cell-staff@example.vn';

    public const string VIEWER_EMAIL = 'cell-viewer@example.vn';

    public const string CUSTOMER_EMAIL = 'cell-customer@example.vn';

    protected function setUp(): void
    {
        parent::setUp();

        CellBadResource::$tableOverride = null;
        CellBadResource::$formOverride = null;
        CellBadCategoryResource::$relationsOverride = null;

        Schema::dropIfExists('cell_item_cell_tag');
        Schema::dropIfExists('cell_tags');
        Schema::dropIfExists('cell_items');
        Schema::dropIfExists('cell_categories');

        Schema::create('cell_categories', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('cell_items', static function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('category_id')->default(1);
            $table->string('name');
            $table->string('sku')->unique();
            $table->string('branch')->default('hn');
            $table->bigInteger('price')->default(0);
            $table->integer('stock')->default(0);
            $table->string('status')->default('new');
            $table->boolean('on_sale')->default(false);
            $table->string('promo_note')->nullable();
            $table->json('items')->nullable();
            $table->string('api_token')->nullable();
            $table->string('secret_pin')->nullable();
            $table->unsignedBigInteger('owner_id')->nullable();
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('cell_tags', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('cell_item_cell_tag', static function (Blueprint $table): void {
            $table->unsignedBigInteger('cell_item_id');
            $table->unsignedBigInteger('cell_tag_id');
        });
    }

    public function test_panel_checker_validates_editable_column_declarations(): void
    {
        $validPanel = self::makeValidPanel();
        PanelChecker::check($validPanel);
        $this->addToAssertionCount(1);

        /** @var array<string, array{table?: Closure(Table): Table, form?: Closure(Form): Form, want: string}> $cases */
        $cases = [
            'belongs_to_column' => [
                'table' => static fn (Table $t): Table => $t->column(
                    TextColumn::make('category_id')->belongsTo(CellCategory::class, 'name')->editable(),
                ),
                'want' => 'relationship column `category.name` cannot use ->editable()',
            ],
            'link_column' => [
                'table' => static fn (Table $t): Table => $t->column(
                    TextColumn::make('name')->url(static fn (): string => '/admin/cell-items')->editable(),
                ),
                'want' => 'link column `name` cannot combine ->url(..) with ->editable()',
            ],
            'primary_key_column' => [
                'table' => static fn (Table $t): Table => $t->column(
                    NumberColumn::make('id')->editable(),
                ),
                'form' => static fn (Form $f): Form => $f->field(NumberInput::make('id')),
                'want' => 'primary-key column `id` cannot use ->editable()',
            ],
            'foreign_key_column' => [
                'table' => static fn (Table $t): Table => $t->column(
                    NumberColumn::make('owner_id')->editable(),
                ),
                'form' => static fn (Form $f): Form => $f->field(NumberInput::make('owner_id')),
                'want' => 'foreign-key column `owner_id` cannot use ->editable()',
            ],
            'sensitive_column' => [
                'table' => static fn (Table $t): Table => $t->column(
                    TextColumn::make('api_token')->editable(),
                ),
                'form' => static fn (Form $f): Form => $f->field(TextInput::make('api_token')),
                'want' => 'column `api_token` is blocked from ->editable() because it is sensitive',
            ],
            'hidden_model_column' => [
                'table' => static fn (Table $t): Table => $t->column(
                    TextColumn::make('secret_pin')->editable(),
                ),
                'form' => static fn (Form $f): Form => $f->field(TextInput::make('secret_pin')),
                'want' => 'column `secret_pin` is blocked from ->editable() because it is sensitive (hidden on model)',
            ],
            'missing_form_field' => [
                'table' => static fn (Table $t): Table => $t->column(
                    TextColumn::make('name')->editable(),
                ),
                'form' => static fn (Form $f): Form => $f->field(MoneyInput::make('price')),
                'want' => 'editable column `name` has no matching field `name`',
            ],
            'statically_disabled_field' => [
                'table' => static fn (Table $t): Table => $t->column(
                    TextColumn::make('name')->editable(),
                ),
                'form' => static fn (Form $f): Form => $f->field(TextInput::make('name')->disabled()),
                'want' => 'matches a statically ->disabled() field',
            ],
            'kind_mismatch_text_vs_money' => [
                'table' => static fn (Table $t): Table => $t->column(
                    TextColumn::make('price')->editable(),
                ),
                'form' => static fn (Form $f): Form => $f->field(MoneyInput::make('price')),
                'want' => 'incompatible with form field `price` (kind `money`)',
            ],
            'kind_mismatch_toggle_vs_text' => [
                'table' => static fn (Table $t): Table => $t->column(
                    ToggleColumn::make('on_sale')->editable(),
                ),
                'form' => static fn (Form $f): Form => $f->field(TextInput::make('on_sale')),
                'want' => 'incompatible with form field `on_sale` (kind `text`)',
            ],
            'money_currency_mismatch' => [
                'table' => static fn (Table $t): Table => $t->column(
                    MoneyColumn::make('price')->currency('USD')->decimals(2)->editable(),
                ),
                'form' => static fn (Form $f): Form => $f->field(MoneyInput::make('price')->currency('VND')),
                'want' => 'does not match form MoneyInput',
            ],
            'select_options_using_rejected' => [
                'table' => static fn (Table $t): Table => $t->column(
                    BadgeColumn::make('status')->option('new', 'Mới', Color::Info)->editable(),
                ),
                'form' => static fn (Form $f): Form => $f->field(
                    Select::make('status')->optionsUsing(static fn (): array => [new Choice('new', 'Mới')]),
                ),
                'want' => 'cannot pair with a Select::optionsUsing(..) field',
            ],
            'editable_options_empty_rejected' => [
                'table' => static fn (Table $t): Table => $t->column(
                    BadgeColumn::make('status')->option('new', 'Mới', Color::Info)->editableOptions([]),
                ),
                'form' => static fn (Form $f): Form => $f->field(
                    Select::make('status')->option('new', 'Mới'),
                ),
                'want' => 'editableOptions(..) must list at least one choice',
            ],
            'editable_options_outside_form_options_rejected' => [
                'table' => static fn (Table $t): Table => $t->column(
                    BadgeColumn::make('status')
                        ->option('new', 'Mới', Color::Info)
                        ->editableOptions(['vip' => 'VIP']),
                ),
                'form' => static fn (Form $f): Form => $f->field(
                    Select::make('status')->option('new', 'Mới'),
                ),
                'want' => 'editableOptions(..) value `vip` is not among the matching form field\'s static options',
            ],
        ];

        foreach ($cases as $name => $case) {
            CellBadResource::$tableOverride = $case['table'] ?? null;
            CellBadResource::$formOverride = $case['form'] ?? null;

            $badPanel = Panel::make('admin')
                ->access(static fn (): bool => true)
                ->resource(CellCategoryResource::class)
                ->resource(CellBadResource::class);

            try {
                PanelChecker::check($badPanel);
                $this->fail("Case `{$name}` should have failed PanelChecker::check.");
            } catch (PanelConfigurationException $e) {
                $this->assertStringContainsString($case['want'], $e->getMessage(), "Case `{$name}` message mismatch");
            }
        }

        // TableWidget with ->editable() is rejected.
        $widgetPanel = self::makeValidPanel()->widget(
            TableWidget::make('recent-items', CellItemResource::class, 5)
                ->title('Món gần đây')
                ->column(TextColumn::make('name')->label('Tên')->editable()),
        );
        try {
            PanelChecker::check($widgetPanel);
            $this->fail('Expected TableWidget ->editable() to fail PanelChecker::check.');
        } catch (PanelConfigurationException $e) {
            $this->assertStringContainsString(
                'widget `recent-items` table: column `name` uses ->editable(), which is only supported on a resource\'s main Table',
                $e->getMessage(),
            );
        }

        // Custom RelationManager::table() with ->editable() is rejected.
        CellBadCategoryResource::$relationsOverride = static fn (): array => [
            HasManyRelation::make('items', CellItemResource::class, 'category_id')
                ->table(static fn (Table $t): Table => $t->column(TextColumn::make('name')->editable())),
        ];
        $relPanel = Panel::make('admin')
            ->access(static fn (): bool => true)
            ->resource(CellBadCategoryResource::class)
            ->resource(CellItemResource::class)
            ->resource(CellTagResource::class);
        try {
            PanelChecker::check($relPanel);
            $this->fail('Expected RelationManager custom table ->editable() to fail PanelChecker::check.');
        } catch (PanelConfigurationException $e) {
            $this->assertStringContainsString(
                'relation `items` table: column `name` uses ->editable(), which is only supported on a resource\'s main Table',
                $e->getMessage(),
            );
        }
        CellBadCategoryResource::$relationsOverride = null;

        // CustomPage PageTable with ->editable() is rejected.
        $pagePanel = self::makeValidPanel()->customPage(
            CustomPage::make('audit', 'Đối soát')
                ->canAccess(static fn (): bool => true)
                ->table(
                    PageTable::make('items', 'Danh sách', CellItemResource::class)
                        ->table(static fn (Table $t): Table => $t->column(TextColumn::make('name')->editable())),
                ),
        );
        try {
            PanelChecker::check($pagePanel);
            $this->fail('Expected PageTable ->editable() to fail PanelChecker::check.');
        } catch (PanelConfigurationException $e) {
            $this->assertStringContainsString(
                'custom page `audit` table `items`: column `name` uses ->editable(), which is only supported on a resource\'s main Table',
                $e->getMessage(),
            );
        }
    }

    public function test_schema_and_rows_emit_editable_specs_and_per_row_editable_columns(): void
    {
        $this->registerPanel(self::makeValidPanel());
        [$admin, $staff, $viewer, , , $activeId, $cancelledId, $trashedId] = $this->seedCellWorld();

        // 1. Main list _schema emits enriched EditableCellSpec on editable columns.
        $schemaRes = $this->actingAs($admin)->getJson('/admin/_schema?page=cell-items')->assertOk();
        $schemaBody = (string) $schemaRes->getContent();
        JsonSchema::assert('Page', $schemaBody);

        /** @var array<string, mixed> $page */
        $page = json_decode($schemaBody, true, 512, JSON_THROW_ON_ERROR);
        $this->assertSame(1, $page['schema']);

        /** @var array<string, array<string, mixed>> $byName */
        $byName = [];
        foreach ($page['table']['columns'] as $col) {
            $byName[$col['name']] = $col;
        }

        $this->assertSame(['kind' => 'text', 'required' => true, 'max_length' => 80], $byName['name']['editable']);
        $this->assertSame(['kind' => 'money', 'required' => true, 'min' => 0, 'max' => 50000000], $byName['price']['editable']);
        $this->assertSame(['kind' => 'number', 'required' => true, 'min' => 0, 'max' => 10000, 'step' => 1], $byName['stock']['editable']);
        $this->assertSame([
            'kind' => 'select',
            'required' => true,
            'options' => [
                ['value' => 'new', 'label' => 'Mới'],
                ['value' => 'ship', 'label' => 'Đang giao'],
                ['value' => 'paid', 'label' => 'Đã thanh toán'],
            ],
        ], $byName['status']['editable']);
        $this->assertSame(['kind' => 'text', 'max_length' => 60], $byName['promo_note']['editable']);
        $this->assertSame(['kind' => 'toggle'], $byName['on_sale']['editable']);

        // Inherited RelationManager table on item view page strips all `editable` specs and row `editable_columns`.
        $itemViewRes = $this->actingAs($admin)->getJson("/admin/_schema?page=cell-items/{$activeId}")->assertOk();
        JsonSchema::assert('Page', (string) $itemViewRes->getContent());
        foreach ($itemViewRes->json('relations.0.table.columns') as $relCol) {
            $this->assertArrayNotHasKey('editable', $relCol);
        }

        $relRowsRes = $this->actingAs($admin)
            ->getJson("/admin/_relations/cell-items/{$activeId}/tags/_rows")
            ->assertOk();
        JsonSchema::assert('Rows', (string) $relRowsRes->getContent());
        $this->assertNotEmpty($relRowsRes->json('data'));
        foreach ($relRowsRes->json('data') as $relRow) {
            $this->assertArrayNotHasKey('editable_columns', $relRow['_can']);
        }

        // 2. _rows per-row RowCan.editable_columns evaluation:
        $rowsRes = $this->actingAs($admin)->getJson('/admin/_rows/cell-items?trashed=with')->assertOk();
        $rowsBody = (string) $rowsRes->getContent();
        JsonSchema::assert('Rows', $rowsBody);

        /** @var array<string, array<string, mixed>> $rowsByKey */
        $rowsByKey = [];
        foreach ($rowsRes->json('data') as $row) {
            $rowsByKey[$row['_key']] = $row;
        }

        // Active item has on_sale=true and status="new" -> all 8 editable columns unlocked.
        $this->assertSame(
            ['name', 'sku', 'branch', 'price', 'stock', 'status', 'promo_note', 'on_sale'],
            $rowsByKey[(string) $activeId]['_can']['editable_columns'],
        );

        // Cancelled item has status="cancel" (locks price and on_sale via disabledWhen) and on_sale=false (hides promo_note via visibleWhen).
        $this->assertSame(
            ['name', 'sku', 'branch', 'stock', 'status'],
            $rowsByKey[(string) $cancelledId]['_can']['editable_columns'],
        );

        // Trashed item omits `editable_columns`.
        $this->assertTrue($rowsByKey[(string) $trashedId]['_can']['trashed']);
        $this->assertArrayNotHasKey('editable_columns', $rowsByKey[(string) $trashedId]['_can']);

        // Viewer (canUpdate = false) omits `editable_columns` on every row.
        $viewerRows = $this->actingAs($viewer)->getJson('/admin/_rows/cell-items')->assertOk();
        foreach ($viewerRows->json('data') as $vRow) {
            $this->assertFalse($vRow['_can']['update']);
            $this->assertArrayNotHasKey('editable_columns', $vRow['_can']);
        }

        // Staff sees only branch='hn' rows in scope and gets `editable_columns` on updatable rows.
        $staffRows = $this->actingAs($staff)->getJson('/admin/_rows/cell-items')->assertOk();
        $this->assertNotEmpty($staffRows->json('data'));
    }

    public function test_cell_endpoint_enforces_security_ordering_csrf_conditions_rules_and_rollback(): void
    {
        $this->registerPanel(self::makeValidPanel());
        [
            $admin,
            $staff,
            $viewer,
            $customer,
            ,
            $activeId,
            $cancelledId,
            $trashedId,
            $hcmId,
            $tag1Id,
            $tag2Id,
        ] = $this->seedCellWorld();

        // 1. 401 unauthenticated guest.
        $this->patchJson("/admin/_records/cell-items/{$activeId}/_cell", [
            'column' => 'price',
            'value' => 120000,
        ])->assertUnauthorized();

        // 2. 403 user denied panel access (`panel->allows(user)` = false).
        $this->actingAs($customer)->patchJson("/admin/_records/cell-items/{$activeId}/_cell", [
            'column' => 'price',
            'value' => 120000,
        ])->assertForbidden();

        // 3. 404 unknown resource.
        $this->actingAs($admin)->patchJson("/admin/_records/unknown-items/{$activeId}/_cell", [
            'column' => 'price',
            'value' => 120000,
        ])->assertNotFound();

        // 4. 404 malformed key ("01"), out-of-scope record (staff is scoped to branch="hn"), and soft-deleted record.
        $this->actingAs($admin)->patchJson("/admin/_records/cell-items/0{$activeId}/_cell", [
            'column' => 'price',
            'value' => 120000,
        ])->assertNotFound();

        $this->actingAs($staff)->patchJson("/admin/_records/cell-items/{$hcmId}/_cell", [
            'column' => 'price',
            'value' => -999,
        ])->assertNotFound();

        $this->actingAs($admin)->patchJson("/admin/_records/cell-items/{$trashedId}/_cell", [
            'column' => 'price',
            'value' => 120000,
        ])->assertNotFound();

        // 403 for the whole form too: restore the record first.
        $trashedName = CellItem::withTrashed()->findOrFail($trashedId)->name;
        $this->actingAs($admin)->patchJson("/admin/_records/cell-items/{$trashedId}", [
            'name' => 'Sửa trong thùng rác',
        ])->assertForbidden();
        $this->assertSame($trashedName, CellItem::withTrashed()->findOrFail($trashedId)->name);

        // 5. 403 BEFORE 400 and 422 when `canUpdate` is false!
        $this->actingAs($viewer)->patchJson("/admin/_records/cell-items/{$activeId}/_cell", [
            'column' => 'price',
            'value' => -999999,
        ])->assertForbidden();

        $this->actingAs($viewer)->call(
            'PATCH',
            "/admin/_records/cell-items/{$activeId}/_cell",
            [],
            [],
            [],
            ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json'],
            '{malformed-json',
        )->assertForbidden();

        $this->actingAs($viewer)->call(
            'PATCH',
            "/admin/_records/cell-items/{$activeId}/_cell",
            [],
            [],
            [],
            ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json'],
            '[1, 2, 3]',
        )->assertForbidden();

        // 6. 400 malformed JSON, empty body, or non-object JSON when authorized.
        foreach (['{malformed-json', '', '[1, 2, 3]'] as $badRaw) {
            $badRes = $this->actingAs($admin)->call(
                'PATCH',
                "/admin/_records/cell-items/{$activeId}/_cell",
                [],
                [],
                [],
                ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json'],
                $badRaw,
            )->assertStatus(400);
            JsonSchema::assert('Error', (string) $badRes->getContent());
        }

        // 7. 422 extra payload keys, non-editable column, unknown column, or non-scalar value.
        $extraKey = $this->actingAs($admin)->patchJson("/admin/_records/cell-items/{$activeId}/_cell", [
            'column' => 'price',
            'value' => 100000,
            'extra' => true,
        ])->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $extraKey->getContent());
        $this->assertNotEmpty($extraKey->json('errors.column'));

        foreach (['category_id', 'api_token', 'does_not_exist'] as $notEditableCol) {
            $colErr = $this->actingAs($admin)->patchJson("/admin/_records/cell-items/{$activeId}/_cell", [
                'column' => $notEditableCol,
                'value' => 'x',
            ])->assertStatus(422);
            JsonSchema::assert('ValidationError', (string) $colErr->getContent());
            $this->assertSame(['Cột này không cho phép sửa trực tiếp.'], $colErr->json('errors.column'));
        }

        $nonScalar = $this->actingAs($admin)->patchJson("/admin/_records/cell-items/{$activeId}/_cell", [
            'column' => 'name',
            'value' => ['nested' => 'nope'],
        ])->assertStatus(422);
        $this->assertSame(['Dữ liệu cập nhật ô không hợp lệ.'], $nonScalar->json('errors.name'));

        // 8. 422 condition bypass blocked:
        //    - `cancelledId` has status="cancel" -> `price` is locked by `disabledWhen`.
        //    - `cancelledId` has on_sale=false -> `promo_note` is hidden by `visibleWhen`.
        $lockedRes = $this->actingAs($admin)->patchJson("/admin/_records/cell-items/{$cancelledId}/_cell", [
            'column' => 'price',
            'value' => 180000,
        ])->assertStatus(422);
        $this->assertSame(['Trường này đang bị khoá trên bản ghi hiện tại.'], $lockedRes->json('errors.price'));

        $hiddenRes = $this->actingAs($admin)->patchJson("/admin/_records/cell-items/{$cancelledId}/_cell", [
            'column' => 'promo_note',
            'value' => 'Lách ẩn',
        ])->assertStatus(422);
        $this->assertSame(['Trường này đang bị khoá trên bản ghi hiện tại.'], $hiddenRes->json('errors.promo_note'));

        // 9. 422 form builder bounds, `BadgeColumn::editableOptions` subset, AND `Resource::rules($record)`!
        $negPrice = $this->actingAs($admin)->patchJson("/admin/_records/cell-items/{$activeId}/_cell", [
            'column' => 'price',
            'value' => -5000,
        ])->assertStatus(422);
        $this->assertNotEmpty($negPrice->json('errors.price'));

        $floatPrice = $this->actingAs($admin)->call(
            'PATCH',
            "/admin/_records/cell-items/{$activeId}/_cell",
            [],
            [],
            [],
            ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json'],
            '{"column":"price","value":12000.5}',
        )->assertStatus(422);
        $this->assertSame(['Giá trị phải là số nguyên.'], $floatPrice->json('errors.price'));

        $negStock = $this->actingAs($admin)->patchJson("/admin/_records/cell-items/{$activeId}/_cell", [
            'column' => 'stock',
            'value' => -1,
        ])->assertStatus(422);
        $this->assertNotEmpty($negStock->json('errors.stock'));

        // "cancel" is on `Select::make('status')` in Form, but excluded by `BadgeColumn::editableOptions`!
        $disallowedChoice = $this->actingAs($admin)->patchJson("/admin/_records/cell-items/{$activeId}/_cell", [
            'column' => 'status',
            'value' => 'cancel',
        ])->assertStatus(422);
        $this->assertSame(['Lựa chọn này không có trong danh sách.'], $disallowedChoice->json('errors.status'));

        // `Resource::rules($record)` custom min:3 message on `name` AND unique rule on `sku` are enforced!
        $shortName = $this->actingAs($admin)->patchJson("/admin/_records/cell-items/{$activeId}/_cell", [
            'column' => 'name',
            'value' => 'AB',
        ])->assertStatus(422);
        $this->assertNotEmpty($shortName->json('errors.name'));

        // Duplicate `sku` of `$cancelledId` fails `Rule::unique`, while keeping `$activeId`'s own `sku` passes!
        $dupSku = $this->actingAs($admin)->patchJson("/admin/_records/cell-items/{$activeId}/_cell", [
            'column' => 'sku',
            'value' => 'SKU-CANCEL',
        ])->assertStatus(422);
        $this->assertNotEmpty($dupSku->json('errors.sku'));

        $sameSku = $this->actingAs($admin)->patchJson("/admin/_records/cell-items/{$activeId}/_cell", [
            'column' => 'sku',
            'value' => 'SKU-ACTIVE',
        ])->assertOk();
        JsonSchema::assert('Saved', (string) $sameSku->getContent());

        // 10. 403 + transaction rollback when cell edit pushes record outside `Resource::query($user)`:
        //     Staff only sees `branch = 'hn'`; changing `branch` to `'hcm'` must return 403 AND keep `'hn'` in DB!
        $this->actingAs($staff)->patchJson("/admin/_records/cell-items/{$activeId}/_cell", [
            'column' => 'branch',
            'value' => 'hcm',
        ])->assertForbidden();

        $stillHn = CellItem::query()->findOrFail($activeId);
        $this->assertSame('hn', $stillHn->branch);

        // 11. 200 Saved across all 4 editable kinds, preserving `belongsToMany` pivots AND `Repeater` JSON!
        $saveMoney = $this->actingAs($admin)->patchJson("/admin/_records/cell-items/{$activeId}/_cell", [
            'column' => 'price',
            'value' => 275000,
        ])->assertOk();
        JsonSchema::assert('Saved', (string) $saveMoney->getContent());
        $this->assertSame(['key' => (string) $activeId], $saveMoney->json());

        $this->actingAs($admin)->patchJson("/admin/_records/cell-items/{$activeId}/_cell", [
            'column' => 'stock',
            'value' => 42,
        ])->assertOk();

        $this->actingAs($admin)->patchJson("/admin/_records/cell-items/{$activeId}/_cell", [
            'column' => 'name',
            'value' => '  Bánh sừng bò bơ Pháp  ',
        ])->assertOk();

        $this->actingAs($admin)->patchJson("/admin/_records/cell-items/{$activeId}/_cell", [
            'column' => 'status',
            'value' => 'paid',
        ])->assertOk();

        // Nullable optional text clears to NULL on empty string.
        $this->actingAs($admin)->patchJson("/admin/_records/cell-items/{$activeId}/_cell", [
            'column' => 'promo_note',
            'value' => '   ',
        ])->assertOk();

        $reloaded = CellItem::query()->findOrFail($activeId);
        $this->assertSame(275000, (int) $reloaded->price);
        $this->assertSame(42, (int) $reloaded->stock);
        $this->assertSame('Bánh sừng bò bơ Pháp', $reloaded->name);
        $this->assertSame('paid', $reloaded->status);
        $this->assertNull($reloaded->promo_note);

        // Verify `belongsToMany` tags and `Repeater` items were NOT wiped!
        $pivotTagIds = DB::table('cell_item_cell_tag')
            ->where('cell_item_id', $activeId)
            ->orderBy('cell_tag_id')
            ->pluck('cell_tag_id')
            ->map(static fn (mixed $v): int => (int) $v)
            ->all();
        $this->assertSame([$tag1Id, $tag2Id], $pivotTagIds);
        $this->assertSame([['label' => 'Ít đường'], ['label' => 'Thêm hạnh nhân']], $reloaded->items);

        // 12. CSRF enforcement on `PATCH /_records/{resource}/{key}/_cell` matches other write endpoints.
        $this->app['env'] = 'local';
        $csrfDenied = $this->actingAs($admin)
            ->withHeader('Sec-Fetch-Site', 'cross-site')
            ->patchJson("/admin/_records/cell-items/{$activeId}/_cell", [
                'column' => 'price',
                'value' => 999000,
            ])
            ->assertForbidden()
            ->assertHeader('X-CSRF-Error', 'token-mismatch');
        JsonSchema::assert('Error', (string) $csrfDenied->getContent());
        $this->assertSame(275000, (int) CellItem::query()->findOrFail($activeId)->price);
    }

    public function test_toggle_cell_turns_on_and_off_and_keeps_the_rules_of_the_form(): void
    {
        $this->registerPanel(self::makeValidPanel());
        [$admin, , $viewer, , , $activeId, $cancelledId] = $this->seedCellWorld();
        $press = fn (User $user, int|string $id, mixed $value): TestResponse => $this->actingAs($user)
            ->patchJson("/admin/_records/cell-items/{$id}/_cell", ['column' => 'on_sale', 'value' => $value]);
        $onSale = static fn (int|string $id): bool => (bool) CellItem::query()->findOrFail($id)->getAttribute('on_sale');

        foreach ([false, false, true] as $on) {
            $press($admin, $activeId, $on)->assertOk();
            $this->assertSame($on, $onSale($activeId));
        }

        // Only true and false are values of a switch.
        foreach ([null, 'true', 0] as $value) {
            $refused = $press($admin, $activeId, $value)->assertStatus(422);
            $this->assertSame(['Giá trị phải là đúng hoặc sai.'], $refused->json('errors.on_sale'));
        }

        // Not allowed by the policy (403), and locked by the form on this record (422).
        $press($viewer, $activeId, false)->assertStatus(403);
        $locked = $press($admin, $cancelledId, true)->assertStatus(422);
        $this->assertSame(['Trường này đang bị khoá trên bản ghi hiện tại.'], $locked->json('errors.on_sale'));
        $this->assertTrue($onSale($activeId));
        $this->assertFalse($onSale($cancelledId));
    }

    private static function makeValidPanel(): Panel
    {
        return Panel::make('admin')
            ->brand('Shop')
            ->locale(Locale::Vi)
            ->access(static fn (Authenticatable $u): bool => in_array($u->email ?? '', [
                self::ADMIN_EMAIL,
                self::STAFF_EMAIL,
                self::VIEWER_EMAIL,
            ], true))
            ->resource(CellCategoryResource::class)
            ->resource(CellItemResource::class)
            ->resource(CellTagResource::class);
    }

    private function registerPanel(Panel $panel): void
    {
        $provider = new class($this->app, $panel) extends PanelProvider
        {
            public function __construct($app, private readonly Panel $given)
            {
                parent::__construct($app);
            }

            public function panel(Panel $panel): Panel
            {
                return $this->given;
            }
        };

        $this->app->register($provider, true);
    }

    /**
     * @return array{0: User, 1: User, 2: User, 3: User, 4: int, 5: int, 6: int, 7: int, 8: int, 9: int, 10: int}
     */
    private function seedCellWorld(): array
    {
        $admin = self::makeUser(1, self::ADMIN_EMAIL);
        $staff = self::makeUser(2, self::STAFF_EMAIL);
        $viewer = self::makeUser(3, self::VIEWER_EMAIL);
        $customer = self::makeUser(4, self::CUSTOMER_EMAIL);

        $cat = CellCategory::query()->create(['name' => 'Bánh ngọt']);
        $tag1 = CellTag::query()->create(['name' => 'Bán chạy']);
        $tag2 = CellTag::query()->create(['name' => 'Mới ra lò']);

        $active = CellItem::query()->create([
            'category_id' => $cat->getKey(),
            'name' => 'Bánh sừng bò',
            'sku' => 'SKU-ACTIVE',
            'branch' => 'hn',
            'price' => 45000,
            'stock' => 20,
            'status' => 'new',
            'on_sale' => true,
            'promo_note' => 'Giảm buổi sáng',
            'items' => [['label' => 'Ít đường'], ['label' => 'Thêm hạnh nhân']],
        ]);
        DB::table('cell_item_cell_tag')->insert([
            ['cell_item_id' => $active->getKey(), 'cell_tag_id' => $tag1->getKey()],
            ['cell_item_id' => $active->getKey(), 'cell_tag_id' => $tag2->getKey()],
        ]);

        $cancelled = CellItem::query()->create([
            'category_id' => $cat->getKey(),
            'name' => 'Bánh bông lan',
            'sku' => 'SKU-CANCEL',
            'branch' => 'hn',
            'price' => 60000,
            'stock' => 5,
            'status' => 'cancel',
            'on_sale' => false,
            'promo_note' => null,
        ]);

        $trashed = CellItem::query()->create([
            'category_id' => $cat->getKey(),
            'name' => 'Bánh kem cũ',
            'sku' => 'SKU-TRASH',
            'branch' => 'hn',
            'price' => 150000,
            'stock' => 0,
            'status' => 'new',
            'on_sale' => false,
        ]);
        $trashed->delete();

        $hcm = CellItem::query()->create([
            'category_id' => $cat->getKey(),
            'name' => 'Bánh mì Sài Gòn',
            'sku' => 'SKU-HCM',
            'branch' => 'hcm',
            'price' => 30000,
            'stock' => 12,
            'status' => 'new',
            'on_sale' => false,
        ]);

        return [
            $admin,
            $staff,
            $viewer,
            $customer,
            (int) $cat->getKey(),
            (int) $active->getKey(),
            (int) $cancelled->getKey(),
            (int) $trashed->getKey(),
            (int) $hcm->getKey(),
            (int) $tag1->getKey(),
            (int) $tag2->getKey(),
        ];
    }

    private static function makeUser(int $id, string $email): User
    {
        $u = new User;
        $u->forceFill([
            'id' => $id,
            'name' => explode('@', $email)[0],
            'email' => $email,
        ]);

        return $u;
    }
}

final class CellCategory extends Model
{
    protected $table = 'cell_categories';

    protected $guarded = [];

    /** @return HasMany<CellItem, $this> */
    public function items(): HasMany
    {
        return $this->hasMany(CellItem::class, 'category_id');
    }
}

final class CellTag extends Model
{
    protected $table = 'cell_tags';

    protected $guarded = [];
}

final class CellItem extends Model
{
    use SoftDeletes;

    protected $table = 'cell_items';

    protected $guarded = [];

    /** @var list<string> */
    protected $hidden = ['secret_pin'];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'price' => 'integer',
            'stock' => 'integer',
            'on_sale' => 'boolean',
            'items' => 'array',
        ];
    }

    /** @return BelongsTo<CellCategory, $this> */
    public function category(): BelongsTo
    {
        return $this->belongsTo(CellCategory::class, 'category_id');
    }

    /** @return BelongsToMany<CellTag, $this> */
    public function cellTags(): BelongsToMany
    {
        return $this->belongsToMany(CellTag::class, 'cell_item_cell_tag', 'cell_item_id', 'cell_tag_id');
    }
}

final class CellAllowPolicy
{
    public function viewAny(Authenticatable $u): bool
    {
        return ($u->email ?? '') !== InlineCellEditHttpTest::CUSTOMER_EMAIL;
    }

    public function view(Authenticatable $u, Model $m): bool
    {
        return $this->viewAny($u);
    }

    public function create(Authenticatable $u): bool
    {
        return in_array($u->email ?? '', [
            InlineCellEditHttpTest::ADMIN_EMAIL,
            InlineCellEditHttpTest::STAFF_EMAIL,
        ], true);
    }

    public function update(Authenticatable $u, Model $m): bool
    {
        return in_array($u->email ?? '', [
            InlineCellEditHttpTest::ADMIN_EMAIL,
            InlineCellEditHttpTest::STAFF_EMAIL,
        ], true);
    }

    public function delete(Authenticatable $u, Model $m): bool
    {
        return ($u->email ?? '') === InlineCellEditHttpTest::ADMIN_EMAIL;
    }

    public function restore(Authenticatable $u, Model $m): bool
    {
        return ($u->email ?? '') === InlineCellEditHttpTest::ADMIN_EMAIL;
    }

    public function forceDelete(Authenticatable $u, Model $m): bool
    {
        return ($u->email ?? '') === InlineCellEditHttpTest::ADMIN_EMAIL;
    }
}

final class CellCategoryResource extends Resource
{
    protected static string $model = CellCategory::class;

    protected static ?string $policy = CellAllowPolicy::class;

    protected static ?string $slug = 'cell-categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    public static function query(Authenticatable $user): Builder
    {
        return CellCategory::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'))->viewAction();
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->entry(TextEntry::make('name')->label('Tên'));
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('name')->label('Tên')->required());
    }
}

final class CellBadCategoryResource extends Resource
{
    /** @var ?Closure(): list<RelationManager> */
    public static ?Closure $relationsOverride = null;

    protected static string $model = CellCategory::class;

    protected static ?string $policy = CellAllowPolicy::class;

    protected static ?string $slug = 'cell-categories';

    public static function query(Authenticatable $user): Builder
    {
        return CellCategory::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name'))->viewAction();
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->entry(TextEntry::make('name'));
    }

    public static function relations(): array
    {
        return self::$relationsOverride !== null ? (self::$relationsOverride)() : [];
    }
}

final class CellTagResource extends Resource
{
    protected static string $model = CellTag::class;

    protected static ?string $policy = CellAllowPolicy::class;

    protected static ?string $slug = 'cell-tags';

    protected static Icon $icon = Icon::Tag;

    public static function query(Authenticatable $user): Builder
    {
        return CellTag::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên')->editable());
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('name')->label('Tên')->required());
    }
}

final class CellItemResource extends Resource
{
    protected static string $model = CellItem::class;

    protected static ?string $policy = CellAllowPolicy::class;

    protected static ?string $slug = 'cell-items';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'mặt hàng';

    protected static string $pluralLabel = 'Mặt hàng';

    public static function query(Authenticatable $user): Builder
    {
        $q = CellItem::query();
        if (($user->email ?? '') === InlineCellEditHttpTest::STAFF_EMAIL) {
            $q->where('branch', 'hn');
        }

        return $q;
    }

    public static function table(Table $table): Table
    {
        return $table
            ->columns([
                TextColumn::make('name')->label('Tên món')->sortable()->searchable()->editable(),
                TextColumn::make('sku')->label('Mã món')->mono()->editable(),
                TextColumn::make('branch')->label('Chi nhánh')->editable(),
                MoneyColumn::make('price')->label('Giá bán')->vnd()->sortable()->editable(),
                NumberColumn::make('stock')->label('Tồn kho')->suffix('cái')->editable(),
                BadgeColumn::make('status')
                    ->label('Trạng thái')
                    ->option('new', 'Mới', Color::Info)
                    ->option('ship', 'Đang giao', Color::Warning)
                    ->option('paid', 'Đã thanh toán', Color::Success)
                    ->option('cancel', 'Đã huỷ', Color::Neutral)
                    ->editableOptions([
                        new Choice('new', 'Mới'),
                        new Choice('ship', 'Đang giao'),
                        new Choice('paid', 'Đã thanh toán'),
                    ]),
                TextColumn::make('promo_note')->label('Ghi chú KM')->editable(),
                ToggleColumn::make('on_sale')->label('Khuyến mãi')->editable(),
            ])
            ->editAction()
            ->deleteAction()
            ->restoreAction()
            ->forceDeleteAction();
    }

    public static function form(Form $form): Form
    {
        return $form->fields([
            Select::make('category_id')
                ->label('Danh mục')
                ->relationship(CellCategory::class, 'name')
                ->required(),
            TextInput::make('name')->label('Tên món')->required()->maxLength(80),
            TextInput::make('sku')->label('Mã món')->required()->maxLength(40)->mono(),
            TextInput::make('branch')->label('Chi nhánh')->required()->maxLength(16),
            MoneyInput::make('price')
                ->label('Giá bán')
                ->min(0)
                ->max(50000000)
                ->required()
                ->disabledWhen(Condition::eq('status', 'cancel')),
            NumberInput::make('stock')
                ->label('Tồn kho')
                ->min(0)
                ->max(10000)
                ->step(1)
                ->required(),
            Select::make('status')
                ->label('Trạng thái')
                ->option('new', 'Mới')
                ->option('ship', 'Đang giao')
                ->option('paid', 'Đã thanh toán')
                ->option('cancel', 'Đã huỷ')
                ->required(),
            Toggle::make('on_sale')
                ->label('Khuyến mãi')
                ->disabledWhen(Condition::eq('status', 'cancel')),
            TextInput::make('promo_note')
                ->label('Ghi chú KM')
                ->maxLength(60)
                ->visibleWhen(Condition::eq('on_sale', true)),
            Repeater::make('items')
                ->label('Tuỳ chọn')
                ->fields([
                    TextInput::make('label')->label('Nhãn')->required(),
                ]),
            MultiSelect::make('tag_ids')
                ->label('Nhãn')
                ->belongsToMany('cellTags', 'name'),
        ]);
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->entry(TextEntry::make('name')->label('Tên món'));
    }

    public static function relations(): array
    {
        return [
            BelongsToManyRelation::make('tags', 'cellTags', CellTagResource::class)->allowOnView(),
        ];
    }

    public static function rules(?Model $record = null): array
    {
        return [
            'name' => ['required', 'string', 'min:3', 'max:80'],
            'sku' => [
                'required',
                'string',
                Rule::unique('cell_items', 'sku')->ignore($record?->getKey()),
            ],
            'branch' => ['required', 'in:hn,hcm'],
        ];
    }
}

final class CellBadResource extends Resource
{
    /** @var ?Closure(Table): Table */
    public static ?Closure $tableOverride = null;

    /** @var ?Closure(Form): Form */
    public static ?Closure $formOverride = null;

    protected static string $model = CellItem::class;

    protected static ?string $policy = CellAllowPolicy::class;

    protected static ?string $slug = 'cell-bad-items';

    public static function query(Authenticatable $user): Builder
    {
        return CellItem::query();
    }

    public static function table(Table $table): Table
    {
        if (self::$tableOverride !== null) {
            return (self::$tableOverride)($table);
        }

        return $table->column(TextColumn::make('name'));
    }

    public static function form(Form $form): Form
    {
        if (self::$formOverride !== null) {
            return (self::$formOverride)($form);
        }

        return $form->field(TextInput::make('name'));
    }
}
