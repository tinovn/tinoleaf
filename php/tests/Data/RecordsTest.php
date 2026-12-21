<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Data;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Foundation\Auth\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Schema;
use RuntimeException;
use Tinoleaf\Database\RecordWriter;
use Tinoleaf\Forms\Components\FileUpload;
use Tinoleaf\Forms\Components\JsonInput;
use Tinoleaf\Forms\Components\MoneyInput;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\Textarea;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Components\Toggle;
use Tinoleaf\Forms\Condition;
use Tinoleaf\Forms\Fieldset;
use Tinoleaf\Forms\Form;
use Tinoleaf\Forms\Section;
use Tinoleaf\Forms\Tab;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Columns\ToggleColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

final class RecordsTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        RcProductResource::$failDeleteOnSku = null;
        RcV17ItemResource::$staticDisabledOnSale = false;
    }

    public function test_record_shows_only_form_fields_and_respects_scope_and_permissions(): void
    {
        [$admin, $staff, $cats, $prods] = $this->seedShop();

        $res = $this->actingAs($admin)->getJson('/admin/_records/products/'.$prods[0]);
        $res->assertOk();
        $body = (string) $res->getContent();
        JsonSchema::assert('Record', $body);
        $this->assertSame([
            'key' => (string) $prods[0],
            'data' => [
                'name' => 'Bánh kem dâu 20 cm',
                'category_id' => (string) $cats[0],
                'price' => 390000,
            ],
            'can' => ['update' => false, 'delete' => false],
            'labels' => ['category_id' => 'Bánh kem'],
        ], json_decode($body, true, 512, JSON_THROW_ON_ERROR));

        // Category 3 ("Kín") is outside CategoryResource::query -> omits `labels`.
        $hiddenCatRes = $this->actingAs($admin)->getJson('/admin/_records/products/'.$prods[3]);
        $hiddenCatRes->assertOk();
        $hiddenCatBody = (string) $hiddenCatRes->getContent();
        JsonSchema::assert('Record', $hiddenCatBody);
        $this->assertStringNotContainsString('"labels"', $hiddenCatBody);

        // Malformed keys ("01", "1.0") and out-of-scope records return 404.
        $this->actingAs($admin)->getJson('/admin/_records/products/0'.$prods[0])->assertNotFound();
        $this->actingAs($admin)->getJson('/admin/_records/products/'.$prods[0].'.0')->assertNotFound();
        $this->actingAs($admin)->getJson('/admin/_records/products/'.$prods[4])->assertNotFound();
        $this->actingAs($admin)->getJson('/admin/_records/products/999999')->assertNotFound();

        // Category "Bánh mì" refuses canView -> 403.
        $this->actingAs($admin)->getJson('/admin/_records/categories/'.$cats[1])->assertForbidden();

        // Without canViewAny, nothing leaks which keys exist.
        $this->actingAs($staff)->getJson('/admin/_records/products/'.$prods[0])->assertForbidden();
        $this->actingAs($staff)->getJson('/admin/_records/products/999999')->assertForbidden();
    }

    public function test_create_checks_permission_then_input_then_scope_and_prevents_mass_assignment(): void
    {
        [$admin, $staff, $cats] = $this->seedShop();

        // 403 before 422: unauthorized user learns nothing from validation.
        $this->actingAs($staff)->postJson('/admin/_records/products', [])->assertForbidden();

        $invalid = $this->actingAs($admin)->postJson('/admin/_records/products', ['price' => 1]);
        $invalid->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $invalid->getContent());

        // Category outside related resource's query is rejected with 422.
        $outRel = $this->actingAs($admin)->postJson('/admin/_records/products', [
            'name' => 'Bánh quy',
            'category_id' => (string) $cats[2],
        ]);
        $outRel->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $outRel->getContent());
        $this->assertSame(['Lựa chọn này không có trong danh sách.'], $outRel->json('errors.category_id'));

        // Valid create -> 201 Saved; undeclared `sku` sent by client is ignored (not mass-assigned).
        $created = $this->actingAs($admin)->postJson('/admin/_records/products', [
            'name' => 'Bánh quy',
            'category_id' => (string) $cats[1],
            'price' => 25000,
            'sku' => 'CLIENT-FORGED-SKU',
        ]);
        $created->assertStatus(201);
        $createdBody = (string) $created->getContent();
        JsonSchema::assert('Saved', $createdBody);

        $savedKey = (int) $created->json('key');
        $stored = RcProductModel::query()->findOrFail($savedKey);
        $this->assertSame('Bánh quy', $stored->getAttribute('name'));
        $this->assertSame('MOI', $stored->getAttribute('sku'));

        // Record created outside Resource::query($user) is rolled back with 403.
        $countBefore = RcProductModel::query()->count();
        $this->actingAs($admin)->postJson('/admin/_records/products', [
            'name' => 'Ẩn đi',
            'category_id' => (string) $cats[0],
            'price' => 10000,
        ])->assertForbidden();
        $this->assertSame($countBefore, RcProductModel::query()->count());
    }

    public function test_update_checks_record_then_permission_preserves_omitted_fields_and_rolls_back_out_of_scope(): void
    {
        [$admin, $staff, $cats, $prods] = $this->seedShop();

        $this->actingAs($admin)->patchJson('/admin/_records/products/'.$prods[4], ['name' => 'x'])->assertNotFound();
        $this->actingAs($staff)->patchJson('/admin/_records/products/'.$prods[1], ['name' => ''])->assertForbidden();

        // canUpdate refuses product 0 (price 390000 >= 100000) -> 403 before 422!
        $this->actingAs($admin)->patchJson('/admin/_records/products/'.$prods[0], ['name' => ''])->assertForbidden();

        $badName = $this->actingAs($admin)->patchJson('/admin/_records/products/'.$prods[1], ['name' => '']);
        $badName->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $badName->getContent());

        $this->actingAs($admin)->patchJson('/admin/_records/products/'.$prods[1], [
            'category_id' => (string) $cats[2],
        ])->assertStatus(422);

        // Omitted fields keep their stored value.
        $ok = $this->actingAs($admin)->patchJson('/admin/_records/products/'.$prods[1], ['price' => 36000]);
        $ok->assertOk();
        $okBody = (string) $ok->getContent();
        JsonSchema::assert('Saved', $okBody);
        $this->assertSame(['key' => (string) $prods[1]], json_decode($okBody, true, 512, JSON_THROW_ON_ERROR));

        $after = RcProductModel::query()->findOrFail($prods[1]);
        $this->assertSame('Bánh mì bơ tỏi', $after->getAttribute('name'));
        $this->assertSame(36000, (int) $after->getAttribute('price'));
        $this->assertSame($cats[1], (int) $after->getAttribute('category_id'));

        // Update moving record outside Resource::query($user) rolls back with 403.
        $this->actingAs($admin)->patchJson('/admin/_records/products/'.$prods[1], ['name' => 'Ẩn đi'])->assertForbidden();
        $rolledBack = RcProductModel::query()->findOrFail($prods[1]);
        $this->assertSame('Bánh mì bơ tỏi', $rolledBack->getAttribute('name'));
    }

    public function test_delete_and_bulk_delete_permissions_bounds_dedup_and_transaction_rollback(): void
    {
        [$admin, $staff, $cats, $prods] = $this->seedShop();

        $this->actingAs($admin)->deleteJson('/admin/_records/products/'.$prods[0])->assertForbidden();
        $this->actingAs($staff)->deleteJson('/admin/_records/products/'.$prods[2])->assertForbidden();
        $this->actingAs($admin)->deleteJson('/admin/_records/products/'.$prods[4])->assertNotFound();
        $this->actingAs($admin)->deleteJson('/admin/_records/products/'.$prods[2])->assertNoContent();

        $many = array_map(static fn (int $n): string => (string) $n, range(1, 101));
        foreach ([[], ['ids' => []], ['ids' => $many]] as $badBody) {
            $badRes = $this->actingAs($admin)->postJson('/admin/_action/products/bulk_delete', $badBody);
            $badRes->assertStatus(422);
            JsonSchema::assert('ValidationError', (string) $badRes->getContent());
        }

        // One key out of scope or malformed refuses the whole batch with 404.
        $this->actingAs($admin)->postJson('/admin/_action/products/bulk_delete', [
            'ids' => [(string) $prods[1], (string) $prods[4]],
        ])->assertNotFound();
        $this->actingAs($admin)->postJson('/admin/_action/products/bulk_delete', [
            'ids' => [(string) $prods[1], '0'.$prods[1]],
        ])->assertNotFound();

        // Product 1 hidden -> deletable; product 0 visible -> skipped; duplicate product 1 counted once.
        RcProductModel::query()->whereKey($prods[1])->update(['visible' => false]);
        $res = $this->actingAs($admin)->postJson('/admin/_action/products/bulk_delete', [
            'ids' => [(string) $prods[1], (string) $prods[0], (string) $prods[1]],
        ]);
        $res->assertOk();
        $resBody = (string) $res->getContent();
        JsonSchema::assert('ActionResult', $resBody);
        $this->assertSame('warning', $res->json('notification.status'));
        $this->assertSame('Đã xoá 1 trong 2 bản ghi', $res->json('notification.title'));
        $this->assertSame(3, RcProductModel::query()->count());

        $this->actingAs($staff)->postJson('/admin/_action/products/bulk_delete', [
            'ids' => [(string) $prods[0]],
        ])->assertForbidden();

        // Failing halfway inside bulk_delete rolls back the entire transaction.
        $pC = RcProductModel::query()->create(['name' => 'Ba', 'sku' => 'C', 'category_id' => $cats[0], 'price' => 10, 'visible' => false]);
        $pD = RcProductModel::query()->create(['name' => 'Bốn', 'sku' => 'D', 'category_id' => $cats[0], 'price' => 10, 'visible' => false]);
        $beforeFail = RcProductModel::query()->count();
        RcProductResource::$failDeleteOnSku = 'D';

        $this->actingAs($admin)->postJson('/admin/_action/products/bulk_delete', [
            'ids' => [(string) $pC->getKey(), (string) $pD->getKey()],
        ])->assertStatus(500);
        $this->assertSame($beforeFail, RcProductModel::query()->count());
    }

    public function test_records_and_options_see_fields_nested_inside_tabs_sections_and_fieldsets(): void
    {
        [$admin, , $cats, $prods] = $this->seedShop([RcCategoryResource::class, RcTabProductResource::class]);

        $pageRes = $this->actingAs($admin)->getJson('/admin/_schema?page=tab-products/create');
        $pageRes->assertOk();
        $pageBody = (string) $pageRes->getContent();
        JsonSchema::assert('Page', $pageBody);
        $this->assertStringContainsString('"sections":[]', $pageBody);
        $this->assertStringContainsString('"tabs":[', $pageBody);

        $optRes = $this->actingAs($admin)->getJson('/admin/_options/tab-products/category_id');
        $optRes->assertOk();
        $optBody = (string) $optRes->getContent();
        JsonSchema::assert('Options', $optBody);
        $this->assertStringContainsString('Bánh kem', $optBody);
        $this->assertStringNotContainsString('Kín', $optBody);

        $recRes = $this->actingAs($admin)->getJson('/admin/_records/tab-products/'.$prods[0]);
        $recRes->assertOk();
        $recBody = (string) $recRes->getContent();
        JsonSchema::assert('Record', $recBody);
        $this->assertSame([
            'key' => (string) $prods[0],
            'data' => [
                'name' => 'Bánh kem dâu 20 cm',
                'category_id' => (string) $cats[0],
                'price' => 390000,
                'visible' => true,
            ],
            'can' => ['update' => false, 'delete' => false],
            'labels' => ['category_id' => 'Bánh kem'],
        ], json_decode($recBody, true, 512, JSON_THROW_ON_ERROR));

        $denied = $this->actingAs($admin)->postJson('/admin/_records/tab-products', [
            'name' => 'Bánh ngoài quyền',
            'category_id' => (string) $cats[2],
            'price' => 100000,
        ]);
        $denied->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $denied->getContent());
        $this->assertArrayHasKey('category_id', $denied->json('errors'));

        $created = $this->actingAs($admin)->postJson('/admin/_records/tab-products', [
            'name' => 'Bánh tab',
            'category_id' => (string) $cats[1],
            'price' => 45000,
        ]);
        $created->assertStatus(201);
        JsonSchema::assert('Saved', (string) $created->getContent());

        $this->actingAs($admin)->patchJson('/admin/_records/tab-products/'.$prods[1], [
            'price' => 42000,
        ])->assertOk();

        $updated = $this->actingAs($admin)->getJson('/admin/_records/tab-products/'.$prods[1]);
        $updated->assertOk();
        $this->assertSame(42000, $updated->json('data.price'));
        $this->assertTrue($updated->json('data.visible'));
    }

    public function test_disabled_when_static_disabled_and_visible_when_chain(): void
    {
        $this->createV17AndV18Tables();
        $this->registerPanel(
            Panel::make('admin')
                ->path('/admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resources([RcV17ItemResource::class, RcV18ChainResource::class]),
        );

        $admin = self::makeUser(1, 'admin@example.vn', true);
        $viewer = self::makeUser(2, 'viewer@example.vn', true);

        // 1. Create with on_sale=false (default): sale_price stripped to null, discount_code uses default "NONE".
        $c1 = $this->actingAs($admin)->postJson('/admin/_records/v17-items', [
            'title' => 'Sản phẩm A',
            'sale_price' => 99000,
            'discount_code' => 'HACK',
        ]);
        $c1->assertStatus(201);
        $recA = RcV17ItemModel::query()->findOrFail((int) $c1->json('key'));
        $this->assertNull($recA->getAttribute('sale_price'));
        $this->assertSame('NONE', $recA->getAttribute('discount_code'));

        // 2. Create with on_sale=true: both values saved.
        $c2 = $this->actingAs($admin)->postJson('/admin/_records/v17-items', [
            'title' => 'Sản phẩm B',
            'on_sale' => true,
            'sale_price' => 55000,
            'discount_code' => 'SALE55',
        ]);
        $c2->assertStatus(201);
        $recB = RcV17ItemModel::query()->findOrFail((int) $c2->json('key'));
        $this->assertSame(55000, (int) $recB->getAttribute('sale_price'));
        $this->assertSame('SALE55', $recB->getAttribute('discount_code'));

        // 3. Update when locked (on_sale=false, status=done): existing values preserved; malformed JSON on locked raw_json ignored.
        $seed = RcV17ItemModel::query()->create([
            'title' => 'Sản phẩm C',
            'on_sale' => false,
            'sale_price' => 88000,
            'discount_code' => 'GIU_NGUYEN',
            'status' => 'done',
        ]);
        $this->actingAs($admin)->patchJson('/admin/_records/v17-items/'.$seed->getKey(), [
            'sale_price' => 12000,
            'discount_code' => 'BI_BO',
            'raw_json' => '{not valid json',
        ])->assertOk();
        $seed->refresh();
        $this->assertSame(88000, (int) $seed->getAttribute('sale_price'));
        $this->assertSame('GIU_NGUYEN', $seed->getAttribute('discount_code'));

        // 4. Same-request unlock (on_sale: false -> true).
        $this->actingAs($admin)->patchJson('/admin/_records/v17-items/'.$seed->getKey(), [
            'on_sale' => true,
            'sale_price' => 42000,
            'discount_code' => 'MO_KHOA',
        ])->assertOk();
        $seed->refresh();
        $this->assertTrue((bool) $seed->getAttribute('on_sale'));
        $this->assertSame(42000, (int) $seed->getAttribute('sale_price'));
        $this->assertSame('MO_KHOA', $seed->getAttribute('discount_code'));

        // 5. Statically disabled target on_sale cannot be flipped by client to unlock sale_price, nor written.
        RcV17ItemResource::$staticDisabledOnSale = true;
        $lockedSeed = RcV17ItemModel::query()->create([
            'title' => 'Khoá tĩnh',
            'on_sale' => false,
            'sale_price' => 77000,
            'status' => 'new',
        ]);
        $this->actingAs($admin)->patchJson('/admin/_records/v17-items/'.$lockedSeed->getKey(), [
            'on_sale' => true,
            'sale_price' => 11000,
        ])->assertOk();
        $lockedSeed->refresh();
        $this->assertFalse((bool) $lockedSeed->getAttribute('on_sale'));
        $this->assertSame(77000, (int) $lockedSeed->getAttribute('sale_price'));

        $staticCreate = $this->actingAs($admin)->postJson('/admin/_records/v17-items', [
            'title' => 'Khoá tĩnh mới',
            'on_sale' => true,
        ]);
        $staticCreate->assertStatus(201);
        $freshStatic = RcV17ItemModel::query()->findOrFail((int) $staticCreate->json('key'));
        $this->assertFalse((bool) $freshStatic->getAttribute('on_sale'));

        // 403 before 422 for viewer even when sending invalid JSON and missing title.
        $this->actingAs($viewer)->postJson('/admin/_records/v17-items', ['specs' => '{invalid'])->assertForbidden();
        $this->actingAs($viewer)->patchJson('/admin/_records/v17-items/'.$lockedSeed->getKey(), ['specs' => '{invalid'])->assertForbidden();

        // 6. visibleWhen chain: kind -> question_type -> options_note + extra_note disabledWhen(blank(question_type)).
        $chain1 = $this->actingAs($admin)->postJson('/admin/_records/v18-chain', [
            'title' => 'Sec 1',
            'kind' => 'section',
            'question_type' => 'text',
            'options_note' => 'client-hack-opts',
            'hidden_note' => 'visible-sec-note',
            'extra_note' => 'client-hack-extra',
        ]);
        $chain1->assertStatus(201);
        $row1 = RcV18ChainModel::query()->findOrFail((int) $chain1->json('key'));
        $this->assertSame('choice', $row1->getAttribute('question_type'));
        $this->assertSame('opts-default', $row1->getAttribute('options_note'));
        $this->assertSame('extra-default', $row1->getAttribute('extra_note'));
        $this->assertSame('visible-sec-note', $row1->getAttribute('hidden_note'));

        $chain2 = $this->actingAs($admin)->postJson('/admin/_records/v18-chain', [
            'title' => 'Q 1',
            'kind' => 'question',
            'question_type' => 'text',
            'options_note' => 'should-use-default',
            'hidden_note' => 'should-be-nil',
            'extra_note' => 'editable-extra',
        ]);
        $chain2->assertStatus(201);
        $key2 = (string) $chain2->json('key');
        $row2 = RcV18ChainModel::query()->findOrFail((int) $key2);
        $this->assertNull($row2->getAttribute('hidden_note'));
        $this->assertSame('opts-default', $row2->getAttribute('options_note'));
        $this->assertSame('editable-extra', $row2->getAttribute('extra_note'));

        $this->actingAs($admin)->patchJson('/admin/_records/v18-chain/'.$key2, [
            'question_type' => 'choice',
            'options_note' => 'saved-opts',
        ])->assertOk();
        $this->actingAs($admin)->patchJson('/admin/_records/v18-chain/'.$key2, [
            'kind' => 'section',
            'question_type' => 'text',
            'options_note' => 'forged-opts',
            'extra_note' => 'forged-extra',
        ])->assertOk();

        $row2->refresh();
        $this->assertSame('choice', $row2->getAttribute('question_type'));
        $this->assertSame('saved-opts', $row2->getAttribute('options_note'));
        $this->assertSame('editable-extra', $row2->getAttribute('extra_note'));
    }

    public function test_json_input_formatting_compaction_clearing_errors_and_unbound_file_upload(): void
    {
        $this->createV17AndV18Tables();
        $this->registerPanel(
            Panel::make('admin')
                ->path('/admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resources([RcV17ItemResource::class]),
            Panel::make('en')
                ->path('/en')
                ->locale(Locale::En)
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resources([RcRequiredJsonEnResource::class]),
        );

        $admin = self::makeUser(1, 'admin@example.vn', true);
        $inputPretty = "{\n    \"a\":   1,\n    \"b\":   \"Táo\"\n}";
        $wantPretty = "{\n  \"a\": 1,\n  \"b\": \"Táo\"\n}";

        $created = $this->actingAs($admin)->postJson('/admin/_records/v17-items', [
            'title' => 'JSON đủ kiểu',
            'specs' => $inputPretty,
            'raw_json' => $inputPretty,
            'raw_msg' => $inputPretty,
        ]);
        $created->assertStatus(201);
        $savedKey = (string) $created->json('key');

        $stored = RcV17ItemModel::query()->findOrFail((int) $savedKey);
        $this->assertSame('{"a":1,"b":"Táo"}', $stored->getRawOriginal('raw_json'));

        $recRes = $this->actingAs($admin)->getJson('/admin/_records/v17-items/'.$savedKey);
        $recRes->assertOk();
        JsonSchema::assert('Record', (string) $recRes->getContent());
        foreach (['specs', 'raw_json', 'raw_msg'] as $col) {
            $this->assertSame($wantPretty, $recRes->json('data.'.$col));
        }

        // Clearing via empty / whitespace / null stores null and reads back null.
        $this->actingAs($admin)->patchJson('/admin/_records/v17-items/'.$savedKey, [
            'specs' => '   ',
            'raw_json' => '',
            'raw_msg' => null,
        ])->assertOk();

        $cleared = $this->actingAs($admin)->getJson('/admin/_records/v17-items/'.$savedKey);
        $cleared->assertOk();
        foreach (['specs', 'raw_json', 'raw_msg'] as $col) {
            $this->assertNull($cleared->json('data.'.$col));
        }

        // Syntax error -> 422 in Vietnamese with line & column.
        $badVi = $this->actingAs($admin)->postJson('/admin/_records/v17-items', [
            'title' => 'Lỗi cú pháp',
            'specs' => "{\n  \"a\": \n}",
        ]);
        $badVi->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $badVi->getContent());
        $this->assertStringContainsString('Nội dung JSON không hợp lệ ở dòng ', (string) $badVi->json('errors.specs.0'));

        // Oversize (> 65536 bytes) -> 422 in Vietnamese.
        $oversize = '{"a":"'.str_repeat('x', JsonInput::MAX_BYTES).'"}';
        $bigVi = $this->actingAs($admin)->postJson('/admin/_records/v17-items', [
            'title' => 'Quá cỡ',
            'specs' => $oversize,
        ]);
        $bigVi->assertStatus(422);
        $this->assertSame('Nội dung JSON tối đa 65536 byte.', $bigVi->json('errors.specs.0'));

        // FileUpload returns 422 when UploadStorageContract is unbound.
        $fileRes = $this->actingAs($admin)->postJson('/admin/_records/v17-items', [
            'title' => 'Có tệp',
            'attachment' => '_tmp/fake.png',
        ]);
        $fileRes->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $fileRes->getContent());
        $this->assertArrayHasKey('attachment', $fileRes->json('errors'));

        // English panel: required blank JSON -> 422, syntax error -> English, oversize -> English, valid -> 201.
        $emptyEn = $this->actingAs($admin)->postJson('/en/_records/req-json', [
            'title' => 'Empty required',
            'specs' => '   ',
        ]);
        $emptyEn->assertStatus(422);
        $this->assertArrayHasKey('specs', $emptyEn->json('errors'));

        $badEn = $this->actingAs($admin)->postJson('/en/_records/req-json', [
            'title' => 'Bad',
            'specs' => '{"a":}',
        ]);
        $badEn->assertStatus(422);
        $this->assertStringContainsString('Invalid JSON at line ', (string) $badEn->json('errors.specs.0'));

        $bigEn = $this->actingAs($admin)->postJson('/en/_records/req-json', [
            'title' => 'Big',
            'specs' => $oversize,
        ]);
        $bigEn->assertStatus(422);
        $this->assertSame('JSON content may be at most 65536 bytes.', $bigEn->json('errors.specs.0'));

        $this->actingAs($admin)->postJson('/en/_records/req-json', [
            'title' => 'Valid',
            'specs' => '{"a": 1}',
        ])->assertStatus(201);
    }

    public function test_records_endpoints_reject_json_array_bodies_with_400_matching_go(): void
    {
        [$admin, , , $prods] = $this->seedShop();

        // Unit check on RecordWriter::decodeJsonObjectBody: {} -> [], [] / [1] -> null.
        $this->assertSame([], RecordWriter::decodeJsonObjectBody(Request::create('/admin/_records/products', 'POST', [], [], [], [], '{}')));
        $this->assertNull(RecordWriter::decodeJsonObjectBody(Request::create('/admin/_records/products', 'POST', [], [], [], [], '[]')));
        $this->assertNull(RecordWriter::decodeJsonObjectBody(Request::create('/admin/_records/products', 'POST', [], [], [], [], '[1, 2]')));

        foreach (['[]', '[1, 2]', '["name"]'] as $arrayBody) {
            $postRes = $this->actingAs($admin)->call(
                'POST',
                '/admin/_records/products',
                [],
                [],
                [],
                ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json'],
                $arrayBody,
            );
            $postRes->assertStatus(400);
            JsonSchema::assert('Error', (string) $postRes->getContent());

            $patchRes = $this->actingAs($admin)->call(
                'PATCH',
                '/admin/_records/products/'.$prods[1],
                [],
                [],
                [],
                ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json'],
                $arrayBody,
            );
            $patchRes->assertStatus(400);
            JsonSchema::assert('Error', (string) $patchRes->getContent());
        }
    }

    /**
     * @param  list<class-string<\Tinoleaf\Resource>>|null  $resources
     * @return array{0: User, 1: User, 2: list<int>, 3: list<int>}
     */
    private function seedShop(?array $resources = null): array
    {
        Schema::create('rc_categories', static function ($table): void {
            $table->id();
            $table->string('name');
        });

        Schema::create('rc_products', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->string('sku')->default('MOI');
            $table->unsignedBigInteger('category_id');
            $table->bigInteger('price')->default(0);
            $table->boolean('visible')->default(true);
        });

        $this->registerPanel(
            Panel::make('admin')
                ->path('/admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resources($resources ?? [RcCategoryResource::class, RcProductResource::class]),
        );

        $cats = [];
        foreach (['Bánh kem', 'Bánh mì', 'Kín'] as $name) {
            $cat = RcCategoryModel::query()->create(['name' => $name]);
            $cats[] = (int) $cat->getKey();
        }

        $prods = [];
        foreach ([
            ['name' => 'Bánh kem dâu 20 cm', 'sku' => 'BK-0142', 'category_id' => $cats[0], 'price' => 390000, 'visible' => true],
            ['name' => 'Bánh mì bơ tỏi', 'sku' => 'BM-0007', 'category_id' => $cats[1], 'price' => 35000, 'visible' => true],
            ['name' => 'BÁNH KEM ĐẶC BIỆT', 'sku' => 'BK-0200', 'category_id' => $cats[0], 'price' => 520000, 'visible' => false],
            ['name' => 'Giảm 50%_off', 'sku' => 'KM-0001', 'category_id' => $cats[2], 'price' => 10000, 'visible' => true],
            ['name' => 'Ẩn đi', 'sku' => 'AN-0001', 'category_id' => $cats[0], 'price' => 1, 'visible' => false],
        ] as $seed) {
            $prod = RcProductModel::query()->create($seed);
            $prods[] = (int) $prod->getKey();
        }

        return [
            self::makeUser(1, 'admin@example.vn', true),
            self::makeUser(2, 'staff@example.vn', true),
            $cats,
            $prods,
        ];
    }

    private function createV17AndV18Tables(): void
    {
        Schema::create('rc_v17_items', static function ($table): void {
            $table->id();
            $table->string('title');
            $table->text('note')->nullable();
            $table->boolean('on_sale')->default(false);
            $table->bigInteger('sale_price')->nullable();
            $table->string('discount_code')->nullable();
            $table->string('status')->default('new');
            $table->json('specs')->nullable();
            $table->text('raw_json')->nullable();
            $table->json('raw_msg')->nullable();
            $table->string('attachment')->nullable();
        });

        Schema::create('rc_v18_chain', static function ($table): void {
            $table->id();
            $table->string('title');
            $table->string('kind')->default('question');
            $table->string('question_type')->nullable();
            $table->string('options_note')->nullable();
            $table->string('hidden_note')->nullable();
            $table->string('extra_note')->nullable();
        });
    }

    private function registerPanel(Panel ...$panels): void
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

    private static function makeUser(int $id, string $email, bool $isAdmin): User
    {
        $user = new User;
        $user->forceFill([
            'id' => $id,
            'name' => explode('@', $email)[0],
            'email' => $email,
            'is_admin' => $isAdmin,
        ]);

        return $user;
    }
}

final class RcCategoryModel extends Model
{
    public $timestamps = false;

    protected $table = 'rc_categories';

    protected $guarded = [];
}

final class RcProductModel extends Model
{
    public $timestamps = false;

    protected $table = 'rc_products';

    protected $guarded = [];

    protected $casts = [
        'visible' => 'boolean',
    ];

    /** @return BelongsTo<RcCategoryModel, $this> */
    public function category(): BelongsTo
    {
        return $this->belongsTo(RcCategoryModel::class, 'category_id');
    }
}

final class RcV17ItemModel extends Model
{
    public $timestamps = false;

    protected $table = 'rc_v17_items';

    protected $guarded = [];

    protected $casts = [
        'on_sale' => 'boolean',
        'specs' => 'array',
    ];
}

final class RcV18ChainModel extends Model
{
    public $timestamps = false;

    protected $table = 'rc_v18_chain';

    protected $guarded = [];
}

final class RcCategoryPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return (bool) ($user->is_admin ?? false) && ($user->email ?? '') !== 'staff@example.vn';
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return $this->viewAny($user) && $record->getAttribute('name') !== 'Bánh mì';
    }

    public function create(Authenticatable $user): bool
    {
        return $this->viewAny($user);
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return $this->viewAny($user);
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return false;
    }
}

final class RcProductPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return (bool) ($user->is_admin ?? false) && ($user->email ?? '') !== 'staff@example.vn';
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return $this->viewAny($user);
    }

    public function create(Authenticatable $user): bool
    {
        return $this->viewAny($user);
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return $this->viewAny($user) && (int) $record->getAttribute('price') < 100000;
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return $this->viewAny($user) && ! (bool) $record->getAttribute('visible');
    }
}

final class RcAdminWritePolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return ($user->email ?? '') === 'admin@example.vn';
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return ($user->email ?? '') === 'admin@example.vn';
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return ($user->email ?? '') === 'admin@example.vn';
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return ($user->email ?? '') === 'admin@example.vn';
    }
}

final class RcCategoryResource extends Resource
{
    protected static string $model = RcCategoryModel::class;

    protected static ?string $slug = 'categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    protected static ?string $policy = RcCategoryPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return RcCategoryModel::query()->where('name', '!=', 'Kín');
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('name')->label('Tên')->required());
    }
}

final class RcProductResource extends Resource
{
    public static ?string $failDeleteOnSku = null;

    protected static string $model = RcProductModel::class;

    protected static ?string $slug = 'products';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'sản phẩm';

    protected static string $pluralLabel = 'Sản phẩm';

    protected static ?string $policy = RcProductPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return RcProductModel::query()->where('name', '<>', 'Ẩn đi');
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name')->label('Tên'))
            ->column(MoneyColumn::make('price')->label('Giá'))
            ->column(ToggleColumn::make('visible')->label('Hiện'))
            ->editAction();
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('name')->label('Tên')->required())
            ->field(Select::make('category_id')->label('Danh mục')->relationship('category', 'name')->required())
            ->field(MoneyInput::make('price')->label('Giá'));
    }

    public static function mutateFormDataBeforeCreate(array $data, Authenticatable $user): array
    {
        $data['sku'] = 'MOI';
        $data['visible'] = true;
        $data['price'] ??= 0;

        return $data;
    }

    public static function deleteRecord(Model $record, Authenticatable $user): void
    {
        if (self::$failDeleteOnSku !== null && $record->getAttribute('sku') === self::$failDeleteOnSku) {
            throw new RuntimeException('The bakery still sells it.');
        }

        parent::deleteRecord($record, $user);
    }
}

final class RcTabProductResource extends Resource
{
    protected static string $model = RcProductModel::class;

    protected static ?string $slug = 'tab-products';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'sản phẩm';

    protected static string $pluralLabel = 'Sản phẩm';

    protected static ?string $policy = RcProductPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return RcProductModel::query()->where('name', '<>', 'Ẩn đi');
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'))->editAction();
    }

    public static function form(Form $form): Form
    {
        return $form->tabs(
            Tab::make('thong-tin', 'Thông tin & Giá')
                ->icon(Icon::Cube)
                ->section(
                    Section::make('Chi tiết')
                        ->columns(3)
                        ->field(TextInput::make('name')->label('Tên sản phẩm')->columnSpan(2)->required())
                        ->fieldset(
                            Fieldset::make('Phân loại & Giá')
                                ->columns(2)
                                ->field(Select::make('category_id')->relationship('category', 'name')->label('Danh mục')->required())
                                ->field(MoneyInput::make('price')->label('Giá')->required()),
                        ),
                ),
            Tab::make('hien-thi', 'Hiển thị')
                ->icon(Icon::Sliders)
                ->section(
                    Section::make('Cửa hàng')
                        ->columns(2)
                        ->fieldset(
                            Fieldset::make('Trạng thái')
                                ->columns(1)
                                ->field(Toggle::make('visible')->label('Hiện')),
                        ),
                ),
        );
    }

    public static function mutateFormDataBeforeCreate(array $data, Authenticatable $user): array
    {
        $data['sku'] = 'TAB';
        $data['visible'] ??= true;

        return $data;
    }
}

final class RcV17ItemResource extends Resource
{
    public static bool $staticDisabledOnSale = false;

    protected static string $model = RcV17ItemModel::class;

    protected static ?string $slug = 'v17-items';

    protected static ?string $policy = RcAdminWritePolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return RcV17ItemModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('title'));
    }

    public static function form(Form $form): Form
    {
        $onSale = Toggle::make('on_sale')->label('Đang khuyến mãi')->default(false);
        if (self::$staticDisabledOnSale) {
            $onSale = $onSale->disabled();
        }

        return $form
            ->section(
                Section::make('Cơ bản')
                    ->field(TextInput::make('title')->label('Tiêu đề')->required())
                    ->field(Textarea::make('note')->label('Ghi chú'))
                    ->field($onSale)
                    ->field(MoneyInput::make('sale_price')->label('Giá khuyến mãi')->disabledWhen(Condition::eq('on_sale', false)))
                    ->field(TextInput::make('discount_code')->label('Mã giảm giá')->default('NONE')->disabledWhen(Condition::eq('on_sale', false)))
                    ->field(Select::make('status')->label('Trạng thái')->option('new', 'Mới')->option('done', 'Xong')->default('new'))
                    ->field(FileUpload::make('attachment')->label('Tệp đính kèm')->image()),
            )
            ->section(
                Section::make('JSON')
                    ->field(JsonInput::make('specs')->label('Thuộc tính')->rows(8))
                    ->field(JsonInput::make('raw_json')->label('JSON chuỗi')->rows(6)->disabledWhen(Condition::eq('status', 'done')))
                    ->field(JsonInput::make('raw_msg')->label('JSON thô')->rows(6)),
            );
    }

    public static function mutateFormDataBeforeCreate(array $data, Authenticatable $user): array
    {
        $data['on_sale'] ??= false;
        $data['status'] ??= 'new';

        return $data;
    }
}

final class RcV18ChainResource extends Resource
{
    protected static string $model = RcV18ChainModel::class;

    protected static ?string $slug = 'v18-chain';

    protected static ?string $policy = RcAdminWritePolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return RcV18ChainModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('title'));
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('title')->required())
            ->field(Select::make('kind')->option('section', 'Section')->option('question', 'Question')->default('question'))
            ->field(
                Select::make('question_type')
                    ->option('choice', 'Choice')
                    ->option('text', 'Text')
                    ->default('choice')
                    ->visibleWhen(Condition::eq('kind', 'question')),
            )
            ->field(
                TextInput::make('options_note')
                    ->default('opts-default')
                    ->visibleWhen(Condition::eq('question_type', 'choice')),
            )
            ->field(
                TextInput::make('hidden_note')
                    ->visibleWhen(Condition::eq('kind', 'section')),
            )
            ->field(
                TextInput::make('extra_note')
                    ->default('extra-default')
                    ->disabledWhen(Condition::blank('question_type')),
            );
    }
}

final class RcRequiredJsonEnResource extends Resource
{
    protected static string $model = RcV17ItemModel::class;

    protected static ?string $slug = 'req-json';

    protected static ?string $policy = RcAdminWritePolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return RcV17ItemModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('title'));
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('title')->required())
            ->field(JsonInput::make('specs')->required());
    }
}
