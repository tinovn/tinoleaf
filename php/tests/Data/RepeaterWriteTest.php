<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Data;

use Closure;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\Schema;
use stdClass;
use Tinoleaf\Forms\Components\CheckboxList;
use Tinoleaf\Forms\Components\DatePicker;
use Tinoleaf\Forms\Components\DateTimePicker;
use Tinoleaf\Forms\Components\MoneyInput;
use Tinoleaf\Forms\Components\MultiSelect;
use Tinoleaf\Forms\Components\NumberInput;
use Tinoleaf\Forms\Components\Radio;
use Tinoleaf\Forms\Components\Repeater;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\TagsInput;
use Tinoleaf\Forms\Components\Textarea;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Components\Toggle;
use Tinoleaf\Forms\Condition;
use Tinoleaf\Forms\Form;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

final class RepeaterWriteTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        RpItemResource::$repeaterFactory = null;
    }

    public function test_repeater_save_read_keys_and_nested_error_paths(): void
    {
        $this->createRepeaterTable();
        RpItemResource::$repeaterFactory = self::optionGroupsRepeater(...);

        $this->registerPanel(
            Panel::make('admin')
                ->path('/admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resources([RpItemResource::class]),
        );

        $admin = self::makeUser(1, 'admin@example.vn', true);

        // 1. Create drops all item_keys (top-level & child), forces lock_field=false, strips unknown keys,
        //    and omits hidden sub-fields (`swatch_note` when display=buttons; `values` when display=swatch).
        $res = $this->actingAs($admin)->postJson('/admin/_records/rp-items', [
            'title' => 'Bánh kem dâu',
            'option_groups' => [
                [
                    'code' => 'client_key_1',
                    'locked' => true,
                    'unknown_key' => 'drop_me',
                    'name' => 'Kích cỡ',
                    'display' => 'buttons',
                    'swatch_note' => 'hidden_should_omit',
                    'values' => [
                        ['code' => 'v_client', 'locked' => true, 'extra' => 123, 'label' => '20 cm'],
                        ['label' => '24 cm'],
                    ],
                ],
                [
                    'code' => 'client_key_2',
                    'name' => 'Màu kem',
                    'display' => 'swatch',
                    'swatch_note' => 'Màu tự nhiên',
                    'values' => [['label' => 'hidden_child']],
                ],
            ],
        ]);
        $res->assertStatus(201);
        $savedKey = (string) $res->json('key');

        $recRes = $this->actingAs($admin)->getJson('/admin/_records/rp-items/'.$savedKey);
        $recRes->assertOk();
        $recBody = (string) $recRes->getContent();
        JsonSchema::assert('Record', $recBody);

        /** @var list<array<string, mixed>> $items */
        $items = $recRes->json('data.option_groups');
        $this->assertCount(2, $items);
        $this->assertArrayNotHasKey('code', $items[0]);
        $this->assertArrayNotHasKey('unknown_key', $items[0]);
        $this->assertArrayNotHasKey('swatch_note', $items[0]);
        $this->assertFalse($items[0]['locked']);

        /** @var list<array<string, mixed>> $vals0 */
        $vals0 = $items[0]['values'];
        $this->assertCount(2, $vals0);
        $this->assertArrayNotHasKey('code', $vals0[0]);
        $this->assertArrayNotHasKey('extra', $vals0[0]);
        $this->assertFalse($vals0[0]['locked']);
        $this->assertArrayNotHasKey('values', $items[1]);

        // 2. Nested error path: option_groups.1.values.0.label.
        $badNested = $this->actingAs($admin)->postJson('/admin/_records/rp-items', [
            'title' => 'Bad nested',
            'option_groups' => [
                [
                    'name' => 'Nhóm 1',
                    'display' => 'buttons',
                    'values' => [['label' => 'OK']],
                ],
                [
                    'name' => 'Nhóm 2',
                    'display' => 'dropdown',
                    'values' => [['label' => '']],
                ],
            ],
        ]);
        $badNested->assertStatus(422);
        $errs = $this->decodeErrors((string) $badNested->getContent());
        $this->assertArrayHasKey('option_groups.1.values.0.label', $errs);

        // 3. Duplicate item_key -> 422 at option_groups.1.
        $dupKey = $this->actingAs($admin)->patchJson('/admin/_records/rp-items/'.$savedKey, [
            'option_groups' => [
                ['code' => 'dup', 'name' => 'A', 'display' => 'swatch'],
                ['code' => 'dup', 'name' => 'B', 'display' => 'swatch'],
            ],
        ]);
        $dupKey->assertStatus(422);
        $errs = $this->decodeErrors((string) $dupKey->getContent());
        $this->assertArrayHasKey('option_groups.1', $errs);

        // 4. Update with unmatched item_key drops the key.
        $this->actingAs($admin)->patchJson('/admin/_records/rp-items/'.$savedKey, [
            'option_groups' => [
                ['code' => 'ghost_key', 'name' => 'Mới', 'display' => 'swatch', 'swatch_note' => 'Đỏ'],
            ],
        ])->assertOk();

        $recRes2 = $this->actingAs($admin)->getJson('/admin/_records/rp-items/'.$savedKey);
        $recRes2->assertOk();
        /** @var list<array<string, mixed>> $items2 */
        $items2 = $recRes2->json('data.option_groups');
        $this->assertCount(1, $items2);
        $this->assertArrayNotHasKey('code', $items2[0]);
    }

    public function test_repeater_adversarial_locks_and_disabled_when_vi_and_en(): void
    {
        $this->createRepeaterTable();
        RpItemResource::$repeaterFactory = self::optionGroupsRepeater(...);

        $this->registerPanel(
            Panel::make('admin')
                ->path('/admin')
                ->locale(Locale::Vi)
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resources([RpItemResource::class]),
            Panel::make('en')
                ->path('/en')
                ->locale(Locale::En)
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resources([RpItemResource::class]),
        );

        $admin = self::makeUser(1, 'admin@example.vn', true);

        $this->runAdversarialLockCase($admin, '/admin', 'Không xoá được «Kích cỡ bánh» vì đã khoá.');
        $this->runAdversarialLockCase($admin, '/en', '«Kích cỡ bánh» is locked and cannot be removed.');
    }

    public function test_repeater_all_subfield_types_and_limits(): void
    {
        $this->createRepeaterTable();
        RpItemResource::$repeaterFactory = static fn (): Repeater => Repeater::make('option_groups')
            ->required()
            ->minItems(1)
            ->maxItems(3)
            ->field(TextInput::make('txt')->label('Text')->required()->maxLength(5))
            ->field(Textarea::make('area')->label('Area')->maxLength(8))
            ->field(Select::make('sel')->label('Select')->option('a', 'A')->option('b', 'B'))
            ->field(Radio::make('rad')->label('Radio')->option('r1', 'R1')->option('r2', 'R2'))
            ->field(DatePicker::make('dt')->label('Date'))
            ->field(DateTimePicker::make('ts')->label('Datetime'))
            ->field(NumberInput::make('num')->label('Number')->min(1)->max(10))
            ->field(MoneyInput::make('price')->label('Money')->min(0)->max(1000))
            ->field(Toggle::make('flag')->label('Toggle'))
            ->field(TagsInput::make('tags')->label('Tags')->maxItems(2)->maxTagLength(4))
            ->field(CheckboxList::make('checks')->label('Checks')->option('c1', 'C1')->option('c2', 'C2'))
            ->field(MultiSelect::make('multi')->label('Multi')->option('m1', 'M1')->option('m2', 'M2'))
            ->field(Repeater::make('kids')->field(TextInput::make('k')->label('K')->required()));

        $this->registerPanel(
            Panel::make('admin')
                ->path('/admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resources([RpItemResource::class]),
        );

        $admin = self::makeUser(1, 'admin@example.vn', true);

        $validItem = [
            'txt' => 'Bánh',
            'area' => 'Ngọt dịu',
            'sel' => 'a',
            'rad' => 'r1',
            'dt' => '2026-12-16',
            'ts' => '2026-12-16T07:30:00+07:00',
            'num' => 5.5,
            'price' => 500,
            'flag' => true,
            'tags' => ['t1', 't2'],
            'checks' => ['c1'],
            'multi' => ['m1', 'm2'],
            'kids' => [['k' => 'ok']],
        ];

        $this->actingAs($admin)->postJson('/admin/_records/rp-items', [
            'title' => 'Valid all kinds',
            'option_groups' => [$validItem],
        ])->assertStatus(201);

        $outerBadPayloads = [
            'outer string' => 'not-an-array',
            'outer object' => ['a' => 1],
            'item non-object' => ['bad'],
            'item empty list' => [[]],
            'empty required' => [],
            'null required' => null,
            'exceeds maxItems' => [$validItem, $validItem, $validItem, $validItem],
        ];
        foreach ($outerBadPayloads as $name => $payload) {
            $badOuter = $this->actingAs($admin)->postJson('/admin/_records/rp-items', [
                'title' => 'Bad '.$name,
                'option_groups' => $payload,
            ]);
            $badOuter->assertStatus(422);
            JsonSchema::assert('ValidationError', (string) $badOuter->getContent());
        }

        // Missing required repeater on create -> 422.
        $this->actingAs($admin)->postJson('/admin/_records/rp-items', [
            'title' => 'Missing required repeater',
        ])->assertStatus(422);

        $fieldBadCases = [
            ['text wrong shape', 'txt', 123, 'option_groups.0.txt'],
            ['text max_length runes', 'txt', 'Bánh mì', 'option_groups.0.txt'],
            ['textarea wrong shape', 'area', true, 'option_groups.0.area'],
            ['textarea max_length', 'area', '123456789', 'option_groups.0.area'],
            ['select wrong shape', 'sel', 42, 'option_groups.0.sel'],
            ['select out of list', 'sel', 'z', 'option_groups.0.sel'],
            ['radio wrong shape', 'rad', false, 'option_groups.0.rad'],
            ['radio out of list', 'rad', 'r9', 'option_groups.0.rad'],
            ['date wrong shape', 'dt', 20261216, 'option_groups.0.dt'],
            ['date invalid calendar', 'dt', '2026-02-30', 'option_groups.0.dt'],
            ['datetime wrong shape', 'ts', 123456, 'option_groups.0.ts'],
            ['datetime missing tz', 'ts', '2026-12-16 07:30:00', 'option_groups.0.ts'],
            ['number wrong shape string', 'num', '5', 'option_groups.0.num'],
            ['number below min', 'num', 0.5, 'option_groups.0.num'],
            ['number above max', 'num', 10.1, 'option_groups.0.num'],
            ['money wrong shape string', 'price', '500', 'option_groups.0.price'],
            ['money float rejected', 'price', 12.5, 'option_groups.0.price'],
            ['money below min', 'price', -1, 'option_groups.0.price'],
            ['money above max', 'price', 1001, 'option_groups.0.price'],
            ['toggle wrong shape', 'flag', 'true', 'option_groups.0.flag'],
            ['tags wrong shape string', 'tags', 't1', 'option_groups.0.tags'],
            ['tags wrong element type', 'tags', [123], 'option_groups.0.tags'],
            ['tags max_items', 'tags', ['a', 'b', 'c'], 'option_groups.0.tags'],
            ['tags max_tag_length', 'tags', ['12345'], 'option_groups.0.tags'],
            ['checkbox_list wrong shape', 'checks', 'c1', 'option_groups.0.checks'],
            ['checkbox_list out of list', 'checks', ['c9'], 'option_groups.0.checks'],
            ['multi_select wrong shape', 'multi', 99, 'option_groups.0.multi'],
            ['multi_select out of list', 'multi', ['m9'], 'option_groups.0.multi'],
            ['child repeater wrong shape', 'kids', 'bad', 'option_groups.0.kids'],
            ['child repeater non-object elem', 'kids', [123], 'option_groups.0.kids.0'],
        ];

        foreach ($fieldBadCases as [$caseName, $field, $badVal, $errPath]) {
            $item = ['txt' => 'OK'];
            $item[$field] = $badVal;
            $badRes = $this->actingAs($admin)->postJson('/admin/_records/rp-items', [
                'title' => 'Bad '.$caseName,
                'option_groups' => [$item],
            ]);
            $badRes->assertStatus(422);
            $errs = $this->decodeErrors((string) $badRes->getContent());
            $this->assertArrayHasKey($errPath, $errs, "Case {$caseName} expected error at {$errPath}");
        }
    }

    public function test_repeater_default_200_cap_and_empty_item_object(): void
    {
        $this->createRepeaterTable();
        RpItemResource::$repeaterFactory = static fn (): Repeater => Repeater::make('option_groups')
            ->field(TextInput::make('name')->label('Name'));

        $this->registerPanel(
            Panel::make('admin')
                ->path('/admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resources([RpItemResource::class]),
        );

        $admin = self::makeUser(1, 'admin@example.vn', true);

        // Empty item object `{}` serializes cleanly as `{}` in GET _records.
        $emptyObjRes = $this->actingAs($admin)->postJson('/admin/_records/rp-items', [
            'title' => 'Empty item object',
            'option_groups' => [new stdClass],
        ]);
        $emptyObjRes->assertStatus(201);
        $getEmpty = $this->actingAs($admin)->getJson('/admin/_records/rp-items/'.$emptyObjRes->json('key'));
        $getEmpty->assertOk();
        JsonSchema::assert('Record', (string) $getEmpty->getContent());

        $tooMany = [];
        for ($i = 0; $i < 201; $i++) {
            $tooMany[] = ['name' => "Item {$i}"];
        }

        $res = $this->actingAs($admin)->postJson('/admin/_records/rp-items', [
            'title' => 'Cap 200',
            'option_groups' => $tooMany,
        ]);
        $res->assertStatus(422);
        $errs = $this->decodeErrors((string) $res->getContent());
        $this->assertArrayHasKey('option_groups', $errs);
    }

    private function runAdversarialLockCase(User $admin, string $prefix, string $wantLockedMsg): void
    {
        $row = RpItemModel::query()->create([
            'title' => 'Bánh khoá',
            'option_groups' => [
                [
                    'code' => 'size',
                    'locked' => true,
                    'name' => 'Kích cỡ',
                    'display' => 'buttons',
                    'values' => [
                        ['code' => '20cm', 'locked' => true, 'label' => '20 cm'],
                        ['code' => '24cm', 'locked' => false, 'label' => '24 cm'],
                    ],
                ],
                [
                    'code' => 'topping',
                    'locked' => false,
                    'name' => 'Phủ kem',
                    'display' => 'buttons',
                    'values' => [
                        ['code' => 'berry', 'locked' => true, 'label' => 'Dâu tây'],
                    ],
                ],
            ],
        ]);
        $id = (string) $row->getKey();

        // Adversarial 1: client tries to unlock locked item, lock unlocked/new items, and change disabledWhen `display` on locked item.
        $this->actingAs($admin)->patchJson($prefix.'/_records/rp-items/'.$id, [
            'option_groups' => [
                [
                    'code' => 'size',
                    'locked' => false,
                    'name' => 'Kích cỡ bánh',
                    'display' => 'dropdown',
                    'values' => [
                        ['code' => '20cm', 'locked' => false, 'label' => '20 cm tiêu chuẩn'],
                        ['code' => '24cm', 'locked' => true, 'label' => '24 cm'],
                    ],
                ],
                [
                    'code' => 'topping',
                    'locked' => true,
                    'name' => 'Phủ kem',
                    'display' => 'buttons',
                    'values' => [
                        ['code' => 'berry', 'locked' => false, 'label' => 'Dâu tây'],
                    ],
                ],
                [
                    'code' => 'forged_new_key',
                    'locked' => true,
                    'name' => 'Nhóm mới',
                    'display' => 'swatch',
                ],
            ],
        ])->assertOk();

        $gotRec = $this->actingAs($admin)->getJson($prefix.'/_records/rp-items/'.$id);
        $gotRec->assertOk();
        /** @var list<array<string, mixed>> $groups */
        $groups = $gotRec->json('data.option_groups');
        $this->assertCount(3, $groups);
        $this->assertTrue($groups[0]['locked']);
        $this->assertSame('buttons', $groups[0]['display']);
        $this->assertTrue($groups[0]['values'][0]['locked']);
        $this->assertFalse($groups[0]['values'][1]['locked']);
        $this->assertFalse($groups[1]['locked']);
        $this->assertArrayNotHasKey('code', $groups[2]);
        $this->assertFalse($groups[2]['locked']);

        // Adversarial 2: remove locked group "size" -> 422.
        $delLocked = $this->actingAs($admin)->patchJson($prefix.'/_records/rp-items/'.$id, [
            'option_groups' => [
                [
                    'code' => 'topping',
                    'name' => 'Phủ kem',
                    'display' => 'buttons',
                    'values' => [['code' => 'berry', 'label' => 'Dâu tây']],
                ],
            ],
        ]);
        $delLocked->assertStatus(422);
        $errs = $this->decodeErrors((string) $delLocked->getContent());
        $this->assertStringContainsString($wantLockedMsg, $errs['option_groups'][0] ?? '');

        // Adversarial 3: send null when locked items exist -> 422.
        $this->actingAs($admin)->patchJson($prefix.'/_records/rp-items/'.$id, [
            'option_groups' => null,
        ])->assertStatus(422);

        // Adversarial 4: remove unlocked parent "topping" holding locked child "berry" -> 422.
        $delParent = $this->actingAs($admin)->patchJson($prefix.'/_records/rp-items/'.$id, [
            'option_groups' => [
                [
                    'code' => 'size',
                    'name' => 'Kích cỡ bánh',
                    'display' => 'buttons',
                    'values' => [['code' => '20cm', 'label' => '20 cm']],
                ],
            ],
        ]);
        $delParent->assertStatus(422);
        $errs = $this->decodeErrors((string) $delParent->getContent());
        $this->assertStringContainsString('Phủ kem', $errs['option_groups'][0] ?? '');

        // Adversarial 5: hide child repeater `values` on unlocked parent "topping" holding locked child -> 422.
        $this->actingAs($admin)->patchJson($prefix.'/_records/rp-items/'.$id, [
            'option_groups' => [
                [
                    'code' => 'size',
                    'name' => 'Kích cỡ bánh',
                    'display' => 'buttons',
                    'values' => [['code' => '20cm', 'label' => '20 cm']],
                ],
                [
                    'code' => 'topping',
                    'name' => 'Phủ kem',
                    'display' => 'swatch',
                ],
            ],
        ])->assertStatus(422);

        // Adversarial 6: move locked child "berry" from parent "topping" into parent "size" -> 422.
        $moveChild = $this->actingAs($admin)->patchJson($prefix.'/_records/rp-items/'.$id, [
            'option_groups' => [
                [
                    'code' => 'size',
                    'name' => 'Kích cỡ bánh',
                    'display' => 'buttons',
                    'values' => [
                        ['code' => '20cm', 'label' => '20 cm'],
                        ['code' => 'berry', 'label' => 'Dâu tây'],
                    ],
                ],
                [
                    'code' => 'topping',
                    'name' => 'Phủ kem',
                    'display' => 'buttons',
                    'values' => [
                        ['label' => 'Thay thế'],
                    ],
                ],
            ],
        ]);
        $moveChild->assertStatus(422);
        $errs = $this->decodeErrors((string) $moveChild->getContent());
        $this->assertStringContainsString('Dâu tây', $errs['option_groups.1.values'][0] ?? '');
    }

    private static function optionGroupsRepeater(): Repeater
    {
        return Repeater::make('option_groups')
            ->label('Nhóm lựa chọn')
            ->addLabel('Thêm nhóm lựa chọn')
            ->itemKey('code')
            ->itemLabel('name')
            ->lockField('locked')
            ->collapsible(true)
            ->cloneable(true)
            ->maxItems(10)
            ->columns(2)
            ->field(TextInput::make('name')->label('Tên nhóm')->required()->maxLength(40))
            ->field(
                Select::make('display')
                    ->label('Kiểu hiển thị')
                    ->required()
                    ->disabledWhen(Condition::eq('locked', true))
                    ->default('buttons')
                    ->option('buttons', 'Nút chọn')
                    ->option('dropdown', 'Danh sách thả')
                    ->option('swatch', 'Ô màu'),
            )
            ->field(
                TextInput::make('swatch_note')
                    ->label('Ghi chú ô màu')
                    ->visibleWhen(Condition::eq('display', 'swatch')),
            )
            ->field(
                Repeater::make('values')
                    ->label('Giá trị lựa chọn')
                    ->visibleWhen(Condition::in('display', ['buttons', 'dropdown']))
                    ->columnSpanFull()
                    ->itemKey('code')
                    ->itemLabel('label')
                    ->lockField('locked')
                    ->minItems(1)
                    ->maxItems(30)
                    ->field(TextInput::make('label')->label('Nhãn')->required()->maxLength(20)),
            );
    }

    private function createRepeaterTable(): void
    {
        Schema::create('rp_items', static function ($table): void {
            $table->id();
            $table->string('title');
            $table->json('option_groups')->nullable();
        });
    }

    /**
     * @return array<string, list<string>>
     */
    private function decodeErrors(string $body): array
    {
        JsonSchema::assert('ValidationError', $body);
        /** @var array{errors: array<string, list<string>>} $decoded */
        $decoded = json_decode($body, true, 512, JSON_THROW_ON_ERROR);

        return $decoded['errors'];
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

final class RpItemModel extends Model
{
    public $timestamps = false;

    protected $table = 'rp_items';

    protected $guarded = [];

    protected $casts = [
        'option_groups' => 'array',
    ];
}

final class RpAdminPolicy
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

final class RpItemResource extends Resource
{
    public static ?Closure $repeaterFactory = null;

    protected static string $model = RpItemModel::class;

    protected static ?string $slug = 'rp-items';

    protected static ?string $policy = RpAdminPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return RpItemModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('title'))->editAction();
    }

    public static function form(Form $form): Form
    {
        $factory = self::$repeaterFactory;
        $repeater = $factory !== null
            ? $factory()
            : Repeater::make('option_groups')->field(TextInput::make('name'));

        return $form
            ->field(TextInput::make('title')->required())
            ->field($repeater);
    }
}
