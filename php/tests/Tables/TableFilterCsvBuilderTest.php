<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Tables;

use InvalidArgumentException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use stdClass;
use Tinoleaf\Schema\BadgeColumn;
use Tinoleaf\Schema\BadgeOption;
use Tinoleaf\Schema\Breakpoint;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Column as SchemaColumn;
use Tinoleaf\Schema\DateColumn;
use Tinoleaf\Schema\DateFormat;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\MoneyColumn;
use Tinoleaf\Schema\NumberColumn;
use Tinoleaf\Schema\TextColumn;
use Tinoleaf\Schema\ToggleColumn;
use Tinoleaf\Tables\CsvExport;
use Tinoleaf\Tables\CsvImport;
use Tinoleaf\Tables\Filters\SelectFilter;
use Tinoleaf\Tables\Filters\TernaryFilter;
use Tinoleaf\Tables\SortDirection;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;

final class TableFilterCsvBuilderTest extends TestCase
{
    public function test_table_accepts_schema_columns_and_builder_objects_and_preserves_raw_list(): void
    {
        $schemaCol = new TextColumn(name: 'name', label: 'Sản phẩm', sortable: true, searchable: true);
        $builderCol = new class
        {
            public string $meta = 'sku-meta';

            public function toSchema(): SchemaColumn
            {
                return new TextColumn(name: 'sku', label: 'SKU', mono: true);
            }
        };

        $table = Table::make()
            ->column($schemaCol)
            ->column($builderCol);

        $this->assertSame([$schemaCol, $builderCol], $table->getColumns());

        $json = Json::encode($table->toSchema());
        JsonSchema::assert('Table', $json);
        $this->assertStringContainsString('"name":"sku"', $json);
    }

    public function test_table_rejects_invalid_column_objects(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Table::make()->column(new stdClass);
    }

    public function test_table_rejects_builder_whose_to_schema_does_not_return_column(): void
    {
        $bad = new class
        {
            public function toSchema(): object
            {
                return new stdClass;
            }
        };

        $table = Table::make()->column($bad);

        $this->expectException(InvalidArgumentException::class);
        $table->toSchema();
    }

    public function test_csv_builders_to_schema_and_defaults(): void
    {
        $allow = static fn (): bool => true;

        $exp = CsvExport::make()
            ->filename('don-hang.csv')
            ->maxRows(5_000)
            ->canExport($allow);

        $exp->validate();
        $expJson = Json::encode($exp->toSchema());
        JsonSchema::assert('CsvExportSpec', $expJson);
        $this->assertSame(['max_rows' => 5_000, 'filename' => 'don-hang.csv'], json_decode($expJson, true));

        $defaultExp = CsvExport::make()->canExport($allow);
        $defaultExp->validate();
        $defaultExpJson = Json::encode($defaultExp->toSchema());
        JsonSchema::assert('CsvExportSpec', $defaultExpJson);
        $this->assertSame(['max_rows' => CsvExport::DEFAULT_MAX_ROWS], json_decode($defaultExpJson, true));

        $imp = CsvImport::make()
            ->maxRows(1_000)
            ->maxKb(2_048)
            ->canImport($allow)
            ->column('name', 'Tên sản phẩm', true)
            ->column('stock', 'Tồn kho', false);

        $imp->validate();
        $impJson = Json::encode($imp->toSchema());
        JsonSchema::assert('CsvImportSpec', $impJson);
        $this->assertSame([
            'max_rows' => 1_000,
            'max_kb' => 2_048,
            'columns' => [
                ['name' => 'name', 'label' => 'Tên sản phẩm', 'required' => true],
                ['name' => 'stock', 'label' => 'Tồn kho'],
            ],
        ], json_decode($impJson, true));
    }

    public function test_table_static_schema_omits_csv_until_server_gates_them(): void
    {
        $allow = static fn (): bool => true;

        $table = Table::make()
            ->column(new TextColumn(name: 'name', label: 'Sản phẩm'))
            ->exportCsv(CsvExport::make()->filename('san-pham.csv')->canExport($allow))
            ->importCsv(CsvImport::make()->canImport($allow)->column('name', 'Tên', true));

        $table->validate('products');

        $staticSchema = $table->toSchema();
        $this->assertNull($staticSchema->csv_export);
        $this->assertNull($staticSchema->csv_import);
        JsonSchema::assert('Table', Json::encode($staticSchema));

        $gatedSchema = $table->toSchema(includeCsvExport: true, includeCsvImport: true);
        $this->assertNotNull($gatedSchema->csv_export);
        $this->assertNotNull($gatedSchema->csv_import);
        JsonSchema::assert('Table', Json::encode($gatedSchema));
    }

    public function test_table_matches_shop_orders_csv_fixture(): void
    {
        $table = Table::make()
            ->columns([
                new TextColumn(name: 'code', label: 'Mã đơn', sortable: true, searchable: true, mono: true),
                new TextColumn(name: 'customer.name', label: 'Khách hàng'),
                new BadgeColumn(
                    name: 'status',
                    label: 'Trạng thái',
                    options: [
                        new BadgeOption('new', 'Chờ xử lý', Color::Warning),
                        new BadgeOption('paid', 'Đã thanh toán', Color::Success),
                        new BadgeOption('cancel', 'Đã huỷ', Color::Danger),
                    ],
                ),
                new MoneyColumn(name: 'total', label: 'Tổng tiền', currency: 'VND', sortable: true),
                new DateColumn(name: 'placed_at', label: 'Đặt lúc', format: DateFormat::Datetime, sortable: true, hide_below: Breakpoint::Md),
            ])
            ->filter(
                SelectFilter::make('status')
                    ->label('Trạng thái')
                    ->option('new', 'Chờ xử lý')
                    ->option('paid', 'Đã thanh toán')
                    ->option('cancel', 'Đã huỷ')
                    ->chips(),
            )
            ->viewAction()
            ->editAction()
            ->defaultSort('placed_at', SortDirection::Desc)
            ->exportCsv(
                CsvExport::make()
                    ->filename('don-hang.csv')
                    ->maxRows(10_000)
                    ->canExport(static fn (): bool => true),
            );

        $table->validate('orders');
        $json = Json::encode($table->toSchema(includeCsvExport: true));
        JsonSchema::assert('Table', $json);

        $fixture = $this->fixtureTable('page.shop-orders-csv.json');
        $this->assertEquals($fixture, json_decode($json, true));
    }

    public function test_table_matches_shop_products_csv_fixture(): void
    {
        $table = Table::make()
            ->columns([
                new TextColumn(name: 'name', label: 'Sản phẩm', sortable: true, searchable: true, description: 'sku'),
                new TextColumn(name: 'sku', label: 'Mã sản phẩm', searchable: true, hide_below: Breakpoint::Lg, mono: true),
                new TextColumn(name: 'category.name', label: 'Danh mục', hide_below: Breakpoint::Md),
                new MoneyColumn(name: 'price', label: 'Giá bán', currency: 'VND', sortable: true),
                new NumberColumn(name: 'stock', label: 'Tồn kho', sortable: true, suffix: 'cái'),
            ])
            ->editAction()
            ->deleteAction()
            ->bulkDeleteAction()
            ->defaultSort('name', SortDirection::Asc)
            ->exportCsv(
                CsvExport::make()
                    ->filename('san-pham.csv')
                    ->canExport(static fn (): bool => true),
            )
            ->importCsv(
                CsvImport::make()
                    ->canImport(static fn (): bool => true)
                    ->column('name', 'Tên sản phẩm', true)
                    ->column('sku', 'SKU', true)
                    ->column('category_id', 'ID danh mục', true)
                    ->column('price', 'Giá bán (VND)', true)
                    ->column('stock', 'Tồn kho', false),
            );

        $table->validate('products');
        $json = Json::encode($table->toSchema(includeCsvExport: true, includeCsvImport: true));
        JsonSchema::assert('Table', $json);

        $fixture = $this->fixtureTable('page.shop-products-csv.json');
        $this->assertEquals($fixture, json_decode($json, true));
    }

    public function test_table_matches_shop_orders_filter_defaults_fixture(): void
    {
        $table = Table::make()
            ->columns([
                new TextColumn(name: 'code', label: 'Mã đơn', sortable: true, searchable: true, mono: true),
                new TextColumn(name: 'customer.name', label: 'Khách hàng'),
                new BadgeColumn(
                    name: 'status',
                    label: 'Trạng thái',
                    options: [
                        new BadgeOption('pending', 'Chờ xác nhận', Color::Warning),
                        new BadgeOption('shipping', 'Đang giao', Color::Info),
                        new BadgeOption('done', 'Hoàn tất', Color::Success),
                        new BadgeOption('cancelled', 'Đã huỷ', Color::Danger),
                    ],
                ),
                new ToggleColumn(name: 'paid', label: 'Thanh toán'),
                new TextColumn(name: 'note', label: 'Ghi chú', hide_below: Breakpoint::Md, limit: 40),
                new MoneyColumn(name: 'total', label: 'Tổng tiền', currency: 'VND', sortable: true),
            ])
            ->filters([
                SelectFilter::make('status')
                    ->label('Trạng thái')
                    ->options([
                        new Choice('pending', 'Chờ xác nhận'),
                        new Choice('shipping', 'Đang giao'),
                        new Choice('done', 'Hoàn tất'),
                        new Choice('cancelled', 'Đã huỷ'),
                    ])
                    ->chips()
                    ->default('pending'),
                TernaryFilter::make('paid')
                    ->label('Thanh toán')
                    ->trueLabel('Đã thanh toán')
                    ->falseLabel('Chưa thanh toán')
                    ->default(false),
            ])
            ->viewAction()
            ->editAction()
            ->defaultSort('code', SortDirection::Desc);

        $table->validate('orders');
        $json = Json::encode($table->toSchema());
        JsonSchema::assert('Table', $json);

        $fixture = $this->fixtureTable('page.shop-orders-filter-defaults.json');
        $this->assertEquals($fixture, json_decode($json, true));
    }

    public function test_table_matches_shop_categories_reorderable_fixture(): void
    {
        $table = Table::make()
            ->columns([
                new TextColumn(name: 'name', label: 'Tên', sortable: true, searchable: true),
                new TextColumn(name: 'slug', label: 'Đường dẫn', searchable: true, mono: true),
            ])
            ->editAction()
            ->deleteAction()
            ->bulkDeleteAction()
            ->emptyState('Chưa có danh mục', 'Bấm Thêm danh mục để tạo danh mục đầu tiên.')
            ->reorderable('position')
            ->beforeReorder(static function (): void {});

        $table->validate('categories');
        $json = Json::encode($table->toSchema());
        JsonSchema::assert('Table', $json);

        $fixture = $this->fixtureTable('page.shop-categories-reorderable.json');
        $this->assertEquals($fixture, json_decode($json, true));
    }

    public function test_select_filter_options_relationship_and_default_label(): void
    {
        $rel = SelectFilter::make('category_id')
            ->option('a', 'A')
            ->relationship('App\\Models\\Category', 'name')
            ->searchable();

        $this->assertSame('Category', $rel->getLabel());
        $this->assertTrue($rel->hasRelationship());
        $this->assertSame('App\\Models\\Category', $rel->getRelationshipTarget());
        $this->assertSame('name', $rel->getRelationshipTitleColumn());
        $this->assertSame([], $rel->getOptions());
        $this->assertTrue($rel->isSearchable());

        $relJson = Json::encode($rel->toSchema());
        JsonSchema::assert('Filter', $relJson);
        $this->assertSame([
            'type' => 'select',
            'name' => 'category_id',
            'label' => 'Category',
            'searchable' => true,
        ], json_decode($relJson, true));

        // Adding static options clears relationship.
        $rel->options(['open' => 'Mở', 'closed' => 'Đóng']);
        $this->assertFalse($rel->hasRelationship());
        $this->assertSame(['open', 'closed'], $rel->getChoiceValues());

        // Invalid default against static options fails validation.
        $rel->default('unknown');
        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage('not among its static options');
        $rel->validate();
    }

    public function test_ternary_filter_default_label_and_true_default(): void
    {
        $f = TernaryFilter::make('is_visible')->default(true);
        $json = Json::encode($f->toSchema());
        JsonSchema::assert('Filter', $json);
        $this->assertSame([
            'type' => 'ternary',
            'name' => 'is_visible',
            'label' => 'Is visible',
            'default' => true,
        ], json_decode($json, true));
    }

    public function test_soft_delete_actions_compile_when_soft_deletes_enabled(): void
    {
        $table = Table::make()
            ->column(new TextColumn(name: 'name', label: 'Sản phẩm'))
            ->editAction()
            ->deleteAction()
            ->restoreAction()
            ->forceDeleteAction()
            ->bulkDeleteAction()
            ->bulkRestoreAction()
            ->bulkForceDeleteAction();

        $table->validate('soft-products', softDeletes: true);
        $json = Json::encode($table->toSchema(softDeletes: true));
        JsonSchema::assert('Table', $json);

        $decoded = json_decode($json, true);
        $this->assertTrue($decoded['soft_deletes']);
        $this->assertSame(
            [['type' => 'edit'], ['type' => 'delete'], ['type' => 'restore'], ['type' => 'force_delete']],
            $decoded['actions'],
        );
        $this->assertSame(
            [['type' => 'bulk_delete'], ['type' => 'bulk_restore'], ['type' => 'bulk_force_delete']],
            $decoded['bulk_actions'],
        );
    }

    /** @return iterable<string, array{callable(Table): void, string}> */
    public static function softDeleteActionWithoutTraitCases(): iterable
    {
        yield 'restoreAction' => [static fn (Table $t): Table => $t->restoreAction(), 'restoreAction'];
        yield 'forceDeleteAction' => [static fn (Table $t): Table => $t->forceDeleteAction(), 'forceDeleteAction'];
        yield 'bulkRestoreAction' => [static fn (Table $t): Table => $t->bulkRestoreAction(), 'bulkRestoreAction'];
        yield 'bulkForceDeleteAction' => [static fn (Table $t): Table => $t->bulkForceDeleteAction(), 'bulkForceDeleteAction'];
    }

    #[DataProvider('softDeleteActionWithoutTraitCases')]
    public function test_table_rejects_soft_delete_actions_without_soft_deletes(callable $configure, string $expected): void
    {
        $table = Table::make()->column(new TextColumn(name: 'name', label: 'Tên'));
        $configure($table);

        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage($expected);
        $table->validate('products', softDeletes: false);
    }

    /** @return iterable<string, array{callable(): Table, string}> */
    public static function invalidCsvConfigCases(): iterable
    {
        $allow = static fn (): bool => true;
        $col = static fn (): TextColumn => new TextColumn(name: 'name', label: 'Tên');

        yield 'missing canExport' => [
            static fn (): Table => Table::make()->column($col())->exportCsv(CsvExport::make()->filename('a.csv')),
            'canExport',
        ];
        yield 'missing canImport' => [
            static fn (): Table => Table::make()->column($col())->importCsv(CsvImport::make()->column('name', 'Tên', true)),
            'canImport',
        ];
        yield 'export maxRows 0' => [
            static fn (): Table => Table::make()->column($col())->exportCsv(CsvExport::make()->maxRows(0)->canExport($allow)),
            '50000',
        ];
        yield 'export maxRows too high' => [
            static fn (): Table => Table::make()->column($col())->exportCsv(CsvExport::make()->maxRows(50_001)->canExport($allow)),
            '50000',
        ];
        yield 'export empty filename' => [
            static fn (): Table => Table::make()->column($col())->exportCsv(CsvExport::make()->filename('')->canExport($allow)),
            'filename',
        ];
        yield 'export traversal filename' => [
            static fn (): Table => Table::make()->column($col())->exportCsv(CsvExport::make()->filename('../secret.csv')->canExport($allow)),
            '../secret.csv',
        ];
        yield 'export without columns' => [
            static fn (): Table => Table::make()->exportCsv(CsvExport::make()->canExport($allow)),
            'at least one declared column',
        ];
        yield 'import maxRows too high' => [
            static fn (): Table => Table::make()->column($col())->importCsv(CsvImport::make()->maxRows(50_001)->canImport($allow)->column('name', 'Tên', true)),
            '50000',
        ];
        yield 'import maxKb 0' => [
            static fn (): Table => Table::make()->column($col())->importCsv(CsvImport::make()->maxKb(0)->canImport($allow)->column('name', 'Tên', true)),
            '10240',
        ];
        yield 'import maxKb too high' => [
            static fn (): Table => Table::make()->column($col())->importCsv(CsvImport::make()->maxKb(10_241)->canImport($allow)->column('name', 'Tên', true)),
            '10240',
        ];
        yield 'import no columns' => [
            static fn (): Table => Table::make()->column($col())->importCsv(CsvImport::make()->canImport($allow)),
            'no columns',
        ];
        yield 'import duplicate column name' => [
            static fn (): Table => Table::make()->column($col())->importCsv(
                CsvImport::make()->canImport($allow)->column('name', 'Tên', true)->column('name', 'Tên khác', false),
            ),
            'duplicate',
        ];
        yield 'import duplicate label case-insensitive' => [
            static fn (): Table => Table::make()->column($col())->importCsv(
                CsvImport::make()->canImport($allow)->column('name', 'Tên', true)->column('sku', ' tên ', false),
            ),
            'duplicate',
        ];
        yield 'import empty label' => [
            static fn (): Table => Table::make()->column($col())->importCsv(
                CsvImport::make()->canImport($allow)->column('name', '   ', true),
            ),
            'label cannot be empty',
        ];
    }

    #[DataProvider('invalidCsvConfigCases')]
    public function test_table_rejects_invalid_csv_configs(callable $build, string $expected): void
    {
        $table = $build();

        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage($expected);
        $table->validate('products');
    }

    public function test_table_empty_action_validation_and_ordering(): void
    {
        // 60 Vietnamese characters + emptyAction declared before emptyState succeeds.
        $label60Vi = str_repeat('á', 60);
        $ok = Table::make()
            ->column(new TextColumn(name: 'name', label: 'Tên'))
            ->emptyAction($label60Vi, '/admin/cakes/create')
            ->emptyState('Trống');

        $ok->validate('cakes');
        $json = Json::encode($ok->toSchema());
        JsonSchema::assert('Table', $json);
        $decoded = json_decode($json, true);
        $this->assertSame(['title' => 'Trống', 'action' => ['label' => $label60Vi, 'url' => '/admin/cakes/create']], $decoded['empty_state']);
    }

    /** @return iterable<string, array{callable(): Table, string}> */
    public static function invalidTableConfigCases(): iterable
    {
        $col = static fn (): TextColumn => new TextColumn(name: 'name', label: 'Tên');

        yield 'invalid perPage' => [
            static fn (): Table => Table::make()->column($col())->perPage(15),
            '10, 25, 50 or 100',
        ];
        yield 'beforeReorder without reorderable' => [
            static fn (): Table => Table::make()->column($col())->beforeReorder(static function (): void {}),
            'beforeReorder requires reorderable',
        ];
        yield 'emptyAction without emptyState' => [
            static fn (): Table => Table::make()->column($col())->emptyAction('Thêm', '/admin/cakes/create'),
            'requires emptyState',
        ];
        yield 'emptyAction empty label' => [
            static fn (): Table => Table::make()->column($col())->emptyState('Trống')->emptyAction('', '/admin/x'),
            '1 to 60 characters',
        ];
        yield 'emptyAction whitespace label' => [
            static fn (): Table => Table::make()->column($col())->emptyState('Trống')->emptyAction('   ', '/admin/x'),
            '1 to 60 characters',
        ];
        yield 'emptyAction over 60 chars' => [
            static fn (): Table => Table::make()->column($col())->emptyState('Trống')->emptyAction(str_repeat('a', 61), '/admin/x'),
            '1 to 60 characters',
        ];
        yield 'emptyAction javascript url' => [
            static fn (): Table => Table::make()->column($col())->emptyState('Trống')->emptyAction('Đi', 'javascript:alert(1)'),
            'safe relative URL',
        ];
        yield 'emptyAction protocol-relative url' => [
            static fn (): Table => Table::make()->column($col())->emptyState('Trống')->emptyAction('Đi', '//evil.example'),
            'safe relative URL',
        ];
        yield 'emptyAction http url' => [
            static fn (): Table => Table::make()->column($col())->emptyState('Trống')->emptyAction('Đi', 'http://example.com'),
            'safe relative URL',
        ];
        yield 'emptyAction backslash url' => [
            static fn (): Table => Table::make()->column($col())->emptyState('Trống')->emptyAction('Đi', '/a\\b'),
            'safe relative URL',
        ];
        yield 'emptyAction space url' => [
            static fn (): Table => Table::make()->column($col())->emptyState('Trống')->emptyAction('Đi', '/a b'),
            'safe relative URL',
        ];
        yield 'emptyAction too long url' => [
            static fn (): Table => Table::make()->column($col())->emptyState('Trống')->emptyAction('Đi', '/'.str_repeat('a', 2048)),
            'safe relative URL',
        ];
        yield 'emptyAction empty url' => [
            static fn (): Table => Table::make()->column($col())->emptyState('Trống')->emptyAction('Đi', ''),
            'safe relative URL',
        ];
    }

    #[DataProvider('invalidTableConfigCases')]
    public function test_table_rejects_invalid_configurations(callable $build, string $expected): void
    {
        $table = $build();

        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage($expected);
        $table->validate('cakes');
    }

    /** @return array<string, mixed> */
    private function fixtureTable(string $filename): array
    {
        $raw = file_get_contents(JsonSchema::schemaDirectory().'/fixtures/'.$filename);
        $this->assertIsString($raw);
        /** @var array{table: array<string, mixed>} $doc */
        $doc = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);

        return $doc['table'];
    }
}
