<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Data;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\ValidationException;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Resource;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

final class ReorderTest extends TestCase
{
    public function test_table_reorder_access_hook_default_sort_and_bounds(): void
    {
        Schema::create('ro_items', static function ($table): void {
            $table->id();
            $table->string('title');
            $table->integer('position')->default(0);
            $table->softDeletes();
        });

        Schema::create('ro_plain_tags', static function ($table): void {
            $table->id();
            $table->string('name');
        });

        $this->registerPanel(
            Panel::make('admin')
                ->path('/admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resources([RoItemResource::class, RoPlainTagResource::class]),
        );

        $admin = self::makeUser(1, 'admin@example.vn', true);
        $partial = self::makeUser(2, 'partial@example.vn', true);
        $noview = self::makeUser(3, 'noview@example.vn', true);

        $a = RoItemModel::query()->create(['title' => 'Alpha', 'position' => 1]);
        $b = RoItemModel::query()->create(['title' => 'LockedRow', 'position' => 2]);
        $d = RoItemModel::query()->create(['title' => 'CannotBeFirst', 'position' => 3]);
        $outside = RoItemModel::query()->create(['title' => 'OutsideScope', 'position' => 4]);
        $trashed = RoItemModel::query()->create(['title' => 'TrashedRow', 'position' => 5]);
        $trashed->delete();

        $ka = (string) $a->getKey();
        $kb = (string) $b->getKey();
        $kd = (string) $d->getKey();
        $kOut = (string) $outside->getKey();
        $kTrash = (string) $trashed->getKey();

        // _schema emits reorderable: true.
        $schemaRes = $this->actingAs($admin)->getJson('/admin/_schema?page=ro-items');
        $schemaRes->assertOk();
        $schemaBody = (string) $schemaRes->getContent();
        JsonSchema::assert('Page', $schemaBody);
        $this->assertTrue($schemaRes->json('table.reorderable'));

        // Table without reorderable returns 404.
        $this->actingAs($admin)
            ->postJson('/admin/_records/ro-plain-tags/_reorder', ['keys' => ['1']])
            ->assertNotFound();

        // Default _rows sort is position ASC (a, b, d).
        $this->assertSame([$ka, $kb, $kd], $this->rowKeys($admin));

        // Reorder success: [kb, ka, kd] -> 204, _rows returns [kb, ka, kd].
        $this->actingAs($admin)
            ->postJson('/admin/_records/ro-items/_reorder', ['keys' => [$kb, $ka, $kd]])
            ->assertNoContent();
        $this->assertSame([$kb, $ka, $kd], $this->rowKeys($admin));

        // Explicit ?sort=title&dir=asc overrides default position sort.
        $this->assertSame([$ka, $kd, $kb], $this->rowKeys($admin, '?sort=title&dir=asc'));

        // beforeReorder throwing ValidationException -> 422, rolled back.
        $hookReject = $this->actingAs($admin)
            ->postJson('/admin/_records/ro-items/_reorder', ['keys' => [$kd, $kb, $ka]]);
        $hookReject->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $hookReject->getContent());
        $this->assertSame('Không thể đặt mục này lên đầu.', $hookReject->json('errors.keys.0'));
        $this->assertSame([$kb, $ka, $kd], $this->rowKeys($admin));

        // 422 cases: empty, duplicate, missing key, extra unknown, outside scope, trashed key, > 200 keys, malformed key.
        $tooMany = array_map(static fn (int $n): string => (string) $n, range(1, 201));
        $badKeyCases = [
            'empty' => [],
            'duplicate' => [$kb, $kb, $kd],
            'missing key' => [$kb, $ka],
            'extra unknown' => [$kb, $ka, $kd, '999999'],
            'outside scope' => [$kb, $ka, $kd, $kOut],
            'trashed key' => [$kb, $ka, $kd, $kTrash],
            'malformed leading zero' => ['0'.$kb, $ka, $kd],
            'too many' => $tooMany,
        ];

        foreach ($badKeyCases as $caseName => $keys) {
            $badRes = $this->actingAs($admin)
                ->postJson('/admin/_records/ro-items/_reorder', ['keys' => $keys]);
            $badRes->assertStatus(422);
            JsonSchema::assert('ValidationError', (string) $badRes->getContent());
        }

        // 403 when user lacks canUpdate on ONE record in scope.
        $this->actingAs($partial)
            ->postJson('/admin/_records/ro-items/_reorder', ['keys' => [$ka, $kb, $kd]])
            ->assertForbidden();

        // 403 before 422 when user lacks canViewAny (even with empty keys!).
        $this->actingAs($noview)
            ->postJson('/admin/_records/ro-items/_reorder', ['keys' => []])
            ->assertForbidden();
    }

    public function test_reorder_refuses_when_scope_exceeds_200_live_records(): void
    {
        Schema::create('ro_items', static function ($table): void {
            $table->id();
            $table->string('title');
            $table->integer('position')->default(0);
            $table->softDeletes();
        });

        $this->registerPanel(
            Panel::make('admin')
                ->path('/admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resources([RoItemResource::class]),
        );

        $admin = self::makeUser(1, 'admin@example.vn', true);
        $keys = [];
        for ($i = 1; $i <= 201; $i++) {
            $item = RoItemModel::query()->create(['title' => "Item {$i}", 'position' => $i]);
            $keys[] = (string) $item->getKey();
        }

        $res = $this->actingAs($admin)
            ->postJson('/admin/_records/ro-items/_reorder', ['keys' => array_slice($keys, 0, 200)]);
        $res->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $res->getContent());
    }

    /**
     * @return list<string>
     */
    private function rowKeys(User $user, string $query = ''): array
    {
        $res = $this->actingAs($user)->getJson('/admin/_rows/ro-items'.$query);
        $res->assertOk();
        $body = (string) $res->getContent();
        JsonSchema::assert('Rows', $body);

        /** @var array{data: list<array<string, mixed>>} $decoded */
        $decoded = json_decode($body, true, 512, JSON_THROW_ON_ERROR);

        return array_map(static fn (array $row): string => (string) $row['_key'], $decoded['data']);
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

final class RoItemModel extends Model
{
    use SoftDeletes;

    public $timestamps = false;

    protected $table = 'ro_items';

    protected $guarded = [];
}

final class RoPlainTagModel extends Model
{
    public $timestamps = false;

    protected $table = 'ro_plain_tags';

    protected $guarded = [];
}

final class RoItemPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return ($user->email ?? '') !== 'noview@example.vn';
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return $this->viewAny($user);
    }

    public function create(Authenticatable $user): bool
    {
        return true;
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        if (($user->email ?? '') === 'partial@example.vn' && $record->getAttribute('title') === 'LockedRow') {
            return false;
        }

        return $this->viewAny($user);
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return true;
    }
}

final class RoPlainTagPolicy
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

final class RoItemResource extends Resource
{
    protected static string $model = RoItemModel::class;

    protected static ?string $slug = 'ro-items';

    protected static string $label = 'mục';

    protected static string $pluralLabel = 'Mục';

    protected static ?string $policy = RoItemPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return RoItemModel::query()->where('title', '!=', 'OutsideScope');
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('title')->sortable())
            ->reorderable('position')
            ->beforeReorder(static function (Authenticatable $user, Collection $records): void {
                $first = $records->first();
                if ($first instanceof Model && $first->getAttribute('title') === 'CannotBeFirst') {
                    throw ValidationException::withMessages([
                        'keys' => ['Không thể đặt mục này lên đầu.'],
                    ]);
                }
            })
            ->editAction();
    }
}

final class RoPlainTagResource extends Resource
{
    protected static string $model = RoPlainTagModel::class;

    protected static ?string $slug = 'ro-plain-tags';

    protected static string $label = 'nhãn';

    protected static string $pluralLabel = 'Nhãn';

    protected static ?string $policy = RoPlainTagPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return RoPlainTagModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name'));
    }
}
