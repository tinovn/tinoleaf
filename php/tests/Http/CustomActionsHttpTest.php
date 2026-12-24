<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Http;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User;
use Illuminate\Log\Events\MessageLogged;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use RuntimeException;
use stdClass;
use Tinoleaf\Actions\Action;
use Tinoleaf\Actions\ActionContext;
use Tinoleaf\Actions\ActionOutcome;
use Tinoleaf\Actions\BulkAction;
use Tinoleaf\Actions\HeaderAction;
use Tinoleaf\Forms\Components\MoneyInput;
use Tinoleaf\Forms\Components\MultiSelect;
use Tinoleaf\Forms\Components\Repeater;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Condition;
use Tinoleaf\Forms\Form;
use Tinoleaf\Forms\OptionsContext;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Relations\HasManyRelation;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

/**
 * Ports `go/action_dispatch_test.go` (8 cases), `go/custom_actions_http_test.go` (1 case),
 * `go/v1_8_reorder_fillform_test.go` (`fill_form` & `redirect`), `go/v1_8_visible_when_test.go` &
 * `go/v1_9_options_test.go` (dialog conditions & `optionsUsing`), and `go/v1_10_test.go` (link actions).
 */
final class CustomActionsHttpTest extends TestCase
{
    public const string OWNER_EMAIL = 'admin@example.vn';

    public const string OTHER_EMAIL = 'second@example.vn';

    public const string STAFF_EMAIL = 'staff@example.vn';

    protected function setUp(): void
    {
        parent::setUp();

        CaDialogItemResource::$capturedDialog = null;
        CaDialogItemResource::$lastOptionsRecord = null;
        CaDialogItemResource::$failOptionsCallback = false;
        CaLinkCakeResource::$deniedRowUrlCalls = 0;
        CaLinkCakeResource::$trashedRowUrlCalls = 0;
        CaLinkCakeResource::$pageOnlyDeniedCalls = 0;

        Schema::dropIfExists('ca_link_slices');
        Schema::dropIfExists('ca_link_cakes');
        Schema::dropIfExists('ca_v18_tags');
        Schema::dropIfExists('ca_v18_items');
        Schema::dropIfExists('ca_products');
        Schema::dropIfExists('ca_categories');

        Schema::create('ca_categories', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('ca_products', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->string('sku');
            $table->unsignedBigInteger('category_id');
            $table->bigInteger('price')->default(0);
            $table->boolean('visible')->default(false);
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('ca_v18_items', static function ($table): void {
            $table->id();
            $table->string('title');
            $table->string('options_note')->nullable();
            $table->string('hidden_note')->nullable();
            $table->string('extra_note')->nullable();
            $table->integer('position')->default(0);
            $table->json('option_groups')->nullable();
            $table->timestamps();
        });

        Schema::create('ca_v18_tags', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('ca_link_cakes', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('ca_link_slices', static function ($table): void {
            $table->id();
            $table->unsignedBigInteger('cake_id');
            $table->string('label');
            $table->timestamps();
        });
    }

    public function test_custom_action_check_order(): void
    {
        [$owner, $other, $staff, $cats, $prods] = $this->seedActionShop();

        // Guest -> 401.
        $unauth = $this->postJson('/admin/_action/products/publish', ['key' => $prods[0]]);
        $unauth->assertUnauthorized();
        JsonSchema::assert('Error', (string) $unauth->getContent());

        // Unknown action -> 404.
        $this->actingAs($owner)->postJson('/admin/_action/products/nope', ['key' => $prods[0]])->assertNotFound();

        // Policy::viewAny denied -> 403.
        $this->actingAs($staff)->postJson('/admin/_action/products/publish', ['key' => $prods[0]])->assertForbidden();

        // Outside Resource::query($user), malformed, missing, or soft-deleted key -> 404.
        $trashed = CaProductModel::query()->create([
            'name' => 'Trong thùng rác',
            'sku' => 'TR-1',
            'category_id' => (int) $cats[0],
            'price' => 1000,
            'deleted_at' => now(),
        ]);
        foreach ([$prods[4], 'abc', '0'.$prods[0], (string) $trashed->getKey()] as $notFoundKey) {
            $this->actingAs($owner)->postJson('/admin/_action/products/publish', ['key' => $notFoundKey])->assertNotFound();
        }
        $this->actingAs($owner)->postJson('/admin/_action/products/publish', [], [], JSON_FORCE_OBJECT)->assertNotFound();

        // canRun checked BEFORE reason and data validation: body that would fail 422 still returns 403.
        $this->actingAs($other)->postJson('/admin/_action/products/move', [
            'key' => $prods[0],
            'reason' => 'x',
            'data' => [],
        ])->assertForbidden();

        $this->actingAs($owner)->postJson('/admin/_action/products/publish', ['key' => $prods[1]])->assertForbidden();
        $this->assertFalse((bool) CaProductModel::query()->findOrFail((int) $prods[0])->getAttribute('visible'));

        // Permission & scope checks (404 / 403 including canRun) precede reason/data type checks (400) and 422:
        // 1) Single-record action:
        // - Policy::viewAny denied -> 403 even with invalid reason/data types.
        $this->actingAs($staff)->postJson('/admin/_action/products/publish', [
            'key' => $prods[0],
            'reason' => 123,
            'data' => 'not-an-object',
        ])->assertForbidden();

        // - Missing or out-of-scope key -> 404 even with invalid reason/data types.
        $this->actingAs($owner)->postJson('/admin/_action/products/publish', [
            'reason' => 123,
            'data' => 'not-an-object',
        ])->assertNotFound();
        $this->actingAs($owner)->postJson('/admin/_action/products/publish', [
            'key' => $prods[4],
            'reason' => 123,
            'data' => 'not-an-object',
        ])->assertNotFound();

        // - canRun denied (already visible record or non-owner) -> 403 even with invalid reason/data types.
        $this->actingAs($owner)->postJson('/admin/_action/products/publish', [
            'key' => $prods[1],
            'reason' => 123,
            'data' => 'not-an-object',
        ])->assertForbidden();
        $this->actingAs($other)->postJson('/admin/_action/products/move', [
            'key' => $prods[0],
            'reason' => 123,
            'data' => 'not-an-object',
        ])->assertForbidden();

        // - Once canRun passes, invalid reason/data types return 400 Schema\Error.
        $badTypeSingle = $this->actingAs($owner)->postJson('/admin/_action/products/move', [
            'key' => $prods[0],
            'reason' => 123,
        ])->assertStatus(400);
        JsonSchema::assert('Error', (string) $badTypeSingle->getContent());

        // 2) Bulk action:
        // - Policy::viewAny denied -> 403 before reason/data type checks.
        $this->actingAs($staff)->postJson('/admin/_action/products/show-all', [
            'ids' => [$prods[0]],
            'reason' => 123,
            'data' => 'not-an-object',
        ])->assertForbidden();

        // - Out-of-scope key in batch -> 404 before reason/data type checks.
        $this->actingAs($owner)->postJson('/admin/_action/products/show-all', [
            'ids' => [$prods[0], $prods[4]],
            'reason' => 123,
            'data' => 'not-an-object',
        ])->assertNotFound();

        // - canRun denied on all selected rows -> 200 warning without inspecting reason/data types;
        //   when canRun allows at least one row, invalid reason/data types return 400.
        $this->actingAs($other)->postJson('/admin/_action/products/show-all', [
            'ids' => [$prods[0]],
            'reason' => 123,
            'data' => 'not-an-object',
        ])->assertOk();
        $badTypeBulk = $this->actingAs($owner)->postJson('/admin/_action/products/show-all', [
            'ids' => [$prods[0]],
            'reason' => 123,
        ])->assertStatus(400);
        JsonSchema::assert('Error', (string) $badTypeBulk->getContent());

        // 3) List header action:
        // - Policy::viewAny denied -> 403 before body/reason/data checks.
        $this->actingAs($staff)->postJson('/admin/_action/products/recount', [
            'reason' => 123,
            'data' => 'not-an-object',
        ])->assertForbidden();

        // - canRun denied -> 403 before reason/data type checks (400) and before 422.
        $this->actingAs($other)->postJson('/admin/_action/products/recount', [
            'reason' => 123,
            'data' => 'not-an-object',
        ])->assertForbidden();

        // - Once canRun passes, invalid reason/data types return 400 Schema\Error.
        $badTypeHeader = $this->actingAs($owner)->postJson('/admin/_action/products/recount', [
            'data' => 'not-an-object',
        ])->assertStatus(400);
        JsonSchema::assert('Error', (string) $badTypeHeader->getContent());
    }

    public function test_custom_action_runs_and_answers(): void
    {
        [$owner, , , , $prods] = $this->seedActionShop();

        $res = $this->actingAs($owner)->postJson('/admin/_action/products/publish', ['key' => $prods[0]]);
        $res->assertOk();
        $body = (string) $res->getContent();
        JsonSchema::assert('ActionResult', $body);
        $this->assertSame([
            'notification' => [
                'status' => 'success',
                'title' => 'Đã đăng A nháp',
            ],
        ], json_decode($body, true, 512, JSON_THROW_ON_ERROR));
        $this->assertTrue((bool) CaProductModel::query()->findOrFail((int) $prods[0])->getAttribute('visible'));
    }

    public function test_custom_action_reason_and_fields(): void
    {
        [$owner, , , $cats, $prods] = $this->seedActionShop();

        // Short reason after trim -> 422 on reason.
        $short = $this->actingAs($owner)->postJson('/admin/_action/products/move', [
            'key' => $prods[0],
            'reason' => '  ngắn  ',
            'data' => new stdClass,
        ]);
        $short->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $short->getContent());
        $this->assertSame(['Lý do cần ít nhất 10 ký tự.'], $short->json('errors.reason'));

        // Reason over 1000 characters -> 422 on reason.
        $long = $this->actingAs($owner)->postJson('/admin/_action/products/move', [
            'key' => $prods[0],
            'reason' => str_repeat('a', 1001),
            'data' => new stdClass,
        ]);
        $long->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $long->getContent());
        $this->assertSame(['Lý do dài tối đa 1.000 ký tự.'], $long->json('errors.reason'));

        // Missing required dialog field -> 422 translated to Vietnamese using field label.
        $reason = 'Khách đổi loại bánh';
        $missingField = $this->actingAs($owner)->postJson('/admin/_action/products/move', [
            'key' => $prods[0],
            'reason' => $reason,
            'data' => new stdClass,
        ]);
        $missingField->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $missingField->getContent());
        $this->assertSame(['Nhập danh mục mới.'], $missingField->json('errors')['data.category_id']);

        // Category outside target Resource::query($user) ("Kín") -> 422 choice_not_allowed, DB unchanged.
        $hiddenCat = $this->actingAs($owner)->postJson('/admin/_action/products/move', [
            'key' => $prods[0],
            'reason' => $reason,
            'data' => ['category_id' => $cats[2]],
        ]);
        $hiddenCat->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $hiddenCat->getContent());
        $this->assertSame(['Lựa chọn này không có trong danh sách.'], $hiddenCat->json('errors')['data.category_id']);
        $this->assertSame((int) $cats[0], (int) CaProductModel::query()->findOrFail((int) $prods[0])->getAttribute('category_id'));

        // Valid move trims reason and updates DB.
        $ok = $this->actingAs($owner)->postJson('/admin/_action/products/move', [
            'key' => $prods[0],
            'reason' => '  '.$reason.' ',
            'data' => ['category_id' => $cats[1]],
        ]);
        $ok->assertOk();
        JsonSchema::assert('ActionResult', (string) $ok->getContent());
        $this->assertSame('Đã chuyển: '.$reason, $ok->json('notification.title'));
        $this->assertSame((int) $cats[1], (int) CaProductModel::query()->findOrFail((int) $prods[0])->getAttribute('category_id'));
    }

    public function test_custom_action_out_of_scope_rolls_back(): void
    {
        [$owner, , , , $prods] = $this->seedActionShop();

        $res = $this->actingAs($owner)->postJson('/admin/_action/products/hide', ['key' => $prods[0]]);
        $res->assertForbidden();
        JsonSchema::assert('Error', (string) $res->getContent());
        $this->assertSame('A nháp', CaProductModel::query()->findOrFail((int) $prods[0])->getAttribute('name'));
    }

    public function test_custom_bulk_action(): void
    {
        [$owner, $other, , , $prods] = $this->seedActionShop();

        // Empty and > 100 ids -> 422.
        $this->actingAs($owner)->postJson('/admin/_action/products/show-all', ['ids' => []])->assertStatus(422);
        $many = array_map(static fn (int $i): string => str_repeat('1', $i), range(1, 101));
        $tooMany = $this->actingAs($owner)->postJson('/admin/_action/products/show-all', ['ids' => $many]);
        $tooMany->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $tooMany->getContent());

        // One out-of-scope key fails the whole batch with 404.
        $this->actingAs($owner)->postJson('/admin/_action/products/show-all', [
            'ids' => [$prods[0], $prods[4]],
        ])->assertNotFound();

        // User denied canRun on all selected rows gets 200 warning without running handler.
        $none = $this->actingAs($other)->postJson('/admin/_action/products/show-all', ['ids' => [$prods[0]]]);
        $none->assertOk();
        $noneBody = (string) $none->getContent();
        JsonSchema::assert('ActionResult', $noneBody);
        $this->assertSame([
            'notification' => [
                'status' => 'warning',
                'title' => 'Không bản ghi nào đã chọn được chạy thao tác này.',
            ],
        ], json_decode($noneBody, true, 512, JSON_THROW_ON_ERROR));

        // Failure partway rolls back the entire transaction without leaking internal message.
        $failRes = $this->actingAs($owner)->postJson('/admin/_action/products/show-all', [
            'ids' => [$prods[0], $prods[3]],
        ]);
        $failRes->assertStatus(500);
        $failBody = (string) $failRes->getContent();
        JsonSchema::assert('Error', $failBody);
        $this->assertStringNotContainsString('locked-secret-detail', $failBody);
        $this->assertFalse((bool) CaProductModel::query()->findOrFail((int) $prods[0])->getAttribute('visible'));

        // Partial skip (prod[1] already visible) + duplicate key deduplication.
        $ok = $this->actingAs($owner)->postJson('/admin/_action/products/show-all', [
            'ids' => [$prods[0], $prods[1], $prods[2], $prods[0]],
        ]);
        $ok->assertOk();
        $okBody = (string) $ok->getContent();
        JsonSchema::assert('ActionResult', $okBody);
        $this->assertSame([
            'notification' => [
                'status' => 'warning',
                'title' => 'Đã hiện sản phẩm',
                'body' => '1 bản ghi không được chạy thao tác này nên đã bỏ qua.',
            ],
        ], json_decode($okBody, true, 512, JSON_THROW_ON_ERROR));
        $this->assertTrue((bool) CaProductModel::query()->findOrFail((int) $prods[0])->getAttribute('visible'));
        $this->assertTrue((bool) CaProductModel::query()->findOrFail((int) $prods[2])->getAttribute('visible'));
    }

    public function test_custom_header_action(): void
    {
        [$owner, $other] = $this->seedActionShop();

        // 403 before 422 even when reason > 1000 chars.
        $this->actingAs($other)->postJson('/admin/_action/products/recount', [
            'reason' => str_repeat('x', 1200),
        ])->assertForbidden();

        $res = $this->actingAs($owner)->postJson('/admin/_action/products/recount', [], [], JSON_FORCE_OBJECT);
        $res->assertOk();
        JsonSchema::assert('ActionResult', (string) $res->getContent());
        $this->assertSame('Đã đếm lại kho', $res->json('notification.title'));

        // JSON array top-level bodies ([] / [1]) and JSON array `data` ([] / [1]) are rejected with 400 matching Go.
        foreach ([
            '/admin/_action/products/publish',
            '/admin/_action/products/show-all',
            '/admin/_action/products/recount',
        ] as $actionUri) {
            foreach (['[]', '[1]'] as $rawArray) {
                $arrRes = $this->actingAs($owner)->call(
                    'POST',
                    $actionUri,
                    [],
                    [],
                    [],
                    ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json'],
                    $rawArray,
                );
                $arrRes->assertStatus(400);
                JsonSchema::assert('Error', (string) $arrRes->getContent());
            }
        }

        [$owner2, , , , $prods2] = [
            $owner,
            null,
            null,
            null,
            array_map(static fn (CaProductModel $m): string => (string) $m->getKey(), CaProductModel::query()->orderBy('id')->get()->all()),
        ];
        foreach ([
            json_encode(['key' => $prods2[0], 'data' => []], JSON_THROW_ON_ERROR),
            json_encode(['key' => $prods2[0], 'data' => [1]], JSON_THROW_ON_ERROR),
        ] as $badDataArray) {
            $dataArrRes = $this->actingAs($owner2)->call(
                'POST',
                '/admin/_action/products/publish',
                [],
                [],
                [],
                ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json'],
                $badDataArray,
            );
            $dataArrRes->assertStatus(400);
            JsonSchema::assert('Error', (string) $dataArrRes->getContent());
        }
    }

    public function test_rows_carry_custom_action_permissions(): void
    {
        [$owner, $other, , , $prods] = $this->seedActionShop();

        $ownerRows = $this->actingAs($owner)->getJson('/admin/_rows/products')->assertOk();
        JsonSchema::assert('Rows', (string) $ownerRows->getContent());
        $byKeyOwner = self::actionsByRowKey($ownerRows->json('data'));
        $this->assertSame(['publish' => true, 'move' => true, 'hide' => true], $byKeyOwner[$prods[0]]);
        $this->assertSame(['publish' => false, 'move' => true, 'hide' => true], $byKeyOwner[$prods[1]]);

        $otherRows = $this->actingAs($other)->getJson('/admin/_rows/products')->assertOk();
        JsonSchema::assert('Rows', (string) $otherRows->getContent());
        $byKeyOther = self::actionsByRowKey($otherRows->json('data'));
        $this->assertSame(['publish' => false, 'move' => false, 'hide' => false], $byKeyOther[$prods[0]]);
    }

    public function test_dialog_field_options(): void
    {
        [$owner, $other, , $cats, $prods] = $this->seedActionShop();

        $res = $this->actingAs($owner)->getJson('/admin/_options/products/category_id?action=move&record='.$prods[0]);
        $res->assertOk();
        $body = (string) $res->getContent();
        JsonSchema::assert('Options', $body);
        $this->assertSame([
            'data' => [
                ['value' => $cats[0], 'label' => 'Bánh kem'],
                ['value' => $cats[1], 'label' => 'Bánh mì'],
            ],
        ], json_decode($body, true, 512, JSON_THROW_ON_ERROR));

        $this->actingAs($other)->getJson('/admin/_options/products/category_id?action=move&record='.$prods[0])->assertForbidden();
        $this->actingAs($owner)->getJson('/admin/_options/products/category_id?action=nope&record='.$prods[0])->assertNotFound();
        $this->actingAs($owner)->getJson('/admin/_options/products/category_id?action=move')->assertNotFound();
        $this->actingAs($owner)->getJson('/admin/_options/products/category_id?action=move&record='.$prods[4])->assertNotFound();
        $this->actingAs($owner)->getJson('/admin/_options/products/category_id?action=publish&record='.$prods[0])->assertNotFound();
    }

    public function test_schema_page_emits_filtered_custom_actions(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->access(static fn (): bool => true)
                ->resource(CaFilteredCategoryResource::class),
        );

        $admin = self::makeUser(1, self::OWNER_EMAIL);
        $staff = self::makeUser(2, self::STAFF_EMAIL);

        $draft = (string) CaCategoryModel::query()->create(['name' => 'Bánh nháp'])->getKey();
        $published = (string) CaCategoryModel::query()->create(['name' => 'Đã công bố'])->getKey();

        $adminList = $this->actingAs($admin)->getJson('/admin/_schema?page=categories')->assertOk();
        JsonSchema::assert('Page', (string) $adminList->getContent());
        $this->assertSame(['sync-catalog'], array_column($adminList->json('table.header_actions'), 'name'));

        $staffList = $this->actingAs($staff)->getJson('/admin/_schema?page=categories')->assertOk();
        JsonSchema::assert('Page', (string) $staffList->getContent());
        $this->assertArrayNotHasKey('header_actions', $staffList->json('table'));

        $editDraft = $this->actingAs($admin)->getJson("/admin/_schema?page=categories/{$draft}/edit")->assertOk();
        JsonSchema::assert('Page', (string) $editDraft->getContent());
        $this->assertSame(['publish', 'archive'], array_column($editDraft->json('actions'), 'name'));

        $editPublished = $this->actingAs($admin)->getJson("/admin/_schema?page=categories/{$published}/edit")->assertOk();
        JsonSchema::assert('Page', (string) $editPublished->getContent());
        $this->assertSame(['archive'], array_column($editPublished->json('actions'), 'name'));

        // Staff may not update categories -> 403 on edit page.
        $this->actingAs($staff)->getJson("/admin/_schema?page=categories/{$draft}/edit")->assertForbidden();
    }

    public function test_fill_form_filtering_and_redirect(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->access(static fn (): bool => true)
                ->resource(CaFillFormItemResource::class)
                ->resource(CaNoFormTagResource::class),
        );

        $admin = self::makeUser(1, self::OWNER_EMAIL);
        $staff = self::makeUser(2, self::STAFF_EMAIL);

        $item = CaV18ItemModel::query()->create(['title' => 'Bánh kem']);
        $itemKey = (string) $item->getKey();
        $tag = CaV18TagModel::query()->create(['name' => 'Tag1']);
        $tagKey = (string) $tag->getKey();

        // 1. Single-record action keeps declared form fields and drops unknown keys.
        $resDraft = $this->actingAs($admin)->postJson('/admin/_action/v18-items/draft', ['key' => $itemKey]);
        $resDraft->assertOk();
        $draftBody = (string) $resDraft->getContent();
        JsonSchema::assert('ActionResult', $draftBody);
        $decodedDraft = json_decode($draftBody, true, 512, JSON_THROW_ON_ERROR);
        $this->assertSame([
            'title' => 'Bánh kem (mẫu)',
            'options_note' => 'Ghi chú mẫu',
            'hidden_note' => null,
            'option_groups' => [['name' => 'Kích cỡ']],
        ], $decodedDraft['fill_form']);

        // 2. Single-record action on resource without Form omits fill_form.
        $resNoForm = $this->actingAs($admin)->postJson('/admin/_action/v18-noform/ping', ['key' => $tagKey]);
        $resNoForm->assertOk();
        $noFormBody = (string) $resNoForm->getContent();
        JsonSchema::assert('ActionResult', $noFormBody);
        $this->assertStringNotContainsString('fill_form', $noFormBody);

        // 3. Bulk action strips fill_form.
        $resBulk = $this->actingAs($admin)->postJson('/admin/_action/v18-items/bulk-fill', ['ids' => [$itemKey]]);
        $resBulk->assertOk();
        $bulkBody = (string) $resBulk->getContent();
        JsonSchema::assert('ActionResult', $bulkBody);
        $this->assertStringNotContainsString('fill_form', $bulkBody);

        // 4. List header action strips fill_form.
        $resHeader = $this->actingAs($admin)->postJson('/admin/_action/v18-items/header-fill', [], [], JSON_FORCE_OBJECT);
        $resHeader->assertOk();
        $headerBody = (string) $resHeader->getContent();
        JsonSchema::assert('ActionResult', $headerBody);
        $this->assertStringNotContainsString('fill_form', $headerBody);

        // 5. withRedirect emits redirect and validates against ActionResult schema.
        $resRedir = $this->actingAs($admin)->postJson('/admin/_action/v18-items/jump', ['key' => $itemKey]);
        $resRedir->assertOk();
        JsonSchema::assert('ActionResult', (string) $resRedir->getContent());
        $this->assertSame('v18-items', $resRedir->json('redirect'));

        // 6. 403 before 422 when canRun denies even if reason exceeds 1000 chars.
        $this->actingAs($staff)->postJson('/admin/_action/v18-items/draft', [
            'key' => $itemKey,
            'reason' => str_repeat('x', 1500),
        ])->assertForbidden();
    }

    public function test_action_dialog_conditions_and_options_using_revalidation(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->access(static fn (): bool => true)
                ->resource(CaDialogItemResource::class),
        );

        $admin = self::makeUser(1, self::OWNER_EMAIL);
        $item = CaV18ItemModel::query()->create(['title' => 'Item 1']);
        $key = (string) $item->getKey();

        // 1. visibleWhen + disabledWhen on action dialog:
        // mode = "auto" -> reason_note hidden (dropped), locked_tag locked (default "default-tag").
        $autoRes = $this->actingAs($admin)->postJson('/admin/_action/dialog-items/review', [
            'key' => $key,
            'data' => [
                'mode' => 'auto',
                'reason_note' => 'forged-hidden',
                'locked_tag' => 'forged-locked',
            ],
        ]);
        $autoRes->assertOk();
        JsonSchema::assert('ActionResult', (string) $autoRes->getContent());
        $this->assertSame([
            'mode' => 'auto',
            'locked_tag' => 'default-tag',
        ], CaDialogItemResource::$capturedDialog);

        // mode = "manual" -> both reason_note and locked_tag visible & editable.
        $manualRes = $this->actingAs($admin)->postJson('/admin/_action/dialog-items/review', [
            'key' => $key,
            'data' => [
                'mode' => 'manual',
                'reason_note' => 'approved manually',
                'locked_tag' => 'custom-tag',
            ],
        ]);
        $manualRes->assertOk();
        $this->assertSame([
            'mode' => 'manual',
            'reason_note' => 'approved manually',
            'locked_tag' => 'custom-tag',
        ], CaDialogItemResource::$capturedDialog);

        // 2. optionsUsing re-validation on Select + MultiSelect (`data.pick`, `data.picks`), skipping hidden/locked fields.
        $badOpts = $this->actingAs($admin)->postJson('/admin/_action/dialog-items/apply-opts', [
            'key' => $key,
            'data' => [
                'mode' => 'a',
                'pick' => 'b1',
                'picks' => ['ma1', 'invalid_pick'],
            ],
        ]);
        $badOpts->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $badOpts->getContent());
        $errs = $badOpts->json('errors');
        $this->assertArrayHasKey('data.pick', $errs);
        $this->assertArrayHasKey('data.picks', $errs);

        $okOpts = $this->actingAs($admin)->postJson('/admin/_action/dialog-items/apply-opts', [
            'key' => $key,
            'data' => [
                'mode' => 'a',
                'pick' => 'a1',
                'picks' => ['ma1'],
                'hid' => 'ignored_hidden',
                'lock' => 'ignored_locked',
            ],
        ]);
        $okOpts->assertOk();
        JsonSchema::assert('ActionResult', (string) $okOpts->getContent());
        $this->assertSame($key, CaDialogItemResource::$lastOptionsRecord);

        // 3. optionsUsing callback failure returns generic 500 Error without leaking internal message.
        CaDialogItemResource::$failOptionsCallback = true;
        $errRes = $this->actingAs($admin)->postJson('/admin/_action/dialog-items/apply-opts', [
            'key' => $key,
            'data' => ['mode' => 'a', 'pick' => 'a1'],
        ]);
        $errRes->assertStatus(500);
        $errBody = (string) $errRes->getContent();
        JsonSchema::assert('Error', $errBody);
        $this->assertStringNotContainsString('dialog-boom-secret', $errBody);
    }

    public function test_link_actions_rows_page_and_dispatch(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->access(static fn (): bool => true)
                ->resource(CaLinkCakeResource::class)
                ->resource(CaLinkSliceResource::class)
                ->resource(CaNoFormTagResource::class),
        );

        $boss = self::makeUser(1, self::OWNER_EMAIL);
        $noListAdmin = self::makeUser(2, 'no-list@example.vn');

        $urlMap = CaLinkCakeResource::urlMap();
        /** @var array<string, string> $ids */
        $ids = [];
        foreach (array_keys($urlMap) as $name) {
            $cake = CaLinkCakeModel::query()->create([
                'name' => $name,
                'deleted_at' => $name === 'trashed_row' ? now()->subHour() : null,
            ]);
            $ids[$name] = (string) $cake->getKey();
        }
        CaLinkSliceModel::query()->create(['cake_id' => (int) $ids['ok_normal'], 'label' => 'good']);
        CaLinkSliceModel::query()->create(['cake_id' => (int) $ids['ok_normal'], 'label' => 'bad']);
        CaV18TagModel::query()->create(['name' => 'Plain']);

        // 1. Table _schema emits link: true and new_tab: true without url.
        $listSchema = $this->actingAs($boss)->getJson('/admin/_schema?page=cakes')->assertOk();
        JsonSchema::assert('Page', (string) $listSchema->getContent());
        $linkRowAction = null;
        foreach ($listSchema->json('table.actions') as $ra) {
            if (($ra['type'] ?? '') === 'custom' && ($ra['name'] ?? '') === 'open-detail') {
                $linkRowAction = $ra;
            }
        }
        $this->assertNotNull($linkRowAction);
        $this->assertTrue($linkRowAction['link']);
        $this->assertTrue($linkRowAction['new_tab']);
        $this->assertArrayNotHasKey('url', $linkRowAction);

        // 2. GET _rows?trashed=with: URL evaluated only after canRun === true and non-trashed; warn-once per action.
        /** @var list<string> $warnings */
        $warnings = [];
        Log::listen(static function (MessageLogged $event) use (&$warnings): void {
            if ($event->level === 'warning') {
                $warnings[] = $event->message;
            }
        });
        CaLinkCakeResource::$deniedRowUrlCalls = 0;
        CaLinkCakeResource::$trashedRowUrlCalls = 0;

        $rowsRes = $this->actingAs($boss)->getJson('/admin/_rows/cakes?per_page=25&trashed=with')->assertOk();
        JsonSchema::assert('Rows', (string) $rowsRes->getContent());
        $byName = [];
        foreach ($rowsRes->json('data') as $row) {
            $byName[$row['name']] = $row;
        }

        foreach (['ok_normal', 'ok_root', 'ok_max_len'] as $okName) {
            $this->assertTrue($byName[$okName]['_can']['actions']['open-detail']);
            $this->assertSame($urlMap[$okName], $byName[$okName]['_action_urls']['open-detail']);
        }
        foreach ([
            'empty_url', 'denied_row', 'trashed_row',
            'bad_js', 'bad_proto_rel', 'bad_backslash', 'bad_space', 'bad_http',
            'bad_too_long', 'bad_tab', 'bad_newline', 'bad_nul', 'bad_del',
        ] as $blockedName) {
            $this->assertFalse($byName[$blockedName]['_can']['actions']['open-detail']);
            $this->assertArrayNotHasKey('_action_urls', $byName[$blockedName]);
        }
        $this->assertSame(0, CaLinkCakeResource::$deniedRowUrlCalls);
        $this->assertSame(0, CaLinkCakeResource::$trashedRowUrlCalls);
        $this->assertSame(['tinoleaf: ignored unsafe action URL'], $warnings);

        // Plain table without link actions omits _action_urls entirely.
        $plainRows = $this->actingAs($boss)->getJson('/admin/_rows/v18-noform')->assertOk();
        JsonSchema::assert('Rows', (string) $plainRows->getContent());
        $this->assertStringNotContainsString('"_action_urls"', (string) $plainRows->getContent());

        // RelationManager _rows inherits row link actions through RowProjector.
        $relRows = $this->actingAs($boss)->getJson('/admin/_relations/cakes/'.$ids['ok_normal'].'/slices/_rows')->assertOk();
        JsonSchema::assert('Rows', (string) $relRows->getContent());
        foreach ($relRows->json('data') as $sRow) {
            if ($sRow['label'] === 'good') {
                $this->assertTrue($sRow['_can']['actions']['open-cake']);
                $this->assertSame('/admin/cakes/'.$ids['ok_normal'], $sRow['_action_urls']['open-cake']);
            } else {
                $this->assertFalse($sRow['_can']['actions']['open-cake']);
                $this->assertArrayNotHasKey('_action_urls', $sRow);
            }
        }

        // 3. Page.actions on both view and edit pages.
        foreach (['', '/edit'] as $suffix) {
            $okPage = $this->actingAs($boss)->getJson('/admin/_schema?page=cakes/'.$ids['ok_normal'].$suffix)->assertOk();
            JsonSchema::assert('Page', (string) $okPage->getContent());
            $byAct = array_column($okPage->json('actions'), null, 'name');
            $this->assertTrue($byAct['open-detail']['link']);
            $this->assertTrue($byAct['open-detail']['new_tab']);
            $this->assertSame('/admin/orders/1', $byAct['open-detail']['url']);
            $this->assertTrue($byAct['view-origin']['link']);
            $this->assertArrayNotHasKey('new_tab', $byAct['view-origin']);
            $this->assertSame('/admin/orders/1', $byAct['view-origin']['url']);

            // Denied record: omitted and URL closures NOT called.
            CaLinkCakeResource::$deniedRowUrlCalls = 0;
            CaLinkCakeResource::$pageOnlyDeniedCalls = 0;
            $deniedPage = $this->actingAs($boss)->getJson('/admin/_schema?page=cakes/'.$ids['denied_row'].$suffix)->assertOk();
            JsonSchema::assert('Page', (string) $deniedPage->getContent());
            $this->assertStringNotContainsString('"open-detail"', (string) $deniedPage->getContent());
            $this->assertStringNotContainsString('"view-origin"', (string) $deniedPage->getContent());
            $this->assertSame(0, CaLinkCakeResource::$deniedRowUrlCalls);
            $this->assertSame(0, CaLinkCakeResource::$pageOnlyDeniedCalls);

            // Empty URL: omitted without warning.
            $warnings = [];
            $emptyPage = $this->actingAs($boss)->getJson('/admin/_schema?page=cakes/'.$ids['empty_url'].$suffix)->assertOk();
            JsonSchema::assert('Page', (string) $emptyPage->getContent());
            $this->assertStringNotContainsString('"open-detail"', (string) $emptyPage->getContent());
            $this->assertSame([], $warnings);

            // Unsafe URL: omitted and warned once per action (2 link actions -> 2 warnings).
            $warnings = [];
            $badPage = $this->actingAs($boss)->getJson('/admin/_schema?page=cakes/'.$ids['bad_js'].$suffix)->assertOk();
            JsonSchema::assert('Page', (string) $badPage->getContent());
            $this->assertStringNotContainsString('"open-detail"', (string) $badPage->getContent());
            $this->assertStringNotContainsString('"view-origin"', (string) $badPage->getContent());
            $this->assertSame([
                'tinoleaf: ignored unsafe action URL',
                'tinoleaf: ignored unsafe action URL',
            ], $warnings);

            // A trashed record keeps its links; actions that run are left out.
            $trashedPage = $this->actingAs($boss)->getJson('/admin/_schema?page=cakes/'.$ids['trashed_row'].$suffix)->assertOk();
            JsonSchema::assert('Page', (string) $trashedPage->getContent());
            $this->assertStringContainsString('"/admin/orders/777"', (string) $trashedPage->getContent());
        }

        // 4. POST _action for link actions ALWAYS returns 404 upfront: valid body, bad types, plain text, and before Policy::viewAny.
        $okKey = $ids['ok_normal'];
        $this->actingAs($boss)->postJson('/admin/_action/cakes/open-detail', ['key' => $okKey])->assertNotFound();
        $this->actingAs($boss)->postJson('/admin/_action/cakes/view-origin', ['key' => $okKey])->assertNotFound();

        $badActionBody = ['key' => 12345, 'ids' => 'not-an-array'];
        $this->actingAs($boss)->postJson('/admin/_action/cakes/open-detail', $badActionBody)->assertNotFound();
        $this->actingAs($boss)->postJson('/admin/_action/cakes/open-detail', [])->assertNotFound();
        // Executable action rejects wrong JSON field types with 400 after passing existence + Policy::viewAny.
        $this->actingAs($boss)->postJson('/admin/_action/cakes/plain-run', $badActionBody)->assertStatus(400);

        $this->actingAs($boss)->call(
            'POST',
            '/admin/_action/cakes/open-detail',
            [],
            [],
            [],
            ['CONTENT_TYPE' => 'text/plain', 'HTTP_ACCEPT' => 'application/json', 'HTTP_SEC_FETCH_SITE' => 'same-origin'],
            'not-json',
        )->assertNotFound();

        // User without Policy::viewAny gets 404 on link action (not 403), proving 404 precedes resource authorization.
        $this->actingAs($noListAdmin)->postJson('/admin/_action/cakes/open-detail', ['key' => $okKey])->assertNotFound();
        $this->actingAs($noListAdmin)->postJson('/admin/_action/cakes/plain-run', ['key' => $okKey])->assertForbidden();
    }

    /**
     * @return array{0: User, 1: User, 2: User, 3: list<string>, 4: list<string>}
     */
    private function seedActionShop(): array
    {
        $this->registerPanels(
            Panel::make('admin')
                ->access(static fn (): bool => true)
                ->resource(CaCategoryResource::class)
                ->resource(CaProductResource::class),
        );

        $c0 = (string) CaCategoryModel::query()->create(['name' => 'Bánh kem'])->getKey();
        $c1 = (string) CaCategoryModel::query()->create(['name' => 'Bánh mì'])->getKey();
        $c2 = (string) CaCategoryModel::query()->create(['name' => 'Kín'])->getKey();

        $p0 = (string) CaProductModel::query()->create(['name' => 'A nháp', 'sku' => 'A-1', 'category_id' => (int) $c0, 'price' => 1000, 'visible' => false])->getKey();
        $p1 = (string) CaProductModel::query()->create(['name' => 'B đang bán', 'sku' => 'B-1', 'category_id' => (int) $c0, 'price' => 1000, 'visible' => true])->getKey();
        $p2 = (string) CaProductModel::query()->create(['name' => 'C nháp', 'sku' => 'C-1', 'category_id' => (int) $c0, 'price' => 1000, 'visible' => false])->getKey();
        $p3 = (string) CaProductModel::query()->create(['name' => 'D khoá', 'sku' => 'LOCKED-1', 'category_id' => (int) $c0, 'price' => 1000, 'visible' => false])->getKey();
        $p4 = (string) CaProductModel::query()->create(['name' => 'Ẩn đi', 'sku' => 'AN-1', 'category_id' => (int) $c0, 'price' => 1000, 'visible' => false])->getKey();

        return [
            self::makeUser(1, self::OWNER_EMAIL),
            self::makeUser(2, self::OTHER_EMAIL),
            self::makeUser(3, self::STAFF_EMAIL),
            [$c0, $c1, $c2],
            [$p0, $p1, $p2, $p3, $p4],
        ];
    }

    /**
     * @param  list<array<string, mixed>>  $rows
     * @return array<string, array<string, bool>>
     */
    private static function actionsByRowKey(array $rows): array
    {
        $out = [];
        foreach ($rows as $row) {
            /** @var array<string, bool> $actions */
            $actions = $row['_can']['actions'] ?? [];
            $out[(string) $row['_key']] = $actions;
        }

        return $out;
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
}

final class CaCategoryModel extends Model
{
    protected $table = 'ca_categories';

    protected $guarded = [];
}

final class CaProductModel extends Model
{
    use SoftDeletes;

    protected $table = 'ca_products';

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

final class CaV18ItemModel extends Model
{
    protected $table = 'ca_v18_items';

    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'position' => 'integer',
            'option_groups' => 'array',
        ];
    }
}

final class CaV18TagModel extends Model
{
    protected $table = 'ca_v18_tags';

    protected $guarded = [];
}

final class CaLinkCakeModel extends Model
{
    use SoftDeletes;

    protected $table = 'ca_link_cakes';

    protected $guarded = [];
}

final class CaLinkSliceModel extends Model
{
    protected $table = 'ca_link_slices';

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

final class CaAllowAllPolicy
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

final class CaProductPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return ($user->email ?? '') !== CustomActionsHttpTest::STAFF_EMAIL;
    }

    public function view(Authenticatable $user, CaProductModel $record): bool
    {
        return $this->viewAny($user);
    }

    public function create(Authenticatable $user): bool
    {
        return ($user->email ?? '') === CustomActionsHttpTest::OWNER_EMAIL;
    }

    public function update(Authenticatable $user, CaProductModel $record): bool
    {
        return ($user->email ?? '') === CustomActionsHttpTest::OWNER_EMAIL;
    }

    public function delete(Authenticatable $user, CaProductModel $record): bool
    {
        return ($user->email ?? '') === CustomActionsHttpTest::OWNER_EMAIL;
    }
}

final class CaFilteredCategoryPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return true;
    }

    public function view(Authenticatable $user, CaCategoryModel $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return ($user->email ?? '') === CustomActionsHttpTest::OWNER_EMAIL;
    }

    public function update(Authenticatable $user, CaCategoryModel $record): bool
    {
        return ($user->email ?? '') === CustomActionsHttpTest::OWNER_EMAIL;
    }

    public function delete(Authenticatable $user, CaCategoryModel $record): bool
    {
        return ($user->email ?? '') === CustomActionsHttpTest::OWNER_EMAIL;
    }
}

final class CaLinkCakePolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return ($user->email ?? '') === CustomActionsHttpTest::OWNER_EMAIL;
    }

    public function view(Authenticatable $user, CaLinkCakeModel $record): bool
    {
        return $this->viewAny($user);
    }

    public function create(Authenticatable $user): bool
    {
        return $this->viewAny($user);
    }

    public function update(Authenticatable $user, CaLinkCakeModel $record): bool
    {
        return $this->viewAny($user);
    }

    public function delete(Authenticatable $user, CaLinkCakeModel $record): bool
    {
        return $this->viewAny($user);
    }
}

final class CaCategoryResource extends Resource
{
    protected static string $model = CaCategoryModel::class;

    protected static ?string $slug = 'categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    protected static ?string $policy = CaAllowAllPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return CaCategoryModel::query()->where('ca_categories.name', '!=', 'Kín');
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }
}

final class CaProductResource extends Resource
{
    protected static string $model = CaProductModel::class;

    protected static ?string $slug = 'products';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'sản phẩm';

    protected static string $pluralLabel = 'Sản phẩm';

    protected static ?string $policy = CaProductPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return CaProductModel::query()->where('ca_products.name', '!=', 'Ẩn đi');
    }

    public static function table(Table $table): Table
    {
        $onlyOwner = static fn (Authenticatable $u): bool => ($u->email ?? '') === CustomActionsHttpTest::OWNER_EMAIL;

        $publish = Action::make('publish', 'Đăng bán')
            ->canRun(static fn (Authenticatable $u, CaProductModel $p): bool => $onlyOwner($u) && ! (bool) $p->getAttribute('visible'))
            ->handle(static function (ActionContext $ctx, CaProductModel $p): ActionOutcome {
                $p->forceFill(['visible' => true])->save();

                return ActionOutcome::success('Đã đăng '.$p->getAttribute('name'));
            });

        $move = Action::make('move', 'Đổi danh mục')
            ->confirmReason('Đổi danh mục', 'Ghi rõ lý do.', 10)
            ->field(
                Select::make('category_id')
                    ->label('Danh mục mới')
                    ->relationship(CaCategoryModel::class, 'name')
                    ->required(),
            )
            ->canRun($onlyOwner)
            ->handle(static function (ActionContext $ctx, CaProductModel $p, array $data): ActionOutcome {
                $p->forceFill(['category_id' => (int) $data['category_id']])->save();

                return ActionOutcome::success('Đã chuyển: '.$ctx->reason);
            });

        $hide = Action::make('hide', 'Giấu')
            ->canRun($onlyOwner)
            ->handle(static function (ActionContext $ctx, CaProductModel $p): ActionOutcome {
                $p->forceFill(['name' => 'Ẩn đi'])->save();

                return ActionOutcome::success('Đã giấu');
            });

        $showAll = BulkAction::make('show-all', 'Hiện trên cửa hàng')
            ->canRun(static fn (Authenticatable $u, CaProductModel $p): bool => $onlyOwner($u) && ! (bool) $p->getAttribute('visible'))
            ->handle(static function (ActionContext $ctx, Collection $products): ActionOutcome {
                foreach ($products as $p) {
                    if (! ($p instanceof CaProductModel)) {
                        continue;
                    }
                    if (str_starts_with((string) $p->getAttribute('sku'), 'LOCKED')) {
                        throw new RuntimeException('locked-secret-detail');
                    }
                    $p->forceFill(['visible' => true])->save();
                }

                return ActionOutcome::success('Đã hiện sản phẩm');
            });

        $recount = HeaderAction::make('recount', 'Đếm lại kho')
            ->canRun($onlyOwner)
            ->handle(static fn (ActionContext $ctx): ActionOutcome => ActionOutcome::info('Đã đếm lại kho'));

        return $table
            ->column(TextColumn::make('name')->label('Tên'))
            ->action($publish)
            ->action($move)
            ->action($hide)
            ->bulkAction($showAll)
            ->headerAction($recount);
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('name')->label('Tên')->required())
            ->field(MoneyInput::make('price')->label('Giá'));
    }
}

final class CaFilteredCategoryResource extends Resource
{
    protected static string $model = CaCategoryModel::class;

    protected static ?string $slug = 'categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    protected static ?string $policy = CaFilteredCategoryPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return CaCategoryModel::query();
    }

    private static function publishAction(): Action
    {
        return Action::make('publish', 'Công bố')
            ->icon(Icon::Check)
            ->color(Color::Success)
            ->confirm('Công bố danh mục?', 'Danh mục sẽ hiện trên cửa hàng.')
            ->canRun(static fn (Authenticatable $u, CaCategoryModel $c): bool => ($u->email ?? '') === CustomActionsHttpTest::OWNER_EMAIL
                && $c->getAttribute('name') !== 'Đã công bố')
            ->handle(static fn (ActionContext $ctx, CaCategoryModel $c): ActionOutcome => ActionOutcome::success('Đã công bố '.$c->getAttribute('name')));
    }

    private static function archiveAction(): Action
    {
        return Action::make('archive', 'Lưu trữ')
            ->color(Color::Danger)
            ->canRun(static fn (Authenticatable $u): bool => ($u->email ?? '') === CustomActionsHttpTest::OWNER_EMAIL)
            ->handle(static fn (ActionContext $ctx, CaCategoryModel $c): ActionOutcome => ActionOutcome::warning('Đã lưu trữ '.$c->getAttribute('name')));
    }

    public static function table(Table $table): Table
    {
        $isOwner = static fn (Authenticatable $u): bool => ($u->email ?? '') === CustomActionsHttpTest::OWNER_EMAIL;

        return $table
            ->column(TextColumn::make('name')->label('Tên'))
            ->action(self::publishAction())
            ->action(self::archiveAction())
            ->editAction()
            ->bulkAction(
                BulkAction::make('bulk-publish', 'Công bố đã chọn')
                    ->canRun($isOwner)
                    ->handle(static fn (): ActionOutcome => ActionOutcome::success('Đã công bố')),
            )
            ->headerAction(
                HeaderAction::make('sync-catalog', 'Đồng bộ danh mục')
                    ->icon(Icon::Bolt)
                    ->color(Color::Info)
                    ->canRun($isOwner)
                    ->handle(static fn (): ActionOutcome => ActionOutcome::info('Đã đồng bộ')),
            );
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('name')->label('Tên')->required());
    }

    public static function headerActions(): array
    {
        return [
            self::publishAction(),
            self::archiveAction(),
        ];
    }
}

final class CaFillFormItemResource extends Resource
{
    protected static string $model = CaV18ItemModel::class;

    protected static ?string $slug = 'v18-items';

    protected static string $label = 'mục';

    protected static string $pluralLabel = 'Mục';

    protected static ?string $policy = CaAllowAllPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return CaV18ItemModel::query();
    }

    private static function draftAction(): Action
    {
        return Action::make('draft', 'Viết mô tả mẫu')
            ->canRun(static fn (Authenticatable $u): bool => ($u->email ?? '') === CustomActionsHttpTest::OWNER_EMAIL)
            ->handle(static fn (ActionContext $ctx, CaV18ItemModel $it): ActionOutcome => ActionOutcome::success('Đã điền mô tả mẫu')
                ->fillForm([
                    'title' => $it->getAttribute('title').' (mẫu)',
                    'options_note' => 'Ghi chú mẫu',
                    'hidden_note' => null,
                    'option_groups' => [
                        ['name' => 'Kích cỡ'],
                    ],
                    'secret_col' => 'should_drop',
                    'extra_note' => 'not_in_form',
                    'position' => 999,
                ]));
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('title')->label('Tiêu đề'))
            ->action(self::draftAction())
            ->action(
                Action::make('jump', 'Chuyển trang')
                    ->canRun(static fn (): bool => true)
                    ->handle(static fn (): ActionOutcome => ActionOutcome::success('Đã chuyển')->withRedirect('v18-items')),
            )
            ->bulkAction(
                BulkAction::make('bulk-fill', 'Bulk fill')
                    ->canRun(static fn (): bool => true)
                    ->handle(static fn (): ActionOutcome => ActionOutcome::success('Bulk')->fillForm(['title' => 'strip-bulk'])),
            )
            ->headerAction(
                HeaderAction::make('header-fill', 'Header fill')
                    ->canRun(static fn (): bool => true)
                    ->handle(static fn (): ActionOutcome => ActionOutcome::success('Header')->fillForm(['title' => 'strip-header'])),
            );
    }

    public static function headerActions(): array
    {
        return [self::draftAction()];
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('title')->required())
            ->field(TextInput::make('options_note'))
            ->field(TextInput::make('hidden_note'))
            ->field(Repeater::make('option_groups')->field(TextInput::make('name')->label('Name')));
    }
}

final class CaNoFormTagResource extends Resource
{
    protected static string $model = CaV18TagModel::class;

    protected static ?string $slug = 'v18-noform';

    protected static string $label = 'nhãn';

    protected static string $pluralLabel = 'Nhãn';

    protected static ?string $policy = CaAllowAllPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return CaV18TagModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name')->label('Tên'))
            ->action(
                Action::make('ping', 'Ping')
                    ->canRun(static fn (): bool => true)
                    ->handle(static fn (): ActionOutcome => ActionOutcome::success('Pong')->fillForm(['name' => 'should-drop'])),
            );
    }
}

final class CaDialogItemResource extends Resource
{
    /** @var array<string, mixed>|null */
    public static ?array $capturedDialog = null;

    public static ?string $lastOptionsRecord = null;

    public static bool $failOptionsCallback = false;

    protected static string $model = CaV18ItemModel::class;

    protected static ?string $slug = 'dialog-items';

    protected static ?string $policy = CaAllowAllPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return CaV18ItemModel::query();
    }

    public static function table(Table $table): Table
    {
        $review = Action::make('review', 'Duyệt')
            ->canRun(static fn (): bool => true)
            ->field(
                Select::make('mode')
                    ->label('Chế độ')
                    ->option('auto', 'Tự động')
                    ->option('manual', 'Thủ công')
                    ->default('auto'),
            )
            ->field(
                TextInput::make('reason_note')
                    ->label('Ghi chú')
                    ->visibleWhen(Condition::eq('mode', 'manual')),
            )
            ->field(
                TextInput::make('locked_tag')
                    ->label('Nhãn khoá')
                    ->default('default-tag')
                    ->disabledWhen(Condition::eq('mode', 'auto')),
            )
            ->handle(static function (ActionContext $ctx, CaV18ItemModel $it, array $data): ActionOutcome {
                self::$capturedDialog = $data;

                return ActionOutcome::success('Xong');
            });

        $applyOpts = Action::make('apply-opts', 'Áp dụng')
            ->canRun(static fn (): bool => true)
            ->field(
                Select::make('mode')
                    ->label('Chế độ')
                    ->option('a', 'A')
                    ->option('b', 'B')
                    ->required(),
            )
            ->field(
                Select::make('pick')
                    ->label('Chọn 1')
                    ->optionsUsing(static function (OptionsContext $oc): array {
                        if (self::$failOptionsCallback) {
                            throw new RuntimeException('dialog-boom-secret');
                        }
                        self::$lastOptionsRecord = $oc->record;

                        return ($oc->form['mode'] ?? '') === 'b'
                            ? [new Choice(value: 'b1', label: 'B1')]
                            : [new Choice(value: 'a1', label: 'A1')];
                    })
                    ->dependsOn('mode'),
            )
            ->field(
                MultiSelect::make('picks')
                    ->label('Chọn nhiều')
                    ->optionsUsing(static fn (OptionsContext $oc): array => ($oc->form['mode'] ?? '') === 'b'
                        ? [new Choice(value: 'mb1', label: 'MB1'), new Choice(value: 'mb2', label: 'MB2')]
                        : [new Choice(value: 'ma1', label: 'MA1')])
                    ->dependsOn('mode'),
            )
            ->field(
                Select::make('hid')
                    ->label('Ẩn')
                    ->visibleWhen(Condition::eq('mode', 'b'))
                    ->default('stale_hidden_default')
                    ->optionsUsing(static fn (): array => [new Choice(value: 'only_when_visible', label: 'Visible')]),
            )
            ->field(
                Select::make('lock')
                    ->label('Khoá')
                    ->disabled()
                    ->default('stale_locked_default')
                    ->optionsUsing(static fn (): array => [new Choice(value: 'never_matches_default', label: 'Locked')]),
            )
            ->handle(static fn (): ActionOutcome => ActionOutcome::success('Applied'));

        return $table
            ->column(TextColumn::make('title'))
            ->action($review)
            ->action($applyOpts);
    }
}

final class CaLinkSliceResource extends Resource
{
    protected static string $model = CaLinkSliceModel::class;

    protected static ?string $slug = 'slices';

    protected static string $label = 'miếng';

    protected static string $pluralLabel = 'Miếng bánh';

    protected static ?string $policy = CaAllowAllPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return CaLinkSliceModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('label')->label('Nhãn'))
            ->action(
                Action::make('open-cake', 'Xem bánh')
                    ->icon(Icon::Cube)
                    ->canRun(static fn (): bool => true)
                    ->url(static fn (CaLinkSliceModel $s): string => $s->getAttribute('label') === 'bad'
                        ? 'javascript:alert(1)'
                        : '/admin/cakes/'.$s->getAttribute('cake_id')),
            );
    }
}

final class CaLinkCakeResource extends Resource
{
    public static int $deniedRowUrlCalls = 0;

    public static int $trashedRowUrlCalls = 0;

    public static int $pageOnlyDeniedCalls = 0;

    protected static string $model = CaLinkCakeModel::class;

    protected static ?string $slug = 'cakes';

    protected static string $label = 'bánh';

    protected static string $pluralLabel = 'Bánh';

    protected static ?string $policy = CaLinkCakePolicy::class;

    /**
     * @return array<string, string>
     */
    public static function urlMap(): array
    {
        return [
            'ok_normal' => '/admin/orders/1',
            'ok_root' => '/',
            'ok_max_len' => '/'.str_repeat('a', 2047),
            'empty_url' => '',
            'denied_row' => '/admin/orders/999',
            'trashed_row' => '/admin/orders/777',
            'bad_js' => 'javascript:alert(1)',
            'bad_proto_rel' => '//evil.example',
            'bad_backslash' => '/a\\b',
            'bad_space' => '/a b',
            'bad_http' => 'http://x',
            'bad_too_long' => '/'.str_repeat('a', 2048),
            'bad_tab' => "/a\tb",
            'bad_newline' => "/a\nb",
            'bad_nul' => "/a\x00b",
            'bad_del' => "/a\x7fb",
        ];
    }

    public static function query(Authenticatable $user): Builder
    {
        return CaLinkCakeModel::query();
    }

    private static function openDetailAction(): Action
    {
        $map = self::urlMap();

        return Action::make('open-detail', 'Mở chi tiết')
            ->icon(Icon::User)
            ->newTab()
            ->canRun(static fn (Authenticatable $u, CaLinkCakeModel $c): bool => ($u->email ?? '') === CustomActionsHttpTest::OWNER_EMAIL
                && $c->getAttribute('name') !== 'denied_row')
            ->url(static function (CaLinkCakeModel $c) use ($map): string {
                if ($c->getAttribute('name') === 'denied_row') {
                    self::$deniedRowUrlCalls++;
                }
                if ($c->getAttribute('deleted_at') !== null) {
                    self::$trashedRowUrlCalls++;
                }

                return $map[(string) $c->getAttribute('name')] ?? '';
            });
    }

    private static function pageOnlyLinkAction(): Action
    {
        $map = self::urlMap();

        return Action::make('view-origin', 'Xem nguồn')
            ->icon(Icon::Tag)
            ->canRun(static fn (Authenticatable $u, CaLinkCakeModel $c): bool => ($u->email ?? '') === CustomActionsHttpTest::OWNER_EMAIL
                && $c->getAttribute('name') !== 'denied_row')
            ->url(static function (CaLinkCakeModel $c) use ($map): string {
                if ($c->getAttribute('name') === 'denied_row') {
                    self::$pageOnlyDeniedCalls++;
                }

                return $map[(string) $c->getAttribute('name')] ?? '';
            });
    }

    private static function plainRunAction(): Action
    {
        return Action::make('plain-run', 'Chạy thường')
            ->canRun(static fn (): bool => true)
            ->handle(static fn (ActionContext $ctx, CaLinkCakeModel $c): ActionOutcome => ActionOutcome::success('OK '.$c->getAttribute('name')));
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name')->label('Tên'))
            ->action(self::openDetailAction())
            ->action(self::plainRunAction())
            ->viewAction()
            ->editAction();
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('name')->label('Tên')->required());
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->entry(TextEntry::make('name')->label('Tên'));
    }

    public static function headerActions(): array
    {
        return [
            self::openDetailAction(),
            self::pageOnlyLinkAction(),
            self::plainRunAction(),
        ];
    }

    public static function relations(): array
    {
        return [
            HasManyRelation::make('slices', CaLinkSliceResource::class, 'cake_id')
                ->title('Miếng bánh'),
        ];
    }
}
