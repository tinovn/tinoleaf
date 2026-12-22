<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Http;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Auth\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Actions\Action;
use Tinoleaf\Actions\ActionContext;
use Tinoleaf\Actions\ActionOutcome;
use Tinoleaf\Check\PanelChecker;
use Tinoleaf\Database\RecordConflict;
use Tinoleaf\Database\RecordWriter;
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
use Tinoleaf\Infolists\Entries\MoneyEntry;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Relations\HasManyRelation;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

/**
 * Phase 10: Optimistic concurrency checks (`Resource::$conflictCheck`, `schema/v1` `1.19`).
 *
 * Covers:
 *  1. HMAC token format (`v1:<32-hex>`), constant-time verification, and `APP_KEY` domain separation.
 *  2. Boot check rejecting reserved `_expected_version` form field name.
 *  3. Default off (`$conflictCheck = false`) backward compatibility + read idempotency + omitted `Row._version` on read-only rows.
 *  4. All 4 write paths (`PATCH _records`, `PATCH _cell`, single-record `POST _action`, `has_many` `_relations`),
 *     soft compatibility when `_expected_version` is omitted, and `belongsToMany` + `Repeater` version rotation.
 *  5. Security ordering (`404` out-of-scope and `403` `!canUpdate`/`!canRun`/`trashed` strictly beat `409` and `422`)
 *     and `409 RecordConflictError` redaction (`!canView`, `visibleWhen` evaluated on real server state even when
 *     controlled by out-of-scope relationships, `SensitiveFields` credentials, and `TargetResource::query($user)`).
 *  6. Same-second rapid updates (MySQL `DATETIME(0)` immunity) and two-process `SELECT ... FOR UPDATE` row-lock serialization.
 */
final class ConflictHttpTest extends TestCase
{
    public const string ADMIN_EMAIL = 'conflict-admin@example.vn';

    public const string STAFF_EMAIL = 'conflict-staff@example.vn';

    public const string VIEWER_EMAIL = 'conflict-viewer@example.vn';

    public const string BLIND_EMAIL = 'conflict-blind@example.vn';

    public const string CUSTOMER_EMAIL = 'conflict-customer@example.vn';

    public const int HIDDEN_CATEGORY_ID = 777;

    protected function setUp(): void
    {
        parent::setUp();

        Schema::dropIfExists('conflict_slices');
        Schema::dropIfExists('conflict_cakes');
        Schema::dropIfExists('conflict_item_tag');
        Schema::dropIfExists('conflict_tags');
        Schema::dropIfExists('conflict_items');
        Schema::dropIfExists('conflict_categories');

        Schema::create('conflict_categories', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('conflict_items', static function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('category_id')->default(1);
            $table->string('name');
            $table->string('branch')->default('hn');
            $table->bigInteger('price')->default(0);
            $table->integer('stock')->default(0);
            $table->string('status')->default('active');
            $table->boolean('on_sale')->default(false);
            $table->string('promo_note')->nullable();
            $table->json('items')->nullable();
            $table->string('api_token')->nullable();
            $table->unsignedBigInteger('owner_id')->nullable();
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('conflict_tags', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('conflict_item_tag', static function (Blueprint $table): void {
            $table->unsignedBigInteger('conflict_item_id');
            $table->unsignedBigInteger('conflict_tag_id');
            $table->unique(['conflict_item_id', 'conflict_tag_id']);
        });

        Schema::create('conflict_cakes', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('conflict_slices', static function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('cake_id');
            $table->string('label');
            $table->timestamps();
        });

        self::registerConflictPolicies();
    }

    public static function registerConflictPolicies(): void
    {
        Gate::policy(ConflictCategoryModel::class, ConflictCategoryPolicy::class);
        Gate::policy(ConflictTagModel::class, ConflictTagPolicy::class);
        Gate::policy(ConflictItemModel::class, ConflictItemPolicy::class);
        Gate::policy(ConflictCakeModel::class, ConflictCakePolicy::class);
        Gate::policy(ConflictSliceModel::class, ConflictSlicePolicy::class);
    }

    public function test_record_version_format_constant_time_and_domain_separation(): void
    {
        $valid = 'v1:0123456789abcdef0123456789abcdef';
        $other = 'v1:fedcba9876543210fedcba9876543210';

        $this->assertTrue(RecordConflict::isValidVersion($valid));
        $this->assertFalse(RecordConflict::isValidVersion('v2:0123456789abcdef0123456789abcdef'));
        $this->assertFalse(RecordConflict::isValidVersion('v1:0123456789ABCDEF0123456789abcdef'));
        $this->assertFalse(RecordConflict::isValidVersion('v1:012345'));

        $this->assertTrue(RecordConflict::versionsMatch($valid, $valid));
        $this->assertFalse(RecordConflict::versionsMatch($valid, $other));
        $this->assertFalse(RecordConflict::versionsMatch('bad', 'bad'));

        $secret = 'base64:dGVzdC1hcHAta2V5LTMtYnl0ZXMtZmxhdC0xMjM0NTY=';
        $derived = RecordConflict::deriveKeyFromSecret($secret);
        $this->assertSame(32, strlen($derived));
        $this->assertNotSame($secret, $derived);
        $this->assertNotSame(
            hash_hmac('sha256', 'tinoleaf:session-digest:v1', $secret, true),
            $derived,
        );
    }

    public function test_record_version_covers_binary_columns_that_are_not_valid_utf8(): void
    {
        $record = static fn (string $bytes): ConflictCakeModel => (new ConflictCakeModel)
            ->setRawAttributes(['id' => 1, 'name' => 'Bánh su', 'public_id' => $bytes]);

        $first = RecordConflict::computeVersion('admin', ConflictPlainCakeResource::class, $record("\xff\x00\xfe\x01"));
        $second = RecordConflict::computeVersion('admin', ConflictPlainCakeResource::class, $record("\xff\x00\xfe\x02"));

        $this->assertTrue(RecordConflict::isValidVersion($first));
        $this->assertNotSame($first, $second);
    }

    public function test_panel_checker_rejects_reserved_expected_version_field(): void
    {
        $badPanel = Panel::make('admin')
            ->path('/admin')
            ->access(static fn (): bool => true)
            ->resource(ConflictBadReservedFieldResource::class);

        try {
            PanelChecker::check($badPanel);
            $this->fail('Expected PanelConfigurationException for reserved _expected_version field.');
        } catch (PanelConfigurationException $e) {
            $this->assertStringContainsString('_expected_version', $e->getMessage());
            $this->assertStringContainsString('reserved', $e->getMessage());
        }
    }

    public function test_default_off_emits_no_version_and_reads_are_idempotent(): void
    {
        $this->registerPanel(self::makeConflictPanel());
        $admin = self::makeUser(1, self::ADMIN_EMAIL);
        $viewer = self::makeUser(3, self::VIEWER_EMAIL);

        $cat = ConflictCategoryModel::query()->create(['name' => 'Cà phê']);
        $cake = ConflictCakeModel::query()->create(['name' => 'Bánh su']);
        $item = self::seedItem((int) $cat->getKey(), null);

        // Resource with $conflictCheck = false emits no version / _version anywhere.
        $cakeRec = $this->actingAs($admin)->getJson('/admin/_records/cakes/'.$cake->getKey())->assertOk();
        JsonSchema::assert('Record', (string) $cakeRec->getContent());
        $this->assertArrayNotHasKey('version', $cakeRec->json());

        $cakeInfo = $this->actingAs($admin)->getJson('/admin/_infolist/cakes/'.$cake->getKey())->assertOk();
        JsonSchema::assert('InfolistRecord', (string) $cakeInfo->getContent());
        $this->assertArrayNotHasKey('version', $cakeInfo->json());

        $cakeRows = $this->actingAs($admin)->getJson('/admin/_rows/cakes')->assertOk();
        JsonSchema::assert('Rows', (string) $cakeRows->getContent());
        $this->assertArrayNotHasKey('_version', $cakeRows->json('data.0'));

        // Resource with $conflictCheck = true emits identical version across consecutive reads,
        // and omits Row._version on read-only viewer rows.
        $r1 = $this->actingAs($admin)->getJson('/admin/_records/items/'.$item->getKey())->assertOk();
        $r2 = $this->actingAs($admin)->getJson('/admin/_records/items/'.$item->getKey())->assertOk();
        JsonSchema::assert('Record', (string) $r1->getContent());
        $v1 = $r1->json('version');
        $this->assertIsString($v1);
        $this->assertTrue(RecordConflict::isValidVersion($v1));
        $this->assertSame($v1, $r2->json('version'));

        $viewerRows = $this->actingAs($viewer)->getJson('/admin/_rows/items')->assertOk();
        $this->assertArrayNotHasKey('_version', $viewerRows->json('data.0'));

        $adminRows = $this->actingAs($admin)->getJson('/admin/_rows/items')->assertOk();
        JsonSchema::assert('Rows', (string) $adminRows->getContent());
        $this->assertIsString($adminRows->json('data.0._version'));
    }

    public function test_form_conflict_preserves_both_edits_and_survives_same_second_updates(): void
    {
        $this->registerPanel(self::makeConflictPanel());
        $admin = self::makeUser(1, self::ADMIN_EMAIL);
        $cat = ConflictCategoryModel::query()->create(['name' => 'Cà phê']);
        $item = self::seedItem((int) $cat->getKey(), null);
        $recUrl = '/admin/_records/items/'.$item->getKey();

        $vA = (string) $this->actingAs($admin)->getJson($recUrl)->assertOk()->json('version');

        // Session B updates price immediately within the same second (MySQL DATETIME(0) immunity).
        $this->actingAs($admin)->patchJson($recUrl, [
            'price' => 195000,
            '_expected_version' => $vA,
        ])->assertOk();

        $vB = (string) $this->actingAs($admin)->getJson($recUrl)->assertOk()->json('version');
        $this->assertNotSame($vA, $vB);

        // Session A patches name with stale vA -> 409 RecordConflictError.
        $res409 = $this->actingAs($admin)->patchJson($recUrl, [
            'name' => 'Cà phê Đặc biệt',
            '_expected_version' => $vA,
        ]);
        $res409->assertStatus(409);
        JsonSchema::assert('RecordConflictError', (string) $res409->getContent());
        $this->assertSame($vB, $res409->json('current_version'));
        $this->assertSame(['price'], $res409->json('changed_fields'));
        $this->assertSame(195000, $res409->json('current_data.price'));

        $item->refresh();
        $this->assertSame('Cà phê rang xay', $item->getAttribute('name'));
        $this->assertSame(195000, (int) $item->getAttribute('price'));

        // Session A overwrites with vB and ONLY its dirty field `name` -> both edits survive.
        $this->actingAs($admin)->patchJson($recUrl, [
            'name' => 'Cà phê Đặc biệt',
            '_expected_version' => $vB,
        ])->assertOk();

        $item->refresh();
        $this->assertSame('Cà phê Đặc biệt', $item->getAttribute('name'));
        $this->assertSame(195000, (int) $item->getAttribute('price'));

        // Malformed _expected_version -> 422 on _expected_version.
        $bad = $this->actingAs($admin)->patchJson($recUrl, [
            'name' => 'X',
            '_expected_version' => 'invalid-token',
        ]);
        $bad->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $bad->getContent());
        $this->assertArrayHasKey('_expected_version', $bad->json('errors'));
    }

    public function test_cell_custom_action_joins_repeater_and_has_many_relations_detect_conflicts(): void
    {
        $this->registerPanel(self::makeConflictPanel());
        $admin = self::makeUser(1, self::ADMIN_EMAIL);
        $cat = ConflictCategoryModel::query()->create(['name' => 'Cà phê']);
        $tag1 = ConflictTagModel::query()->create(['name' => 'Bán chạy']);
        $tag2 = ConflictTagModel::query()->create(['name' => 'Mới về']);
        $item = self::seedItem((int) $cat->getKey(), null);

        // 1. Inline cell edit (PATCH /_cell): 409 current_data holds ONLY the edited cell.
        $v0 = (string) $this->actingAs($admin)->getJson('/admin/_rows/items')->assertOk()->json('data.0._version');
        $cellUrl = '/admin/_records/items/'.$item->getKey().'/_cell';

        $this->actingAs($admin)->patchJson($cellUrl, [
            'column' => 'price',
            'value' => 210000,
            'expected_version' => $v0,
        ])->assertOk();

        $cell409 = $this->actingAs($admin)->patchJson($cellUrl, [
            'column' => 'price',
            'value' => 220000,
            'expected_version' => $v0,
        ]);
        $cell409->assertStatus(409);
        JsonSchema::assert('RecordConflictError', (string) $cell409->getContent());
        $this->assertSame(['price' => 210000], $cell409->json('current_data'));

        // 2. Single-record custom action (POST /_action): 409 blocks closure execution.
        $v1 = (string) $this->actingAs($admin)
            ->getJson('/admin/_infolist/items/'.$item->getKey())
            ->assertOk()
            ->json('version');

        $act409 = $this->actingAs($admin)->postJson('/admin/_action/items/adjust-stock', [
            'key' => (string) $item->getKey(),
            'expected_version' => $v0,
        ]);
        $act409->assertStatus(409);
        JsonSchema::assert('RecordConflictError', (string) $act409->getContent());
        $item->refresh();
        $this->assertSame(10, (int) $item->getAttribute('stock'));

        $this->actingAs($admin)->postJson('/admin/_action/items/adjust-stock', [
            'key' => (string) $item->getKey(),
            'expected_version' => $v1,
        ])->assertOk();
        $item->refresh();
        $this->assertSame(15, (int) $item->getAttribute('stock'));

        // 3. belongsToMany & Repeater updates rotate version without touching scalar columns.
        $recUrl = '/admin/_records/items/'.$item->getKey();
        $beforeTags = (string) $this->actingAs($admin)->getJson($recUrl)->assertOk()->json('version');
        $this->actingAs($admin)->patchJson($recUrl, [
            'tag_ids' => [(string) $tag1->getKey(), (string) $tag2->getKey()],
        ])->assertOk();
        $afterTags = (string) $this->actingAs($admin)->getJson($recUrl)->assertOk()->json('version');
        $this->assertNotSame($beforeTags, $afterTags);

        $this->actingAs($admin)->patchJson($recUrl, [
            'items' => [['label' => 'Gói 500g'], ['label' => 'Hộp 1kg']],
        ])->assertOk();
        $afterRep = (string) $this->actingAs($admin)->getJson($recUrl)->assertOk()->json('version');
        $this->assertNotSame($afterTags, $afterRep);

        // 4. has_many child relation (GET _rows emits _version; PATCH _records enforces _expected_version).
        $cake = ConflictCakeModel::query()->create(['name' => 'Bánh kem']);
        $slice = ConflictSliceModel::query()->create(['cake_id' => $cake->getKey(), 'label' => 'Miếng 1']);

        $relRows = $this->actingAs($admin)
            ->getJson("/admin/_relations/cakes/{$cake->getKey()}/slices/_rows")
            ->assertOk();
        $vSlice = $relRows->json('data.0._version');
        $this->assertIsString($vSlice);

        $relPatchUrl = "/admin/_relations/cakes/{$cake->getKey()}/slices/_records/{$slice->getKey()}";
        $this->actingAs($admin)->patchJson($relPatchUrl, [
            'label' => 'Miếng 1B',
            '_expected_version' => $vSlice,
        ])->assertOk();

        $rel409 = $this->actingAs($admin)->patchJson($relPatchUrl, [
            'label' => 'Miếng 1C',
            '_expected_version' => $vSlice,
        ]);
        $rel409->assertStatus(409);
        JsonSchema::assert('RecordConflictError', (string) $rel409->getContent());
    }

    public function test_security_ordering_and_409_payload_redaction(): void
    {
        $this->registerPanel(self::makeConflictPanel());
        $admin = self::makeUser(1, self::ADMIN_EMAIL);
        $staff = self::makeUser(2, self::STAFF_EMAIL);
        $viewer = self::makeUser(3, self::VIEWER_EMAIL);
        $blind = self::makeUser(4, self::BLIND_EMAIL);

        $pubCat = ConflictCategoryModel::query()->create(['name' => 'Cà phê']);
        $intCat = ConflictCategoryModel::query()->create(['name' => 'Nội bộ']);
        $pubTag = ConflictTagModel::query()->create(['name' => 'Công khai']);
        $secTag = ConflictTagModel::query()->create(['name' => 'Bí mật']);

        $staffItem = self::seedItem((int) $pubCat->getKey(), 2);
        $otherItem = self::seedItem((int) $pubCat->getKey(), null);
        $staffUrl = '/admin/_records/items/'.$staffItem->getKey();
        $otherUrl = '/admin/_records/items/'.$otherItem->getKey();

        $v0 = (string) $this->actingAs($staff)->getJson($staffUrl)->assertOk()->json('version');

        // 1. 404 out-of-scope beats 409 and 422.
        foreach ([$v0, 'malformed-token'] as $tok) {
            $this->actingAs($staff)->patchJson($otherUrl, ['name' => 'Probe', '_expected_version' => $tok])->assertNotFound();
            $this->actingAs($staff)->patchJson($otherUrl.'/_cell', ['column' => 'price', 'value' => 100, 'expected_version' => $tok])->assertNotFound();
            $this->actingAs($staff)->postJson('/admin/_action/items/adjust-stock', ['key' => (string) $otherItem->getKey(), 'expected_version' => $tok])->assertNotFound();
        }

        // 2. 403 (!canUpdate / !canRun) beats 409 and 422.
        foreach ([$v0, 'malformed-token'] as $tok) {
            $this->actingAs($viewer)->patchJson($staffUrl, ['name' => 'Probe', '_expected_version' => $tok])->assertForbidden();
            $this->actingAs($viewer)->patchJson($staffUrl.'/_cell', ['column' => 'price', 'value' => 100, 'expected_version' => $tok])->assertForbidden();
            $this->actingAs($viewer)->postJson('/admin/_action/items/adjust-stock', ['key' => (string) $staffItem->getKey(), 'expected_version' => $tok])->assertForbidden();
        }

        // 3. Admin rotates item to hidden category, hidden + public tag, hidden promo_note, and rotated api_token.
        $this->actingAs($admin)->patchJson($staffUrl, [
            'category_id' => (string) $intCat->getKey(),
            'price' => 240000,
            'on_sale' => false,
            'api_token' => 'sk_live_rotated_ultra_secret',
            'tag_ids' => [(string) $pubTag->getKey(), (string) $secTag->getKey()],
        ])->assertOk();

        // 4. blind_editor (canUpdate=true, canView=false) receives 409 without current_data/labels/changed_fields.
        $blindRes = $this->actingAs($blind)->patchJson($staffUrl, ['name' => 'Blind', '_expected_version' => $v0]);
        $blindRes->assertStatus(409);
        JsonSchema::assert('RecordConflictError', (string) $blindRes->getContent());
        $blindJson = $blindRes->json();
        foreach (['current_data', 'current_labels', 'current_multi_labels', 'changed_fields'] as $forbiddenKey) {
            $this->assertArrayNotHasKey($forbiddenKey, $blindJson);
        }

        $blindAct = $this->actingAs($blind)->postJson('/admin/_action/items/adjust-stock', [
            'key' => (string) $staffItem->getKey(),
            'expected_version' => $v0,
        ]);
        $blindAct->assertStatus(409);
        $this->assertArrayNotHasKey('current_data', $blindAct->json());

        // 5. staff (canView=true) receives 409 with visibleWhen, credential, and out-of-scope relations redacted.
        $staffRes = $this->actingAs($staff)->patchJson($staffUrl, ['name' => 'Staff edit', '_expected_version' => $v0]);
        $staffRes->assertStatus(409);
        JsonSchema::assert('RecordConflictError', (string) $staffRes->getContent());

        $data = $staffRes->json('current_data');
        $this->assertArrayNotHasKey('promo_note', $data);
        $this->assertArrayNotHasKey('api_token', $data);
        $this->assertArrayHasKey('category_id', $data);
        $this->assertNull($data['category_id']);
        $this->assertNull($staffRes->json('current_labels.category_id'));
        $this->assertSame([(string) $pubTag->getKey()], $data['tag_ids']);
        $this->assertSame([(string) $pubTag->getKey() => 'Công khai'], $staffRes->json('current_multi_labels.tag_ids'));

        /** @var list<string> $changed */
        $changed = $staffRes->json('changed_fields');
        $this->assertContains('category_id', $changed);
        $this->assertContains('price', $changed);
        $this->assertNotContains('promo_note', $changed);
        $this->assertNotContains('api_token', $changed);

        // 6. Soft-deleted record rejects stale PATCH _records with 403 (never reviving or answering 409).
        $this->actingAs($admin)->deleteJson($staffUrl)->assertNoContent();
        $this->actingAs($staff)->patchJson($staffUrl, ['name' => 'Revive?', '_expected_version' => $v0])->assertForbidden();
    }

    public function test_visible_when_on_out_of_scope_relationship_uses_real_server_value(): void
    {
        $panel = Panel::make('admin')
            ->path('/admin')
            ->access(static fn (Authenticatable $u): bool => ($u->email ?? '') !== self::CUSTOMER_EMAIL)
            ->resource(ConflictDepItemResource::class)
            ->resource(ConflictCategoryResource::class)
            ->resource(ConflictTagResource::class);
        $this->registerPanel($panel);

        $admin = self::makeUser(1, self::ADMIN_EMAIL);
        $staff = self::makeUser(2, self::STAFF_EMAIL);

        $pubCat = ConflictCategoryModel::query()->create(['name' => 'Cà phê']);
        $intCat = ConflictCategoryModel::query()->create(['name' => 'Nội bộ']);
        DB::table('conflict_categories')
            ->where('id', $intCat->getKey())
            ->update(['id' => self::HIDDEN_CATEGORY_ID]);

        $pubTag = ConflictTagModel::query()->create(['name' => 'Công khai']);
        $secTag = ConflictTagModel::query()->create(['name' => 'Bí mật']);

        $item = self::seedItem((int) $pubCat->getKey(), null);
        $recUrl = '/admin/_records/dep-items/'.$item->getKey();

        $v0 = (string) $this->actingAs($staff)->getJson($recUrl)->assertOk()->json('version');

        // Admin sets controlling relationships to out-of-scope targets (category_id=777, tag_ids=[secTag]),
        // and updates dependent owner_id (in-scope pubTag), branch, and status.
        $this->actingAs($admin)->patchJson($recUrl, [
            'category_id' => (string) self::HIDDEN_CATEGORY_ID,
            'owner_id' => (string) $pubTag->getKey(),
            'branch' => 'hcm',
            'status' => 'vip',
            'tag_ids' => [(string) $secTag->getKey()],
        ])->assertOk();

        $res = $this->actingAs($staff)->patchJson($recUrl, [
            'name' => 'Sửa bởi staff',
            '_expected_version' => $v0,
        ]);
        $res->assertStatus(409);
        JsonSchema::assert('RecordConflictError', (string) $res->getContent());

        $data = $res->json('current_data');
        $this->assertArrayHasKey('category_id', $data);
        $this->assertNull($data['category_id']);
        foreach (['owner_id', 'branch', 'status'] as $hiddenDep) {
            $this->assertArrayNotHasKey($hiddenDep, $data);
        }
        $this->assertNull($res->json('current_labels.category_id'));
        $this->assertNull($res->json('current_labels.owner_id'));

        /** @var list<string> $changed */
        $changed = $res->json('changed_fields');
        $this->assertContains('category_id', $changed);
        foreach (['owner_id', 'branch', 'status'] as $hiddenDep) {
            $this->assertNotContains($hiddenDep, $changed);
        }
    }

    public function test_concurrent_requests_with_same_version_serialize_via_row_lock(): void
    {
        $panel = self::makeConflictPanel();
        $this->registerPanel($panel);
        $admin = self::makeUser(1, self::ADMIN_EMAIL);
        $cat = ConflictCategoryModel::query()->create(['name' => 'Cà phê']);
        $item = self::seedItem((int) $cat->getKey(), null);
        $itemId = (int) $item->getKey();
        $recUrl = '/admin/_records/items/'.$itemId;

        $externalUrl = self::externalDatabaseUrl();
        if ($externalUrl === null) {
            // In-memory SQLite single-connection check; multi-process TCP row-lock race runs on PG 18 & MySQL 8.4.
            $v0 = (string) $this->actingAs($admin)->getJson($recUrl)->assertOk()->json('version');
            $r1 = $this->actingAs($admin)->patchJson($recUrl, ['price' => 310000, '_expected_version' => $v0]);
            $r2 = $this->actingAs($admin)->patchJson($recUrl, ['price' => 315000, '_expected_version' => $v0]);
            $this->assertSame([200, 409], [$r1->getStatusCode(), $r2->getStatusCode()]);

            return;
        }

        // PostgreSQL 18 / MySQL 8.4: spawn two parallel OS processes with independent PDO TCP connections,
        // release both simultaneously via a STDIN pipe barrier, and verify `SELECT ... FOR UPDATE` yields [200, 409].
        $autoload = dirname(__DIR__, 3).'/vendor/autoload.php';
        $appKey = (string) config('app.key');
        $inlineScript = <<<'PHP'
require $argv[1];
[$_, $_, $dbUrl, $appKey, $itemId, $expectedVersion, $price] = $argv;
putenv("TINOLEAF_TEST_DATABASE_URL={$dbUrl}");
$status = \Tinoleaf\Tests\Http\ConflictHttpTest::runBarrierRaceChild(
    $appKey,
    (int) $itemId,
    $expectedVersion,
    (int) $price,
);
fwrite(STDOUT, "STATUS:{$status}\n");
fflush(STDOUT);
PHP;

        for ($round = 0; $round < 3; $round++) {
            $v = (string) $this->actingAs($admin)->getJson($recUrl)->assertOk()->json('version');
            $priceA = 310000 + $round * 10000;
            $priceB = 315000 + $round * 10000;

            $procs = [];
            $pipesList = [];
            foreach ([$priceA, $priceB] as $idx => $price) {
                $cmd = [
                    PHP_BINARY,
                    '-r',
                    $inlineScript,
                    $autoload,
                    $externalUrl,
                    $appKey,
                    (string) $itemId,
                    $v,
                    (string) $price,
                ];
                $proc = proc_open(
                    $cmd,
                    [
                        0 => ['pipe', 'r'],
                        1 => ['pipe', 'w'],
                        2 => ['pipe', 'w'],
                    ],
                    $pipes,
                );
                $this->assertIsResource($proc);
                $procs[$idx] = $proc;
                $pipesList[$idx] = $pipes;
            }

            // Wait until both worker processes have booted Laravel and opened their DB pools.
            foreach ([0, 1] as $idx) {
                $readyLine = fgets($pipesList[$idx][1]);
                $stderrIfFailed = $readyLine === false ? (string) stream_get_contents($pipesList[$idx][2]) : '';
                $this->assertSame("READY\n", $readyLine, "Worker {$idx} failed to boot: {$stderrIfFailed}");
            }

            // Release both workers at the exact same instant.
            foreach ([0, 1] as $idx) {
                fwrite($pipesList[$idx][0], "GO\n");
                fflush($pipesList[$idx][0]);
                fclose($pipesList[$idx][0]);
            }

            $statuses = [];
            foreach ([0, 1] as $idx) {
                $out = (string) stream_get_contents($pipesList[$idx][1]);
                $err = (string) stream_get_contents($pipesList[$idx][2]);
                fclose($pipesList[$idx][1]);
                fclose($pipesList[$idx][2]);
                $exitCode = proc_close($procs[$idx]);
                $this->assertSame(0, $exitCode, "Worker {$idx} exited {$exitCode}: {$err}\n{$out}");
                $this->assertSame(1, preg_match('/STATUS:(\d+)/', $out, $m), "Unexpected worker output: {$out}");
                $statuses[] = (int) $m[1];
            }

            sort($statuses);
            $this->assertSame([200, 409], $statuses, "Round {$round} concurrent statuses mismatch");

            $storedPrice = (int) DB::table('conflict_items')->where('id', $itemId)->value('price');
            $this->assertTrue(
                $storedPrice === $priceA || $storedPrice === $priceB,
                "Round {$round} unexpected stored price {$storedPrice}",
            );
        }
    }

    /**
     * Entry point executed inside each parallel `proc_open` child process on PostgreSQL 18 / MySQL 8.4.
     */
    public static function runBarrierRaceChild(
        string $appKey,
        int $itemId,
        string $expectedVersion,
        int $price,
    ): int {
        $harness = new class('race') extends TestCase
        {
            public function bootApp(string $key): void
            {
                $this->app = $this->createApplication();
                $this->app['config']->set('app.key', $key);
                ConflictHttpTest::registerConflictPolicies();
                DB::connection()->getPdo();
            }
        };
        $harness->bootApp($appKey);
        $panel = self::makeConflictPanel();
        $admin = self::makeUser(1, self::ADMIN_EMAIL);

        fwrite(STDOUT, "READY\n");
        fflush(STDOUT);
        fgets(STDIN);

        $payload = json_encode(
            ['price' => $price, '_expected_version' => $expectedVersion],
            JSON_THROW_ON_ERROR,
        );
        $req = Request::create(
            uri: "/admin/_records/items/{$itemId}",
            method: 'PATCH',
            server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json'],
            content: $payload,
        );
        $response = RecordWriter::update($req, $panel, $admin, ConflictItemResource::class, (string) $itemId);

        return $response->getStatusCode();
    }

    public static function makeConflictPanel(): Panel
    {
        return Panel::make('admin')
            ->path('/admin')
            ->brand('Tiệm bánh Lá')
            ->access(static fn (Authenticatable $u): bool => ($u->email ?? '') !== self::CUSTOMER_EMAIL)
            ->resource(ConflictItemResource::class)
            ->resource(ConflictCategoryResource::class)
            ->resource(ConflictTagResource::class)
            ->resource(ConflictPlainCakeResource::class)
            ->resource(ConflictSliceResource::class);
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

    private static function seedItem(int $categoryId, ?int $ownerId): ConflictItemModel
    {
        /** @var ConflictItemModel $item */
        $item = ConflictItemModel::query()->create([
            'category_id' => $categoryId,
            'name' => 'Cà phê rang xay',
            'branch' => 'hn',
            'price' => 180000,
            'stock' => 10,
            'status' => 'active',
            'on_sale' => false,
            'promo_note' => 'Giảm 20% nội bộ',
            'items' => [['label' => 'Gói 250g']],
            'api_token' => 'sk_live_secret_999',
            'owner_id' => $ownerId,
        ]);

        return $item;
    }

    public static function makeUser(int $id, string $email): User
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

final class ConflictCategoryModel extends Model
{
    protected $table = 'conflict_categories';

    protected $guarded = [];
}

final class ConflictTagModel extends Model
{
    protected $table = 'conflict_tags';

    protected $guarded = [];
}

final class ConflictItemModel extends Model
{
    use SoftDeletes;

    protected $table = 'conflict_items';

    protected $guarded = [];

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

    /** @return BelongsTo<ConflictCategoryModel, $this> */
    public function category(): BelongsTo
    {
        return $this->belongsTo(ConflictCategoryModel::class, 'category_id');
    }

    /** @return BelongsTo<ConflictTagModel, $this> */
    public function depTag(): BelongsTo
    {
        return $this->belongsTo(ConflictTagModel::class, 'owner_id');
    }

    /** @return BelongsToMany<ConflictTagModel, $this> */
    public function tags(): BelongsToMany
    {
        return $this->belongsToMany(
            ConflictTagModel::class,
            'conflict_item_tag',
            'conflict_item_id',
            'conflict_tag_id',
        );
    }
}

final class ConflictCakeModel extends Model
{
    use SoftDeletes;

    protected $table = 'conflict_cakes';

    protected $guarded = [];

    /** @return HasMany<ConflictSliceModel, $this> */
    public function slices(): HasMany
    {
        return $this->hasMany(ConflictSliceModel::class, 'cake_id');
    }
}

final class ConflictSliceModel extends Model
{
    protected $table = 'conflict_slices';

    protected $guarded = [];
}

class ConflictCategoryPolicy
{
    public function viewAny(Authenticatable $u): bool
    {
        return in_array($u->email ?? '', [ConflictHttpTest::ADMIN_EMAIL, ConflictHttpTest::STAFF_EMAIL], true);
    }

    public function view(Authenticatable $u, Model $m): bool
    {
        return ($u->email ?? '') === ConflictHttpTest::ADMIN_EMAIL;
    }

    public function create(Authenticatable $u): bool
    {
        return ($u->email ?? '') === ConflictHttpTest::ADMIN_EMAIL;
    }

    public function update(Authenticatable $u, Model $m): bool
    {
        return ($u->email ?? '') === ConflictHttpTest::ADMIN_EMAIL;
    }

    public function delete(Authenticatable $u, Model $m): bool
    {
        return ($u->email ?? '') === ConflictHttpTest::ADMIN_EMAIL;
    }
}

final class ConflictTagPolicy extends ConflictCategoryPolicy {}

class ConflictItemPolicy
{
    public function viewAny(Authenticatable $u): bool
    {
        return ($u->email ?? '') !== ConflictHttpTest::CUSTOMER_EMAIL;
    }

    public function view(Authenticatable $u, Model $m): bool
    {
        return in_array($u->email ?? '', [
            ConflictHttpTest::ADMIN_EMAIL,
            ConflictHttpTest::STAFF_EMAIL,
            ConflictHttpTest::VIEWER_EMAIL,
        ], true);
    }

    public function create(Authenticatable $u): bool
    {
        return in_array($u->email ?? '', [ConflictHttpTest::ADMIN_EMAIL, ConflictHttpTest::STAFF_EMAIL], true);
    }

    public function update(Authenticatable $u, Model $m): bool
    {
        return in_array($u->email ?? '', [
            ConflictHttpTest::ADMIN_EMAIL,
            ConflictHttpTest::STAFF_EMAIL,
            ConflictHttpTest::BLIND_EMAIL,
        ], true);
    }

    public function delete(Authenticatable $u, Model $m): bool
    {
        return ($u->email ?? '') === ConflictHttpTest::ADMIN_EMAIL;
    }

    public function restore(Authenticatable $u, Model $m): bool
    {
        return ($u->email ?? '') === ConflictHttpTest::ADMIN_EMAIL;
    }
}

final class ConflictCakePolicy extends ConflictItemPolicy {}

final class ConflictSlicePolicy extends ConflictItemPolicy {}

final class ConflictCategoryResource extends Resource
{
    protected static string $model = ConflictCategoryModel::class;

    protected static ?string $slug = 'categories';

    protected static Icon $icon = Icon::Tag;

    public static function query(Authenticatable $user): Builder
    {
        $q = ConflictCategoryModel::query();
        if (($user->email ?? '') === ConflictHttpTest::STAFF_EMAIL) {
            $q->where('name', '!=', 'Nội bộ');
        }

        return $q;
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

final class ConflictTagResource extends Resource
{
    protected static string $model = ConflictTagModel::class;

    protected static ?string $slug = 'tags';

    protected static Icon $icon = Icon::Tag;

    public static function query(Authenticatable $user): Builder
    {
        $q = ConflictTagModel::query();
        if (($user->email ?? '') === ConflictHttpTest::STAFF_EMAIL) {
            $q->where('name', '!=', 'Bí mật');
        }

        return $q;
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

final class ConflictItemResource extends Resource
{
    protected static string $model = ConflictItemModel::class;

    protected static ?string $slug = 'items';

    protected static Icon $icon = Icon::Cube;

    protected static bool $conflictCheck = true;

    public static function query(Authenticatable $user): Builder
    {
        $q = ConflictItemModel::query();
        if (($user->email ?? '') === ConflictHttpTest::STAFF_EMAIL) {
            $q->where('owner_id', '=', $user->getAuthIdentifier());
        }

        return $q;
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name')->label('Tên')->editable())
            ->column(MoneyColumn::make('price')->label('Giá')->editable())
            ->editAction()
            ->viewAction()
            ->deleteAction()
            ->action(self::adjustStockAction());
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('name')->label('Tên')->required()->maxLength(120))
            ->field(Select::make('category_id')->label('Danh mục')->relationship(ConflictCategoryModel::class, 'name')->required())
            ->field(MoneyInput::make('price')->label('Giá')->required())
            ->field(NumberInput::make('stock')->label('Tồn kho')->min(0))
            ->field(Toggle::make('on_sale')->label('Khuyến mãi')->default(false))
            ->field(TextInput::make('promo_note')->label('Ghi chú KM')->visibleWhen(Condition::eq('on_sale', true)))
            ->field(
                Repeater::make('items')
                    ->label('Quy cách')
                    ->field(TextInput::make('label')->label('Nhãn')->required()),
            )
            ->field(TextInput::make('api_token')->label('API Token'))
            ->field(MultiSelect::make('tag_ids')->label('Nhãn')->belongsToMany('tags', 'name'));
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist
            ->entry(TextEntry::make('name')->label('Tên'))
            ->entry(MoneyEntry::make('price')->label('Giá'));
    }

    public static function headerActions(): array
    {
        return [self::adjustStockAction()];
    }

    private static function adjustStockAction(): Action
    {
        return Action::make('adjust-stock', 'Nhập thêm')
            ->canRun(static fn (Authenticatable $u): bool => in_array($u->email ?? '', [
                ConflictHttpTest::ADMIN_EMAIL,
                ConflictHttpTest::STAFF_EMAIL,
                ConflictHttpTest::BLIND_EMAIL,
            ], true))
            ->handle(static function (ActionContext $ctx, ConflictItemModel $rec): ActionOutcome {
                $rec->forceFill(['stock' => ((int) $rec->getAttribute('stock')) + 5]);
                $rec->save();

                return ActionOutcome::success('Đã nhập kho');
            });
    }
}

final class ConflictDepItemResource extends Resource
{
    protected static string $model = ConflictItemModel::class;

    protected static ?string $slug = 'dep-items';

    protected static Icon $icon = Icon::Cube;

    protected static bool $conflictCheck = true;

    public static function query(Authenticatable $user): Builder
    {
        return ConflictItemModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('name')->label('Tên')->required())
            ->field(Select::make('category_id')->label('Danh mục điều khiển')->relationship(ConflictCategoryModel::class, 'name'))
            ->field(
                Select::make('owner_id')
                    ->label('Nhãn phụ thuộc')
                    ->relationship(ConflictTagModel::class, 'name')
                    ->visibleWhen(Condition::neq('category_id', (string) ConflictHttpTest::HIDDEN_CATEGORY_ID)),
            )
            ->field(
                TextInput::make('branch')
                    ->label('Chi nhánh phụ thuộc')
                    ->visibleWhen(Condition::blank('category_id')),
            )
            ->field(MultiSelect::make('tag_ids')->label('Nhãn nối')->belongsToMany('tags', 'name'))
            ->field(
                TextInput::make('status')
                    ->label('Trạng thái phụ thuộc')
                    ->visibleWhen(Condition::blank('tag_ids')),
            );
    }
}

final class ConflictSliceResource extends Resource
{
    protected static string $model = ConflictSliceModel::class;

    protected static ?string $slug = 'slices';

    protected static Icon $icon = Icon::Cube;

    protected static bool $conflictCheck = true;

    public static function query(Authenticatable $user): Builder
    {
        return ConflictSliceModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('label')->label('Nhãn'))->editAction();
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('label')->label('Nhãn')->required());
    }
}

final class ConflictPlainCakeResource extends Resource
{
    protected static string $model = ConflictCakeModel::class;

    protected static ?string $slug = 'cakes';

    protected static Icon $icon = Icon::Cube;

    protected static bool $conflictCheck = false;

    public static function query(Authenticatable $user): Builder
    {
        return ConflictCakeModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name')->label('Tên')->editable())
            ->editAction()
            ->viewAction();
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
            HasManyRelation::make('slices', ConflictSliceResource::class, 'cake_id')
                ->form(static fn (Form $f): Form => $f->field(TextInput::make('label')->label('Nhãn')->required())),
        ];
    }
}

final class ConflictBadReservedFieldResource extends Resource
{
    protected static string $model = ConflictCakeModel::class;

    protected static ?string $slug = 'bad-cakes';

    public static function query(Authenticatable $user): Builder
    {
        return ConflictCakeModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('_expected_version')->label('Phiên bản'));
    }
}
