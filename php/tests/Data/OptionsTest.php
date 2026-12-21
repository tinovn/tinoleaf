<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Data;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\Schema;
use RuntimeException;
use stdClass;
use Tinoleaf\Actions\Action;
use Tinoleaf\Actions\ActionContext;
use Tinoleaf\Actions\ActionOutcome;
use Tinoleaf\Actions\BulkAction;
use Tinoleaf\Actions\HeaderAction;
use Tinoleaf\Forms\Components\MultiSelect;
use Tinoleaf\Forms\Components\Repeater;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Condition;
use Tinoleaf\Forms\Form;
use Tinoleaf\Forms\OptionsContext;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Filters\SelectFilter;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

final class OptionsTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        OpV19ItemResource::$lastContext = null;
        OpSecResource::$callbackCalls = 0;
        OpSecResource::$shouldFail = false;
        OpSaveResource::$lastSaveRecord = null;
        OpSaveResource::$failCallback = false;
    }

    public function test_get_options_relationship_search_edit_record_filter_fallback_and_action_dialog(): void
    {
        Schema::create('op_categories', static function ($table): void {
            $table->id();
            $table->string('name');
        });

        Schema::create('op_products', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->unsignedBigInteger('category_id');
            $table->bigInteger('price')->default(0);
        });

        $this->registerPanel(
            Panel::make('admin')
                ->path('/admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resources([OpCategoryResource::class, OpProductResource::class]),
        );

        $c0 = OpCategoryModel::query()->create(['name' => 'Bánh kem']);
        $c1 = OpCategoryModel::query()->create(['name' => 'Bánh mì']);
        $c2 = OpCategoryModel::query()->create(['name' => 'Kín']);

        $pLocked = OpProductModel::query()->create(['name' => 'Đắt', 'category_id' => $c0->getKey(), 'price' => 390000]);
        $pEditable = OpProductModel::query()->create(['name' => 'Rẻ', 'category_id' => $c1->getKey(), 'price' => 35000]);
        $pHidden = OpProductModel::query()->create(['name' => 'Ẩn đi', 'category_id' => $c0->getKey(), 'price' => 10]);

        $admin = self::makeUser(1, 'admin@example.vn', true);
        $readonly = self::makeUser(2, 'readonly@example.vn', true);
        $staff = self::makeUser(3, 'staff@example.vn', true);

        $res = $this->actingAs($admin)->getJson('/admin/_options/products/category_id');
        $res->assertOk();
        $body = (string) $res->getContent();
        JsonSchema::assert('Options', $body);
        $this->assertSame([
            ['value' => (string) $c0->getKey(), 'label' => 'Bánh kem'],
            ['value' => (string) $c1->getKey(), 'label' => 'Bánh mì'],
        ], $res->json('data'));

        $searchRes = $this->actingAs($admin)->getJson('/admin/_options/products/category_id?q=mi');
        $searchRes->assertOk();
        $this->assertSame([
            ['value' => (string) $c1->getKey(), 'label' => 'Bánh mì'],
        ], $searchRes->json('data'));

        $this->actingAs($admin)->getJson('/admin/_options/products/category_id?record='.$pEditable->getKey())->assertOk();
        $this->actingAs($admin)->getJson('/admin/_options/products/category_id?record='.$pLocked->getKey())->assertForbidden();
        $this->actingAs($admin)->getJson('/admin/_options/products/category_id?record='.$pHidden->getKey())->assertNotFound();
        $this->actingAs($admin)->getJson('/admin/_options/products/name')->assertNotFound();
        $this->actingAs($admin)->getJson('/admin/_options/products/category_id?q='.str_repeat('a', 101))->assertStatus(422);
        $this->actingAs($staff)->getJson('/admin/_options/products/category_id')->assertForbidden();

        // Readonly user lacks canCreate, so GET _options falls back to SelectFilter::relationship via canViewAny!
        $this->actingAs($readonly)->getJson('/admin/_options/products/category_id')->assertOk();

        // Action dialog relationship field via ?action=move-cat&record=...
        $actOpt = $this->actingAs($admin)->getJson('/admin/_options/products/target_cat?action=move-cat&record='.$pEditable->getKey());
        $actOpt->assertOk();
        JsonSchema::assert('Options', (string) $actOpt->getContent());
        $this->assertCount(2, $actOpt->json('data'));

        $this->assertNotNull($c2);
    }

    public function test_post_options_endpoints_accent_folded_filtering_repeater_paths_actions_and_200_cap(): void
    {
        $this->createV19Tables();
        $this->registerPanel(
            Panel::make('admin')
                ->path('/admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resources([OpV19ItemResource::class]),
        );

        $admin = self::makeUser(1, 'admin@example.vn', true);
        $item = OpItemModel::query()->create(['title' => 'Item 1', 'kind' => 'drink', 'status' => 'active']);
        $key = (string) $item->getKey();

        // 1. _schema emits options_from_server and depends_on.
        $createSchema = $this->actingAs($admin)->getJson('/admin/_schema?page=v19-items/create');
        $createSchema->assertOk();
        $schemaBody = (string) $createSchema->getContent();
        JsonSchema::assert('Page', $schemaBody);
        $this->assertStringContainsString('"options_from_server":true', $schemaBody);
        $this->assertStringContainsString('"depends_on":["kind"]', $schemaBody);

        // 2. Create form POST _options (no record) + Vietnamese accent-insensitive filtering via Fold::fold.
        $resCreate = $this->actingAs($admin)->postJson('/admin/_options/v19-items/question_type', [
            'form' => ['kind' => 'drink'],
            'q' => 'ca phe',
        ]);
        $resCreate->assertOk();
        $choices = $this->decodeOptions((string) $resCreate->getContent());
        $this->assertSame([['value' => 'coffee', 'label' => 'Cà phê sữa đá']], $choices);
        $this->assertNull(OpV19ItemResource::$lastContext?->record);
        $this->assertSame('ca phe', OpV19ItemResource::$lastContext?->q);

        // Accented query matches too.
        $resDiacritic = $this->actingAs($admin)->postJson('/admin/_options/v19-items/question_type', [
            'form' => ['kind' => 'drink'],
            'q' => 'dưa hấu',
        ]);
        $resDiacritic->assertOk();
        $this->assertSame([['value' => 'watermelon', 'label' => 'Nước ép dưa hấu']], $this->decodeOptions((string) $resDiacritic->getContent()));

        // Empty q returns all 3 choices.
        $resEmptyQ = $this->actingAs($admin)->postJson('/admin/_options/v19-items/question_type', [
            'form' => ['kind' => 'drink'],
            'q' => '',
        ]);
        $resEmptyQ->assertOk();
        $this->assertCount(3, $this->decodeOptions((string) $resEmptyQ->getContent()));

        // 3. Edit form POST _options passes verified record key.
        $resEdit = $this->actingAs($admin)->postJson('/admin/_options/v19-items/question_type', [
            'record' => $key,
            'form' => ['kind' => 'cake'],
        ]);
        $resEdit->assertOk();
        $this->assertSame([['value' => 'strawberry', 'label' => 'Bánh kem dâu']], $this->decodeOptions((string) $resEdit->getContent()));
        $this->assertSame($key, OpV19ItemResource::$lastContext?->record);

        // 4. Cap at 200 choices (callback returns 250 -> capped at 200; q='240' still finds #240).
        $resCap = $this->actingAs($admin)->postJson('/admin/_options/v19-items/question_type', [
            'form' => ['kind' => 'many'],
        ]);
        $resCap->assertOk();
        $this->assertCount(200, $this->decodeOptions((string) $resCap->getContent()));

        $resCapSearch = $this->actingAs($admin)->postJson('/admin/_options/v19-items/question_type', [
            'form' => ['kind' => 'many'],
            'q' => '240',
        ]);
        $resCapSearch->assertOk();
        $this->assertSame([['value' => 'v_240', 'label' => 'Mục số 240']], $this->decodeOptions((string) $resCapSearch->getContent()));

        // 5. Repeater level-1 dotted path receives item and item_index.
        $resRep1 = $this->actingAs($admin)->postJson('/admin/_options/v19-items/option_groups.show_if_group', [
            'record' => $key,
            'form' => [
                'option_groups' => [
                    ['code' => 'g_1', 'name' => 'Kích cỡ'],
                    ['code' => 'g_2', 'name' => 'Màu kem'],
                    ['code' => 'g_3', 'name' => 'Hộp'],
                ],
            ],
            'item' => ['code' => 'g_2', 'name' => 'Màu kem'],
            'item_index' => [1],
        ]);
        $resRep1->assertOk();
        $this->assertSame([['value' => 'g_1', 'label' => 'Kích cỡ']], $this->decodeOptions((string) $resRep1->getContent()));
        $this->assertSame([1], OpV19ItemResource::$lastContext?->itemIndex);
        $this->assertSame('Màu kem', OpV19ItemResource::$lastContext?->item['name'] ?? null);

        // 6. Repeater level-2 dotted path receives 2-element item_index.
        $resRep2 = $this->actingAs($admin)->postJson('/admin/_options/v19-items/option_groups.values.tier', [
            'form' => new stdClass,
            'item' => ['label' => 'Cỡ L'],
            'item_index' => [0, 1],
        ]);
        $resRep2->assertOk();
        $this->assertCount(2, $this->decodeOptions((string) $resRep2->getContent()));
        $this->assertSame([0, 1], OpV19ItemResource::$lastContext?->itemIndex);
        $this->assertSame('Cỡ L', OpV19ItemResource::$lastContext?->item['label'] ?? null);

        // 7. Single-record action dialog receives verified record key.
        $resRecAct = $this->actingAs($admin)->postJson('/admin/_options/v19-items/reason_note', [
            'action' => 'assign-sub',
            'record' => $key,
            'form' => ['mode' => 'b'],
            'q' => 'tra dao',
        ]);
        $resRecAct->assertOk();
        $this->assertSame([['value' => 'b2', 'label' => 'Trà đào cam sả']], $this->decodeOptions((string) $resRecAct->getContent()));
        $this->assertSame($key, OpV19ItemResource::$lastContext?->record);

        // 8. List-header action dialog (record is null).
        $resHeadAct = $this->actingAs($admin)->postJson('/admin/_options/v19-items/reason_note', [
            'action' => 'sync-batch',
            'form' => ['mode' => 'fast'],
            'q' => 'da lat',
        ]);
        $resHeadAct->assertOk();
        $this->assertSame([['value' => 'src_1', 'label' => 'Kho Đà Lạt']], $this->decodeOptions((string) $resHeadAct->getContent()));
        $this->assertNull(OpV19ItemResource::$lastContext?->record);

        // 9. Bulk action dialog NEVER passes raw client record into ctx->record.
        $resBulkAct = $this->actingAs($admin)->postJson('/admin/_options/v19-items/reason_note', [
            'action' => 'bulk-tag',
            'record' => $key,
            'form' => ['mode' => 'x'],
        ]);
        $resBulkAct->assertOk();
        $this->assertSame([['value' => 'tag_x', 'label' => 'Nhãn X']], $this->decodeOptions((string) $resBulkAct->getContent()));
        $this->assertNull(OpV19ItemResource::$lastContext?->record);
    }

    public function test_post_options_access_control_404_403_before_422_and_500_callback_error(): void
    {
        $this->createV19Tables();
        $this->registerPanel(
            Panel::make('admin')
                ->path('/admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resources([OpSecResource::class]),
        );

        $live = OpItemModel::query()->create(['title' => 'Live', 'kind' => 'a', 'status' => 'active']);
        $noUpdate = OpItemModel::query()->create(['title' => 'NoUpdate', 'kind' => 'a', 'status' => 'active']);
        $noRun = OpItemModel::query()->create(['title' => 'NoRun', 'kind' => 'a', 'status' => 'active']);
        $outside = OpItemModel::query()->create(['title' => 'OutsideScope', 'kind' => 'a', 'status' => 'active']);
        $trashed = OpItemModel::query()->create(['title' => 'Trashed', 'kind' => 'a', 'status' => 'active']);
        $trashed->delete();

        $kLive = (string) $live->getKey();
        $kNoUpdate = (string) $noUpdate->getKey();
        $kNoRun = (string) $noRun->getKey();
        $kOutside = (string) $outside->getKey();
        $kTrashed = (string) $trashed->getKey();

        // Guest gets 401.
        $this->postJson('/admin/_options/v19-sec/question_type', ['form' => new stdClass])->assertUnauthorized();
        $this->assertSame(0, OpSecResource::$callbackCalls);

        $admin = self::makeUser(1, 'admin@example.vn', true);
        $viewer = self::makeUser(2, 'viewer@example.vn', true);
        $noview = self::makeUser(3, 'noview@example.vn', true);

        $notFoundCases = [
            'static select without optionsUsing' => ['/admin/_options/v19-sec/kind', ['form' => new stdClass]],
            'text field without optionsUsing' => ['/admin/_options/v19-sec/title', ['form' => new stdClass]],
            'unknown field path' => ['/admin/_options/v19-sec/does_not_exist', ['form' => new stdClass]],
            'bad dotted path' => ['/admin/_options/v19-sec/title.sub', ['form' => new stdClass]],
            'unknown resource' => ['/admin/_options/unknown-res/question_type', ['form' => new stdClass]],
            'unknown action' => ['/admin/_options/v19-sec/mode', ['action' => 'nope', 'form' => new stdClass]],
            'empty action string' => ['/admin/_options/v19-sec/mode', ['action' => '', 'form' => new stdClass]],
            'record outside query(user)' => ['/admin/_options/v19-sec/question_type', ['record' => $kOutside, 'form' => new stdClass]],
            'record action missing record' => ['/admin/_options/v19-sec/mode', ['action' => 'rec-act', 'form' => new stdClass]],
            'record action on trashed record' => ['/admin/_options/v19-sec/mode', ['action' => 'rec-act', 'record' => $kTrashed, 'form' => new stdClass]],
            'record action on out-of-scope' => ['/admin/_options/v19-sec/mode', ['action' => 'rec-act', 'record' => $kOutside, 'form' => new stdClass]],
        ];

        foreach ($notFoundCases as $name => [$url, $body]) {
            $before = OpSecResource::$callbackCalls;
            $this->actingAs($admin)->postJson($url, $body)->assertNotFound();
            $this->assertSame($before, OpSecResource::$callbackCalls, "Callback ran on 404 case {$name}");
        }

        // 403 before callback and before 422 (notice missing `form` in body!).
        $this->actingAs($admin)->postJson('/admin/_options/v19-sec/question_type', ['record' => $kNoUpdate])->assertForbidden();
        $this->actingAs($admin)->postJson('/admin/_options/v19-sec/mode', ['action' => 'rec-act', 'record' => $kNoRun])->assertForbidden();
        $this->assertSame(0, OpSecResource::$callbackCalls);

        // 422 malformed OptionsRequest bodies.
        $malformedBodies = [
            'missing form' => '{}',
            'empty array body' => '[]',
            'form null' => '{"form":null}',
            'form empty array' => '{"form":[]}',
            'form array' => '{"form":[1]}',
            'item string' => '{"form":{},"item":"bad"}',
            'item null' => '{"form":{},"item":null}',
            'item_index empty' => '{"form":{},"item_index":[]}',
            'item_index 3 levels' => '{"form":{},"item_index":[0,1,2]}',
            'item_index negative' => '{"form":{},"item_index":[-1]}',
            'item_index float' => '{"form":{},"item_index":[1.5]}',
            'item_index string' => '{"form":{},"item_index":["0"]}',
            'q too long' => json_encode(['form' => new stdClass, 'q' => str_repeat('a', 101)], JSON_THROW_ON_ERROR),
            'q null' => '{"form":{},"q":null}',
            'q number' => '{"form":{},"q":42}',
            'unknown key' => '{"form":{},"unexpected":true}',
            'record empty' => '{"record":"","form":{}}',
            'record int' => '{"record":1,"form":{}}',
            'record too long' => json_encode(['record' => str_repeat('9', 256), 'form' => new stdClass], JSON_THROW_ON_ERROR),
            'action int' => '{"action":1,"form":{}}',
            'non-object body' => '[1,2]',
        ];

        foreach ($malformedBodies as $caseName => $rawJson) {
            $before = OpSecResource::$callbackCalls;
            $res422 = $this->actingAs($admin)->call(
                'POST',
                '/admin/_options/v19-sec/question_type',
                [],
                [],
                [],
                ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json'],
                $rawJson,
            );
            $res422->assertStatus(422);
            JsonSchema::assert('ValidationError', (string) $res422->getContent());
            $this->assertSame($before, OpSecResource::$callbackCalls, "Callback ran on 422 case {$caseName}");
        }

        // 500 when callback throws — must NOT leak underlying exception message.
        OpSecResource::$shouldFail = true;
        $res500 = $this->actingAs($admin)->postJson('/admin/_options/v19-sec/question_type', ['form' => new stdClass]);
        $res500->assertStatus(500);
        $errBody = (string) $res500->getContent();
        JsonSchema::assert('Error', $errBody);
        $this->assertStringNotContainsString('secret-sql-password-leak', $errBody);
        OpSecResource::$shouldFail = false;

        // Viewer gets 403 before 422 and before callback!
        OpSecResource::$callbackCalls = 0;
        $this->actingAs($viewer)->postJson('/admin/_options/v19-sec/question_type', [], [], JSON_FORCE_OBJECT)->assertForbidden();
        $this->actingAs($viewer)->postJson('/admin/_options/v19-sec/question_type', ['record' => $kLive, 'form' => new stdClass])->assertForbidden();
        $this->actingAs($viewer)->postJson('/admin/_options/v19-sec/mode', ['action' => 'hdr-act', 'form' => new stdClass])->assertForbidden();
        $this->actingAs($viewer)->postJson('/admin/_options/v19-sec/mode', ['action' => 'rec-act', 'record' => $kLive, 'form' => new stdClass])->assertForbidden();
        $this->assertSame(0, OpSecResource::$callbackCalls);

        // User without canViewAny gets 403 on action options.
        $this->actingAs($noview)->postJson('/admin/_options/v19-sec/mode', ['action' => 'hdr-act', 'form' => new stdClass])->assertForbidden();
        $this->assertSame(0, OpSecResource::$callbackCalls);
    }

    public function test_options_using_save_revalidation_on_form_and_nested_repeaters(): void
    {
        $this->createV19Tables();
        $this->registerPanel(
            Panel::make('admin')
                ->path('/admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resources([OpSaveResource::class, OpAlbumResource::class]),
        );

        $admin = self::makeUser(1, 'admin@example.vn', true);

        // 1. Main form POST: invalid choice -> 422 on field.
        $badCreate = $this->actingAs($admin)->postJson('/admin/_records/v19-save', [
            'title' => 'First',
            'kind' => 'open',
            'question_type' => 'closed_done',
            'status' => 'active',
        ]);
        $badCreate->assertStatus(422);
        $this->assertArrayHasKey('question_type', $badCreate->json('errors'));

        // Choice #220 (beyond 200 POST _options display cap) is valid on save; hidden field with stale default skipped.
        $okMany = $this->actingAs($admin)->postJson('/admin/_records/v19-save', [
            'title' => 'Many',
            'kind' => 'many',
            'question_type' => 'opt_220',
            'hidden_note' => 'ignored_because_hidden',
            'status' => 'active',
        ]);
        $okMany->assertStatus(201);
        $this->assertNull(OpSaveResource::$lastSaveRecord);

        // Empty optional value skips choice check.
        $this->actingAs($admin)->postJson('/admin/_records/v19-save', [
            'title' => 'Empty',
            'kind' => 'open',
            'question_type' => '',
            'status' => 'active',
        ])->assertStatus(201);

        // 2. Partial PATCH sees stored `kind` in ctx->form and passes canonical record key in ctx->record.
        $stored = OpItemModel::query()->create([
            'title' => 'Stored',
            'kind' => 'open',
            'status' => 'locked',
            'extra_note' => 'legacy_locked_value',
            'option_groups' => [
                [
                    'code' => 'g_1',
                    'locked' => true,
                    'name' => 'Kích cỡ',
                    'show_if_group' => 'legacy_locked_group',
                    'values' => [
                        ['code' => 'v_1', 'label' => 'S'],
                        ['code' => 'v_2', 'label' => 'M'],
                    ],
                ],
                [
                    'code' => 'g_2',
                    'locked' => false,
                    'name' => 'Màu kem',
                    'show_if_group' => 'g_1',
                    'show_if_value' => 'v_2',
                ],
            ],
        ]);
        $key = (string) $stored->getKey();

        $badPatch = $this->actingAs($admin)->patchJson('/admin/_records/v19-save/'.$key, [
            'question_type' => 'closed_done',
        ]);
        $badPatch->assertStatus(422);
        $this->assertArrayHasKey('question_type', $badPatch->json('errors'));
        $this->assertSame($key, OpSaveResource::$lastSaveRecord);

        // Valid PATCH with locked extra_note keeping stale value -> 200.
        $this->actingAs($admin)->patchJson('/admin/_records/v19-save/'.$key, [
            'question_type' => 'open_new',
            'extra_note' => 'attacker_value_ignored_because_locked',
        ])->assertOk();

        // 3. Repeater level-1 & level-2 save re-validation.
        $badRep1 = $this->actingAs($admin)->patchJson('/admin/_records/v19-save/'.$key, [
            'option_groups' => [
                [
                    'code' => 'g_1',
                    'name' => 'Kích cỡ',
                    'values' => [['code' => 'v_1', 'label' => 'S'], ['code' => 'v_2', 'label' => 'M']],
                ],
                [
                    'code' => 'g_2',
                    'name' => 'Màu kem',
                    'show_if_group' => 'g_1',
                    'show_if_value' => 'not_in_g1',
                ],
            ],
        ]);
        $badRep1->assertStatus(422);
        $this->assertArrayHasKey('option_groups.1.show_if_value', $badRep1->json('errors'));

        $badRep2 = $this->actingAs($admin)->patchJson('/admin/_records/v19-save/'.$key, [
            'option_groups' => [
                [
                    'code' => 'g_1',
                    'name' => 'Kích cỡ',
                    'values' => [
                        ['code' => 'v_1', 'label' => 'S', 'tiers' => ['std']],
                        ['code' => 'v_2', 'label' => 'M', 'tiers' => ['std', 'bogus']],
                    ],
                ],
            ],
        ]);
        $badRep2->assertStatus(422);
        $this->assertArrayHasKey('option_groups.0.values.1.tiers', $badRep2->json('errors'));

        // Valid Repeater save succeeds (locked g_1 skips show_if_group validation; hidden show_if_value skipped).
        $this->actingAs($admin)->patchJson('/admin/_records/v19-save/'.$key, [
            'option_groups' => [
                [
                    'code' => 'g_1',
                    'name' => 'Kích cỡ',
                    'show_if_group' => 'ignored_because_locked',
                    'values' => [
                        ['code' => 'v_1', 'label' => 'S', 'tiers' => ['std']],
                        ['code' => 'v_2', 'label' => 'M', 'tiers' => ['vip']],
                    ],
                ],
                [
                    'code' => 'g_2',
                    'name' => 'Màu kem',
                    'show_if_group' => 'g_1',
                    'show_if_value' => 'v_2',
                ],
                [
                    'name' => 'Nhóm ẩn',
                    'show_if_group' => '',
                    'show_if_value' => 'hidden_so_not_checked',
                ],
            ],
        ])->assertOk();

        // 4. Top-level MultiSelect optionsUsing save re-validation.
        $badMulti = $this->actingAs($admin)->postJson('/admin/_records/v19-albums', [
            'title' => 'Special',
            'scans' => ['s1', 'bad_scan'],
        ]);
        $badMulti->assertStatus(422);
        $this->assertArrayHasKey('scans', $badMulti->json('errors'));

        $this->actingAs($admin)->postJson('/admin/_records/v19-albums', [
            'title' => 'Special',
            'scans' => [],
        ])->assertStatus(201);

        $this->actingAs($admin)->postJson('/admin/_records/v19-albums', [
            'title' => 'Special',
            'scans' => ['s1', 's2'],
        ])->assertStatus(201);

        // 5. Callback failure during save returns 500 without leaking exception details.
        OpSaveResource::$failCallback = true;
        $errSave = $this->actingAs($admin)->postJson('/admin/_records/v19-save', [
            'title' => 'Fail',
            'kind' => 'open',
            'question_type' => 'open_new',
            'status' => 'active',
        ]);
        $errSave->assertStatus(500);
        $errBody = (string) $errSave->getContent();
        JsonSchema::assert('Error', $errBody);
        $this->assertStringNotContainsString('save-boom-secret', $errBody);
    }

    private function createV19Tables(): void
    {
        Schema::create('op_items', static function ($table): void {
            $table->id();
            $table->string('title');
            $table->string('kind')->nullable();
            $table->string('question_type')->nullable();
            $table->string('hidden_note')->nullable();
            $table->string('extra_note')->nullable();
            $table->string('status')->default('active');
            $table->json('option_groups')->nullable();
            $table->softDeletes();
        });

        Schema::create('op_albums', static function ($table): void {
            $table->id();
            $table->string('title');
            $table->json('scans')->nullable();
        });
    }

    /**
     * @return list<array{value: string, label: string}>
     */
    private function decodeOptions(string $body): array
    {
        JsonSchema::assert('Options', $body);
        /** @var array{data: list<array{value: string, label: string}>} $decoded */
        $decoded = json_decode($body, true, 512, JSON_THROW_ON_ERROR);

        return $decoded['data'];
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

final class OpCategoryModel extends Model
{
    public $timestamps = false;

    protected $table = 'op_categories';

    protected $guarded = [];
}

final class OpProductModel extends Model
{
    public $timestamps = false;

    protected $table = 'op_products';

    protected $guarded = [];

    /** @return BelongsTo<OpCategoryModel, $this> */
    public function category(): BelongsTo
    {
        return $this->belongsTo(OpCategoryModel::class, 'category_id');
    }
}

final class OpItemModel extends Model
{
    use SoftDeletes;

    public $timestamps = false;

    protected $table = 'op_items';

    protected $guarded = [];

    protected $casts = [
        'option_groups' => 'array',
    ];
}

final class OpAlbumModel extends Model
{
    public $timestamps = false;

    protected $table = 'op_albums';

    protected $guarded = [];

    protected $casts = [
        'scans' => 'array',
    ];
}

final class OpProductPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return ($user->email ?? '') !== 'staff@example.vn';
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return $this->viewAny($user);
    }

    public function create(Authenticatable $user): bool
    {
        return ($user->email ?? '') === 'admin@example.vn';
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return ($user->email ?? '') === 'admin@example.vn' && (int) $record->getAttribute('price') < 100000;
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return false;
    }
}

final class OpAdminPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return (bool) ($user->is_admin ?? false);
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return (bool) ($user->is_admin ?? false);
    }

    public function create(Authenticatable $user): bool
    {
        return (bool) ($user->is_admin ?? false);
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return (bool) ($user->is_admin ?? false);
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return (bool) ($user->is_admin ?? false);
    }
}

final class OpSecPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return ($user->email ?? '') !== 'noview@example.vn';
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
        return ($user->email ?? '') === 'admin@example.vn' && $record->getAttribute('title') !== 'NoUpdate';
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return true;
    }
}

final class OpCategoryResource extends Resource
{
    protected static string $model = OpCategoryModel::class;

    protected static ?string $slug = 'categories';

    protected static ?string $policy = OpProductPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return OpCategoryModel::query()->where('name', '!=', 'Kín');
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name'));
    }
}

final class OpProductResource extends Resource
{
    protected static string $model = OpProductModel::class;

    protected static ?string $slug = 'products';

    protected static ?string $policy = OpProductPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return OpProductModel::query()->where('name', '<>', 'Ẩn đi');
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name'))
            ->filter(SelectFilter::make('category_id')->relationship('category', 'name'))
            ->action(
                Action::make('move-cat', 'Chuyển danh mục')
                    ->canRun(static fn (Authenticatable $u, OpProductModel $p): bool => ($u->email ?? '') === 'admin@example.vn')
                    ->field(Select::make('target_cat')->relationship(OpCategoryModel::class, 'name'))
                    ->handle(static fn (ActionContext $ctx, OpProductModel $p): ActionOutcome => ActionOutcome::success('OK')),
            );
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('name')->required())
            ->field(Select::make('category_id')->relationship('category', 'name'));
    }
}

final class OpV19ItemResource extends Resource
{
    public static ?OptionsContext $lastContext = null;

    protected static string $model = OpItemModel::class;

    protected static ?string $slug = 'v19-items';

    protected static ?string $policy = OpAdminPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return OpItemModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('title'))
            ->action(
                Action::make('assign-sub', 'Gán loại')
                    ->canRun(static fn (Authenticatable $u, OpItemModel $m): bool => (bool) ($u->is_admin ?? false))
                    ->field(Select::make('mode')->option('a', 'Nhóm A')->option('b', 'Nhóm B')->required())
                    ->field(
                        Select::make('reason_note')
                            ->optionsUsing(static function (OptionsContext $ctx): array {
                                self::$lastContext = $ctx;
                                if (($ctx->form['mode'] ?? null) === 'b') {
                                    return [
                                        new Choice(value: 'b1', label: 'Bánh kem dâu'),
                                        new Choice(value: 'b2', label: 'Trà đào cam sả'),
                                    ];
                                }

                                return [new Choice(value: 'a1', label: 'Cà phê sữa đá')];
                            })
                            ->dependsOn('mode'),
                    )
                    ->handle(static fn (ActionContext $ctx, OpItemModel $m): ActionOutcome => ActionOutcome::success('OK')),
            )
            ->bulkAction(
                BulkAction::make('bulk-tag', 'Gắn hàng loạt')
                    ->canRun(static fn (Authenticatable $u, OpItemModel $m): bool => (bool) ($u->is_admin ?? false))
                    ->field(Select::make('mode')->option('x', 'X')->required())
                    ->field(
                        Select::make('reason_note')
                            ->optionsUsing(static function (OptionsContext $ctx): array {
                                self::$lastContext = $ctx;

                                return [new Choice(value: 'tag_x', label: 'Nhãn X')];
                            })
                            ->dependsOn('mode'),
                    )
                    ->handle(static fn (ActionContext $ctx, Collection $recs): ActionOutcome => ActionOutcome::success('Tagged')),
            )
            ->headerAction(
                HeaderAction::make('sync-batch', 'Đồng bộ')
                    ->canRun(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                    ->field(Select::make('mode')->option('fast', 'Nhanh')->required())
                    ->field(
                        Select::make('reason_note')
                            ->optionsUsing(static function (OptionsContext $ctx): array {
                                self::$lastContext = $ctx;

                                return [
                                    new Choice(value: 'src_1', label: 'Kho Đà Lạt'),
                                    new Choice(value: 'src_2', label: 'Kho Hà Nội'),
                                ];
                            })
                            ->dependsOn('mode'),
                    )
                    ->handle(static fn (ActionContext $ctx): ActionOutcome => ActionOutcome::success('Synced')),
            )
            ->editAction();
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('title')->required())
            ->field(Select::make('kind')->option('drink', 'Đồ uống')->option('cake', 'Bánh')->option('many', 'Nhiều'))
            ->field(
                Select::make('question_type')
                    ->label('Loại chi tiết')
                    ->searchable()
                    ->optionsUsing(static function (OptionsContext $ctx): array {
                        self::$lastContext = $ctx;
                        $kind = (string) ($ctx->form['kind'] ?? '');
                        if ($kind === 'drink') {
                            return [
                                new Choice(value: 'coffee', label: 'Cà phê sữa đá'),
                                new Choice(value: 'tea', label: 'Trà đào cam sả'),
                                new Choice(value: 'watermelon', label: 'Nước ép dưa hấu'),
                            ];
                        }
                        if ($kind === 'many') {
                            $out = [];
                            for ($i = 0; $i < 250; $i++) {
                                $out[] = new Choice(
                                    value: sprintf('v_%03d', $i),
                                    label: sprintf('Mục số %03d', $i),
                                );
                            }

                            return $out;
                        }

                        return [new Choice(value: 'strawberry', label: 'Bánh kem dâu')];
                    })
                    ->dependsOn('kind'),
            )
            ->field(
                Repeater::make('option_groups')
                    ->itemKey('code')
                    ->field(TextInput::make('name')->required())
                    ->field(
                        Select::make('show_if_group')
                            ->optionsUsing(static function (OptionsContext $ctx): array {
                                self::$lastContext = $ctx;
                                $groups = $ctx->form['option_groups'] ?? null;
                                if (! is_array($groups)) {
                                    return [];
                                }
                                $limit = count($groups);
                                if ($ctx->itemIndex !== [] && $ctx->itemIndex[0] < $limit) {
                                    $limit = $ctx->itemIndex[0];
                                }
                                $out = [];
                                for ($i = 0; $i < $limit; $i++) {
                                    $g = $groups[$i] ?? null;
                                    if (is_array($g) && isset($g['code'], $g['name']) && is_string($g['code']) && is_string($g['name']) && $g['code'] !== '' && $g['name'] !== '') {
                                        $out[] = new Choice(value: $g['code'], label: $g['name']);
                                    }
                                }

                                return $out;
                            }),
                    )
                    ->field(
                        Repeater::make('values')
                            ->field(TextInput::make('label')->required())
                            ->field(
                                Select::make('tier')
                                    ->optionsUsing(static function (OptionsContext $ctx): array {
                                        self::$lastContext = $ctx;

                                        return [
                                            new Choice(value: 'std', label: 'Tiêu chuẩn'),
                                            new Choice(value: 'vip', label: 'Cao cấp'),
                                        ];
                                    }),
                            ),
                    ),
            );
    }
}

final class OpSecResource extends Resource
{
    public static int $callbackCalls = 0;

    public static bool $shouldFail = false;

    protected static string $model = OpItemModel::class;

    protected static ?string $slug = 'v19-sec';

    protected static ?string $policy = OpSecPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return OpItemModel::query()->where('title', '!=', 'OutsideScope');
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('title'))
            ->action(
                Action::make('rec-act', 'Action bản ghi')
                    ->canRun(static fn (Authenticatable $u, OpItemModel $m): bool => ($u->email ?? '') === 'admin@example.vn' && $m->getAttribute('title') !== 'NoRun')
                    ->field(
                        Select::make('mode')->optionsUsing(static function (): array {
                            self::$callbackCalls++;

                            return [new Choice(value: 'ok', label: 'OK')];
                        }),
                    )
                    ->handle(static fn (ActionContext $ctx, OpItemModel $m): ActionOutcome => ActionOutcome::success('OK')),
            )
            ->headerAction(
                HeaderAction::make('hdr-act', 'Action đầu bảng')
                    ->canRun(static fn (Authenticatable $u): bool => ($u->email ?? '') === 'admin@example.vn')
                    ->field(
                        Select::make('mode')->optionsUsing(static function (): array {
                            self::$callbackCalls++;

                            return [new Choice(value: 'ok', label: 'OK')];
                        }),
                    )
                    ->handle(static fn (ActionContext $ctx): ActionOutcome => ActionOutcome::success('OK')),
            )
            ->editAction();
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('title')->required())
            ->field(Select::make('kind')->option('a', 'A'))
            ->field(
                Select::make('question_type')->optionsUsing(static function (): array {
                    self::$callbackCalls++;
                    if (self::$shouldFail) {
                        throw new RuntimeException('secret-sql-password-leak');
                    }

                    return [new Choice(value: 'x', label: 'X')];
                }),
            );
    }
}

final class OpSaveResource extends Resource
{
    public static ?string $lastSaveRecord = null;

    public static bool $failCallback = false;

    protected static string $model = OpItemModel::class;

    protected static ?string $slug = 'v19-save';

    protected static ?string $policy = OpAdminPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return OpItemModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('title'))->editAction();
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('title')->required())
            ->field(Select::make('kind')->option('open', 'Mở')->option('closed', 'Đóng')->option('many', 'Nhiều'))
            ->field(
                Select::make('question_type')
                    ->optionsUsing(static function (OptionsContext $ctx): array {
                        if (self::$failCallback) {
                            throw new RuntimeException('save-boom-secret');
                        }
                        self::$lastSaveRecord = $ctx->record;
                        $kind = (string) ($ctx->form['kind'] ?? '');
                        if ($kind === 'closed') {
                            return [new Choice(value: 'closed_done', label: 'Hoàn tất')];
                        }
                        if ($kind === 'many') {
                            $out = [];
                            for ($i = 0; $i < 230; $i++) {
                                $out[] = new Choice(value: "opt_{$i}", label: "Lựa chọn {$i}");
                            }

                            return $out;
                        }

                        return [new Choice(value: 'open_new', label: 'Mới mở')];
                    })
                    ->dependsOn('kind'),
            )
            ->field(
                Select::make('hidden_note')
                    ->visibleWhen(Condition::eq('kind', 'closed'))
                    ->default('stale_default')
                    ->optionsUsing(static fn (): array => [new Choice(value: 'valid_hidden', label: 'Valid')]),
            )
            ->field(
                Select::make('extra_note')
                    ->disabledWhen(Condition::eq('status', 'locked'))
                    ->optionsUsing(static fn (): array => [new Choice(value: 'valid_extra', label: 'Valid')]),
            )
            ->field(Select::make('status')->option('active', 'Hoạt động')->option('locked', 'Khoá'))
            ->field(
                Repeater::make('option_groups')
                    ->itemKey('code')
                    ->lockField('locked')
                    ->field(TextInput::make('name')->required())
                    ->field(
                        Select::make('show_if_group')
                            ->disabledWhen(Condition::eq('locked', true))
                            ->optionsUsing(static function (OptionsContext $ctx): array {
                                $groups = $ctx->form['option_groups'] ?? null;
                                if (! is_array($groups)) {
                                    return [];
                                }
                                $limit = count($groups);
                                if ($ctx->itemIndex !== [] && $ctx->itemIndex[0] < $limit) {
                                    $limit = $ctx->itemIndex[0];
                                }
                                $out = [];
                                for ($i = 0; $i < $limit; $i++) {
                                    $g = $groups[$i] ?? null;
                                    if (is_array($g) && isset($g['code'], $g['name']) && is_string($g['code']) && is_string($g['name']) && $g['code'] !== '' && $g['name'] !== '') {
                                        $out[] = new Choice(value: $g['code'], label: $g['name']);
                                    }
                                }

                                return $out;
                            }),
                    )
                    ->field(
                        Select::make('show_if_value')
                            ->visibleWhen(Condition::filled('show_if_group'))
                            ->optionsUsing(static function (OptionsContext $ctx): array {
                                $wanted = (string) ($ctx->item['show_if_group'] ?? '');
                                $groups = $ctx->form['option_groups'] ?? null;
                                if (! is_array($groups) || $wanted === '') {
                                    return [];
                                }
                                $limit = count($groups);
                                if ($ctx->itemIndex !== [] && $ctx->itemIndex[0] < $limit) {
                                    $limit = $ctx->itemIndex[0];
                                }
                                for ($i = 0; $i < $limit; $i++) {
                                    $g = $groups[$i] ?? null;
                                    if (is_array($g) && ($g['code'] ?? null) === $wanted && isset($g['values']) && is_array($g['values'])) {
                                        $out = [];
                                        foreach ($g['values'] as $v) {
                                            if (is_array($v) && isset($v['code'], $v['label']) && is_string($v['code']) && is_string($v['label']) && $v['code'] !== '' && $v['label'] !== '') {
                                                $out[] = new Choice(value: $v['code'], label: $v['label']);
                                            }
                                        }

                                        return $out;
                                    }
                                }

                                return [];
                            })
                            ->dependsOn('show_if_group'),
                    )
                    ->field(
                        Repeater::make('values')
                            ->itemKey('code')
                            ->field(TextInput::make('label')->required())
                            ->field(
                                MultiSelect::make('tiers')
                                    ->optionsUsing(static fn (OptionsContext $ctx): array => count($ctx->itemIndex) === 2
                                        ? [
                                            new Choice(value: 'std', label: 'Tiêu chuẩn'),
                                            new Choice(value: 'vip', label: 'VIP'),
                                        ]
                                        : []),
                            ),
                    ),
            );
    }
}

final class OpAlbumResource extends Resource
{
    protected static string $model = OpAlbumModel::class;

    protected static ?string $slug = 'v19-albums';

    protected static ?string $policy = OpAdminPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return OpAlbumModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('title'));
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('title')->required())
            ->field(
                MultiSelect::make('scans')
                    ->optionsUsing(static fn (OptionsContext $ctx): array => ($ctx->form['title'] ?? null) === 'Special'
                        ? [new Choice(value: 's1', label: 'S1'), new Choice(value: 's2', label: 'S2')]
                        : [new Choice(value: 'n1', label: 'N1')])
                    ->dependsOn('title'),
            );
    }
}
