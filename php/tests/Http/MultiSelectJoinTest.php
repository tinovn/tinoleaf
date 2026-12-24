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
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Forms\Components\MultiSelect;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

/**
 * Ports `go/multi_select_join_test.go` (3 cases + soft-delete/viewAny pivot isolation) against
 * `PivotSynchronizer` and `_records`.
 */
final class MultiSelectJoinTest extends TestCase
{
    public const string STAFF_EMAIL = 'staff@example.vn';

    public const string NO_CAT_EMAIL = 'nocat@example.vn';

    protected function setUp(): void
    {
        parent::setUp();

        Schema::dropIfExists('msj_category_combo');
        Schema::dropIfExists('msj_combos');
        Schema::dropIfExists('msj_categories');

        Schema::create('msj_categories', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('msj_combos', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('msj_category_combo', static function ($table): void {
            $table->unsignedBigInteger('category_id');
            $table->unsignedBigInteger('combo_id');
        });
    }

    public function test_create_joins_the_chosen_records_and_refuses_one_out_of_sight(): void
    {
        [$admin, $staff, $noCat, $cakes, $breads, $internal] = $this->seedComboShop();

        // Staff cannot see "Nội bộ" -> 422 ValidationError and nothing written.
        $refused = $this->actingAs($staff)->postJson('/admin/_records/combos', [
            'name' => 'Combo',
            'category_ids' => [$cakes, $internal],
        ]);
        $refused->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $refused->getContent());
        $this->assertSame(['Lựa chọn này không có trong danh sách.'], $refused->json('errors.category_ids'));
        $this->assertSame(0, MsjComboModel::query()->count());

        // Malformed key ("01") or user lacking target Policy::viewAny is also refused with 422.
        $malformed = $this->actingAs($admin)->postJson('/admin/_records/combos', [
            'name' => 'Combo',
            'category_ids' => ['0'.$cakes],
        ]);
        $malformed->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $malformed->getContent());

        $deniedTarget = $this->actingAs($noCat)->postJson('/admin/_records/combos', [
            'name' => 'Combo',
            'category_ids' => [$cakes],
        ]);
        $deniedTarget->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $deniedTarget->getContent());
        $this->assertSame(0, MsjComboModel::query()->count());

        // Valid create joins the visible chosen categories.
        $created = $this->actingAs($staff)->postJson('/admin/_records/combos', [
            'name' => 'Combo',
            'category_ids' => [$cakes, $breads],
        ]);
        $created->assertStatus(201);
        $createdBody = (string) $created->getContent();
        JsonSchema::assert('Saved', $createdBody);

        $savedKey = (string) $created->json('key');
        $this->assertSame(self::sorted([$cakes, $breads]), $this->joinedKeys($savedKey));
    }

    public function test_the_edit_form_shows_only_joined_records_the_user_may_list(): void
    {
        [$admin, $staff, $noCat, $cakes, , $internal] = $this->seedComboShop();
        $trashedCat = MsjCategoryModel::query()->create(['name' => 'Đã xóa', 'deleted_at' => now()]);
        $trashedKey = (string) $trashedCat->getKey();

        $comboKey = $this->createComboWith([$cakes, $internal, $trashedKey]);

        // Admin sees cakes + internal (trashed category excluded by live target scope).
        $adminRes = $this->actingAs($admin)->getJson('/admin/_records/combos/'.$comboKey);
        $adminRes->assertOk();
        $adminBody = (string) $adminRes->getContent();
        JsonSchema::assert('Record', $adminBody);
        /** @var list<string> $adminIds */
        $adminIds = $adminRes->json('data.category_ids');
        $this->assertSame(self::sorted([$cakes, $internal]), self::sorted($adminIds));
        $this->assertSame([
            $cakes => 'Bánh kem',
            $internal => 'Nội bộ',
        ], $adminRes->json('multi_labels.category_ids'));

        // Staff sees only cakes; internal key & title never leak.
        $staffRes = $this->actingAs($staff)->getJson('/admin/_records/combos/'.$comboKey);
        $staffRes->assertOk();
        $staffBody = (string) $staffRes->getContent();
        JsonSchema::assert('Record', $staffBody);
        $this->assertSame([$cakes], $staffRes->json('data.category_ids'));
        $this->assertSame([$cakes => 'Bánh kem'], $staffRes->json('multi_labels.category_ids'));
        $this->assertStringNotContainsString('Nội bộ', $staffBody);

        // User denied CategoryPolicy::viewAny sees empty list and no multi_labels.
        $noCatRes = $this->actingAs($noCat)->getJson('/admin/_records/combos/'.$comboKey);
        $noCatRes->assertOk();
        $noCatBody = (string) $noCatRes->getContent();
        JsonSchema::assert('Record', $noCatBody);
        $this->assertSame([], $noCatRes->json('data.category_ids'));
        $this->assertStringNotContainsString('multi_labels', $noCatBody);
    }

    public function test_a_save_keeps_joined_records_the_user_may_not_see(): void
    {
        [, $staff, , $cakes, $breads, $internal] = $this->seedComboShop();
        $comboKey = $this->createComboWith([$cakes, $internal]);
        $path = '/admin/_records/combos/'.$comboKey;

        // Staff swaps cakes for breads: out-of-scope internal category stays joined.
        $swapRes = $this->actingAs($staff)->patchJson($path, ['category_ids' => [$breads]]);
        $swapRes->assertOk();
        JsonSchema::assert('Saved', (string) $swapRes->getContent());
        $this->assertSame(self::sorted([$breads, $internal]), $this->joinedKeys($comboKey));

        // Clearing the list removes only what staff may see.
        $clearRes = $this->actingAs($staff)->patchJson($path, ['category_ids' => []]);
        $clearRes->assertOk();
        JsonSchema::assert('Saved', (string) $clearRes->getContent());
        $this->assertSame([$internal], $this->joinedKeys($comboKey));

        // A body without the field leaves the join table untouched.
        $renameRes = $this->actingAs($staff)->patchJson($path, ['name' => 'Combo mới']);
        $renameRes->assertOk();
        JsonSchema::assert('Saved', (string) $renameRes->getContent());
        $this->assertSame([$internal], $this->joinedKeys($comboKey));

        // Submitting a key out of sight is refused with 422, leaving the join table untouched.
        $refusedRes = $this->actingAs($staff)->patchJson($path, ['category_ids' => [$internal]]);
        $refusedRes->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $refusedRes->getContent());
        $this->assertSame([$internal], $this->joinedKeys($comboKey));
    }

    /**
     * @return array{0: User, 1: User, 2: User, 3: string, 4: string, 5: string}
     */
    private function seedComboShop(): array
    {
        $this->registerPanels(
            Panel::make('admin')
                ->access(static fn (): bool => true)
                ->resource(MsjComboResource::class)
                ->resource(MsjCategoryResource::class),
        );

        $cakes = (string) MsjCategoryModel::query()->create(['name' => 'Bánh kem'])->getKey();
        $breads = (string) MsjCategoryModel::query()->create(['name' => 'Bánh mì'])->getKey();
        $internal = (string) MsjCategoryModel::query()->create(['name' => 'Nội bộ'])->getKey();

        return [
            self::makeUser(1, 'admin@example.vn'),
            self::makeUser(2, self::STAFF_EMAIL),
            self::makeUser(3, self::NO_CAT_EMAIL),
            $cakes,
            $breads,
            $internal,
        ];
    }

    /**
     * @param  list<string>  $categoryKeys
     */
    private function createComboWith(array $categoryKeys): string
    {
        $combo = MsjComboModel::query()->create(['name' => 'Combo']);
        if ($categoryKeys !== []) {
            $combo->categories()->attach(array_map(intval(...), $categoryKeys));
        }

        return (string) $combo->getKey();
    }

    /**
     * @return list<string>
     */
    private function joinedKeys(string $comboKey): array
    {
        $rows = DB::table('msj_category_combo')
            ->where('combo_id', (int) $comboKey)
            ->pluck('category_id')
            ->all();

        $keys = array_map(static fn (mixed $id): string => (string) $id, $rows);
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
}

final class MsjCategoryModel extends Model
{
    use SoftDeletes;

    protected $table = 'msj_categories';

    protected $guarded = [];
}

final class MsjComboModel extends Model
{
    protected $table = 'msj_combos';

    protected $guarded = [];

    /**
     * @return BelongsToMany<MsjCategoryModel, $this>
     */
    public function categories(): BelongsToMany
    {
        return $this->belongsToMany(
            MsjCategoryModel::class,
            'msj_category_combo',
            'combo_id',
            'category_id',
        );
    }
}

final class MsjCategoryPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return ($user->email ?? '') !== MultiSelectJoinTest::NO_CAT_EMAIL;
    }

    public function view(Authenticatable $user, MsjCategoryModel $record): bool
    {
        return $this->viewAny($user);
    }

    public function create(Authenticatable $user): bool
    {
        return ($user->email ?? '') === 'admin@example.vn';
    }

    public function update(Authenticatable $user, MsjCategoryModel $record): bool
    {
        return ($user->email ?? '') === 'admin@example.vn';
    }

    public function delete(Authenticatable $user, MsjCategoryModel $record): bool
    {
        return ($user->email ?? '') === 'admin@example.vn';
    }
}

final class MsjComboPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return true;
    }

    public function view(Authenticatable $user, MsjComboModel $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return true;
    }

    public function update(Authenticatable $user, MsjComboModel $record): bool
    {
        return true;
    }

    public function delete(Authenticatable $user, MsjComboModel $record): bool
    {
        return false;
    }
}

final class MsjCategoryResource extends Resource
{
    protected static string $model = MsjCategoryModel::class;

    protected static ?string $slug = 'categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    protected static ?string $policy = MsjCategoryPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        $query = MsjCategoryModel::query();
        if (($user->email ?? '') === MultiSelectJoinTest::STAFF_EMAIL) {
            $query->where('msj_categories.name', '!=', 'Nội bộ');
        }

        return $query;
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }
}

final class MsjComboResource extends Resource
{
    protected static string $model = MsjComboModel::class;

    protected static ?string $slug = 'combos';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'combo';

    protected static string $pluralLabel = 'Combo';

    protected static ?string $policy = MsjComboPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return MsjComboModel::query();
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
}
