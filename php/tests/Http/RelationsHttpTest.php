<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Http;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User;
use Illuminate\Log\Events\MessageLogged;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Tinoleaf\Forms\Components\MoneyInput;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Relations\BelongsToManyRelation;
use Tinoleaf\Relations\HasManyRelation;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

/**
 * Ports `go/relations_http_test.go` (7/2 cases), `go/v1_8_reorder_fillform_test.go`
 * (`_relations/.../_reorder`), and `go/v1_10_test.go` (`hiddenOnEdit` + dynamic `emptyAction`).
 */
final class RelationsHttpTest extends TestCase
{
    public const string ADMIN_EMAIL = 'admin@example.vn';

    public const string STAFF_EMAIL = 'staff@example.vn';

    public const string VIEWER_EMAIL = 'viewer@example.vn';

    public const string NO_PARENT_EMAIL = 'noparent@example.vn';

    public const string NO_CHILD_EMAIL = 'nochild@example.vn';

    protected function setUp(): void
    {
        parent::setUp();

        Schema::dropIfExists('rel_v18_group_v18_tag');
        Schema::dropIfExists('rel_v18_tags');
        Schema::dropIfExists('rel_v18_group_items');
        Schema::dropIfExists('rel_v18_groups');
        Schema::dropIfExists('rel_slices');
        Schema::dropIfExists('rel_cakes');
        Schema::dropIfExists('rel_category_combo');
        Schema::dropIfExists('rel_combos');
        Schema::dropIfExists('rel_products');
        Schema::dropIfExists('rel_categories');

        Schema::create('rel_categories', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('rel_products', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->string('sku');
            $table->unsignedBigInteger('category_id');
            $table->bigInteger('price')->default(0);
            $table->boolean('visible')->default(false);
            $table->timestamps();
        });

        Schema::create('rel_combos', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('rel_category_combo', static function ($table): void {
            $table->unsignedBigInteger('category_id');
            $table->unsignedBigInteger('combo_id');
        });

        Schema::create('rel_cakes', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('rel_slices', static function ($table): void {
            $table->id();
            $table->unsignedBigInteger('cake_id');
            $table->string('label');
            $table->timestamps();
        });

        Schema::create('rel_v18_groups', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->integer('position')->default(0);
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('rel_v18_group_items', static function ($table): void {
            $table->id();
            $table->unsignedBigInteger('group_id');
            $table->string('title');
            $table->integer('position')->default(0);
            $table->integer('stock')->default(1);
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('rel_v18_tags', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->integer('position')->default(0);
            $table->timestamps();
        });

        Schema::create('rel_v18_group_v18_tag', static function ($table): void {
            $table->unsignedBigInteger('group_id');
            $table->unsignedBigInteger('tag_id');
        });
    }

    public function test_relation_rows_are_the_parents_children_within_the_users_query(): void
    {
        [$admin, $staff, , $cakes, $breads] = $this->seedRelationShop();
        $shown = $this->createProduct('Bánh dâu', $cakes, true);
        $unseen = $this->createProduct('Bánh sô-cô-la', $cakes, false);
        $this->createProduct('Bánh mì que', $breads, true);

        $path = "/admin/_relations/categories/{$cakes}/products/_rows";

        $all = $this->actingAs($admin)->getJson($path)->assertOk();
        JsonSchema::assert('Rows', (string) $all->getContent());
        $this->assertSame(self::sorted([$shown, $unseen]), self::sortedRowKeys($all->json('data')));

        // Accent-insensitive Vietnamese search via Search::apply.
        $searched = $this->actingAs($admin)->getJson($path.'?q=banh dau')->assertOk();
        JsonSchema::assert('Rows', (string) $searched->getContent());
        $this->assertSame([$shown], self::sortedRowKeys($searched->json('data')));

        // Staff see only visible products of this parent.
        $staffRows = $this->actingAs($staff)->getJson($path)->assertOk();
        JsonSchema::assert('Rows', (string) $staffRows->getContent());
        $this->assertSame([$shown], self::sortedRowKeys($staffRows->json('data')));
    }

    public function test_relation_checks_run_parent_first_then_child(): void
    {
        [$admin, $staff, $viewer, $cakes, , $internal, $hidden] = $this->seedRelationShop();
        $noParentList = self::makeUser(99, self::NO_PARENT_EMAIL);
        $rows = static fn (string $key, string $rel): string => "/admin/_relations/categories/{$key}/{$rel}/_rows";

        // Guest -> 401.
        $this->getJson($rows($cakes, 'products'))->assertUnauthorized();

        // Unknown parent resource -> 404.
        $this->actingAs($admin)->getJson("/admin/_relations/nope/{$cakes}/products/_rows")->assertNotFound();

        // Parent Policy::viewAny denied -> 403 before key lookup.
        $this->actingAs($noParentList)->getJson($rows('999999', 'products'))->assertForbidden();

        // Outside Parent::query($user), missing, or non-canonical key -> 404.
        $this->actingAs($staff)->getJson($rows($internal, 'products'))->assertNotFound();
        $this->actingAs($admin)->getJson($rows('999999', 'products'))->assertNotFound();
        $this->actingAs($admin)->getJson($rows('0'.$cakes, 'products'))->assertNotFound();

        // Parent in scope but ParentPolicy::view denied -> 403.
        $this->actingAs($staff)->getJson($rows($hidden, 'products'))->assertForbidden();

        // Unknown relation -> 404.
        $this->actingAs($admin)->getJson($rows($cakes, 'nope'))->assertNotFound();

        // belongs_to_many operation on has_many relation -> 404.
        $this->actingAs($admin)->postJson("/admin/_relations/categories/{$cakes}/products/_attach", ['id' => '1'])->assertNotFound();
        $this->actingAs($admin)->getJson("/admin/_relations/categories/{$cakes}/products/_attach-options")->assertNotFound();
        $this->actingAs($admin)->postJson("/admin/_relations/categories/{$cakes}/products/_detach", ['ids' => ['1']])->assertNotFound();

        // Viewers read children (200) but lack ParentPolicy::update -> 403 BEFORE 422 validation!
        $this->actingAs($viewer)->getJson($rows($cakes, 'products'))->assertOk();
        $this->actingAs($viewer)->postJson("/admin/_relations/categories/{$cakes}/products/_records", [])->assertForbidden();

        // has_many relation without ->form(...) returns 404 on create/update.
        $this->actingAs($admin)->postJson("/admin/_relations/categories/{$cakes}/read-only/_records", [
            'name' => 'Bánh',
            'sku' => 'B-1',
            'price' => 1,
        ])->assertNotFound();
    }

    public function test_relation_create_sets_the_parents_key_whatever_the_body_sends(): void
    {
        [$admin, , , $cakes, $breads] = $this->seedRelationShop();
        $path = "/admin/_relations/categories/{$cakes}/products/_records";

        // Missing required `name` fails 422, but server-bound `category_id` MUST NOT appear in errors.
        $invalid = $this->actingAs($admin)->postJson($path, ['sku' => 'X-1', 'price' => 1]);
        $invalid->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $invalid->getContent());
        $this->assertArrayNotHasKey('category_id', $invalid->json('errors'));

        // Client sending forged `category_id: breads` is ignored; child is saved under parent `cakes`.
        $created = $this->actingAs($admin)->postJson($path, [
            'name' => 'Bánh dâu',
            'sku' => 'BD-1',
            'price' => 50000,
            'category_id' => $breads,
        ]);
        $created->assertStatus(201);
        JsonSchema::assert('Saved', (string) $created->getContent());
        $stored = RelProductModel::query()->findOrFail((int) $created->json('key'));
        $this->assertSame((int) $cakes, (int) $stored->getAttribute('category_id'));
        $this->assertSame('Bánh dâu', $stored->getAttribute('name'));

        // Without `category_id` in body, create still succeeds with 201.
        $this->actingAs($admin)->postJson($path, [
            'name' => 'Bánh chuối',
            'sku' => 'BC-1',
            'price' => 1000,
        ])->assertStatus(201);
    }

    public function test_relation_child_of_another_parent_is_not_found_and_unique_rule_ignores_route_key(): void
    {
        [$admin, $staff, , $cakes, $breads] = $this->seedRelationShop();
        $bread = $this->createProduct('Bánh mì que', $breads, false, 'SKU-BREAD');
        $cake = $this->createProduct('Bánh dâu', $cakes, false, 'SKU-CAKE');

        // Cross-parent IDOR attempt -> 404 on PATCH and DELETE, foreign record unchanged.
        $foreign = "/admin/_relations/categories/{$cakes}/products/_records/{$bread}";
        $this->actingAs($admin)->patchJson($foreign, ['name' => 'Đổi'])->assertNotFound();
        $this->actingAs($admin)->deleteJson($foreign)->assertNotFound();
        $this->assertSame('Bánh mì que', RelProductModel::query()->findOrFail((int) $bread)->getAttribute('name'));

        // Updating own child keeps it under parent regardless of forged `category_id`,
        // and `{key}` route parameter allows `Rule::unique(...)->ignore(request()->route('key'))` to keep unchanged SKU!
        $own = "/admin/_relations/categories/{$cakes}/products/_records/{$cake}";
        $updated = $this->actingAs($admin)->patchJson($own, [
            'name' => 'Bánh dâu tây',
            'sku' => 'SKU-CAKE',
            'category_id' => $breads,
        ]);
        $updated->assertOk();
        JsonSchema::assert('Saved', (string) $updated->getContent());

        $stored = RelProductModel::query()->findOrFail((int) $cake);
        $this->assertSame('Bánh dâu tây', $stored->getAttribute('name'));
        $this->assertSame((int) $cakes, (int) $stored->getAttribute('category_id'));

        // Duplicate SKU colliding with another record is still rejected with 422.
        $dupSku = $this->actingAs($admin)->patchJson($own, ['sku' => 'SKU-BREAD']);
        $dupSku->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $dupSku->getContent());

        // Staff cannot see hidden product -> 404; visible product lacks ChildPolicy::delete -> 403.
        $this->actingAs($staff)->deleteJson($own)->assertNotFound();
        $visible = $this->createProduct('Bánh gối', $cakes, true, 'SKU-VIS');
        $this->actingAs($staff)->deleteJson("/admin/_relations/categories/{$cakes}/products/_records/{$visible}")->assertForbidden();

        // Admin deletes child -> 204.
        $this->actingAs($admin)->deleteJson($own)->assertNoContent();
        $this->assertNull(RelProductModel::query()->find((int) $cake));
    }

    public function test_attach_options_leave_out_joined_and_hidden_records(): void
    {
        [, $staff, $viewer, $cakes, $breads] = $this->seedComboRelations();
        $combo = $this->createComboWith([$cakes]);
        $path = "/admin/_relations/combos/{$combo}/categories/_attach-options";

        $options = $this->actingAs($staff)->getJson($path)->assertOk();
        $optBody = (string) $options->getContent();
        JsonSchema::assert('Options', $optBody);
        $this->assertSame([
            'data' => [
                ['value' => $breads, 'label' => 'Bánh mì'],
            ],
        ], json_decode($optBody, true, 512, JSON_THROW_ON_ERROR));

        $this->actingAs($staff)->getJson($path.'?q=kem')->assertOk()->assertExactJson(['data' => []]);
        $this->actingAs($staff)->getJson($path.'?q=banh mi')->assertOk()->assertExactJson([
            'data' => [['value' => $breads, 'label' => 'Bánh mì']],
        ]);
        $this->actingAs($staff)->getJson($path.'?q='.str_repeat('a', 101))->assertStatus(422);

        // Categories are not listed for viewers -> 403 before query check.
        $this->actingAs($viewer)->getJson($path.'?q='.str_repeat('a', 101))->assertForbidden();

        // has_many operations on belongs_to_many return 404.
        $this->actingAs($staff)->postJson("/admin/_relations/combos/{$combo}/categories/_records", [])->assertNotFound();
    }

    public function test_attach_and_detach_change_only_records_in_sight(): void
    {
        [$admin, $staff, , $cakes, $breads, $internal] = $this->seedComboRelations();
        $combo = $this->createComboWith([$internal]);
        $attach = "/admin/_relations/combos/{$combo}/categories/_attach";
        $detach = "/admin/_relations/combos/{$combo}/categories/_detach";

        $this->actingAs($staff)->postJson($attach, ['id' => $internal])->assertNotFound();
        $this->actingAs($staff)->postJson($attach, ['id' => '999999'])->assertNotFound();
        $this->actingAs($staff)->postJson($attach, ['id' => ''])->assertStatus(422);

        $attached = $this->actingAs($staff)->postJson($attach, ['id' => $cakes])->assertOk();
        JsonSchema::assert('ActionResult', (string) $attached->getContent());
        $this->assertSame('Đã thêm danh mục', $attached->json('notification.title'));

        // Attaching twice keeps one pivot row.
        $this->actingAs($staff)->postJson($attach, ['id' => $cakes])->assertOk();
        $this->actingAs($staff)->postJson($attach, ['id' => $breads])->assertOk();
        $this->assertSame(self::sorted([$cakes, $breads, $internal]), $this->joinedComboCategories($combo));
        $this->assertSame(3, DB::table('rel_category_combo')->where('combo_id', (int) $combo)->count());

        // Staff see only joined categories in their sight.
        $rows = $this->actingAs($staff)->getJson("/admin/_relations/combos/{$combo}/categories/_rows")->assertOk();
        JsonSchema::assert('Rows', (string) $rows->getContent());
        $this->assertSame(self::sorted([$cakes, $breads]), self::sortedRowKeys($rows->json('data')));

        $many = array_map(strval(...), range(0, 100));
        foreach ([[], $many] as $badIds) {
            $badRes = $this->actingAs($staff)->postJson($detach, ['ids' => $badIds])->assertStatus(422);
            JsonSchema::assert('ValidationError', (string) $badRes->getContent());
            $this->assertSame(['Chọn từ 1 đến 100 bản ghi.'], $badRes->json('errors.ids'));
        }

        // One out-of-sight or unjoined key fails the whole batch with 404.
        $this->actingAs($staff)->postJson($detach, ['ids' => [$cakes, $internal]])->assertNotFound();
        $this->assertCount(3, $this->joinedComboCategories($combo));

        // Duplicate ids count once; only pivot row is detached, Category model stays in DB.
        $detached = $this->actingAs($staff)->postJson($detach, ['ids' => [$cakes, $cakes]])->assertOk();
        JsonSchema::assert('ActionResult', (string) $detached->getContent());
        $this->assertSame('Đã gỡ 1 danh mục', $detached->json('notification.title'));
        $this->assertSame(self::sorted([$breads, $internal]), $this->joinedComboCategories($combo));
        $this->assertNotNull(RelCategoryModel::query()->find((int) $cakes));

        $this->actingAs($admin)->postJson($detach, ['ids' => [$internal]])->assertOk();
        $this->assertSame([$breads], $this->joinedComboCategories($combo));
    }

    public function test_edit_and_view_pages_list_the_relations_the_user_may_use(): void
    {
        // 1. has_many
        [$admin, , $viewer, $cakes] = $this->seedRelationShop();

        $edit = $this->actingAs($admin)->getJson("/admin/_schema?page=categories/{$cakes}/edit")->assertOk();
        JsonSchema::assert('Page', (string) $edit->getContent());
        $rels = $edit->json('relations');
        $this->assertCount(2, $rels);
        $this->assertSame('products', $rels[0]['name']);
        $this->assertSame('has_many', $rels[0]['kind']);
        $this->assertTrue((bool) ($rels[0]['can']['create'] ?? false));
        $this->assertNotNull($rels[0]['form'] ?? null);
        $this->assertFalse((bool) ($rels[1]['can']['create'] ?? false));

        // View page forces can.create = false when relation does not call allowOnView().
        $view = $this->actingAs($admin)->getJson("/admin/_schema?page=categories/{$cakes}")->assertOk();
        JsonSchema::assert('Page', (string) $view->getContent());
        $this->assertFalse((bool) ($view->json('relations.0.can.create') ?? false));

        $viewerView = $this->actingAs($viewer)->getJson("/admin/_schema?page=categories/{$cakes}")->assertOk();
        JsonSchema::assert('Page', (string) $viewerView->getContent());
        $this->assertFalse((bool) ($viewerView->json('relations.0.can.create') ?? false));

        // 2. belongs_to_many
        $this->refreshApplication();
        $this->setUp();
        [, $staffCombo, $viewerCombo] = $this->seedComboRelations();
        $combo = $this->createComboWith([]);

        $staffEdit = $this->actingAs($staffCombo)->getJson("/admin/_schema?page=combos/{$combo}/edit")->assertOk();
        JsonSchema::assert('Page', (string) $staffEdit->getContent());
        $this->assertCount(1, $staffEdit->json('relations'));
        $this->assertTrue((bool) $staffEdit->json('relations.0.can.attach'));
        $this->assertTrue((bool) $staffEdit->json('relations.0.can.detach'));

        $this->actingAs($viewerCombo)->getJson("/admin/_schema?page=combos/{$combo}/edit")->assertForbidden();
    }

    public function test_relation_reorder_has_many_belongs_to_many_and_auth(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->access(static fn (): bool => true)
                ->resource(RelV18GroupResource::class)
                ->resource(RelV18GroupItemResource::class)
                ->resource(RelV18TagResource::class),
        );

        $admin = self::makeUser(1, self::ADMIN_EMAIL);
        $noParent = self::makeUser(2, self::NO_PARENT_EMAIL);
        $noChild = self::makeUser(3, self::NO_CHILD_EMAIL);

        $g1 = RelV18GroupModel::query()->create(['name' => 'G1']);
        $g2 = RelV18GroupModel::query()->create(['name' => 'G2']);
        $gid = (string) $g1->getKey();

        $c1 = (string) RelV18GroupItemModel::query()->create(['group_id' => $g1->getKey(), 'title' => 'C1', 'position' => 1, 'stock' => 5])->getKey();
        $c2 = (string) RelV18GroupItemModel::query()->create(['group_id' => $g1->getKey(), 'title' => 'C2', 'position' => 2, 'stock' => 3])->getKey();
        $c3 = (string) RelV18GroupItemModel::query()->create(['group_id' => $g1->getKey(), 'title' => 'C3Zero', 'position' => 3, 'stock' => 0])->getKey();
        $other = (string) RelV18GroupItemModel::query()->create(['group_id' => $g2->getKey(), 'title' => 'OtherParent', 'position' => 1, 'stock' => 5])->getKey();

        // Edit _schema: items has reorderable=true; plain-items and belongs_to_many tags strip reorderable.
        $editSchema = $this->actingAs($admin)->getJson("/admin/_schema?page=v18-groups/{$gid}/edit")->assertOk();
        JsonSchema::assert('Page', (string) $editSchema->getContent());
        $byName = array_column($editSchema->json('relations'), null, 'name');
        $this->assertTrue((bool) ($byName['items']['table']['reorderable'] ?? false));
        $this->assertFalse((bool) ($byName['plain-items']['table']['reorderable'] ?? false));
        $this->assertFalse((bool) ($byName['tags']['table']['reorderable'] ?? false));

        // Non-reorderable has_many & belongs_to_many return 404.
        $this->actingAs($admin)->postJson("/admin/_relations/v18-groups/{$gid}/plain-items/_reorder", ['keys' => [$c1, $c2, $c3]])->assertNotFound();
        $this->actingAs($admin)->postJson("/admin/_relations/v18-groups/{$gid}/tags/_reorder", ['keys' => ['1']])->assertNotFound();

        // Reorder has_many children: [c2, c1, c3] -> 204, _rows returns [c2, c1, c3].
        $this->actingAs($admin)->postJson("/admin/_relations/v18-groups/{$gid}/items/_reorder", ['keys' => [$c2, $c1, $c3]])->assertNoContent();
        $relRows = $this->actingAs($admin)->getJson("/admin/_relations/v18-groups/{$gid}/items/_rows")->assertOk();
        $this->assertSame([$c2, $c1, $c3], array_column($relRows->json('data'), '_key'));

        // beforeReorder blocks out-of-stock c3 at position 1 -> 422, DB order unchanged.
        $blocked = $this->actingAs($admin)->postJson("/admin/_relations/v18-groups/{$gid}/items/_reorder", ['keys' => [$c3, $c2, $c1]]);
        $blocked->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $blocked->getContent());
        $relRowsAfter = $this->actingAs($admin)->getJson("/admin/_relations/v18-groups/{$gid}/items/_rows")->assertOk();
        $this->assertSame([$c2, $c1, $c3], array_column($relRowsAfter->json('data'), '_key'));

        // Child key of another parent -> 422.
        $this->actingAs($admin)->postJson("/admin/_relations/v18-groups/{$gid}/items/_reorder", ['keys' => [$c2, $c1, $c3, $other]])->assertStatus(422);

        // User lacking ChildPolicy::update on one child -> 403.
        $this->actingAs($noChild)->postJson("/admin/_relations/v18-groups/{$gid}/items/_reorder", ['keys' => [$c1, $c2, $c3]])->assertForbidden();

        // User lacking ParentPolicy::update on parent -> 403 BEFORE 422 (even with empty keys!).
        $this->actingAs($noParent)->postJson("/admin/_relations/v18-groups/{$gid}/items/_reorder", ['keys' => []])->assertForbidden();
    }

    public function test_a_child_in_the_trash_is_not_edited(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->access(static fn (): bool => true)
                ->resource(RelV18GroupResource::class)
                ->resource(RelV18GroupItemResource::class)
                ->resource(RelV18TagResource::class),
        );
        $admin = self::makeUser(1, self::ADMIN_EMAIL);
        $group = RelV18GroupModel::query()->create(['name' => 'G1']);
        $item = RelV18GroupItemModel::query()->create(['group_id' => $group->getKey(), 'title' => 'C1']);
        $url = "/admin/_relations/v18-groups/{$group->getKey()}/plain-items/_records/{$item->getKey()}";

        $this->actingAs($admin)->patchJson($url, ['title' => 'Sửa'])->assertOk();
        $item->delete();
        $this->actingAs($admin)->patchJson($url, ['title' => 'Sửa trong thùng rác'])->assertForbidden();
        $this->assertSame('Sửa', RelV18GroupItemModel::withTrashed()->findOrFail($item->getKey())->getAttribute('title'));
    }

    public function test_the_children_of_a_record_in_the_trash_are_not_written(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->access(static fn (): bool => true)
                ->resource(RelV18GroupResource::class)
                ->resource(RelV18GroupItemResource::class)
                ->resource(RelV18TagResource::class),
        );
        $admin = self::makeUser(1, self::ADMIN_EMAIL);
        $group = RelV18GroupModel::query()->create(['name' => 'G1']);
        $item = RelV18GroupItemModel::query()->create(['group_id' => $group->getKey(), 'title' => 'C1']);
        $tag = RelV18TagModel::query()->create(['name' => 'T1']);
        $key = (string) $item->getKey();
        $base = "/admin/_relations/v18-groups/{$group->getKey()}";
        $group->delete();

        foreach ([
            ['POST', "{$base}/plain-items/_records", ['title' => 'Thêm']],
            ['PATCH', "{$base}/plain-items/_records/{$key}", ['title' => 'Sửa']],
            ['DELETE', "{$base}/plain-items/_records/{$key}", []],
            ['POST', "{$base}/items/_reorder", ['keys' => [$key]]],
            ['POST', "{$base}/tags/_attach", ['id' => (string) $tag->getKey()]],
            ['POST', "{$base}/tags/_detach", ['ids' => [(string) $tag->getKey()]]],
            ['GET', "{$base}/tags/_attach-options", []],
        ] as [$method, $url, $body]) {
            $refused = $this->actingAs($admin)->json($method, $url, $body)->assertStatus(409);
            JsonSchema::assert('Error', (string) $refused->getContent());
            $this->assertSame(
                'Bản ghi chứa danh sách này đang nằm trong thùng rác. Hãy khôi phục bản ghi đó trước.',
                $refused->json('message'),
            );
        }
        $this->assertSame(['C1'], RelV18GroupItemModel::query()->pluck('title')->all());

        $page = $this->actingAs($admin)->getJson("/admin/_schema?page=v18-groups/{$group->getKey()}/edit")->assertOk();
        foreach ($page->json('relations') as $relation) {
            $this->assertSame([], array_filter($relation['can']), $relation['name']);
        }

        $group->restore();
        $this->actingAs($admin)->patchJson("{$base}/plain-items/_records/{$key}", ['title' => 'Sửa'])->assertOk();
    }

    public function test_hidden_on_edit_and_dynamic_relation_empty_action(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->access(static fn (): bool => true)
                ->resource(RelV110CakeResource::class)
                ->resource(RelV110SliceResource::class)
                ->resource(RelV110ComboResource::class)
                ->resource(RelCategoryResource::class)
                ->resource(RelV110GroupResource::class)
                ->resource(RelV18GroupItemResource::class),
        );

        $boss = self::makeUser(1, self::ADMIN_EMAIL);

        // 1. hiddenOnEdit omits relation on edit (and omits "relations" key when none left), keeps on view with allowOnView.
        $cake = RelCakeModel::query()->create(['name' => 'Bánh kem']);
        $cakeKey = (string) $cake->getKey();

        $cakeEdit = $this->actingAs($boss)->getJson("/admin/_schema?page=cakes/{$cakeKey}/edit")->assertOk();
        $cakeEditBody = (string) $cakeEdit->getContent();
        JsonSchema::assert('Page', $cakeEditBody);
        $this->assertStringNotContainsString('"relations"', $cakeEditBody);

        $cakeView = $this->actingAs($boss)->getJson("/admin/_schema?page=cakes/{$cakeKey}")->assertOk();
        JsonSchema::assert('Page', (string) $cakeView->getContent());
        $this->assertCount(1, $cakeView->json('relations'));
        $this->assertSame('slices', $cakeView->json('relations.0.name'));
        $this->assertTrue((bool) $cakeView->json('relations.0.can.create'));
        $this->actingAs($boss)->getJson("/admin/_relations/cakes/{$cakeKey}/slices/_rows")->assertOk();

        // 2. BelongsToMany hiddenOnEdit + per-parent dynamic emptyAction (overriding static, empty, unsafe).
        $co1 = RelComboModel::query()->create(['name' => 'c1']);
        $coEmpty = RelComboModel::query()->create(['name' => 'empty']);
        $coUnsafe = RelComboModel::query()->create(['name' => 'unsafe']);

        $coEdit = $this->actingAs($boss)->getJson('/admin/_schema?page=v110-combos/'.$co1->getKey().'/edit')->assertOk();
        JsonSchema::assert('Page', (string) $coEdit->getContent());
        $this->assertStringNotContainsString('"relations"', (string) $coEdit->getContent());

        $co1View = $this->actingAs($boss)->getJson('/admin/_schema?page=v110-combos/'.$co1->getKey())->assertOk();
        JsonSchema::assert('Page', (string) $co1View->getContent());
        $this->assertSame([
            'label' => 'Mở danh mục',
            'url' => '/admin/categories?combo='.$co1->getKey(),
        ], $co1View->json('relations.0.table.empty_state.action'));

        /** @var list<string> $warnings */
        $warnings = [];
        Log::listen(static function (MessageLogged $event) use (&$warnings): void {
            if ($event->level === 'warning') {
                $warnings[] = $event->message;
            }
        });

        $coEmptyView = $this->actingAs($boss)->getJson('/admin/_schema?page=v110-combos/'.$coEmpty->getKey())->assertOk();
        JsonSchema::assert('Page', (string) $coEmptyView->getContent());
        $this->assertNull($coEmptyView->json('relations.0.table.empty_state.action'));
        $this->assertSame([], $warnings);

        $warnings = [];
        $coUnsafeView = $this->actingAs($boss)->getJson('/admin/_schema?page=v110-combos/'.$coUnsafe->getKey())->assertOk();
        JsonSchema::assert('Page', (string) $coUnsafeView->getContent());
        $this->assertNull($coUnsafeView->json('relations.0.table.empty_state.action'));
        $this->assertSame(['tinoleaf: ignored unsafe relation empty-state action URL'], $warnings);

        // 3. HasMany per-parent emptyAction on BOTH edit and view + mixed hiddenOnEdit relation.
        $g1 = RelV18GroupModel::query()->create(['name' => 'g1']);
        $gEmpty = RelV18GroupModel::query()->create(['name' => 'empty']);
        $gUnsafe = RelV18GroupModel::query()->create(['name' => 'unsafe']);

        foreach (['/edit' => 1, '' => 2] as $suffix => $wantCount) {
            $g1Res = $this->actingAs($boss)->getJson('/admin/_schema?page=groups/'.$g1->getKey().$suffix)->assertOk();
            JsonSchema::assert('Page', (string) $g1Res->getContent());
            $this->assertCount($wantCount, $g1Res->json('relations'));
            $this->assertSame([
                'label' => 'Thêm mục cho nhóm',
                'url' => '/admin/v18-group-items/create?group='.$g1->getKey(),
            ], $g1Res->json('relations.0.table.empty_state.action'));

            $warnings = [];
            $gEmptyRes = $this->actingAs($boss)->getJson('/admin/_schema?page=groups/'.$gEmpty->getKey().$suffix)->assertOk();
            JsonSchema::assert('Page', (string) $gEmptyRes->getContent());
            $this->assertNull($gEmptyRes->json('relations.0.table.empty_state.action'));
            $this->assertSame([], $warnings);

            $warnings = [];
            $gUnsafeRes = $this->actingAs($boss)->getJson('/admin/_schema?page=groups/'.$gUnsafe->getKey().$suffix)->assertOk();
            JsonSchema::assert('Page', (string) $gUnsafeRes->getContent());
            $this->assertNull($gUnsafeRes->json('relations.0.table.empty_state.action'));
            $this->assertSame(['tinoleaf: ignored unsafe relation empty-state action URL'], $warnings);
        }
    }

    /**
     * @return array{0: User, 1: User, 2: User, 3: string, 4: string, 5: string, 6: string}
     */
    private function seedRelationShop(): array
    {
        $this->registerPanels(
            Panel::make('admin')
                ->access(static fn (): bool => true)
                ->resource(RelShelfCategoryResource::class)
                ->resource(RelProductResource::class),
        );

        $cakes = (string) RelCategoryModel::query()->create(['name' => 'Bánh kem'])->getKey();
        $breads = (string) RelCategoryModel::query()->create(['name' => 'Bánh mì'])->getKey();
        $internal = (string) RelCategoryModel::query()->create(['name' => 'Nội bộ'])->getKey();
        $hidden = (string) RelCategoryModel::query()->create(['name' => 'Ẩn'])->getKey();

        return [
            self::makeUser(1, self::ADMIN_EMAIL),
            self::makeUser(2, self::STAFF_EMAIL),
            self::makeUser(3, self::VIEWER_EMAIL),
            $cakes,
            $breads,
            $internal,
            $hidden,
        ];
    }

    /**
     * @return array{0: User, 1: User, 2: User, 3: string, 4: string, 5: string}
     */
    private function seedComboRelations(): array
    {
        $this->registerPanels(
            Panel::make('admin')
                ->access(static fn (): bool => true)
                ->resource(RelComboResource::class)
                ->resource(RelCategoryResource::class),
        );

        $cakes = (string) RelCategoryModel::query()->create(['name' => 'Bánh kem'])->getKey();
        $breads = (string) RelCategoryModel::query()->create(['name' => 'Bánh mì'])->getKey();
        $internal = (string) RelCategoryModel::query()->create(['name' => 'Nội bộ'])->getKey();

        return [
            self::makeUser(1, self::ADMIN_EMAIL),
            self::makeUser(2, self::STAFF_EMAIL),
            self::makeUser(3, self::VIEWER_EMAIL),
            $cakes,
            $breads,
            $internal,
        ];
    }

    private function createProduct(string $name, string $categoryKey, bool $visible, ?string $sku = null): string
    {
        $row = RelProductModel::query()->create([
            'name' => $name,
            'sku' => $sku ?? $name,
            'category_id' => (int) $categoryKey,
            'price' => 1000,
            'visible' => $visible,
        ]);

        return (string) $row->getKey();
    }

    /**
     * @param  list<string>  $categoryKeys
     */
    private function createComboWith(array $categoryKeys): string
    {
        $combo = RelComboModel::query()->create(['name' => 'Combo']);
        if ($categoryKeys !== []) {
            $combo->categories()->attach(array_map(intval(...), $categoryKeys));
        }

        return (string) $combo->getKey();
    }

    /**
     * @return list<string>
     */
    private function joinedComboCategories(string $comboKey): array
    {
        $rows = DB::table('rel_category_combo')
            ->where('combo_id', (int) $comboKey)
            ->pluck('category_id')
            ->all();

        $keys = array_map(static fn (mixed $id): string => (string) $id, $rows);
        sort($keys);

        return $keys;
    }

    /**
     * @param  list<array<string, mixed>>  $rows
     * @return list<string>
     */
    private static function sortedRowKeys(array $rows): array
    {
        $keys = array_map(static fn (array $r): string => (string) $r['_key'], $rows);
        sort($keys);

        return $keys;
    }

    /**
     * @param  list<string>  $keys
     * @return list<string>
     */
    private static function sorted(array $keys): array
    {
        sort($keys);

        return $keys;
    }

    private function registerPanels(Panel ...$panels): void
    {
        foreach ($panels as $panel) {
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
    }

    private static function makeUser(int $id, string $email): User
    {
        $user = new User;
        $user->forceFill([
            'id' => $id,
            'name' => explode('@', $email)[0],
            'email' => $email,
        ]);

        return $user;
    }

    public static function roleOf(Authenticatable $user): string
    {
        return match ($user->email ?? '') {
            self::STAFF_EMAIL => 'staff',
            self::VIEWER_EMAIL => 'viewer',
            self::NO_PARENT_EMAIL => 'noparent',
            self::NO_CHILD_EMAIL => 'nochild',
            default => 'admin',
        };
    }
}

final class RelCategoryModel extends Model
{
    protected $table = 'rel_categories';

    protected $guarded = [];
}

final class RelProductModel extends Model
{
    protected $table = 'rel_products';

    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'category_id' => 'integer',
            'price' => 'integer',
            'visible' => 'boolean',
        ];
    }
}

final class RelComboModel extends Model
{
    protected $table = 'rel_combos';

    protected $guarded = [];

    /**
     * @return BelongsToMany<RelCategoryModel, $this>
     */
    public function categories(): BelongsToMany
    {
        return $this->belongsToMany(
            RelCategoryModel::class,
            'rel_category_combo',
            'combo_id',
            'category_id',
        );
    }
}

final class RelCakeModel extends Model
{
    protected $table = 'rel_cakes';

    protected $guarded = [];
}

final class RelSliceModel extends Model
{
    protected $table = 'rel_slices';

    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'cake_id' => 'integer',
        ];
    }
}

final class RelV18GroupModel extends Model
{
    use SoftDeletes;

    protected $table = 'rel_v18_groups';

    protected $guarded = [];

    /**
     * @return BelongsToMany<RelV18TagModel, $this>
     */
    public function tags(): BelongsToMany
    {
        return $this->belongsToMany(
            RelV18TagModel::class,
            'rel_v18_group_v18_tag',
            'group_id',
            'tag_id',
        );
    }
}

final class RelV18GroupItemModel extends Model
{
    use SoftDeletes;

    protected $table = 'rel_v18_group_items';

    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'group_id' => 'integer',
            'position' => 'integer',
            'stock' => 'integer',
        ];
    }
}

final class RelV18TagModel extends Model
{
    protected $table = 'rel_v18_tags';

    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'position' => 'integer',
        ];
    }
}

final class RelShelfCategoryPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return RelationsHttpTest::roleOf($user) !== 'noparent';
    }

    public function view(Authenticatable $user, RelCategoryModel $record): bool
    {
        return RelationsHttpTest::roleOf($user) === 'admin' || $record->getAttribute('name') !== 'Ẩn';
    }

    public function create(Authenticatable $user): bool
    {
        return RelationsHttpTest::roleOf($user) === 'admin';
    }

    public function update(Authenticatable $user, RelCategoryModel $record): bool
    {
        return in_array(RelationsHttpTest::roleOf($user), ['admin', 'staff'], true);
    }

    public function delete(Authenticatable $user, RelCategoryModel $record): bool
    {
        return RelationsHttpTest::roleOf($user) === 'admin';
    }
}

final class RelCategoryPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return in_array(RelationsHttpTest::roleOf($user), ['admin', 'staff'], true);
    }

    public function view(Authenticatable $user, RelCategoryModel $record): bool
    {
        return $this->viewAny($user);
    }

    public function create(Authenticatable $user): bool
    {
        return RelationsHttpTest::roleOf($user) === 'admin';
    }

    public function update(Authenticatable $user, RelCategoryModel $record): bool
    {
        return RelationsHttpTest::roleOf($user) === 'admin';
    }

    public function delete(Authenticatable $user, RelCategoryModel $record): bool
    {
        return RelationsHttpTest::roleOf($user) === 'admin';
    }
}

final class RelProductPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return in_array(RelationsHttpTest::roleOf($user), ['admin', 'staff', 'viewer'], true);
    }

    public function view(Authenticatable $user, RelProductModel $record): bool
    {
        return $this->viewAny($user);
    }

    public function create(Authenticatable $user): bool
    {
        return in_array(RelationsHttpTest::roleOf($user), ['admin', 'staff'], true);
    }

    public function update(Authenticatable $user, RelProductModel $record): bool
    {
        return in_array(RelationsHttpTest::roleOf($user), ['admin', 'staff'], true);
    }

    public function delete(Authenticatable $user, RelProductModel $record): bool
    {
        return RelationsHttpTest::roleOf($user) === 'admin';
    }
}

final class RelComboPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return in_array(RelationsHttpTest::roleOf($user), ['admin', 'staff', 'viewer'], true);
    }

    public function view(Authenticatable $user, RelComboModel $record): bool
    {
        return $this->viewAny($user);
    }

    public function create(Authenticatable $user): bool
    {
        return in_array(RelationsHttpTest::roleOf($user), ['admin', 'staff'], true);
    }

    public function update(Authenticatable $user, RelComboModel $record): bool
    {
        return in_array(RelationsHttpTest::roleOf($user), ['admin', 'staff'], true);
    }

    public function delete(Authenticatable $user, RelComboModel $record): bool
    {
        return false;
    }
}

final class RelV18GroupPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return true;
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return true;
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return RelationsHttpTest::roleOf($user) !== 'noparent';
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return true;
    }
}

final class RelV18GroupItemPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return true;
    }

    public function view(Authenticatable $user, RelV18GroupItemModel $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return true;
    }

    public function update(Authenticatable $user, RelV18GroupItemModel $record): bool
    {
        if (RelationsHttpTest::roleOf($user) === 'nochild' && $record->getAttribute('title') === 'C2') {
            return false;
        }

        return true;
    }

    public function delete(Authenticatable $user, RelV18GroupItemModel $record): bool
    {
        return true;
    }
}

final class RelAllowAllPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return true;
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return true;
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return true;
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return true;
    }
}

final class RelProductResource extends Resource
{
    protected static string $model = RelProductModel::class;

    protected static ?string $slug = 'products';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'sản phẩm';

    protected static string $pluralLabel = 'Sản phẩm';

    protected static ?string $policy = RelProductPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        $query = RelProductModel::query();
        if (RelationsHttpTest::roleOf($user) === 'staff') {
            $query->where('rel_products.visible', '=', true);
        }

        return $query;
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên')->searchable());
    }

    public static function rules(?Model $record = null): array
    {
        // Intentionally uses request()->route('key') to verify RelationsController names child route parameter `{key}`!
        $routeKey = request()->route('key');
        $uniqueSku = Rule::unique('rel_products', 'sku');
        if (is_string($routeKey) && $routeKey !== '') {
            $uniqueSku = $uniqueSku->ignore($routeKey);
        } elseif ($record !== null) {
            $uniqueSku = $uniqueSku->ignore($record->getKey());
        }

        return [
            'category_id' => ['required', 'integer'],
            'name' => ['required', 'string', 'max:255'],
            'sku' => ['required', 'string', 'max:255', $uniqueSku],
            'price' => ['nullable', 'integer', 'min:0'],
        ];
    }

    public static function mutateFormDataBeforeCreate(array $data, Authenticatable $user): array
    {
        $data['sku'] ??= (string) ($data['name'] ?? 'SKU');
        $data['price'] ??= 0;

        return $data;
    }
}

final class RelShelfCategoryResource extends Resource
{
    protected static string $model = RelCategoryModel::class;

    protected static ?string $slug = 'categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    protected static ?string $policy = RelShelfCategoryPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        $query = RelCategoryModel::query();
        if (RelationsHttpTest::roleOf($user) === 'staff') {
            $query->where('rel_categories.name', '!=', 'Nội bộ');
        }

        return $query;
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('name')->label('Tên')->required());
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->entry(TextEntry::make('name')->label('Tên'));
    }

    public static function relations(): array
    {
        return [
            HasManyRelation::make('products', RelProductResource::class, 'category_id')
                ->title('Sản phẩm trong danh mục')
                ->form(static fn (Form $f): Form => $f
                    ->field(TextInput::make('name')->label('Tên')->required())
                    ->field(TextInput::make('sku')->label('SKU'))
                    ->field(MoneyInput::make('price')->label('Giá'))),
            HasManyRelation::make('read-only', RelProductResource::class, 'category_id')
                ->title('Chỉ xem'),
        ];
    }
}

final class RelCategoryResource extends Resource
{
    protected static string $model = RelCategoryModel::class;

    protected static ?string $slug = 'categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    protected static ?string $policy = RelCategoryPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        $query = RelCategoryModel::query();
        if (RelationsHttpTest::roleOf($user) === 'staff') {
            $query->where('rel_categories.name', '!=', 'Nội bộ');
        }

        return $query;
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }
}

final class RelComboResource extends Resource
{
    protected static string $model = RelComboModel::class;

    protected static ?string $slug = 'combos';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'combo';

    protected static string $pluralLabel = 'Combo';

    protected static ?string $policy = RelComboPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return RelComboModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'))->editAction();
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('name')->label('Tên')->required());
    }

    public static function relations(): array
    {
        return [
            BelongsToManyRelation::make('categories', 'categories', RelCategoryResource::class, 'name'),
        ];
    }
}

final class RelV18GroupItemResource extends Resource
{
    protected static string $model = RelV18GroupItemModel::class;

    protected static ?string $slug = 'v18-group-items';

    protected static string $label = 'mục con';

    protected static string $pluralLabel = 'Mục con';

    protected static ?string $policy = RelV18GroupItemPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return RelV18GroupItemModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('title'));
    }
}

final class RelV18TagResource extends Resource
{
    protected static string $model = RelV18TagModel::class;

    protected static ?string $slug = 'v18-tags';

    protected static string $label = 'nhãn';

    protected static string $pluralLabel = 'Nhãn';

    protected static ?string $policy = RelAllowAllPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return RelV18TagModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name'))->reorderable('position');
    }
}

final class RelV18GroupResource extends Resource
{
    protected static string $model = RelV18GroupModel::class;

    protected static ?string $slug = 'v18-groups';

    protected static string $label = 'nhóm';

    protected static string $pluralLabel = 'Nhóm';

    protected static ?string $policy = RelV18GroupPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return RelV18GroupModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name'))->editAction();
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('name'));
    }

    public static function relations(): array
    {
        return [
            HasManyRelation::make('items', RelV18GroupItemResource::class, 'group_id')
                ->title('Mục con')
                ->table(static fn (Table $t): Table => $t
                    ->column(TextColumn::make('title'))
                    ->reorderable('position')
                    ->beforeReorder(static function (Authenticatable $user, Collection $records): void {
                        $first = $records->first();
                        if ($first instanceof RelV18GroupItemModel && (int) $first->getAttribute('stock') === 0) {
                            throw ValidationException::withMessages([
                                'keys' => ['Không đưa mục hết hàng lên vị trí đầu.'],
                            ]);
                        }
                    })),
            HasManyRelation::make('plain-items', RelV18GroupItemResource::class, 'group_id')
                ->form(static fn (Form $f): Form => $f->field(TextInput::make('title')))
                ->title('Không sắp xếp'),
            BelongsToManyRelation::make('tags', 'tags', RelV18TagResource::class, 'name')
                ->title('Nhãn'),
        ];
    }
}

final class RelV110SliceResource extends Resource
{
    protected static string $model = RelSliceModel::class;

    protected static ?string $slug = 'slices';

    protected static string $label = 'miếng';

    protected static string $pluralLabel = 'Miếng';

    protected static ?string $policy = RelAllowAllPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return RelSliceModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('label'));
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('label')->required());
    }
}

final class RelV110CakeResource extends Resource
{
    protected static string $model = RelCakeModel::class;

    protected static ?string $slug = 'cakes';

    protected static string $label = 'bánh';

    protected static string $pluralLabel = 'Bánh';

    protected static ?string $policy = RelAllowAllPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return RelCakeModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name'))->viewAction()->editAction();
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('name')->required());
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->entry(TextEntry::make('name'));
    }

    public static function relations(): array
    {
        return [
            HasManyRelation::make('slices', RelV110SliceResource::class, 'cake_id')
                ->title('Các miếng bánh')
                ->hiddenOnEdit()
                ->allowOnView()
                ->form(static fn (Form $f): Form => $f->field(TextInput::make('label')->required())),
        ];
    }
}

final class RelV110ComboResource extends Resource
{
    protected static string $model = RelComboModel::class;

    protected static ?string $slug = 'v110-combos';

    protected static Icon $icon = Icon::Layers;

    protected static string $label = 'combo';

    protected static string $pluralLabel = 'Combo';

    protected static ?string $policy = RelAllowAllPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return RelComboModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name'))->viewAction()->editAction();
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('name')->required());
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->entry(TextEntry::make('name'));
    }

    public static function relations(): array
    {
        return [
            BelongsToManyRelation::make('categories', 'categories', RelCategoryResource::class, 'name')
                ->title('Danh mục của combo')
                ->hiddenOnEdit()
                ->allowOnView()
                ->table(static fn (Table $t): Table => $t
                    ->column(TextColumn::make('name'))
                    ->emptyState('Chưa có danh mục', 'Gắn danh mục cho combo.')
                    ->emptyAction('Tĩnh', '/admin/static-fallback'))
                ->emptyAction('Mở danh mục', static fn (RelComboModel $co): string => match ((string) $co->getAttribute('name')) {
                    'empty' => '',
                    'unsafe' => 'javascript:alert(1)',
                    default => '/admin/categories?combo='.$co->getKey(),
                }),
        ];
    }
}

final class RelV110GroupResource extends Resource
{
    protected static string $model = RelV18GroupModel::class;

    protected static ?string $slug = 'groups';

    protected static Icon $icon = Icon::Layers;

    protected static string $label = 'nhóm';

    protected static string $pluralLabel = 'Nhóm';

    protected static ?string $policy = RelAllowAllPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return RelV18GroupModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name'))->viewAction()->editAction();
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('name')->required());
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->entry(TextEntry::make('name'));
    }

    public static function relations(): array
    {
        return [
            HasManyRelation::make('items', RelV18GroupItemResource::class, 'group_id')
                ->title('Mục thuộc nhóm')
                ->table(static fn (Table $t): Table => $t
                    ->column(TextColumn::make('title'))
                    ->emptyState('Nhóm trống', 'Chưa có mục nào.')
                    ->emptyAction('Cố định', '/admin/static-items'))
                ->emptyAction('Thêm mục cho nhóm', static fn (RelV18GroupModel $g): string => match ((string) $g->getAttribute('name')) {
                    'empty' => '',
                    'unsafe' => '//evil.example',
                    default => '/admin/v18-group-items/create?group='.$g->getKey(),
                }),
            HasManyRelation::make('items-view-only', RelV18GroupItemResource::class, 'group_id')
                ->title('Mục chỉ ở trang xem')
                ->hiddenOnEdit(),
        ];
    }
}
