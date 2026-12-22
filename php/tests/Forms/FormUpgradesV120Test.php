<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Forms;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Schema;
use InvalidArgumentException;
use Tinoleaf\Check\PanelChecker;
use Tinoleaf\Exceptions\PanelConfigurationException;
use Tinoleaf\Forms\Components\CheckboxList;
use Tinoleaf\Forms\Components\DatePicker;
use Tinoleaf\Forms\Components\DateTimePicker;
use Tinoleaf\Forms\Components\FileUpload;
use Tinoleaf\Forms\Components\JsonInput;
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
use Tinoleaf\Forms\Form;
use Tinoleaf\Forms\Section;
use Tinoleaf\Pages\CustomPage;
use Tinoleaf\Pages\PageForm;
use Tinoleaf\Pages\PageFormContext;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\Json;
use Tinoleaf\Tables\Columns\BadgeColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

final class FormUpgradesV120Test extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Gate::policy(V120FormCategoryModel::class, V120FormProductPolicy::class);
        Gate::policy(V120FormProductModel::class, V120FormProductPolicy::class);
        V120FormConfigurableProductResource::$formHook = null;

        Schema::dropIfExists('v120_form_products');
        Schema::dropIfExists('v120_form_categories');
    }

    protected function tearDown(): void
    {
        Schema::dropIfExists('v120_form_products');
        Schema::dropIfExists('v120_form_categories');

        parent::tearDown();
    }

    public function test_default_0_3_2_form_emits_zero_v1_20_flags(): void
    {
        $form = Form::make()
            ->columns(2)
            ->section(
                Section::make('Mặc định 0.3.2')
                    ->field(TextInput::make('name')->required()->maxLength(120))
                    ->field(Textarea::make('description')->maxLength(500))
                    ->field(Select::make('status')->option('draft', 'Nháp'))
                    ->field(Toggle::make('visible')->default(true))
                    ->field(NumberInput::make('stock')->min(0))
                    ->field(MoneyInput::make('price'))
                    ->field(DatePicker::make('available_on'))
                    ->field(DateTimePicker::make('published_at'))
                    ->field(MultiSelect::make('allergens')->option('milk', 'Sữa'))
                    ->field(CheckboxList::make('channels')->option('web', 'Web'))
                    ->field(Radio::make('tier')->option('standard', 'Chuẩn'))
                    ->field(TagsInput::make('tags')->suggestions('Mới'))
                    ->field(JsonInput::make('specs'))
                    ->field(FileUpload::make('cover_path')->image())
                    ->field(
                        Repeater::make('items')
                            ->field(TextInput::make('label')->required()),
                    ),
            );

        $json = Json::encode($form->toSchema());
        JsonSchema::assert('Form', $json);

        foreach ([
            'create_another',
            'no_unsaved_warning',
            'no_floating_save_bar',
            'no_character_count',
            'no_constraints_hint',
            'keep_on_create_another',
            '"buttons"',
        ] as $forbiddenKey) {
            $this->assertStringNotContainsString($forbiddenKey, $json);
        }
    }

    public function test_form_v1_20_fixture_matches_builder_output(): void
    {
        $rawFixture = file_get_contents(JsonSchema::schemaDirectory().'/fixtures/form.v1-20.json');
        $this->assertNotFalse($rawFixture);
        $want = json_decode($rawFixture, true, 512, JSON_THROW_ON_ERROR);

        $form = Form::make()
            ->columns(2)
            ->unsavedWarning(false)
            ->floatingSaveBar(false)
            ->section(
                Section::make('Thông tin sản phẩm')
                    ->field(
                        TextInput::make('name')
                            ->label('Tên sản phẩm')
                            ->required()
                            ->maxLength(120)
                            ->characterCount(false),
                    )
                    ->field(
                        Select::make('category_id')
                            ->label('Danh mục')
                            ->relationship(V120FormCategoryModel::class, 'name')
                            ->searchable()
                            ->required()
                            ->keepOnCreateAnother(),
                    )
                    ->field(
                        Radio::make('display_mode')
                            ->label('Kiểu hiển thị')
                            ->required()
                            ->default('featured')
                            ->buttons()
                            ->keepOnCreateAnother()
                            ->optionButton('featured', 'Nổi bật', Icon::Crown, Color::Warning, 'Ưu tiên đầu danh sách')
                            ->optionButton('standard', 'Thông thường', Icon::Cube, Color::Neutral)
                            ->optionButton('hidden', 'Ẩn khỏi cửa hàng', Icon::Lock, Color::Danger),
                    )
                    ->field(
                        Textarea::make('description')
                            ->label('Mô tả')
                            ->columnSpanFull()
                            ->maxLength(500)
                            ->rows(4)
                            ->characterCount(false)
                            ->keepOnCreateAnother(),
                    )
                    ->field(
                        FileUpload::make('photos')
                            ->label('Ảnh sản phẩm')
                            ->columnSpanFull()
                            ->image()
                            ->multiple()
                            ->maxFiles(5)
                            ->maxKb(5120)
                            ->acceptedTypes('image/jpeg', 'image/png', 'image/webp')
                            ->constraintsHint(false),
                    ),
            );

        $json = Json::encode($form->toSchema(createAnother: true));
        JsonSchema::assert('Form', $json);
        $decoded = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
        $this->assertSame(self::canonicalize($want), self::canonicalize($decoded));

        // Verify ->icons([...])->colors([...]) map syntax produces identical Radio schema.
        $mappedRadio = Radio::make('display_mode')
            ->label('Kiểu hiển thị')
            ->required()
            ->default('featured')
            ->buttons()
            ->keepOnCreateAnother()
            ->icons([
                'featured' => Icon::Crown,
                'standard' => Icon::Cube,
                'hidden' => Icon::Lock,
            ])
            ->colors([
                'featured' => Color::Warning,
                'standard' => Color::Neutral,
                'hidden' => Color::Danger,
            ])
            ->optionWithDescription('featured', 'Nổi bật', 'Ưu tiên đầu danh sách')
            ->option('standard', 'Thông thường')
            ->option('hidden', 'Ẩn khỏi cửa hàng');

        $this->assertSame(
            Json::encode($form->allFields()[2]->toSchema()),
            Json::encode($mappedRadio->toSchema()),
        );
    }

    public function test_all_fourteen_non_upload_fields_support_keep_on_create_another_and_file_upload_rejects_it(): void
    {
        $form = Form::make()
            ->field(TextInput::make('f_text')->keepOnCreateAnother())
            ->field(Textarea::make('f_textarea')->keepOnCreateAnother())
            ->field(Select::make('f_select')->option('a', 'A')->keepOnCreateAnother())
            ->field(Toggle::make('f_toggle')->keepOnCreateAnother())
            ->field(NumberInput::make('f_number')->keepOnCreateAnother())
            ->field(MoneyInput::make('f_money')->keepOnCreateAnother())
            ->field(DatePicker::make('f_date')->keepOnCreateAnother())
            ->field(DateTimePicker::make('f_datetime')->keepOnCreateAnother())
            ->field(MultiSelect::make('f_multi')->option('a', 'A')->keepOnCreateAnother())
            ->field(CheckboxList::make('f_check')->option('a', 'A')->keepOnCreateAnother())
            ->field(Radio::make('f_radio')->option('a', 'A')->keepOnCreateAnother())
            ->field(TagsInput::make('f_tags')->keepOnCreateAnother())
            ->field(JsonInput::make('f_json')->keepOnCreateAnother())
            ->field(
                Repeater::make('f_repeater')
                    ->keepOnCreateAnother()
                    ->field(TextInput::make('label')),
            );

        $json = Json::encode($form->toSchema());
        JsonSchema::assert('Form', $json);
        $this->assertSame(14, substr_count($json, '"keep_on_create_another":true'));

        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage('Field `photos` cannot use keep_on_create_another().');
        FileUpload::make('photos')->image()->keepOnCreateAnother();
    }

    public function test_panel_check_rejects_invalid_radio_buttons_and_sensitive_keep_on_create_another(): void
    {
        $assertRejects = function (callable $hook, string $expectedSubstring): void {
            V120FormConfigurableProductResource::$formHook = $hook;
            $panel = Panel::make('admin')
                ->access(static fn (Authenticatable $u): bool => true)
                ->resource(V120FormCategoryResource::class)
                ->resource(V120FormConfigurableProductResource::class);

            try {
                PanelChecker::check($panel);
                $this->fail("Expected PanelConfigurationException containing: {$expectedSubstring}");
            } catch (PanelConfigurationException $e) {
                $this->assertStringContainsString($expectedSubstring, $e->getMessage());
            }
        };

        $assertRejects(
            static fn (Form $f): Form => $f->field(
                Radio::make('display')
                    ->cards()
                    ->buttons()
                    ->option('a', 'A'),
            ),
            'Radio `display` cannot enable both cards() and buttons().',
        );

        $assertRejects(
            static fn (Form $f): Form => $f->field(
                Radio::make('display')->buttons(),
            ),
            'Radio `display` with buttons() supports 1 to 6 options (got 0); use Select or standard Radio for larger lists.',
        );

        $assertRejects(
            static fn (Form $f): Form => $f->field(
                Radio::make('display')
                    ->buttons()
                    ->options([
                        'o1' => '1',
                        'o2' => '2',
                        'o3' => '3',
                        'o4' => '4',
                        'o5' => '5',
                        'o6' => '6',
                        'o7' => '7',
                    ]),
            ),
            'Radio `display` with buttons() supports 1 to 6 options (got 7); use Select or standard Radio for larger lists.',
        );

        foreach (['password', 'password_confirmation', 'api_key', 'token', 'secret', 'recovery_code', 'id', 'secret_note'] as $sensitiveName) {
            $assertRejects(
                static fn (Form $f): Form => $f->field(
                    TextInput::make($sensitiveName)->keepOnCreateAnother(),
                ),
                "Field `{$sensitiveName}` cannot use keep_on_create_another().",
            );
        }

        $assertRejects(
            static fn (Form $f): Form => $f->field(
                Repeater::make('items')
                    ->field(TextInput::make('api_key')->keepOnCreateAnother()),
            ),
            'Field `api_key` cannot use keep_on_create_another().',
        );
    }

    public function test_create_another_scoping_editable_badge_and_radio_buttons_http_runtime(): void
    {
        Schema::create('v120_form_categories', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('v120_form_products', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->string('sku');
            $table->unsignedBigInteger('category_id');
            $table->bigInteger('price')->default(0);
            $table->boolean('visible')->default(true);
            $table->timestamps();
        });

        $quickPage = CustomPage::make('quick-entry', 'Nhập nhanh')
            ->icon(Icon::Doc)
            ->canAccess(static fn (Authenticatable $u): bool => true)
            ->form(
                PageForm::make('quick-form', 'Biểu mẫu nhanh')
                    ->form(static fn (Form $f): Form => $f->field(
                        TextInput::make('note')->label('Ghi chú')->keepOnCreateAnother(),
                    ))
                    ->fill(static fn (PageFormContext $ctx): array => ['note' => ''])
                    ->canSave(static fn (Authenticatable $u): bool => true)
                    ->save(static fn (PageFormContext $ctx, array $data): array => $data),
            );

        $this->registerPanels(
            Panel::make('admin')
                ->brand('Tiệm bánh Lá')
                ->access(static fn (Authenticatable $u): bool => true)
                ->resource(V120FormCategoryResource::class)
                ->resource(V120FormProductResource::class)
                ->customPage($quickPage),
        );

        $cat = V120FormCategoryModel::query()->create(['name' => 'Bánh kem']);
        $catId = (int) $cat->getKey();
        $existing = V120FormProductModel::query()->create([
            'name' => 'Bánh dâu',
            'sku' => 'featured',
            'category_id' => $catId,
            'price' => 150000,
            'visible' => true,
        ]);
        $existingKey = (string) $existing->getKey();

        $admin = self::makeUser(1, 'admin@example.vn', canCreate: true);
        $viewer = self::makeUser(2, 'viewer@example.vn', canCreate: false);

        // 1. Create page with $createAnother = true and canCreate = true -> emits create_another: true.
        $createRes = $this->actingAs($admin)->getJson('/admin/_schema?page=products/create')->assertOk();
        JsonSchema::assert('Page', (string) $createRes->getContent());
        $this->assertTrue($createRes->json('form.create_another'));

        // 2. Viewer without canCreate gets 403 on create page.
        $this->actingAs($viewer)->getJson('/admin/_schema?page=products/create')->assertStatus(403);

        // 3. Edit page NEVER emits create_another.
        $editRes = $this->actingAs($admin)->getJson("/admin/_schema?page=products/{$existingKey}/edit")->assertOk();
        JsonSchema::assert('Page', (string) $editRes->getContent());
        $this->assertArrayNotHasKey('create_another', $editRes->json('form'));

        // 4. Resource without $createAnother omits create_another on create page.
        $catCreate = $this->actingAs($admin)->getJson('/admin/_schema?page=categories/create')->assertOk();
        JsonSchema::assert('Page', (string) $catCreate->getContent());
        $this->assertArrayNotHasKey('create_another', $catCreate->json('form'));

        // 5. CustomPage PageForm block NEVER emits create_another.
        $customRes = $this->actingAs($admin)->getJson('/admin/_schema?page=quick-entry')->assertOk();
        JsonSchema::assert('Page', (string) $customRes->getContent());
        $this->assertArrayNotHasKey('create_another', $customRes->json('blocks.0.form'));

        // 6. BadgeColumn::editable() paired with Radio::buttons() derives EditableCellKind::Select.
        $listRes = $this->actingAs($admin)->getJson('/admin/_schema?page=products')->assertOk();
        JsonSchema::assert('Page', (string) $listRes->getContent());
        $this->assertSame([
            'kind' => 'select',
            'required' => true,
            'options' => [
                ['value' => 'featured', 'label' => 'Nổi bật'],
                ['value' => 'standard', 'label' => 'Thông thường'],
                ['value' => 'hidden', 'label' => 'Ẩn khỏi cửa hàng'],
            ],
        ], $listRes->json('table.columns.1.editable'));

        // 7. Consecutive POST /_records (Save and add another flow keeping category_id) + Unicode max_length + Radio::buttons() validation.
        $vn120 = str_repeat('ấ', 120);
        $firstCreate = $this->actingAs($admin)->postJson('/admin/_records/products', [
            'name' => $vn120,
            'sku' => 'featured',
            'category_id' => $catId,
            'price' => 180000,
            'visible' => true,
        ])->assertStatus(201);
        $this->assertNotEmpty($firstCreate->json('key'));

        $secondCreate = $this->actingAs($admin)->postJson('/admin/_records/products', [
            'name' => 'Bánh trà xanh',
            'sku' => 'standard',
            'category_id' => $catId,
            'price' => 165000,
            'visible' => true,
        ])->assertStatus(201);
        $this->assertNotSame($firstCreate->json('key'), $secondCreate->json('key'));
        $this->assertSame(3, V120FormProductModel::query()->count());

        // Unknown choice -> 422.
        $this->actingAs($admin)->postJson('/admin/_records/products', [
            'name' => 'Bánh lỗi',
            'sku' => 'unknown_choice',
            'category_id' => $catId,
            'price' => 100000,
        ])->assertStatus(422)->assertJsonStructure(['errors' => ['sku']]);

        // Boolean true -> 422 (nonBooleanChoiceRule).
        $this->actingAs($admin)->postJson('/admin/_records/products', [
            'name' => 'Bánh bool',
            'sku' => true,
            'category_id' => $catId,
            'price' => 100000,
        ])->assertStatus(422)->assertJsonStructure(['errors' => ['sku']]);

        // 121 Unicode Vietnamese characters -> 422.
        $this->actingAs($admin)->postJson('/admin/_records/products', [
            'name' => str_repeat('ấ', 121),
            'sku' => 'featured',
            'category_id' => $catId,
            'price' => 100000,
        ])->assertStatus(422)->assertJsonStructure(['errors' => ['name']]);
    }

    public function test_radio_validation_merges_with_sibling_and_repeater_errors_on_create_and_update(): void
    {
        Schema::create('v120_form_categories', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('v120_form_products', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->string('sku');
            $table->unsignedBigInteger('category_id');
            $table->bigInteger('price')->default(0);
            $table->boolean('visible')->default(true);
            $table->json('groups')->nullable();
            $table->timestamps();
        });

        V120FormConfigurableProductResource::$formHook = static fn (Form $form): Form => $form
            ->field(TextInput::make('name')->label('Tên sản phẩm')->required()->maxLength(40))
            ->field(
                Radio::make('sku')
                    ->label('Kiểu hiển thị')
                    ->required()
                    ->buttons()
                    ->optionButton('featured', 'Nổi bật', Icon::Crown, Color::Warning)
                    ->optionButton('standard', 'Thông thường', Icon::Cube, Color::Neutral),
            )
            ->field(
                Repeater::make('groups')
                    ->label('Danh sách nhóm')
                    ->field(TextInput::make('label')->label('Nhãn')->required()->maxLength(40))
                    ->field(
                        Radio::make('display')
                            ->label('Kiểu nút')
                            ->required()
                            ->buttons()
                            ->optionButton('buttons', 'Nút chọn', Icon::Blocks, Color::Info)
                            ->optionButton('swatch', 'Ô màu', Icon::Tag, Color::Warning),
                    ),
            );

        $this->registerPanels(
            Panel::make('admin')
                ->brand('Tiệm bánh Lá')
                ->access(static fn (Authenticatable $u): bool => true)
                ->resource(V120FormConfigurableProductResource::class),
        );

        $cat = V120FormCategoryModel::query()->create(['name' => 'Bánh kem']);
        $admin = self::makeUser(1, 'admin@example.vn', canCreate: true);

        // Create: invalid sibling + invalid top-level Radio (unknown string and boolean true).
        $this->actingAs($admin)->postJson('/admin/_records/products', [
            'name' => '',
            'sku' => 'not_an_option',
        ])->assertStatus(422)->assertJsonStructure(['errors' => ['name', 'sku']]);

        $this->actingAs($admin)->postJson('/admin/_records/products', [
            'name' => '',
            'sku' => true,
        ])->assertStatus(422)->assertJsonStructure(['errors' => ['name', 'sku']]);

        // Create: invalid top-level sibling + invalid Repeater sibling + invalid Radio inside Repeater.
        $this->actingAs($admin)->postJson('/admin/_records/products', [
            'name' => '',
            'sku' => 'featured',
            'groups' => [['label' => '', 'display' => 'bogus_display']],
        ])->assertStatus(422)->assertJsonStructure([
            'errors' => ['name', 'groups.0.label', 'groups.0.display'],
        ]);

        // Valid record -> Update: invalid sibling + invalid top-level Radio AND invalid Radio inside Repeater.
        $existing = V120FormProductModel::query()->create([
            'name' => 'Bánh mẫu',
            'sku' => 'featured',
            'category_id' => (int) $cat->getKey(),
            'price' => 100000,
            'visible' => true,
            'groups' => [['label' => 'Cỡ bánh', 'display' => 'buttons']],
        ]);
        $key = (string) $existing->getKey();

        $this->actingAs($admin)->patchJson("/admin/_records/products/{$key}", [
            'name' => '',
            'sku' => 'not_an_option',
        ])->assertStatus(422)->assertJsonStructure(['errors' => ['name', 'sku']]);

        $this->actingAs($admin)->patchJson("/admin/_records/products/{$key}", [
            'name' => '',
            'groups' => [['label' => '', 'display' => 'bogus_display']],
        ])->assertStatus(422)->assertJsonStructure([
            'errors' => ['name', 'groups.0.label', 'groups.0.display'],
        ]);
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

    private static function makeUser(int $id, string $email, bool $canCreate): User
    {
        $user = new User;
        $user->forceFill([
            'id' => $id,
            'name' => explode('@', $email)[0],
            'email' => $email,
            'can_create' => $canCreate,
        ]);

        return $user;
    }

    private static function canonicalize(mixed $value): mixed
    {
        if (! is_array($value)) {
            return $value;
        }
        if (array_is_list($value)) {
            return array_map(self::canonicalize(...), $value);
        }
        ksort($value);
        foreach ($value as $k => $v) {
            $value[$k] = self::canonicalize($v);
        }

        return $value;
    }
}

final class V120FormCategoryModel extends Model
{
    protected $table = 'v120_form_categories';

    protected $guarded = [];
}

final class V120FormProductModel extends Model
{
    protected $table = 'v120_form_products';

    protected $guarded = [];

    protected $hidden = ['secret_note'];

    protected $casts = [
        'category_id' => 'integer',
        'price' => 'integer',
        'visible' => 'boolean',
        'groups' => 'array',
    ];
}

final class V120FormProductPolicy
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
        return (bool) ($user->can_create ?? true);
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

final class V120FormCategoryResource extends Resource
{
    protected static string $model = V120FormCategoryModel::class;

    protected static ?string $slug = 'categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    public static function query(Authenticatable $user): Builder
    {
        return V120FormCategoryModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('name')->label('Tên')->required());
    }

    public static function rules(?Model $record = null): array
    {
        return [
            'name' => ['required', 'string', 'max:120'],
        ];
    }
}

final class V120FormProductResource extends Resource
{
    protected static string $model = V120FormProductModel::class;

    protected static ?string $slug = 'products';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'sản phẩm';

    protected static string $pluralLabel = 'Sản phẩm';

    protected static bool $createAnother = true;

    public static function query(Authenticatable $user): Builder
    {
        return V120FormProductModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name')->label('Tên sản phẩm'))
            ->column(
                BadgeColumn::make('sku')
                    ->label('Kiểu hiển thị')
                    ->editable()
                    ->option('featured', 'Nổi bật', Color::Warning)
                    ->option('standard', 'Thông thường', Color::Neutral)
                    ->option('hidden', 'Ẩn khỏi cửa hàng', Color::Danger),
            )
            ->editAction();
    }

    public static function form(Form $form): Form
    {
        return $form
            ->columns(2)
            ->unsavedWarning(false)
            ->floatingSaveBar(false)
            ->section(
                Section::make('Thông tin sản phẩm')
                    ->field(
                        TextInput::make('name')
                            ->label('Tên sản phẩm')
                            ->required()
                            ->maxLength(120)
                            ->characterCount(false),
                    )
                    ->field(
                        Select::make('category_id')
                            ->label('Danh mục')
                            ->relationship(V120FormCategoryModel::class, 'name')
                            ->searchable()
                            ->required()
                            ->keepOnCreateAnother(),
                    )
                    ->field(
                        Radio::make('sku')
                            ->label('Kiểu hiển thị')
                            ->required()
                            ->default('featured')
                            ->buttons()
                            ->keepOnCreateAnother()
                            ->optionButton('featured', 'Nổi bật', Icon::Crown, Color::Warning, 'Ưu tiên đầu danh sách')
                            ->optionButton('standard', 'Thông thường', Icon::Cube, Color::Neutral)
                            ->optionButton('hidden', 'Ẩn khỏi cửa hàng', Icon::Lock, Color::Danger),
                    )
                    ->field(MoneyInput::make('price')->label('Giá')->keepOnCreateAnother())
                    ->field(Toggle::make('visible')->label('Hiện')->default(true)),
            );
    }

    public static function rules(?Model $record = null): array
    {
        // Deliberately omits Rule::in on sku and max:120 on name so intrinsic builder rules are verified.
        return [
            'name' => ['required'],
            'sku' => ['required'],
            'category_id' => ['required', 'integer', 'exists:v120_form_categories,id'],
            'price' => ['integer', 'min:0'],
            'visible' => ['boolean'],
        ];
    }
}

final class V120FormConfigurableProductResource extends Resource
{
    /** @var (callable(Form): Form)|null */
    public static $formHook = null;

    protected static string $model = V120FormProductModel::class;

    protected static ?string $slug = 'products';

    protected static Icon $icon = Icon::Cube;

    public static function query(Authenticatable $user): Builder
    {
        return V120FormProductModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name'));
    }

    public static function form(Form $form): Form
    {
        $hook = self::$formHook;

        return $hook !== null ? $hook($form) : $form->field(TextInput::make('name'));
    }
}
