<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Product;
use App\Models\User;
use App\Tinoleaf\Admin\Resources\CategoryResource;
use App\Tinoleaf\Admin\Resources\CustomerResource;
use App\Tinoleaf\Admin\Resources\OrderResource;
use App\Tinoleaf\Admin\Resources\ProductResource;
use App\Tinoleaf\Admin\Resources\StaffResource;
use App\Tinoleaf\Admin\Resources\TagResource;
use App\Tinoleaf\Warehouse\Resources\PreparingOrderResource;
use App\Tinoleaf\Warehouse\Resources\StockResource;
use Carbon\CarbonTimeZone;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;
use Tinoleaf\Actions\Action;
use Tinoleaf\Actions\ActionContext;
use Tinoleaf\Forms\Form;
use Tinoleaf\Forms\OptionsContext;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Relations\RelationManager;
use Tinoleaf\Resource as TinoleafResource;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\Locale;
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

    public function test_product_option_group_codes_and_dependent_options_work(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);

        $stamped = ProductResource::assignOptionGroupCodes([
            [
                'name' => 'Kích cỡ',
                'display' => 'buttons',
                'values' => [
                    ['label' => '16cm'],
                    ['code' => 'v_3', 'label' => '20cm'],
                ],
            ],
            [
                'code' => 'g_2',
                'name' => 'Vị kem',
                'display' => 'dropdown',
                'values' => [
                    ['label' => 'Dâu'],
                ],
            ],
        ]);

        $this->assertNotNull($stamped);
        $this->assertSame('g_3', $stamped[0]['code']);
        $this->assertSame('v_4', $stamped[0]['values'][0]['code']);
        $this->assertSame('v_3', $stamped[0]['values'][1]['code']);
        $this->assertSame('g_2', $stamped[1]['code']);
        $this->assertSame('v_5', $stamped[1]['values'][0]['code']);

        $oc = new OptionsContext(
            user: $admin,
            locale: Locale::Vi,
            form: ['option_groups' => $stamped],
            item: ['show_if_group' => 'g_3'],
            itemIndex: [1],
        );

        $preceding = ProductResource::precedingOptionGroups($oc);
        $this->assertCount(1, $preceding);
        $this->assertSame('g_3', $preceding[0]->value);
        $this->assertSame('Kích cỡ', $preceding[0]->label);

        $values = ProductResource::selectedGroupValues($oc);
        $this->assertCount(2, $values);
        $this->assertSame('v_4', $values[0]->value);
        $this->assertSame('16cm', $values[0]->label);
    }

    public function test_product_draft_description_action_fills_form(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $category = Category::factory()->create(['name' => 'Bánh kem']);
        $product = Product::factory()->create([
            'category_id' => $category->id,
            'name' => 'Bánh kem dâu',
        ]);

        /** @var Action $draftAction */
        $draftAction = ProductResource::headerActions()[0];
        $handler = $draftAction->getHandle();
        $this->assertNotNull($handler);

        $outcome = $handler(new ActionContext($admin, Locale::Vi, new CarbonTimeZone('Asia/Ho_Chi_Minh')), $product, []);
        $this->assertSame('Đã điền mô tả mẫu', $outcome->getTitle());
        $this->assertSame(
            'Bánh kem dâu thuộc danh mục Bánh kem — làm mới mỗi ngày từ nguyên liệu chọn lọc tại Tiệm bánh Lá.',
            $outcome->getFillForm()['description'] ?? null,
        );
    }

    public function test_category_delete_refuses_when_products_exist_and_reorder_checks_visibility(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $category = Category::factory()->create(['name' => 'Bánh kem']);
        $visible = Product::factory()->create(['category_id' => $category->id, 'is_visible' => true]);
        $hidden = Product::factory()->create(['category_id' => $category->id, 'is_visible' => false]);

        try {
            CategoryResource::deleteRecord($category, $admin);
            $this->fail('Expected 409 HttpException when category still has products.');
        } catch (HttpException $e) {
            $this->assertSame(409, $e->getStatusCode());
            $this->assertStringContainsString('Danh mục Bánh kem còn 2 sản phẩm', $e->getMessage());
        }

        // Hidden before visible triggers ValidationException on keys.
        $relation = CategoryResource::relations()[0];
        $relTable = $relation->buildTable();
        $beforeReorder = $relTable->getBeforeReorder();
        $this->assertNotNull($beforeReorder);

        $beforeReorder($admin, new EloquentCollection([$visible, $hidden]));

        $this->expectException(ValidationException::class);
        $beforeReorder($admin, new EloquentCollection([$hidden, $visible]));
    }
}
