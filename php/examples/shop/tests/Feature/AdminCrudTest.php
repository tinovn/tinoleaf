<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Customer;
use App\Models\Order;
use App\Models\Product;
use App\Tinoleaf\Admin\Resources\CategoryResource;
use App\Tinoleaf\Admin\Resources\CustomerResource;
use App\Tinoleaf\Admin\Resources\OrderResource;
use App\Tinoleaf\Admin\Resources\ProductResource;
use App\Tinoleaf\Admin\Resources\StaffResource;
use App\Tinoleaf\Admin\Resources\TagResource;
use App\Tinoleaf\Warehouse\Resources\PreparingOrderResource;
use App\Tinoleaf\Warehouse\Resources\StockResource;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;
use Tinoleaf\Actions\Action;
use Tinoleaf\Forms\Form;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Relations\RelationManager;
use Tinoleaf\Resource as TinoleafResource;
use Tinoleaf\Schema\Json;
use Tinoleaf\Tables\Table;

final class AdminCrudTest extends TestCase
{
    use RefreshDatabase;

    public function test_all_resources_compile_valid_table_form_infolist_actions_and_relations(): void
    {
        /** @var list<class-string<TinoleafResource>> $resources */
        $resources = [
            ProductResource::class,
            OrderResource::class,
            CustomerResource::class,
            CategoryResource::class,
            TagResource::class,
            StaffResource::class,
            PreparingOrderResource::class,
            StockResource::class,
        ];

        foreach ($resources as $resourceClass) {
            $softDeletes = $resourceClass::softDeleteColumn() !== null;
            $table = $resourceClass::table(Table::make());
            $table->validate($resourceClass::slug(), $softDeletes);
            $decodedTable = Json::decode('Table', Json::encode($table->toSchema($softDeletes, true, true)));
            $this->assertNotEmpty($decodedTable->columns);

            $form = $resourceClass::form(Form::make());
            if (! $form->isEmpty()) {
                $decodedForm = Json::decode('Form', Json::encode($form->toSchema()));
                $this->assertTrue($decodedForm->sections !== [] || $decodedForm->tabs !== []);
            }

            $infolist = $resourceClass::infolist(Infolist::make());
            $schemaInfolist = $infolist->toSchema();
            if ($schemaInfolist !== null) {
                $decodedInfolist = Json::decode('Infolist', Json::encode($schemaInfolist));
                $this->assertNotEmpty($decodedInfolist->sections);
            }

            foreach ($resourceClass::headerActions() as $action) {
                if ($action instanceof Action) {
                    $action->validate($resourceClass::slug());
                    $decodedAction = Json::decode('CustomAction', Json::encode($action->toSchema()));
                    $this->assertSame($action->getName(), $decodedAction->name);
                }
            }

            foreach ($resourceClass::relations() as $relation) {
                if ($relation instanceof RelationManager) {
                    /** @var class-string<TinoleafResource> $childClass */
                    $childClass = $relation->getChildResourceClass();
                    $relation->validate(
                        $resourceClass::slug(),
                        $relation->buildTable($childClass::table(Table::make())),
                        $schemaInfolist !== null,
                    );
                    $this->assertNotSame('', $relation->getName());
                }
            }
        }
    }

    public function test_admin_reads_seeded_rows_schemas_and_options(): void
    {
        $this->seed(DatabaseSeeder::class);
        $admin = $this->createAdmin();

        $waitingOrders = Order::query()->where('status', Order::STATUS_NEW)->count();

        $dashRes = $this->actingAs($admin)->getJson('/admin/_schema?page=')->assertOk();
        $this->assertSchema('Page', $dashRes);
        $foundBadge = false;
        foreach ($dashRes->json('navigation') as $group) {
            foreach ($group['items'] as $item) {
                if ($item['page'] === 'orders') {
                    $foundBadge = true;
                    $this->assertSame($waitingOrders, $item['badge'] ?? null);
                }
            }
        }
        $this->assertTrue($foundBadge, 'orders navigation item not found in dashboard schema');

        foreach (['products', 'categories', 'customers', 'orders'] as $slug) {
            $listSchema = $this->actingAs($admin)->getJson("/admin/_schema?page={$slug}")->assertOk();
            $this->assertSchema('Page', $listSchema);
            $createSchema = $this->actingAs($admin)->getJson("/admin/_schema?page={$slug}/create")->assertOk();
            $this->assertSchema('Page', $createSchema);
        }

        $wantTotals = [
            'products' => 60,
            'categories' => 6,
            'customers' => 150,
            'orders' => 300,
        ];
        foreach ($wantTotals as $slug => $wantTotal) {
            $res = $this->actingAs($admin)->getJson("/admin/_rows/{$slug}")->assertOk();
            $this->assertSchema('Rows', $res);
            $this->assertSame($wantTotal, $res->json('total'));
        }

        foreach (['/admin/_options/products/category_id', '/admin/_options/orders/customer_id'] as $path) {
            $res = $this->actingAs($admin)->getJson($path)->assertOk();
            $this->assertSchema('Options', $res);
        }

        $hiddenRes = $this->actingAs($admin)->getJson('/admin/_rows/products?filter[is_visible]=false')->assertOk();
        $this->assertSchema('Rows', $hiddenRes);
        $this->assertSame(3, $hiddenRes->json('total'));
    }

    // docs:start products-test

    public function test_admin_manages_products(): void
    {
        $admin = $this->createAdmin();
        $cakes = $this->createCategory('Bánh kem', 'banh-kem');
        $breads = $this->createCategory('Bánh mì', 'banh-mi');
        $this->createProduct($cakes, 'Bánh kem dâu', 'BK-0142', 390_000, 10);
        $this->createProduct($breads, 'Bánh mì bơ tỏi', 'BM-0031', 45_000, 10);

        // Search by SKU and filter by category.
        $found = $this->actingAs($admin)->getJson('/admin/_rows/products?q=bm-0031')->assertOk();
        $this->assertSchema('Rows', $found);
        $this->assertSame(1, $found->json('total'));
        $this->assertSame('Bánh mì bơ tỏi', $found->json('data.0.name'));

        $filtered = $this->actingAs($admin)
            ->getJson("/admin/_rows/products?filter[category_id]={$cakes->id}")
            ->assertOk();
        $this->assertSchema('Rows', $filtered);
        $this->assertSame(1, $filtered->json('total'));

        // Validation: missing required fields, duplicate SKU, negative price.
        $missing = $this->actingAs($admin)->postJson('/admin/_records/products', [], [], JSON_FORCE_OBJECT)->assertStatus(422);
        $this->assertValidationField($missing, 'name');
        $this->assertValidationField($missing, 'sku');
        $this->assertValidationField($missing, 'price');
        $this->assertValidationField($missing, 'category_id');

        $taken = $this->actingAs($admin)->postJson('/admin/_records/products', [
            'name' => 'Bánh mới',
            'sku' => 'BK-0142',
            'price' => 100_000,
            'category_id' => $cakes->id,
        ])->assertStatus(422);
        $this->assertValidationMessage($taken, 'sku', 'SKU đã có, hãy dùng giá trị khác.');

        $negative = $this->actingAs($admin)->postJson('/admin/_records/products', [
            'name' => 'Bánh lỗi',
            'sku' => 'BK-0999',
            'price' => -1,
            'category_id' => $cakes->id,
        ])->assertStatus(422);
        $this->assertValidationField($negative, 'price');

        // Create leaving stock and is_visible out applies defaults (0, true).
        $created = $this->actingAs($admin)->postJson('/admin/_records/products', [
            'name' => 'Tiramisu hộp',
            'sku' => 'BK-0188',
            'price' => 120_000,
            'category_id' => (string) $cakes->id,
        ])->assertStatus(201);
        $this->assertSchema('Saved', $created);
        $savedKey = (string) $created->json('key');

        $tiramisu = Product::query()->where('sku', 'BK-0188')->firstOrFail();
        $this->assertSame(0, $tiramisu->stock);
        $this->assertTrue($tiramisu->is_visible);

        $path = "/admin/_records/products/{$savedKey}";
        $gotRecord = $this->actingAs($admin)->getJson($path)->assertOk();
        $this->assertSchema('Record', $gotRecord);
        $this->assertSame('Bánh kem', $gotRecord->json('labels.category_id'));

        // Partial update changes only sent fields and keeps unsent ones.
        $patched = $this->actingAs($admin)->patchJson($path, [
            'price' => 125_000,
            'is_visible' => false,
        ])->assertOk();
        $this->assertSchema('Saved', $patched);

        $reloaded = Product::query()->findOrFail($tiramisu->id);
        $this->assertSame(125_000, $reloaded->price);
        $this->assertFalse($reloaded->is_visible);
        $this->assertSame('Tiramisu hộp', $reloaded->name);
        $this->assertSame('BK-0188', $reloaded->sku);

        // Updating with the record's own SKU succeeds; another product's SKU fails 422.
        $ownSku = $this->actingAs($admin)->patchJson($path, ['sku' => 'BK-0188'])->assertOk();
        $this->assertSchema('Saved', $ownSku);

        $dupSku = $this->actingAs($admin)->patchJson($path, ['sku' => 'BK-0142'])->assertStatus(422);
        $this->assertValidationField($dupSku, 'sku');

        // Delete moves the record to the trash; force delete then removes it for good.
        $this->actingAs($admin)->deleteJson($path)->assertNoContent();
        $trashed = Product::withTrashed()->findOrFail($tiramisu->id);
        $this->assertNotNull($trashed->deleted_at);

        $this->actingAs($admin)
            ->postJson('/admin/_action/products/force_delete', ['key' => (string) $tiramisu->id])
            ->assertOk();
        $this->assertNull(Product::withTrashed()->find($tiramisu->id));
    }

    // docs:end

    public function test_admin_manages_categories(): void
    {
        $admin = $this->createAdmin();
        $cakes = $this->createCategory('Bánh kem', 'banh-kem');
        $this->createProduct($cakes, 'Bánh kem dâu', 'BK-0142', 390_000, 10);

        $rowsRes = $this->actingAs($admin)->getJson('/admin/_rows/categories')->assertOk();
        $this->assertSchema('Rows', $rowsRes);

        $missing = $this->actingAs($admin)->postJson('/admin/_records/categories', [], [], JSON_FORCE_OBJECT)->assertStatus(422);
        $this->assertValidationField($missing, 'name');
        $this->assertValidationField($missing, 'slug');

        $badSlug = $this->actingAs($admin)->postJson('/admin/_records/categories', [
            'name' => 'Đồ uống',
            'slug' => 'Đồ uống',
        ])->assertStatus(422);
        $this->assertValidationField($badSlug, 'slug');

        $upperSlug = $this->actingAs($admin)->postJson('/admin/_records/categories', [
            'name' => 'Đồ uống',
            'slug' => 'Do-Uong',
        ])->assertStatus(422);
        $this->assertValidationField($upperSlug, 'slug');

        $created = $this->actingAs($admin)->postJson('/admin/_records/categories', [
            'name' => 'Theo mùa',
            'slug' => 'theo-mua',
        ])->assertStatus(201);
        $this->assertSchema('Saved', $created);
        $savedKey = (string) $created->json('key');

        $dup = $this->actingAs($admin)->postJson('/admin/_records/categories', [
            'name' => 'Trùng đường dẫn',
            'slug' => 'theo-mua',
        ])->assertStatus(422);
        $this->assertValidationField($dup, 'slug');

        $emptyPath = "/admin/_records/categories/{$savedKey}";
        $recRes = $this->actingAs($admin)->getJson($emptyPath)->assertOk();
        $this->assertSchema('Record', $recRes);

        $patchRes = $this->actingAs($admin)->patchJson($emptyPath, ['name' => 'Bánh theo mùa'])->assertOk();
        $this->assertSchema('Saved', $patchRes);

        $reloaded = Category::query()->findOrFail((int) $savedKey);
        $this->assertSame('Bánh theo mùa', $reloaded->name);
        $this->assertSame('theo-mua', $reloaded->slug);

        $ownSlug = $this->actingAs($admin)->patchJson($emptyPath, ['slug' => 'theo-mua'])->assertOk();
        $this->assertSchema('Saved', $ownSlug);

        $otherSlug = $this->actingAs($admin)->patchJson($emptyPath, ['slug' => 'banh-kem'])->assertStatus(422);
        $this->assertValidationField($otherSlug, 'slug');

        $refused = $this->actingAs($admin)
            ->deleteJson("/admin/_records/categories/{$cakes->id}")
            ->assertStatus(409);
        $this->assertSchema('Error', $refused);
        $this->assertStringContainsString('còn 1 sản phẩm', (string) $refused->json('message'));
        $this->assertNotNull(Category::query()->find($cakes->id));

        $this->actingAs($admin)->deleteJson($emptyPath)->assertNoContent();
        $this->assertNull(Category::query()->find((int) $savedKey));
    }

    public function test_admin_manages_customers(): void
    {
        $admin = $this->createAdmin();
        $existing = Customer::factory()->create();

        $rowsRes = $this->actingAs($admin)->getJson('/admin/_rows/customers')->assertOk();
        $this->assertSchema('Rows', $rowsRes);

        $missing = $this->actingAs($admin)->postJson('/admin/_records/customers', [], [], JSON_FORCE_OBJECT)->assertStatus(422);
        $this->assertValidationField($missing, 'name');
        $this->assertValidationField($missing, 'email');
        $this->assertValidationField($missing, 'tier');

        $badInput = $this->actingAs($admin)->postJson('/admin/_records/customers', [
            'name' => 'Khách lỗi',
            'email' => 'not-an-email',
            'tier' => 'gold',
        ])->assertStatus(422);
        $this->assertValidationField($badInput, 'email');
        $this->assertValidationField($badInput, 'tier');

        $dupEmail = $this->actingAs($admin)->postJson('/admin/_records/customers', [
            'name' => 'Trùng email',
            'email' => $existing->email,
            'tier' => 'regular',
        ])->assertStatus(422);
        $this->assertValidationField($dupEmail, 'email');

        $created = $this->actingAs($admin)->postJson('/admin/_records/customers', [
            'name' => 'Lê Minh Anh',
            'email' => 'le.minh.anh@example.vn',
            'phone' => '+84 90 123 4567',
            'tax_code' => '0100109106',
            'id_card' => '079 201 001234',
            'tier' => 'vip',
        ])->assertStatus(201);
        $this->assertSchema('Saved', $created);
        $savedKey = (string) $created->json('key');

        $maskedRows = $this->actingAs($admin)->getJson('/admin/_rows/customers?q='.urlencode('Lê Minh Anh'))->assertOk();
        $this->assertStringContainsString('090***4567', (string) $maskedRows->getContent());
        $this->assertStringContainsString('********1234', (string) $maskedRows->getContent());
        $this->assertStringNotContainsString('0901234567', (string) $maskedRows->getContent());
        $this->assertStringNotContainsString('079201001234', (string) $maskedRows->getContent());

        $path = "/admin/_records/customers/{$savedKey}";
        $recRes = $this->actingAs($admin)->getJson($path)->assertOk();
        $this->assertSchema('Record', $recRes);

        $patchRes = $this->actingAs($admin)->patchJson($path, ['tier' => 'new'])->assertOk();
        $this->assertSchema('Saved', $patchRes);

        $reloaded = Customer::query()->findOrFail((int) $savedKey);
        $this->assertSame('new', $reloaded->tier);
        $this->assertSame('Lê Minh Anh', $reloaded->name);
        $this->assertSame('le.minh.anh@example.vn', $reloaded->email);
        $this->assertSame('0901234567', $reloaded->phone);
        $this->assertSame('0100109106', $reloaded->tax_code);
        $this->assertSame('079201001234', $reloaded->id_card);

        $ownEmail = $this->actingAs($admin)
            ->patchJson($path, ['email' => 'le.minh.anh@example.vn'])
            ->assertOk();
        $this->assertSchema('Saved', $ownEmail);

        $takenEmail = $this->actingAs($admin)
            ->patchJson($path, ['email' => $existing->email])
            ->assertStatus(422);
        $this->assertValidationField($takenEmail, 'email');

        $this->actingAs($admin)->deleteJson($path)->assertNoContent();
        $this->assertNull(Customer::query()->find((int) $savedKey));
    }

    public function test_admin_manages_orders(): void
    {
        $admin = $this->createAdmin();
        $customer = Customer::factory()->create();
        $existing = Order::factory()->create();

        $rowsRes = $this->actingAs($admin)->getJson('/admin/_rows/orders')->assertOk();
        $this->assertSchema('Rows', $rowsRes);

        $missing = $this->actingAs($admin)->postJson('/admin/_records/orders', [], [], JSON_FORCE_OBJECT)->assertStatus(422);
        $this->assertValidationField($missing, 'code');
        $this->assertValidationField($missing, 'items_count');
        $this->assertValidationField($missing, 'total');
        $this->assertValidationField($missing, 'status');
        $this->assertValidationField($missing, 'placed_at');

        $placedAt = '2026-12-14T09:30:00Z';

        $badValues = $this->actingAs($admin)->postJson('/admin/_records/orders', [
            'code' => 'ORD-BAD-01',
            'customer_id' => (string) $customer->id,
            'items_count' => 0,
            'total' => -100,
            'status' => 'unknown',
            'placed_at' => $placedAt,
        ])->assertStatus(422);
        $this->assertValidationField($badValues, 'items_count');
        $this->assertValidationField($badValues, 'total');
        $this->assertValidationField($badValues, 'status');

        $dupCode = $this->actingAs($admin)->postJson('/admin/_records/orders', [
            'code' => $existing->code,
            'customer_id' => (string) $customer->id,
            'items_count' => 2,
            'total' => 250_000,
            'status' => 'new',
            'placed_at' => $placedAt,
        ])->assertStatus(422);
        $this->assertValidationField($dupCode, 'code');

        $created = $this->actingAs($admin)->postJson('/admin/_records/orders', [
            'code' => 'ORD-NEW-01',
            'customer_id' => (string) $customer->id,
            'items_count' => 3,
            'total' => 450_000,
            'status' => 'new',
            'placed_at' => $placedAt,
        ])->assertStatus(201);
        $this->assertSchema('Saved', $created);
        $savedKey = (string) $created->json('key');

        $guestCreated = $this->actingAs($admin)->postJson('/admin/_records/orders', [
            'code' => 'ORD-GUEST-01',
            'customer_id' => null,
            'items_count' => 1,
            'total' => 85_000,
            'status' => 'paid',
            'placed_at' => $placedAt,
        ])->assertStatus(201);
        $this->assertSchema('Saved', $guestCreated);
        $guestOrder = Order::query()->findOrFail((int) $guestCreated->json('key'));
        $this->assertNull($guestOrder->customer_id);

        $path = "/admin/_records/orders/{$savedKey}";
        $recRes = $this->actingAs($admin)->getJson($path)->assertOk();
        $this->assertSchema('Record', $recRes);
        $this->assertSame($customer->name, $recRes->json('labels.customer_id'));

        $patchRes = $this->actingAs($admin)->patchJson($path, ['status' => 'ship'])->assertOk();
        $this->assertSchema('Saved', $patchRes);

        $reloaded = Order::query()->findOrFail((int) $savedKey);
        $this->assertSame(Order::STATUS_SHIP, $reloaded->status);
        $this->assertSame('ORD-NEW-01', $reloaded->code);
        $this->assertSame($customer->id, $reloaded->customer_id);
        $this->assertSame(3, $reloaded->items_count);
        $this->assertSame(450_000, $reloaded->total);

        $ownCode = $this->actingAs($admin)->patchJson($path, ['code' => 'ORD-NEW-01'])->assertOk();
        $this->assertSchema('Saved', $ownCode);

        $takenCode = $this->actingAs($admin)->patchJson($path, ['code' => $existing->code])->assertStatus(422);
        $this->assertValidationField($takenCode, 'code');

        $clearCustomer = $this->actingAs($admin)->patchJson($path, ['customer_id' => null])->assertOk();
        $this->assertSchema('Saved', $clearCustomer);
        $this->assertNull(Order::query()->findOrFail((int) $savedKey)->customer_id);

        $this->actingAs($admin)->deleteJson($path)->assertNoContent();
        $this->assertNull(Order::query()->find((int) $savedKey));
    }

    public function test_admin_product_multi_fields_and_customer_radio_cards(): void
    {
        $admin = $this->createAdmin();
        $cat = $this->createCategory('Bánh kem', 'banh-kem');

        $prodSchema = $this->actingAs($admin)->getJson('/admin/_schema?page=products/create')->assertOk();
        $this->assertSchema('Page', $prodSchema);
        $prodBody = (string) $prodSchema->getContent();
        foreach ([
            '"sections":[]',
            '"tabs":[',
            '"type":"fieldset"',
            '"Giá & Tồn kho"',
            '"type":"tags"',
            '"type":"multi_select"',
            '"type":"checkbox_list"',
        ] as $want) {
            $this->assertStringContainsString($want, $prodBody);
        }

        $custSchema = $this->actingAs($admin)->getJson('/admin/_schema?page=customers/create')->assertOk();
        $this->assertSchema('Page', $custSchema);
        $custBody = (string) $custSchema->getContent();
        $this->assertStringContainsString('"type":"radio"', $custBody);
        $this->assertStringContainsString('"cards":true', $custBody);

        $createRes = $this->actingAs($admin)->postJson('/admin/_records/products', [
            'name' => 'Bánh kem dâu đặc biệt',
            'sku' => 'BK-ARR-PHP-1',
            'price' => 390_000,
            'category_id' => $cat->id,
            'options' => ['Ghi chữ', 'Hộp quà'],
            'allergens' => ['milk', 'egg'],
            'channels' => ['web', 'pos'],
        ])->assertStatus(201);
        $savedKey = (string) $createRes->json('key');
        $path = "/admin/_records/products/{$savedKey}";

        $recRes = $this->actingAs($admin)->getJson($path)->assertOk();
        $this->assertSchema('Record', $recRes);
        $this->assertSame(['Ghi chữ', 'Hộp quà'], $recRes->json('data.options'));
        $this->assertSame(['milk', 'egg'], $recRes->json('data.allergens'));
        $this->assertSame(['web', 'pos'], $recRes->json('data.channels'));

        $this->actingAs($admin)->patchJson($path, ['price' => 410_000])->assertOk();
        $keptRes = $this->actingAs($admin)->getJson($path)->assertOk();
        $this->assertSame(['Ghi chữ', 'Hộp quà'], $keptRes->json('data.options'));

        $this->actingAs($admin)
            ->patchJson($path, ['options' => ['Ghi chữ', 'Hộp quà', 'Đá khô']])
            ->assertOk();
        $updatedRes = $this->actingAs($admin)->getJson($path)->assertOk();
        $this->assertSame(['Ghi chữ', 'Hộp quà', 'Đá khô'], $updatedRes->json('data.options'));

        $tooMany = $this->actingAs($admin)
            ->patchJson($path, ['options' => ['1', '2', '3', '4', '5', '6', '7']])
            ->assertStatus(422);
        $this->assertValidationField($tooMany, 'options');

        $tooLong = $this->actingAs($admin)
            ->patchJson($path, ['options' => [str_repeat('a', 33)]])
            ->assertStatus(422);
        $this->assertSchema('ValidationError', $tooLong);
        $this->assertStringContainsString('"options', (string) $tooLong->getContent());
    }
}
