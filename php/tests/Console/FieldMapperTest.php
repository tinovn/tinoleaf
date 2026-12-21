<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Console;

use Tinoleaf\Console\Support\ColumnMapping;
use Tinoleaf\Console\Support\ColumnType;
use Tinoleaf\Console\Support\FieldKind;
use Tinoleaf\Console\Support\FieldMapper;
use Tinoleaf\Console\Support\InputType;
use Tinoleaf\Console\Support\InspectedColumn;
use Tinoleaf\Console\Support\InspectedModel;
use Tinoleaf\Console\Support\ModelInspector;
use Tinoleaf\Tests\Console\Fixtures\Author;
use Tinoleaf\Tests\Console\Fixtures\Category;
use Tinoleaf\Tests\Console\Fixtures\Customer;
use Tinoleaf\Tests\Console\Fixtures\FallbackTitleModel;
use Tinoleaf\Tests\Console\Fixtures\Metric;
use Tinoleaf\Tests\Console\Fixtures\OddModel;
use Tinoleaf\Tests\Console\Fixtures\Order;
use Tinoleaf\Tests\Console\Fixtures\Product;
use Tinoleaf\Tests\Console\Fixtures\SchemaHelper;
use Tinoleaf\Tests\Console\Fixtures\User;

/**
 * Ports go/internal/commands/modelparse/mapping_test.go.
 */
final class FieldMapperTest extends ConsoleTestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        SchemaHelper::createShopTables();
        SchemaHelper::createOddTables();
    }

    public function test_maps_shop_models(): void
    {
        $product = ModelInspector::inspect(Product::class);
        $this->assertEquals(
            new ColumnMapping(input: InputType::SelectRelation, column: ColumnType::TextRelation),
            FieldMapper::map($product, $product->column('category_id')),
        );
        $this->assertEquals(
            new ColumnMapping(input: InputType::Text, column: ColumnType::Text, searchable: true),
            FieldMapper::map($product, $product->column('name')),
        );
        $this->assertEquals(
            new ColumnMapping(input: InputType::Text, column: ColumnType::Text, searchable: true, unique: true),
            FieldMapper::map($product, $product->column('sku')),
        );
        $this->assertEquals(
            new ColumnMapping(input: InputType::Money, column: ColumnType::Money),
            FieldMapper::map($product, $product->column('price')),
        );
        $this->assertEquals(
            new ColumnMapping(input: InputType::Money, column: ColumnType::Money),
            FieldMapper::map($product, $product->column('compare_price')),
        );
        $this->assertEquals(
            new ColumnMapping(input: InputType::Number, column: ColumnType::Number),
            FieldMapper::map($product, $product->column('stock')),
        );
        $this->assertEquals(
            new ColumnMapping(input: InputType::Toggle, column: ColumnType::Toggle),
            FieldMapper::map($product, $product->column('is_visible')),
        );
        $this->assertEquals(
            new ColumnMapping(input: InputType::Textarea, column: ColumnType::None, maxLength: 10000),
            FieldMapper::map($product, $product->column('description')),
        );

        $order = ModelInspector::inspect(Order::class);
        $this->assertEquals(
            new ColumnMapping(input: InputType::Text, column: ColumnType::Text, searchable: true, unique: true),
            FieldMapper::map($order, $order->column('code')),
        );
        $this->assertEquals(
            new ColumnMapping(input: InputType::SelectRelation, column: ColumnType::TextRelation),
            FieldMapper::map($order, $order->column('customer_id')),
        );
        $this->assertEquals(
            new ColumnMapping(input: InputType::Money, column: ColumnType::Money),
            FieldMapper::map($order, $order->column('total')),
        );
        $this->assertEquals(
            new ColumnMapping(skip: 'kiểu OrderStatus chưa hỗ trợ'),
            FieldMapper::map($order, $order->column('status')),
        );
        $this->assertEquals(
            new ColumnMapping(input: InputType::DateTime, column: ColumnType::Date),
            FieldMapper::map($order, $order->column('placed_at')),
        );
    }

    public function test_maps_odd_model(): void
    {
        $odd = ModelInspector::inspect(OddModel::class);

        $this->assertEquals(
            new ColumnMapping(input: InputType::Date, column: ColumnType::Date),
            FieldMapper::map($odd, $odd->column('due_on')),
        );
        $this->assertEquals(
            new ColumnMapping(input: InputType::DateTime, column: ColumnType::Date),
            FieldMapper::map($odd, $odd->column('published_at')),
        );
        $this->assertEquals(
            new ColumnMapping(input: InputType::Number, column: ColumnType::Number),
            FieldMapper::map($odd, $odd->column('float_price')),
        );
        $this->assertEquals(
            new ColumnMapping(input: InputType::Money, column: ColumnType::Money),
            FieldMapper::map($odd, $odd->column('fee_vnd')),
        );
        $this->assertEquals(
            new ColumnMapping(input: InputType::Money, column: ColumnType::Money),
            FieldMapper::map($odd, $odd->column('amount')),
        );
        $this->assertEquals(
            new ColumnMapping(input: InputType::Money, column: ColumnType::Money),
            FieldMapper::map($odd, $odd->column('shipping_amount')),
        );
        $this->assertEquals(
            new ColumnMapping(input: InputType::Money, column: ColumnType::Money),
            FieldMapper::map($odd, $odd->column('grand_total')),
        );
        $this->assertEquals(
            new ColumnMapping(input: InputType::Number, column: ColumnType::Number),
            FieldMapper::map($odd, $odd->column('vnd')),
        );
        $this->assertEquals(
            new ColumnMapping(input: InputType::Textarea, column: ColumnType::None, maxLength: 10000),
            FieldMapper::map($odd, $odd->column('notes')),
        );
        $this->assertEquals(
            new ColumnMapping(input: InputType::Textarea, column: ColumnType::None, maxLength: 10000),
            FieldMapper::map($odd, $odd->column('body')),
        );
        $this->assertEquals(
            new ColumnMapping(input: InputType::SelectRelation, column: ColumnType::TextRelation),
            FieldMapper::map($odd, $odd->column('creator_id')),
        );
        // Custom owner_key relation falls back to plain text input.
        $this->assertEquals(
            new ColumnMapping(input: InputType::Text, column: ColumnType::Text),
            FieldMapper::map($odd, $odd->column('reviewer_email')),
        );
        $this->assertNotSame('', FieldMapper::map($odd, $odd->column('meta'))->skip);
        $this->assertNotSame('', FieldMapper::map($odd, $odd->column('raw_bytes'))->skip);
    }

    public function test_map_rules_exhaustive(): void
    {
        foreach (['description', 'content', 'body', 'note', 'notes', 'summary', 'bio', 'address', 'details'] as $col) {
            $got = FieldMapper::map(null, new InspectedColumn($col, FieldKind::String, 'text'));
            $this->assertEquals(
                new ColumnMapping(input: InputType::Textarea, column: ColumnType::None, maxLength: 10000),
                $got,
                "textarea {$col}",
            );
        }

        $searchableCases = [
            'name' => false,
            'title' => false,
            'label' => false,
            'code' => true,
            'sku' => true,
            'email' => true,
            'slug' => true,
        ];
        foreach ($searchableCases as $col => $unique) {
            $got = FieldMapper::map(null, new InspectedColumn($col, FieldKind::String, 'varchar'));
            $this->assertEquals(
                new ColumnMapping(input: InputType::Text, column: ColumnType::Text, searchable: true, unique: $unique),
                $got,
                "searchable {$col}",
            );
        }

        foreach (['price', 'amount', 'total', 'unit_price', 'tax_amount', 'sub_total', 'fee_vnd'] as $col) {
            $intGot = FieldMapper::map(null, new InspectedColumn($col, FieldKind::Int, 'bigint'));
            $this->assertEquals(
                new ColumnMapping(input: InputType::Money, column: ColumnType::Money),
                $intGot,
                "money int {$col}",
            );
            $floatGot = FieldMapper::map(null, new InspectedColumn($col, FieldKind::Float, 'double'));
            $this->assertEquals(
                new ColumnMapping(input: InputType::Number, column: ColumnType::Number),
                $floatGot,
                "float {$col}",
            );
        }
    }

    public function test_title_column_priority_and_fallback(): void
    {
        $this->assertSame('name', FieldMapper::titleColumn(ModelInspector::inspect(Category::class))?->name);
        $this->assertSame('name', FieldMapper::titleColumn(ModelInspector::inspect(Customer::class))?->name);
        $this->assertSame('name', FieldMapper::titleColumn(ModelInspector::inspect(Product::class))?->name);
        $this->assertSame('code', FieldMapper::titleColumn(ModelInspector::inspect(Order::class))?->name);
        $this->assertSame('name', FieldMapper::titleColumn(ModelInspector::inspect(User::class))?->name);
        // Author has title + email -> title beats email.
        $this->assertSame('title', FieldMapper::titleColumn(ModelInspector::inspect(Author::class))?->name);
        // Metric has no string columns -> null even with fallback.
        $this->assertNull(FieldMapper::titleColumn(ModelInspector::inspect(Metric::class), allowFallback: true));
        // Fallback skips hidden password and sensitive api_token, picking phone.
        $fallback = ModelInspector::inspect(FallbackTitleModel::class);
        $this->assertNull(FieldMapper::titleColumn($fallback, allowFallback: false));
        $this->assertSame('phone', FieldMapper::titleColumn($fallback, allowFallback: true)?->name);
        $this->assertNull(FieldMapper::titleColumn(null, allowFallback: true));

        // Synthetic model: skips non-string name, prefers sku over slug.
        $synthetic = new InspectedModel(
            className: Category::class,
            shortName: 'Synthetic',
            table: 'synthetics',
            primaryKey: 'id',
            usesSoftDeletes: false,
            deletedAtColumn: null,
            columns: [
                new InspectedColumn('name', FieldKind::Int, 'integer'),
                new InspectedColumn('slug', FieldKind::String, 'varchar'),
                new InspectedColumn('sku', FieldKind::String, 'varchar'),
            ],
        );
        $this->assertSame('sku', FieldMapper::titleColumn($synthetic)?->name);
    }
}
