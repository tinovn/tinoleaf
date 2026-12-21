<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Console;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Actions\Action;
use Tinoleaf\Actions\ActionOutcome;
use Tinoleaf\Forms\Components\MultiSelect;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Panel;
use Tinoleaf\Relations\BelongsToManyRelation;
use Tinoleaf\Relations\HasManyRelation;
use Tinoleaf\Relations\RelationManager;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Filters\SelectFilter;
use Tinoleaf\Tables\Filters\TernaryFilter;
use Tinoleaf\Tables\Table;
use Tinoleaf\TinoleafManager;
use Tinoleaf\Widgets\TableWidget;

final class CheckCommandTest extends ConsoleTestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        CheckCmdProductResource::reset();
        CheckCmdNoteResource::reset();
    }

    public function test_service_provider_registers_all_six_artisan_commands(): void
    {
        $registered = array_keys(Artisan::all());

        foreach ([
            'tinoleaf:install',
            'make:tinoleaf-resource',
            'make:tinoleaf-user',
            'tinoleaf:check',
            'tinoleaf:reset-2fa',
            'tinoleaf:prune-uploads',
        ] as $command) {
            $this->assertContains($command, $registered, "Expected Artisan command {$command} to be registered.");
        }
    }

    public function test_check_succeeds_when_no_panels_are_registered(): void
    {
        $this->artisan('tinoleaf:check')
            ->assertSuccessful()
            ->expectsOutputToContain('Không có panel Tinoleaf nào được đăng ký.');
    }

    public function test_check_passes_on_valid_vi_and_en_panels_with_all_schema_features(): void
    {
        self::createFullSchema();

        CheckCmdProductResource::$tableHook = static fn (Table $t): Table => $t
            ->column(TextColumn::make('name')->description('subtitle')->searchable()->sortable())
            ->column(TextColumn::make('category_id')->relationship(CheckCmdCategory::class, 'name'))
            ->filter(SelectFilter::make('category_id')->relationship('category', 'name'))
            ->filter(TernaryFilter::make('is_visible'))
            ->defaultSort('name')
            ->reorderable('sort_order')
            ->action(
                Action::make('reassign', 'Đổi danh mục')
                    ->field(Select::make('target_category')->relationship(CheckCmdCategory::class, 'name'))
                    ->canRun(static fn (): bool => true)
                    ->handle(static fn (): ActionOutcome => ActionOutcome::success('OK')),
            );

        CheckCmdProductResource::$formHook = static fn (Form $f): Form => $f
            ->field(TextInput::make('name')->required())
            ->field(Select::make('category_id')->relationship(CheckCmdCategory::class, 'name'))
            ->field(MultiSelect::make('tag_ids')->belongsToMany('tags', 'name'))
            ->field(TextInput::make('meta.color'));

        CheckCmdProductResource::$infolistHook = static fn (Infolist $i): Infolist => $i
            ->entry(TextEntry::make('name'))
            ->entry(TextEntry::make('category_id')->relationship(CheckCmdCategory::class, 'name'));

        CheckCmdProductResource::$globalSearch = ['name', 'sku'];
        CheckCmdProductResource::$relationsHook = static fn (): array => [
            HasManyRelation::make('notes', CheckCmdNoteResource::class, 'product_id')
                ->form(static fn (Form $f): Form => $f->field(TextInput::make('body')->required())),
            BelongsToManyRelation::make('tags', 'tags', CheckCmdTagResource::class, 'name'),
        ];

        $manager = $this->app->make(TinoleafManager::class);
        $manager->registerPanel(
            Panel::make('admin')
                ->path('/admin')
                ->locale(Locale::Vi)
                ->access(static fn (): bool => true)
                ->resource(CheckCmdCategoryResource::class)
                ->resource(CheckCmdTagResource::class)
                ->resource(CheckCmdNoteResource::class)
                ->resource(CheckCmdProductResource::class)
                ->widget(
                    TableWidget::make(
                        'latest-products',
                        CheckCmdProductResource::class,
                        5,
                        static fn (): array => [
                            TextColumn::make('name')->description('subtitle'),
                            TextColumn::make('category_id')->relationship(CheckCmdCategory::class, 'name'),
                        ],
                    ),
                ),
        );
        $manager->registerPanel(
            Panel::make('warehouse')
                ->path('/warehouse')
                ->locale(Locale::En)
                ->access(static fn (): bool => true)
                ->resource(CheckCmdCategoryResource::class),
        );

        $this->artisan('tinoleaf:check')
            ->assertSuccessful()
            ->expectsOutputToContain('Panel `admin`: hợp lệ (4 resource).')
            ->expectsOutputToContain('Panel `warehouse`: OK (1 resource).');
    }

    public function test_check_fails_when_model_table_is_missing_in_panel_locale(): void
    {
        $manager = $this->app->make(TinoleafManager::class);
        $manager->registerPanel(
            Panel::make('admin')
                ->path('/admin')
                ->locale(Locale::Vi)
                ->access(static fn (): bool => true)
                ->resource(CheckCmdCategoryResource::class),
        );
        $manager->registerPanel(
            Panel::make('warehouse')
                ->path('/warehouse')
                ->locale(Locale::En)
                ->access(static fn (): bool => true)
                ->resource(CheckCmdCategoryResource::class),
        );

        $this->artisan('tinoleaf:check')
            ->assertExitCode(1)
            ->expectsOutputToContain('Panel `admin`, resource `categories`: bảng `cc_categories` không tồn tại')
            ->expectsOutputToContain('Panel `warehouse`, resource `categories`: table `cc_categories` does not exist');
    }

    public function test_check_reports_missing_columns_across_table_form_filter_search_infolist_and_widget(): void
    {
        self::createFullSchema();

        CheckCmdProductResource::$tableHook = static fn (Table $t): Table => $t
            ->column(TextColumn::make('missing_table_col')->description('missing_desc_col'))
            ->filter(SelectFilter::make('missing_select_filter'))
            ->filter(TernaryFilter::make('missing_ternary_filter'))
            ->defaultSort('missing_sort_col')
            ->reorderable('missing_reorder_col');

        CheckCmdProductResource::$formHook = static fn (Form $f): Form => $f
            ->field(TextInput::make('missing_form_col'))
            ->field(TextInput::make('missing_json.key'));

        CheckCmdProductResource::$infolistHook = static fn (Infolist $i): Infolist => $i
            ->entry(TextEntry::make('missing_infolist_col'));

        CheckCmdProductResource::$globalSearch = ['missing_search_col'];

        $this->app->make(TinoleafManager::class)->registerPanel(
            Panel::make('admin')
                ->path('/admin')
                ->locale(Locale::Vi)
                ->access(static fn (): bool => true)
                ->resource(CheckCmdProductResource::class)
                ->widget(
                    TableWidget::make(
                        'recent',
                        CheckCmdProductResource::class,
                        5,
                        static fn (): array => [TextColumn::make('missing_widget_col')],
                    ),
                ),
        );

        $this->artisan('tinoleaf:check')
            ->assertExitCode(1)
            ->expectsOutputToContain('`missing_table_col`')
            ->expectsOutputToContain('`missing_desc_col`')
            ->expectsOutputToContain('`missing_select_filter`')
            ->expectsOutputToContain('`missing_ternary_filter`')
            ->expectsOutputToContain('`missing_sort_col`')
            ->expectsOutputToContain('`missing_reorder_col`')
            ->expectsOutputToContain('`missing_form_col`')
            ->expectsOutputToContain('`missing_json`')
            ->expectsOutputToContain('`missing_infolist_col`')
            ->expectsOutputToContain('`missing_search_col`')
            ->expectsOutputToContain('`missing_widget_col`');
    }

    public function test_check_reports_missing_relationship_target_columns_and_pivot_table_in_english(): void
    {
        // Create cc_categories without a `title` column, cc_products, cc_tags, cc_notes without `product_id`, and NO pivot table `cc_product_tag`.
        Schema::create('cc_categories', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
        });
        Schema::create('cc_products', static function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('category_id');
            $table->string('name');
            $table->string('sku');
            $table->string('subtitle')->nullable();
            $table->boolean('is_visible')->default(true);
            $table->integer('sort_order')->default(0);
            $table->text('meta')->nullable();
            $table->softDeletes();
        });
        Schema::create('cc_tags', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
        });
        Schema::create('cc_notes', static function (Blueprint $table): void {
            $table->id();
            $table->string('body');
        });

        CheckCmdProductResource::$tableHook = static fn (Table $t): Table => $t
            ->column(TextColumn::make('name'))
            ->column(TextColumn::make('category_id')->relationship(CheckCmdCategory::class, 'nonexistent_title'))
            ->filter(SelectFilter::make('category_id')->relationship('category', 'nonexistent_filter_title'));

        CheckCmdProductResource::$formHook = static fn (Form $f): Form => $f
            ->field(TextInput::make('name'))
            ->field(MultiSelect::make('tag_ids')->belongsToMany('tags', 'nonexistent_tag_label'));

        CheckCmdProductResource::$relationsHook = static fn (): array => [
            HasManyRelation::make('notes', CheckCmdNoteResource::class, 'product_id'),
            BelongsToManyRelation::make('tags', 'tags', CheckCmdTagResource::class, 'name'),
        ];

        $this->app->make(TinoleafManager::class)->registerPanel(
            Panel::make('warehouse')
                ->path('/warehouse')
                ->locale(Locale::En)
                ->access(static fn (): bool => true)
                ->resource(CheckCmdCategoryResource::class)
                ->resource(CheckCmdTagResource::class)
                ->resource(CheckCmdNoteResource::class)
                ->resource(CheckCmdProductResource::class),
        );

        $this->artisan('tinoleaf:check')
            ->assertExitCode(1)
            ->expectsOutputToContain('column `nonexistent_title` does not exist')
            ->expectsOutputToContain('column `nonexistent_filter_title` does not exist')
            ->expectsOutputToContain('pivot table `cc_product_tag` does not exist')
            ->expectsOutputToContain('column `nonexistent_tag_label` does not exist')
            ->expectsOutputToContain('column `product_id` does not exist');
    }

    public function test_check_reports_static_panel_errors_and_cross_panel_conflicts(): void
    {
        $manager = $this->app->make(TinoleafManager::class);
        $manager->registerPanel(Panel::make('broken-vi')->path('/broken-vi')->locale(Locale::Vi));
        $manager->registerPanel(Panel::make('broken-en')->path('/broken-en')->locale(Locale::En));

        $this->artisan('tinoleaf:check')
            ->assertExitCode(1)
            ->expectsOutputToContain('Panel `broken-vi`: lỗi cấu hình')
            ->expectsOutputToContain('Panel `broken-en`: configuration error');

        // Fresh app to test cross-panel duplicate path detection.
        $this->refreshApplication();
        $freshManager = $this->app->make(TinoleafManager::class);
        $freshManager->registerPanel(Panel::make('one')->path('/dup')->access(static fn (): bool => true));
        $freshManager->registerPanel(Panel::make('two')->path('/dup')->access(static fn (): bool => true));

        $this->artisan('tinoleaf:check')
            ->assertExitCode(1)
            ->expectsOutputToContain('two panels use the path `/dup`');
    }

    private static function createFullSchema(): void
    {
        Schema::create('cc_categories', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
        });
        Schema::create('cc_tags', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
        });
        Schema::create('cc_products', static function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('category_id');
            $table->string('name');
            $table->string('sku');
            $table->string('subtitle')->nullable();
            $table->boolean('is_visible')->default(true);
            $table->integer('sort_order')->default(0);
            $table->text('meta')->nullable();
            $table->softDeletes();
        });
        Schema::create('cc_product_tag', static function (Blueprint $table): void {
            $table->unsignedBigInteger('product_id');
            $table->unsignedBigInteger('tag_id');
        });
        Schema::create('cc_notes', static function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('product_id');
            $table->string('body');
        });
    }
}

final class CheckCmdAllowPolicy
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

final class CheckCmdCategory extends Model
{
    public $timestamps = false;

    protected $table = 'cc_categories';
}

final class CheckCmdTag extends Model
{
    public $timestamps = false;

    protected $table = 'cc_tags';
}

final class CheckCmdNote extends Model
{
    public $timestamps = false;

    protected $table = 'cc_notes';
}

final class CheckCmdProduct extends Model
{
    use SoftDeletes;

    public $timestamps = false;

    protected $table = 'cc_products';

    /** @return BelongsTo<CheckCmdCategory, $this> */
    public function category(): BelongsTo
    {
        return $this->belongsTo(CheckCmdCategory::class, 'category_id');
    }

    /** @return BelongsToMany<CheckCmdTag, $this> */
    public function tags(): BelongsToMany
    {
        return $this->belongsToMany(CheckCmdTag::class, 'cc_product_tag', 'product_id', 'tag_id');
    }
}

final class CheckCmdCategoryResource extends Resource
{
    protected static string $model = CheckCmdCategory::class;

    protected static ?string $slug = 'categories';

    protected static ?string $policy = CheckCmdAllowPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return CheckCmdCategory::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name'));
    }
}

final class CheckCmdTagResource extends Resource
{
    protected static string $model = CheckCmdTag::class;

    protected static ?string $slug = 'tags';

    protected static ?string $policy = CheckCmdAllowPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return CheckCmdTag::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name'));
    }
}

final class CheckCmdNoteResource extends Resource
{
    protected static string $model = CheckCmdNote::class;

    protected static ?string $slug = 'notes';

    protected static ?string $policy = CheckCmdAllowPolicy::class;

    /** @var callable(Table): Table|null */
    public static $tableHook = null;

    public static function reset(): void
    {
        self::$tableHook = null;
    }

    public static function query(Authenticatable $user): Builder
    {
        return CheckCmdNote::query();
    }

    public static function table(Table $table): Table
    {
        if (self::$tableHook !== null) {
            return (self::$tableHook)($table);
        }

        return $table->column(TextColumn::make('body'));
    }
}

final class CheckCmdProductResource extends Resource
{
    protected static string $model = CheckCmdProduct::class;

    protected static ?string $slug = 'products';

    protected static ?string $policy = CheckCmdAllowPolicy::class;

    /** @var callable(Table): Table|null */
    public static $tableHook = null;

    /** @var callable(Form): Form|null */
    public static $formHook = null;

    /** @var callable(Infolist): Infolist|null */
    public static $infolistHook = null;

    /** @var callable(): list<RelationManager>|null */
    public static $relationsHook = null;

    /** @var list<string> */
    public static array $globalSearch = [];

    public static function reset(): void
    {
        self::$tableHook = null;
        self::$formHook = null;
        self::$infolistHook = null;
        self::$relationsHook = null;
        self::$globalSearch = [];
    }

    public static function query(Authenticatable $user): Builder
    {
        return CheckCmdProduct::query();
    }

    public static function table(Table $table): Table
    {
        if (self::$tableHook !== null) {
            return (self::$tableHook)($table);
        }

        return $table->column(TextColumn::make('name'));
    }

    public static function form(Form $form): Form
    {
        if (self::$formHook !== null) {
            return (self::$formHook)($form);
        }

        return $form->field(TextInput::make('name'));
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        if (self::$infolistHook !== null) {
            return (self::$infolistHook)($infolist);
        }

        return $infolist->entry(TextEntry::make('name'));
    }

    public static function globallySearchableColumns(): array
    {
        return self::$globalSearch;
    }

    public static function relations(): array
    {
        return self::$relationsHook !== null ? (self::$relationsHook)() : [];
    }
}
