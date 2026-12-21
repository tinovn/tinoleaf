<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Relations;

use InvalidArgumentException;
use PHPUnit\Framework\TestCase;
use Tinoleaf\Relations\BelongsToManyRelation;
use Tinoleaf\Relations\HasManyRelation;
use Tinoleaf\Schema\BadgeColumn;
use Tinoleaf\Schema\BadgeOption;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\DateColumn;
use Tinoleaf\Schema\DateFormat;
use Tinoleaf\Schema\Form as SchemaForm;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\MoneyColumn;
use Tinoleaf\Schema\MoneyField;
use Tinoleaf\Schema\RelationCan;
use Tinoleaf\Schema\ResourceMeta;
use Tinoleaf\Schema\Section as SchemaSection;
use Tinoleaf\Schema\TextColumn;
use Tinoleaf\Schema\TextField;
use Tinoleaf\Tables\SortDirection;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;

final class RelationBuilderTest extends TestCase
{
    public function test_has_many_relation_matches_shop_customer_fixture(): void
    {
        $relation = HasManyRelation::make('orders', 'App\\Resources\\OrderResource', 'customer_id')
            ->title('Đơn hàng của khách')
            ->icon(Icon::Clipboard)
            ->table(static fn (Table $t): Table => $t
                ->columns([
                    new TextColumn(name: 'code', label: 'Mã đơn', sortable: true, searchable: true, mono: true),
                    new MoneyColumn(name: 'total', label: 'Tổng', currency: 'VND', sortable: true),
                    new BadgeColumn(
                        name: 'status',
                        label: 'Trạng thái',
                        options: [
                            new BadgeOption('new', 'Chờ xử lý', Color::Warning),
                            new BadgeOption('paid', 'Đã thanh toán', Color::Success),
                            new BadgeOption('cancel', 'Đã huỷ', Color::Danger),
                        ],
                    ),
                    new DateColumn(name: 'placed_at', label: 'Đặt lúc', format: DateFormat::Datetime, sortable: true),
                ])
                ->viewAction()
                ->editAction()
                ->deleteAction()
                ->defaultSort('placed_at', SortDirection::Desc))
            ->form(static fn (object $f): object => $f);

        $this->assertSame('customer_id', $relation->getForeignKey());
        $this->assertFalse($relation->isAllowedOnView());
        $this->assertFalse($relation->isHiddenOnEdit());
        $this->assertTrue($relation->hasForm());

        $table = $relation->buildTable();
        $relation->validate('customers', $table);
        $relation->validateFormFieldNames(['code', 'total'], 'customers');

        $form = new SchemaForm(
            sections: [
                new SchemaSection(
                    fields: [
                        new TextField(name: 'code', label: 'Mã đơn', required: true, mono: true),
                        new MoneyField(name: 'total', label: 'Tổng', currency: 'VND', required: true, min: 0),
                    ],
                    title: 'Thông tin đơn hàng',
                ),
            ],
            columns: 2,
        );

        $schema = $relation->toSchema(
            resource: new ResourceMeta(slug: 'orders', label: 'Đơn hàng', singular_label: 'đơn hàng'),
            can: new RelationCan(create: true, attach: false, detach: false),
            table: $table,
            form: $form,
        );

        $json = Json::encode($schema);
        JsonSchema::assert('RelationManager', $json);

        $fixture = $this->fixtureFirstRelation('page.shop-customer-relations.json');
        $this->assertEquals($fixture, json_decode($json, true));
    }

    public function test_belongs_to_many_relation_matches_product_tags_fixture_and_strips_reorderable(): void
    {
        $childTable = Table::make()
            ->columns([
                new TextColumn(name: 'name', label: 'Tên nhãn', sortable: true, searchable: true),
                new TextColumn(name: 'slug', label: 'Định danh', mono: true),
            ])
            ->defaultSort('name', SortDirection::Asc)
            ->reorderable('position')
            ->beforeReorder(static function (): void {})
            ->emptyState('Chưa gắn nhãn nào', 'Bấm Thêm nhãn để gắn nhãn cho sản phẩm này.');

        $relation = BelongsToManyRelation::make('tags', 'tags', 'App\\Resources\\TagResource', 'name')
            ->title('Nhãn sản phẩm')
            ->allowOnView();

        $this->assertSame('tags', $relation->getEloquentRelation());
        $this->assertSame('name', $relation->getTitleColumn());
        $this->assertTrue($relation->isAllowedOnView());

        $built = $relation->buildTable($childTable);
        // BelongsToManyRelation strips inherited reorderable & beforeReorder without mutating source table.
        $this->assertFalse($built->isReorderable());
        $this->assertNull($built->getBeforeReorder());
        $this->assertTrue($childTable->isReorderable());

        $relation->validate('products', $built);

        $schema = $relation->toSchema(
            resource: new ResourceMeta(slug: 'tags', label: 'Nhãn', singular_label: 'nhãn'),
            can: new RelationCan(create: false, attach: true, detach: true),
            table: $built,
            defaultIcon: Icon::Tag,
        );

        $json = Json::encode($schema);
        JsonSchema::assert('RelationManager', $json);

        $fixture = $this->fixtureFirstRelation('page.shop-product-tags.json');
        $this->assertEquals($fixture, json_decode($json, true));
    }

    public function test_relation_dynamic_empty_action_matches_view_fixture_and_overrides_static(): void
    {
        $relation = BelongsToManyRelation::make('tags', 'tags', 'App\\Resources\\TagResource', 'name')
            ->title('Nhãn')
            ->table(static fn (Table $t): Table => $t
                ->columns([
                    new TextColumn(name: 'name', label: 'Tên nhãn', sortable: true, searchable: true),
                    new TextColumn(name: 'slug', label: 'Định danh', mono: true),
                ])
                ->defaultSort('name', SortDirection::Asc)
                ->emptyState('Sản phẩm chưa có nhãn', 'Gắn nhãn để lọc sản phẩm nhanh hơn.')
                ->emptyAction('Tĩnh cũ', '/admin/static-fallback'))
            ->emptyAction('Xem danh sách nhãn', static fn (object $parent): ?string => $parent->url ?? null);

        $table = $relation->buildTable();
        $relation->validate('products', $table);

        $meta = new ResourceMeta(slug: 'tags', label: 'Nhãn', singular_label: 'nhãn');
        $can = new RelationCan(create: false, attach: false, detach: false);

        // Dynamic valid URL overrides static emptyAction and matches fixture.
        $schemaValid = $relation->toSchema(
            resource: $meta,
            can: $can,
            table: $table,
            defaultIcon: Icon::Tag,
            parentRecord: (object) ['url' => '/admin/tags'],
        );
        $jsonValid = Json::encode($schemaValid);
        JsonSchema::assert('RelationManager', $jsonValid);
        $this->assertEquals($this->fixtureFirstRelation('page.shop-products-view-tags-empty-action.json'), json_decode($jsonValid, true));

        // Empty URL from closure omits empty_state.action (even overriding static action).
        $schemaEmpty = $relation->toSchema(
            resource: $meta,
            can: $can,
            table: $table,
            defaultIcon: Icon::Tag,
            parentRecord: (object) ['url' => ''],
        );
        $this->assertNull($schemaEmpty->table->empty_state?->action);

        // Unsafe URL from closure omits empty_state.action.
        $schemaUnsafe = $relation->toSchema(
            resource: $meta,
            can: $can,
            table: $table,
            defaultIcon: Icon::Tag,
            parentRecord: (object) ['url' => '//evil.example'],
        );
        $this->assertNull($schemaUnsafe->table->empty_state?->action);
    }

    public function test_relation_rejects_invalid_configurations(): void
    {
        $validTable = Table::make()->column(new TextColumn(name: 'name', label: 'Tên'));
        $emptyStateTable = Table::make()
            ->column(new TextColumn(name: 'name', label: 'Tên'))
            ->emptyState('Trống');

        // Invalid slug name.
        $this->assertValidationFails(
            static fn () => HasManyRelation::make('Customer_Orders', 'App\\OrderResource', 'customer_id')->validate('customers', $validTable),
            'slug',
        );

        // Empty title.
        $this->assertValidationFails(
            static fn () => HasManyRelation::make('orders', 'App\\OrderResource', 'customer_id')->title('   ')->validate('customers', $validTable),
            'title',
        );

        // HiddenOnEdit without parent Infolist.
        $this->assertValidationFails(
            static fn () => HasManyRelation::make('orders', 'App\\OrderResource', 'customer_id')
                ->hiddenOnEdit()
                ->validate('customers', $validTable, parentHasInfolist: false),
            'no Infolist',
        );

        // HasMany form contains parent foreign key.
        $this->assertValidationFails(
            static fn () => HasManyRelation::make('orders', 'App\\OrderResource', 'customer_id')
                ->validateFormFieldNames(['code', 'customer_id'], 'customers'),
            'customer_id',
        );

        // BelongsToMany empty pivot relation.
        $this->assertValidationFails(
            static fn () => BelongsToManyRelation::make('tags', '  ', 'App\\TagResource')->validate('products', $validTable),
            'pivot relation',
        );

        // Dynamic emptyAction without emptyState on relation table.
        $this->assertValidationFails(
            static fn () => HasManyRelation::make('orders', 'App\\OrderResource', 'customer_id')
                ->emptyAction('Đi', static fn (): string => '/admin/orders')
                ->validate('customers', $validTable),
            'requires emptyState',
        );

        // Dynamic emptyAction empty label.
        $this->assertValidationFails(
            static fn () => HasManyRelation::make('orders', 'App\\OrderResource', 'customer_id')
                ->emptyAction('', static fn (): string => '/admin/orders')
                ->validate('customers', $emptyStateTable),
            '1 to 60 characters',
        );

        // Dynamic emptyAction label over 60 chars.
        $this->assertValidationFails(
            static fn () => BelongsToManyRelation::make('tags', 'tags', 'App\\TagResource')
                ->emptyAction(str_repeat('a', 61), static fn (): string => '/admin/tags')
                ->validate('products', $emptyStateTable),
            '1 to 60 characters',
        );
    }

    private function assertValidationFails(callable $fn, string $expected): void
    {
        try {
            $fn();
            $this->fail("Expected InvalidArgumentException containing '{$expected}'");
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString($expected, $e->getMessage());
        }
    }

    /** @return array<string, mixed> */
    private function fixtureFirstRelation(string $filename): array
    {
        $raw = file_get_contents(JsonSchema::schemaDirectory().'/fixtures/'.$filename);
        $this->assertIsString($raw);
        /** @var array{relations: list<array<string, mixed>>} $doc */
        $doc = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);

        return $doc['relations'][0];
    }
}
