<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Data;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Actions\Action;
use Tinoleaf\Actions\ActionContext;
use Tinoleaf\Actions\ActionOutcome;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

final class SoftDeletesTest extends TestCase
{
    public function test_the_list_hides_the_trash_unless_asked(): void
    {
        [$admin, $staff] = $this->seedBakery();
        $this->createCake('Bông lan', null, false);
        $this->createCake('Su kem', null, true);

        [$names] = $this->cakeNames($admin, '');
        $this->assertSame(['Bông lan'], $names);

        [$names] = $this->cakeNames($admin, '?trashed=without');
        $this->assertSame(['Bông lan'], $names);

        [$names] = $this->cakeNames($admin, '?trashed=with');
        $this->assertSame(['Bông lan', 'Su kem'], $names);

        [$names, $trashedRows] = $this->cakeNames($admin, '?trashed=only');
        $this->assertSame(['Su kem'], $names);
        $can = $trashedRows[0]['_can'];
        $this->assertTrue($can['trashed'] ?? false);
        $this->assertTrue($can['restore'] ?? false);
        $this->assertTrue($can['force_delete'] ?? false);
        $this->assertFalse($can['delete'] ?? true);
        $this->assertFalse($can['actions']['rename'] ?? true);

        [, $liveRows] = $this->cakeNames($admin, '');
        $this->assertFalse($liveRows[0]['_can']['trashed'] ?? false);
        $this->assertTrue($liveRows[0]['_can']['actions']['rename'] ?? false);

        $badTrashed = $this->actingAs($admin)->getJson('/admin/_rows/cakes?trashed=all');
        $badTrashed->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $badTrashed->getContent());

        $nonSoftOnly = $this->actingAs($admin)->getJson('/admin/_rows/slices?trashed=only');
        $nonSoftOnly->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $nonSoftOnly->getContent());

        $this->actingAs($admin)->getJson('/admin/_rows/slices?trashed=without')->assertOk();

        // Staff may restore own cake, but may not force delete.
        $this->createCake('Của mình', (int) $staff->getKey(), true);
        [, $staffRows] = $this->cakeNames($staff, '?trashed=only');
        $this->assertTrue($staffRows[0]['_can']['restore'] ?? false);
        $this->assertFalse($staffRows[0]['_can']['force_delete'] ?? false);
    }

    public function test_delete_moves_into_the_trash_once(): void
    {
        [$admin] = $this->seedBakery();
        $a = $this->createCake('A', null, false);
        $b = $this->createCake('B', null, false);
        $gone = $this->createCake('C', null, true);

        $this->actingAs($admin)->deleteJson('/admin/_records/cakes/'.$a)->assertNoContent();
        $this->assertSame('trash', $this->cakeState($a));
        $this->actingAs($admin)->deleteJson('/admin/_records/cakes/'.$a)->assertNotFound();

        $res = $this->actingAs($admin)->postJson('/admin/_action/cakes/bulk_delete', ['ids' => [$b]]);
        $res->assertOk();
        $notif = $this->decodeNotification((string) $res->getContent());
        $this->assertSame('Đã chuyển 1 bản ghi vào thùng rác', $notif['title']);
        $this->assertSame('trash', $this->cakeState($b));

        $this->actingAs($admin)
            ->postJson('/admin/_action/cakes/bulk_delete', ['ids' => [$gone]])
            ->assertNotFound();
    }

    public function test_a_record_in_the_trash_opens_flagged(): void
    {
        [$admin] = $this->seedBakery();
        $gone = $this->createCake('Su kem', null, true);

        $res = $this->actingAs($admin)->getJson('/admin/_records/cakes/'.$gone);
        $res->assertOk();
        $body = (string) $res->getContent();
        JsonSchema::assert('Record', $body);
        $this->assertTrue($res->json('can.trashed'));
        $this->assertTrue($res->json('can.restore'));
        $this->assertFalse($res->json('can.delete'));

        $pageRes = $this->actingAs($admin)->getJson('/admin/_schema?page=cakes/'.$gone.'/edit');
        $pageRes->assertOk();
        JsonSchema::assert('Page', (string) $pageRes->getContent());
        $this->assertTrue($pageRes->json('page.trashed'));
    }

    public function test_the_pages_of_a_record_in_the_trash_offer_no_action_that_runs(): void
    {
        [$admin] = $this->seedBakery();
        $gone = $this->createCake('Su kem', null, true);
        $live = $this->createCake('Bông lan', null, false);

        foreach ([[$gone, 0], [$live, 1]] as [$key, $count]) {
            foreach (['', '/edit'] as $suffix) {
                $res = $this->actingAs($admin)->getJson('/admin/_schema?page=cakes/'.$key.$suffix);
                $res->assertOk();
                $this->assertCount($count, $res->json('actions') ?? [], $key.$suffix);
            }
        }
    }

    public function test_choices_and_titles_skip_the_trash(): void
    {
        [$admin] = $this->seedBakery();
        $live = $this->createCake('Bông lan', null, false);
        $gone = $this->createCake('Su kem', null, true);

        SdSliceModel::query()->create(['cake_id' => (int) $gone, 'label' => 'Miếng 1']);

        $optRes = $this->actingAs($admin)->getJson('/admin/_options/slices/cake_id');
        $optRes->assertOk();
        $optBody = (string) $optRes->getContent();
        JsonSchema::assert('Options', $optBody);
        $this->assertSame([['value' => $live, 'label' => 'Bông lan']], $optRes->json('data'));

        $rowsRes = $this->actingAs($admin)->getJson('/admin/_rows/slices');
        $rowsRes->assertOk();
        JsonSchema::assert('Rows', (string) $rowsRes->getContent());
        $this->assertNull($rowsRes->json('data.0')['cake.name']);
    }

    public function test_restore_takes_only_records_in_the_trash_of_the_user(): void
    {
        [, $staff, $viewer] = $this->seedBakery();
        $staffId = (int) $staff->getKey();
        $own = $this->createCake('Của mình', $staffId, true);
        $others = $this->createCake('Của người khác', null, true);
        $live = $this->createCake('Đang bán', $staffId, false);

        $this->actingAs($staff)->postJson('/admin/_action/cakes/restore', ['key' => $others])->assertNotFound();
        $this->actingAs($staff)->postJson('/admin/_action/cakes/restore', ['key' => $live])->assertNotFound();
        $this->actingAs($staff)->postJson('/admin/_action/cakes/restore', ['key' => 'abc'])->assertNotFound();
        $this->actingAs($viewer)->postJson('/admin/_action/cakes/restore', ['key' => $own])->assertForbidden();
        $this->assertSame('trash', $this->cakeState($own));

        $res = $this->actingAs($staff)->postJson('/admin/_action/cakes/restore', ['key' => $own]);
        $res->assertOk();
        $notif = $this->decodeNotification((string) $res->getContent());
        $this->assertSame('success', $notif['status']);
        $this->assertSame('Đã khôi phục 1 bản ghi', $notif['title']);
        $this->assertSame('live', $this->cakeState($own));

        $x = $this->createCake('X', $staffId, true);
        $y = $this->createCake('Y', $staffId, true);

        $this->actingAs($staff)->postJson('/admin/_action/cakes/bulk_restore', ['ids' => [$x, $others]])->assertNotFound();
        $emptyBulk = $this->actingAs($staff)->postJson('/admin/_action/cakes/bulk_restore', ['ids' => []]);
        $emptyBulk->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $emptyBulk->getContent());

        $bulkRes = $this->actingAs($staff)->postJson('/admin/_action/cakes/bulk_restore', ['ids' => [$x, $y, $x]]);
        $bulkRes->assertOk();
        $bulkNotif = $this->decodeNotification((string) $bulkRes->getContent());
        $this->assertSame('Đã khôi phục 2 bản ghi', $bulkNotif['title']);
        $this->assertSame('live', $this->cakeState($x));
        $this->assertSame('live', $this->cakeState($y));
    }

    public function test_force_delete_needs_its_own_permission_and_a_foreign_key_is_409(): void
    {
        [$admin, $staff] = $this->seedBakery();
        $own = $this->createCake('Của mình', (int) $staff->getKey(), true);
        $live = $this->createCake('Đang bán', null, false);

        $this->actingAs($staff)->postJson('/admin/_action/cakes/force_delete', ['key' => $own])->assertForbidden();

        $skipRes = $this->actingAs($staff)->postJson('/admin/_action/cakes/bulk_force_delete', ['ids' => [$own]]);
        $skipRes->assertOk();
        $skipNotif = $this->decodeNotification((string) $skipRes->getContent());
        $this->assertSame('warning', $skipNotif['status']);
        $this->assertSame('Đã xóa vĩnh viễn 0 trong 1 bản ghi', $skipNotif['title']);
        $this->assertSame('1 bản ghi không có quyền xóa vĩnh viễn.', $skipNotif['body'] ?? null);

        $this->actingAs($admin)->postJson('/admin/_action/cakes/force_delete', ['key' => $live])->assertNotFound();

        $okRes = $this->actingAs($admin)->postJson('/admin/_action/cakes/force_delete', ['key' => $own]);
        $okRes->assertOk();
        $okNotif = $this->decodeNotification((string) $okRes->getContent());
        $this->assertSame('Đã xóa vĩnh viễn 1 bản ghi', $okNotif['title']);
        $this->assertSame('gone', $this->cakeState($own));

        $free = $this->createCake('Không ai dùng', null, true);
        $used = $this->createCake('Đang có miếng', null, true);
        SdSliceModel::query()->create(['cake_id' => (int) $used, 'label' => 'Miếng 1']);

        $conflict = $this->actingAs($admin)->postJson('/admin/_action/cakes/bulk_force_delete', ['ids' => [$free, $used]]);
        $conflict->assertStatus(409);
        $conflictBody = (string) $conflict->getContent();
        JsonSchema::assert('Error', $conflictBody);
        $this->assertSame(
            ['message' => 'Không xóa vĩnh viễn được vì dữ liệu khác vẫn đang liên kết tới bản ghi này.'],
            json_decode($conflictBody, true, 512, JSON_THROW_ON_ERROR),
        );
        $this->assertSame('trash', $this->cakeState($free));
        $this->assertSame('trash', $this->cakeState($used));

        // Resource without soft deletes has no trash action.
        $this->actingAs($admin)->postJson('/admin/_action/slices/restore', ['key' => '1'])->assertNotFound();
    }

    public function test_schema_page_emits_soft_deletes_flag_and_omits_on_plain_resource(): void
    {
        [$admin] = $this->seedBakery();

        $softRes = $this->actingAs($admin)->getJson('/admin/_schema?page=cakes');
        $softRes->assertOk();
        $softBody = (string) $softRes->getContent();
        JsonSchema::assert('Page', $softBody);
        $this->assertTrue($softRes->json('table.soft_deletes'));
        $this->assertSame(
            [
                ['type' => 'bulk_delete'],
                ['type' => 'bulk_restore'],
                ['type' => 'bulk_force_delete'],
            ],
            $softRes->json('table.bulk_actions'),
        );

        $plainRes = $this->actingAs($admin)->getJson('/admin/_schema?page=slices');
        $plainRes->assertOk();
        $plainBody = (string) $plainRes->getContent();
        JsonSchema::assert('Page', $plainBody);
        /** @var array{table: array<string, mixed>} $plainDecoded */
        $plainDecoded = json_decode($plainBody, true, 512, JSON_THROW_ON_ERROR);
        $this->assertArrayNotHasKey('soft_deletes', $plainDecoded['table']);
    }

    /**
     * @return array{0: User, 1: User, 2: User}
     */
    private function seedBakery(): array
    {
        if (DB::connection()->getDriverName() === 'sqlite') {
            DB::statement('PRAGMA foreign_keys = ON');
        }

        Schema::create('sd_cakes', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->unsignedBigInteger('owner_id')->nullable();
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('sd_slices', static function ($table): void {
            $table->id();
            $table->foreignId('cake_id')->constrained('sd_cakes')->restrictOnDelete();
            $table->string('label');
            $table->timestamps();
        });

        $this->registerPanel(
            Panel::make('admin')
                ->path('/admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resources([SdCakeResource::class, SdSliceResource::class]),
        );

        return [
            self::makeUser(1, 'admin@example.vn'),
            self::makeUser(2, 'staff@example.vn'),
            self::makeUser(3, 'viewer@example.vn'),
        ];
    }

    private function createCake(string $name, ?int $ownerId, bool $trashed): string
    {
        $cake = SdCakeModel::query()->create([
            'name' => $name,
            'owner_id' => $ownerId,
        ]);

        if ($trashed) {
            $cake->delete();
        }

        return (string) $cake->getKey();
    }

    private function cakeState(string $key): string
    {
        $cake = SdCakeModel::withTrashed()->find((int) $key);
        if ($cake === null) {
            return 'gone';
        }

        return $cake->trashed() ? 'trash' : 'live';
    }

    /**
     * @return array{0: list<string>, 1: list<array<string, mixed>>}
     */
    private function cakeNames(User $user, string $query): array
    {
        $res = $this->actingAs($user)->getJson('/admin/_rows/cakes'.$query);
        $res->assertOk();
        $body = (string) $res->getContent();
        JsonSchema::assert('Rows', $body);

        /** @var array{data: list<array<string, mixed>>} $decoded */
        $decoded = json_decode($body, true, 512, JSON_THROW_ON_ERROR);
        $names = array_map(static fn (array $row): string => (string) $row['name'], $decoded['data']);
        sort($names);

        return [$names, $decoded['data']];
    }

    /**
     * @return array<string, mixed>
     */
    private function decodeNotification(string $body): array
    {
        JsonSchema::assert('ActionResult', $body);
        /** @var array{notification: array<string, mixed>} $decoded */
        $decoded = json_decode($body, true, 512, JSON_THROW_ON_ERROR);

        return $decoded['notification'];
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

    private static function makeUser(int $id, string $email): User
    {
        $user = new User;
        $user->forceFill([
            'id' => $id,
            'name' => explode('@', $email)[0],
            'email' => $email,
            'is_admin' => true,
        ]);

        return $user;
    }
}

final class SdCakeModel extends Model
{
    use SoftDeletes;

    protected $table = 'sd_cakes';

    protected $guarded = [];
}

final class SdSliceModel extends Model
{
    protected $table = 'sd_slices';

    protected $guarded = [];

    /** @return BelongsTo<SdCakeModel, $this> */
    public function cake(): BelongsTo
    {
        return $this->belongsTo(SdCakeModel::class, 'cake_id');
    }
}

final class SdCakePolicy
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
        return ($user->email ?? '') !== 'viewer@example.vn';
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return ($user->email ?? '') !== 'viewer@example.vn';
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return ($user->email ?? '') !== 'viewer@example.vn';
    }

    public function restore(Authenticatable $user, Model $record): bool
    {
        return ($user->email ?? '') !== 'viewer@example.vn';
    }

    public function forceDelete(Authenticatable $user, Model $record): bool
    {
        return ($user->email ?? '') === 'admin@example.vn';
    }
}

final class SdSlicePolicy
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
        return ($user->email ?? '') !== 'viewer@example.vn';
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return ($user->email ?? '') !== 'viewer@example.vn';
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return ($user->email ?? '') !== 'viewer@example.vn';
    }
}

final class SdCakeResource extends Resource
{
    protected static string $model = SdCakeModel::class;

    protected static ?string $slug = 'cakes';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'bánh';

    protected static string $pluralLabel = 'Bánh';

    protected static ?string $policy = SdCakePolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        if (($user->email ?? '') === 'staff@example.vn') {
            return SdCakeModel::query()->where('sd_cakes.owner_id', '=', $user->getAuthIdentifier());
        }

        return SdCakeModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name')->label('Bánh'))
            ->editAction()
            ->deleteAction()
            ->restoreAction()
            ->forceDeleteAction()
            ->action(self::rename())
            ->bulkDeleteAction()
            ->bulkRestoreAction()
            ->bulkForceDeleteAction();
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
        return [self::rename()];
    }

    private static function rename(): Action
    {
        return Action::make('rename', 'Đổi tên')
            ->canRun(static fn (Authenticatable $u, SdCakeModel $c): bool => ($u->email ?? '') !== 'viewer@example.vn')
            ->handle(static fn (ActionContext $ctx, SdCakeModel $c): ActionOutcome => ActionOutcome::success('Đã đổi'));
    }
}

final class SdSliceResource extends Resource
{
    protected static string $model = SdSliceModel::class;

    protected static ?string $slug = 'slices';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'miếng';

    protected static string $pluralLabel = 'Miếng';

    protected static ?string $policy = SdSlicePolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return SdSliceModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('label')->label('Miếng'))
            ->column(TextColumn::make('cake_id')->label('Bánh')->relationship('cake', 'name'))
            ->editAction()
            ->deleteAction();
    }

    public static function form(Form $form): Form
    {
        return $form->field(Select::make('cake_id')->label('Bánh')->relationship('cake', 'name'));
    }
}
