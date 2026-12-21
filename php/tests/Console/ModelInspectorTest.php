<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Console;

use Illuminate\Database\Eloquent\Model;
use InvalidArgumentException;
use RuntimeException;
use stdClass;
use Tinoleaf\Console\Support\FieldKind;
use Tinoleaf\Console\Support\ModelInspector;
use Tinoleaf\Tests\Console\Fixtures\Author;
use Tinoleaf\Tests\Console\Fixtures\Category;
use Tinoleaf\Tests\Console\Fixtures\Customer;
use Tinoleaf\Tests\Console\Fixtures\Metric;
use Tinoleaf\Tests\Console\Fixtures\OddModel;
use Tinoleaf\Tests\Console\Fixtures\Order;
use Tinoleaf\Tests\Console\Fixtures\OrderStatus;
use Tinoleaf\Tests\Console\Fixtures\Product;
use Tinoleaf\Tests\Console\Fixtures\SchemaHelper;
use Tinoleaf\Tests\Console\Fixtures\User;

/**
 * Ports go/internal/commands/modelparse/modelparse_test.go for Eloquent Reflection + Schema::getColumns.
 */
final class ModelInspectorTest extends ConsoleTestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        SchemaHelper::createShopTables();
        SchemaHelper::createOddTables();
    }

    public function test_inspects_shop_models(): void
    {
        $product = ModelInspector::inspect(Product::class);
        $this->assertSame('Product', $product->shortName);
        $this->assertSame('products', $product->table);
        $this->assertSame('id', $product->primaryKey);
        $this->assertFalse($product->usesSoftDeletes);
        $this->assertNull($product->deletedAtColumn);
        $this->assertSame(FieldKind::Int, $product->column('id')?->kind);
        $this->assertTrue($product->column('id')?->primaryKey);
        $this->assertSame(FieldKind::Int, $product->column('price')?->kind);
        $this->assertTrue($product->column('compare_price')?->nullable);
        $this->assertTrue($product->column('stock')?->hasDefault);
        $this->assertSame(FieldKind::Bool, $product->column('is_visible')?->kind);
        $this->assertTrue($product->column('description')?->nullable);

        $order = ModelInspector::inspect(Order::class);
        $this->assertSame('orders', $order->table);
        $this->assertSame(FieldKind::Other, $order->column('status')?->kind);
        $this->assertSame('OrderStatus', $order->column('status')?->rawType);
        $this->assertSame(FieldKind::DateTime, $order->column('placed_at')?->kind);

        $customer = ModelInspector::inspect(Customer::class);
        $this->assertSame('customers', $customer->table);
        $this->assertTrue($customer->column('phone')?->nullable);
        $this->assertTrue($customer->column('tier')?->hasDefault);

        $category = ModelInspector::inspect(Category::class);
        $this->assertSame('categories', $category->table);
        $this->assertSame([], $category->belongsTo);

        $user = ModelInspector::inspect(User::class);
        $this->assertSame('users', $user->table);
        $this->assertTrue($user->column('password')?->hidden);
        $this->assertTrue($user->column('remember_token')?->hidden);
        $this->assertFalse($user->column('email')?->hidden);
        $this->assertSame(FieldKind::Bool, $user->column('is_admin')?->kind);
        $this->assertSame(FieldKind::DateTime, $user->column('email_verified_at')?->kind);
    }

    public function test_inspects_belongs_to_foreign_keys(): void
    {
        $product = ModelInspector::inspect(Product::class);
        $rel = $product->belongsToForForeignKey('category_id');
        $this->assertNotNull($rel);
        $this->assertSame('category', $rel->methodName);
        $this->assertSame(Category::class, $rel->relatedClass);
        $this->assertSame('Category', $rel->relatedShortName);
        $this->assertSame('categories', $rel->relatedTable);
        $this->assertSame('id', $rel->relatedPrimaryKey);
        $this->assertFalse($rel->usesCustomOwnerKey);

        $order = ModelInspector::inspect(Order::class);
        $custRel = $order->belongsToForForeignKey('customer_id');
        $this->assertNotNull($custRel);
        $this->assertSame(Customer::class, $custRel->relatedClass);
        $this->assertFalse($custRel->usesCustomOwnerKey);
    }

    public function test_inspects_odd_model_with_soft_deletes_custom_key_casts_and_relations(): void
    {
        $odd = ModelInspector::inspect(OddModel::class);

        $this->assertSame('odd_items', $odd->table);
        $this->assertSame('item_id', $odd->primaryKey);
        $this->assertTrue($odd->usesSoftDeletes);
        $this->assertSame('deleted_at', $odd->deletedAtColumn);
        $this->assertTrue($odd->column('item_id')?->primaryKey);
        $this->assertTrue($odd->column('secret_note')?->hidden);
        $this->assertSame(FieldKind::Date, $odd->column('due_on')?->kind);
        $this->assertSame(FieldKind::DateTime, $odd->column('published_at')?->kind);
        $this->assertSame(FieldKind::Float, $odd->column('rating')?->kind);
        $this->assertSame(FieldKind::Other, $odd->column('status')?->kind);
        $this->assertSame('OrderStatus', $odd->column('status')?->rawType);
        $this->assertSame(FieldKind::Other, $odd->column('meta')?->kind);
        $this->assertSame('array', $odd->column('meta')?->rawType);
        $this->assertSame(FieldKind::Other, $odd->column('raw_bytes')?->kind);
        $this->assertSame(FieldKind::Bool, $odd->column('published')?->kind);

        $authorRel = $odd->belongsToForForeignKey('creator_id');
        $this->assertNotNull($authorRel);
        $this->assertSame(Author::class, $authorRel->relatedClass);
        $this->assertFalse($authorRel->usesCustomOwnerKey);

        $reviewerRel = $odd->belongsToForForeignKey('reviewer_email');
        $this->assertNotNull($reviewerRel);
        $this->assertSame(Author::class, $reviewerRel->relatedClass);
        $this->assertSame('email', $reviewerRel->ownerKey);
        $this->assertTrue($reviewerRel->usesCustomOwnerKey);

        $metricRel = $odd->belongsToForForeignKey('metric_id');
        $this->assertNotNull($metricRel);
        $this->assertSame(Metric::class, $metricRel->relatedClass);
    }

    public function test_errors_on_invalid_or_missing_models_and_tables(): void
    {
        $this->assertNull(ModelInspector::inspectOrNull('App\\Models\\DoesNotExist'));
        $this->assertNull(ModelInspector::inspectOrNull(OrderStatus::class));
        $this->assertNull(ModelInspector::inspectOrNull(stdClass::class));
        $this->assertNull(ModelInspector::inspectOrNull(Model::class));

        $this->expectException(InvalidArgumentException::class);
        ModelInspector::inspect(OrderStatus::class);
    }

    public function test_errors_when_table_is_missing(): void
    {
        $model = new class extends Model
        {
            protected $table = 'nonexistent_table_xyz';
        };

        $this->expectException(RuntimeException::class);
        ModelInspector::inspect($model::class);
    }
}
