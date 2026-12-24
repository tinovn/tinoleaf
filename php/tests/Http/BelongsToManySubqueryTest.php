<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Http;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Forms\Components\MultiSelect;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Relations\BelongsToManyRelation;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

/**
 * Verifies that `BelongsToMany` operations (`_relations/.../_rows`, `_attach-options`, `_attach`,
 * `_detach`, `GET _records`, and `PATCH _records`) use pivot-table subqueries instead of hydrating
 * all related Eloquent models into PHP memory or building unbounded `WHERE IN` parameter lists,
 * while preserving target scope and out-of-sight pivot rows across SQLite, PostgreSQL, and MySQL.
 */
final class BelongsToManySubqueryTest extends TestCase
{
    public const string ADMIN_EMAIL = 'admin@example.vn';

    public const string STAFF_EMAIL = 'staff@example.vn';

    protected function setUp(): void
    {
        parent::setUp();

        Schema::dropIfExists('btms_category_combo');
        Schema::dropIfExists('btms_combos');
        Schema::dropIfExists('btms_categories');

        Schema::create('btms_categories', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->boolean('internal')->default(false);
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('btms_combos', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('btms_category_combo', static function ($table): void {
            $table->unsignedBigInteger('category_id');
            $table->unsignedBigInteger('combo_id');
        });
    }

    public function test_relation_endpoints_use_pivot_subqueries_without_full_hydration(): void
    {
        $this->registerPanel();
        $admin = self::makeUser(1, self::ADMIN_EMAIL);
        $staff = self::makeUser(2, self::STAFF_EMAIL);

        $now = now();
        $categoryRows = [];
        for ($i = 1; $i <= 250; $i++) {
            $categoryRows[] = [
                'name' => sprintf('Danh mục gắn %03d', $i),
                'internal' => false,
                'deleted_at' => null,
                'created_at' => $now,
                'updated_at' => $now,
            ];
        }
        DB::table('btms_categories')->insert($categoryRows);

        /** @var list<int> $visibleJoinedIds */
        $visibleJoinedIds = array_map(
            intval(...),
            DB::table('btms_categories')->orderBy('id')->pluck('id')->all(),
        );

        $internalJoinedId = (int) BtmsCategoryModel::query()->create([
            'name' => 'Nội bộ đã gắn',
            'internal' => true,
        ])->getKey();

        $trashedJoinedId = (int) BtmsCategoryModel::query()->create([
            'name' => 'Đã xóa đã gắn',
            'internal' => false,
            'deleted_at' => $now,
        ])->getKey();

        $unjoinedVisibleIds = [];
        for ($i = 1; $i <= 4; $i++) {
            $unjoinedVisibleIds[] = (string) BtmsCategoryModel::query()->create([
                'name' => sprintf('Ứng viên %02d', $i),
                'internal' => false,
            ])->getKey();
        }
        BtmsCategoryModel::query()->create([
            'name' => 'Nội bộ chưa gắn',
            'internal' => true,
        ]);

        $combo = BtmsComboModel::query()->create(['name' => 'Combo lớn']);
        $comboKey = (string) $combo->getKey();
        $pivotInsert = [];
        foreach ([...$visibleJoinedIds, $internalJoinedId, $trashedJoinedId] as $catId) {
            $pivotInsert[] = [
                'combo_id' => (int) $combo->getKey(),
                'category_id' => $catId,
            ];
        }
        DB::table('btms_category_combo')->insert($pivotInsert);

        // 1. GET _relations/.../_rows?per_page=10 hydrates only 10 page rows and binds O(1) params.
        [$rowsRes, $hydratedRows, $maxBindingsRows] = $this->measureCategoryQueries(
            fn () => $this->actingAs($staff)
                ->getJson("/admin/_relations/combos/{$comboKey}/categories/_rows?per_page=10"),
        );
        $rowsRes->assertOk();
        JsonSchema::assert('Rows', (string) $rowsRes->getContent());
        $this->assertSame(250, $rowsRes->json('total'));
        $this->assertCount(10, $rowsRes->json('data'));
        $this->assertLessThanOrEqual(10, $hydratedRows);
        $this->assertLessThanOrEqual(10, $maxBindingsRows);

        // Admin sees 251 live joined categories (250 visible + 1 internal; soft-deleted excluded).
        $adminRows = $this->actingAs($admin)
            ->getJson("/admin/_relations/combos/{$comboKey}/categories/_rows?per_page=10")
            ->assertOk();
        $this->assertSame(251, $adminRows->json('total'));

        // 2. GET _attach-options hydrates only the 4 unjoined visible rows and binds O(1) params.
        [$optRes, $hydratedOpts, $maxBindingsOpts] = $this->measureCategoryQueries(
            fn () => $this->actingAs($staff)
                ->getJson("/admin/_relations/combos/{$comboKey}/categories/_attach-options"),
        );
        $optRes->assertOk();
        JsonSchema::assert('Options', (string) $optRes->getContent());
        $this->assertSame($unjoinedVisibleIds, array_column($optRes->json('data'), 'value'));
        $this->assertSame(4, $hydratedOpts);
        $this->assertLessThanOrEqual(10, $maxBindingsOpts);

        // 3. POST _attach and POST _detach use point/batch pivot queries without loading all 252 rows.
        $attachTarget = $unjoinedVisibleIds[0];
        [$attachRes, $hydratedAttach, $maxBindingsAttach] = $this->measureCategoryQueries(
            fn () => $this->actingAs($staff)
                ->postJson("/admin/_relations/combos/{$comboKey}/categories/_attach", ['id' => $attachTarget]),
        );
        $attachRes->assertOk();
        JsonSchema::assert('ActionResult', (string) $attachRes->getContent());
        $this->assertLessThanOrEqual(2, $hydratedAttach);
        $this->assertLessThanOrEqual(10, $maxBindingsAttach);

        // Detaching an out-of-scope joined key fails 404 without altering pivot rows.
        $countBeforeFailedDetach = DB::table('btms_category_combo')->where('combo_id', (int) $comboKey)->count();
        $this->actingAs($staff)
            ->postJson("/admin/_relations/combos/{$comboKey}/categories/_detach", [
                'ids' => [(string) $visibleJoinedIds[0], (string) $internalJoinedId],
            ])
            ->assertNotFound();
        $this->assertSame(
            $countBeforeFailedDetach,
            DB::table('btms_category_combo')->where('combo_id', (int) $comboKey)->count(),
        );

        // Detaching 2 visible joined keys succeeds with O(1) hydration; admin can also detach trashed key.
        [$detachRes, $hydratedDetach, $maxBindingsDetach] = $this->measureCategoryQueries(
            fn () => $this->actingAs($staff)
                ->postJson("/admin/_relations/combos/{$comboKey}/categories/_detach", [
                    'ids' => [$attachTarget, (string) $visibleJoinedIds[0]],
                ]),
        );
        $detachRes->assertOk();
        JsonSchema::assert('ActionResult', (string) $detachRes->getContent());
        $this->assertLessThanOrEqual(2, $hydratedDetach);
        $this->assertLessThanOrEqual(10, $maxBindingsDetach);

        $this->actingAs($admin)
            ->postJson("/admin/_relations/combos/{$comboKey}/categories/_detach", [
                'ids' => [(string) $trashedJoinedId],
            ])
            ->assertOk();
        $this->assertFalse(
            DB::table('btms_category_combo')
                ->where('combo_id', (int) $comboKey)
                ->where('category_id', $trashedJoinedId)
                ->exists(),
        );
    }

    public function test_record_read_and_sync_use_pivot_subqueries_and_keep_hidden_joins(): void
    {
        $this->registerPanel();
        $staff = self::makeUser(2, self::STAFF_EMAIL);

        $now = now();
        $rows = [];
        for ($i = 1; $i <= 80; $i++) {
            $rows[] = [
                'name' => sprintf('Nhóm %02d', $i),
                'internal' => false,
                'deleted_at' => null,
                'created_at' => $now,
                'updated_at' => $now,
            ];
        }
        DB::table('btms_categories')->insert($rows);

        /** @var list<string> $visibleKeys */
        $visibleKeys = array_map(
            strval(...),
            DB::table('btms_categories')->orderBy('id')->pluck('id')->all(),
        );

        $replacementKey = (string) BtmsCategoryModel::query()->create([
            'name' => 'Nhóm mới',
            'internal' => false,
        ])->getKey();

        $internalKey = (string) BtmsCategoryModel::query()->create([
            'name' => 'Nội bộ',
            'internal' => true,
        ])->getKey();

        $trashedKey = (string) BtmsCategoryModel::query()->create([
            'name' => 'Đã xóa',
            'internal' => false,
            'deleted_at' => $now,
        ])->getKey();

        $combo = BtmsComboModel::query()->create(['name' => 'Combo sync']);
        $comboKey = (string) $combo->getKey();
        $pivotRows = [];
        foreach ([...$visibleKeys, $internalKey, $trashedKey] as $catKey) {
            $pivotRows[] = [
                'combo_id' => (int) $combo->getKey(),
                'category_id' => (int) $catKey,
            ];
        }
        DB::table('btms_category_combo')->insert($pivotRows);

        // GET _records projects visible keys + multi_labels with 0 Eloquent hydrations and O(1) bindings.
        [$readRes, $hydratedRead, $maxBindingsRead] = $this->measureCategoryQueries(
            fn () => $this->actingAs($staff)->getJson("/admin/_records/combos/{$comboKey}"),
        );
        $readRes->assertOk();
        $readBody = (string) $readRes->getContent();
        JsonSchema::assert('Record', $readBody);
        $this->assertSame($visibleKeys, $readRes->json('data.category_ids'));
        $this->assertCount(80, $readRes->json('multi_labels.category_ids'));
        $this->assertStringNotContainsString('Nội bộ', $readBody);
        $this->assertStringNotContainsString('Đã xóa', $readBody);
        $this->assertSame(0, $hydratedRead);
        $this->assertLessThanOrEqual(10, $maxBindingsRead);

        // PATCH _records swaps 80 visible rows for [$visibleKeys[0], $replacementKey] while keeping
        // out-of-scope ($internalKey) and soft-deleted ($trashedKey) pivot rows intact.
        [$patchRes, $hydratedPatch, $maxBindingsPatch] = $this->measureCategoryQueries(
            fn () => $this->actingAs($staff)->patchJson("/admin/_records/combos/{$comboKey}", [
                'category_ids' => [$visibleKeys[0], $replacementKey],
            ]),
        );
        $patchRes->assertOk();
        JsonSchema::assert('Saved', (string) $patchRes->getContent());
        $this->assertLessThanOrEqual(2, $hydratedPatch);
        $this->assertLessThanOrEqual(85, $maxBindingsPatch);

        $remaining = array_map(
            strval(...),
            DB::table('btms_category_combo')
                ->where('combo_id', (int) $comboKey)
                ->pluck('category_id')
                ->all(),
        );
        sort($remaining);
        $expected = [$visibleKeys[0], $replacementKey, $internalKey, $trashedKey];
        sort($expected);
        $this->assertSame($expected, $remaining);
    }

    /**
     * @template T
     *
     * @param  callable(): T  $callback
     * @return array{0: T, 1: int, 2: int}
     */
    private function measureCategoryQueries(callable $callback): array
    {
        $hydrated = 0;
        Event::listen('eloquent.retrieved: '.BtmsCategoryModel::class, static function () use (&$hydrated): void {
            $hydrated++;
        });

        DB::flushQueryLog();
        DB::enableQueryLog();

        try {
            $result = $callback();
            $log = DB::getQueryLog();
        } finally {
            DB::disableQueryLog();
            Event::forget('eloquent.retrieved: '.BtmsCategoryModel::class);
        }

        $maxBindings = 0;
        foreach ($log as $entry) {
            $count = count($entry['bindings'] ?? []);
            if ($count > $maxBindings) {
                $maxBindings = $count;
            }
        }

        return [$result, $hydrated, $maxBindings];
    }

    private function registerPanel(): void
    {
        $panel = Panel::make('admin')
            ->access(static fn (): bool => true)
            ->resource(BtmsComboResource::class)
            ->resource(BtmsCategoryResource::class);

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

final class BtmsCategoryModel extends Model
{
    use SoftDeletes;

    protected $table = 'btms_categories';

    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'internal' => 'boolean',
        ];
    }
}

final class BtmsComboModel extends Model
{
    protected $table = 'btms_combos';

    protected $guarded = [];

    /**
     * @return BelongsToMany<BtmsCategoryModel, $this>
     */
    public function categories(): BelongsToMany
    {
        return $this->belongsToMany(
            BtmsCategoryModel::class,
            'btms_category_combo',
            'combo_id',
            'category_id',
        );
    }
}

final class BtmsOpenPolicy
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

final class BtmsCategoryResource extends Resource
{
    protected static string $model = BtmsCategoryModel::class;

    protected static ?string $slug = 'categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    protected static ?string $policy = BtmsOpenPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        $query = BtmsCategoryModel::query();
        if (($user->email ?? '') === BelongsToManySubqueryTest::STAFF_EMAIL) {
            $query->where('btms_categories.internal', '=', false);
        }

        return $query;
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }
}

final class BtmsComboResource extends Resource
{
    protected static string $model = BtmsComboModel::class;

    protected static ?string $slug = 'combos';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'combo';

    protected static string $pluralLabel = 'Combo';

    protected static ?string $policy = BtmsOpenPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return BtmsComboModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('name')->label('Tên')->required())
            ->field(
                MultiSelect::make('category_ids')
                    ->label('Danh mục')
                    ->belongsToMany('categories', 'name'),
            );
    }

    public static function relations(): array
    {
        return [
            BelongsToManyRelation::make('categories', 'categories', BtmsCategoryResource::class, 'name'),
        ];
    }
}
