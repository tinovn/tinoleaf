<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Panel;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Tinoleaf\Actions\Action;
use Tinoleaf\Actions\ActionOutcome;
use Tinoleaf\Actions\BulkAction;
use Tinoleaf\Actions\HeaderAction;
use Tinoleaf\ContextPicker;
use Tinoleaf\Exceptions\PanelConfigurationException;
use Tinoleaf\Forms\Components\CheckboxList;
use Tinoleaf\Forms\Components\Field;
use Tinoleaf\Forms\Components\FileUpload;
use Tinoleaf\Forms\Components\JsonInput;
use Tinoleaf\Forms\Components\MultiSelect;
use Tinoleaf\Forms\Components\Radio;
use Tinoleaf\Forms\Components\Repeater;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\TagsInput;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Components\Toggle;
use Tinoleaf\Forms\Condition;
use Tinoleaf\Forms\Fieldset;
use Tinoleaf\Forms\Form;
use Tinoleaf\Forms\Section;
use Tinoleaf\Forms\Tab;
use Tinoleaf\Http\Controllers\ShellController;
use Tinoleaf\Infolists\Entries\ImageEntry;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Infolists\InfolistSection;
use Tinoleaf\LoginHero;
use Tinoleaf\Panel;
use Tinoleaf\PasswordReset;
use Tinoleaf\Profile;
use Tinoleaf\Relations\BelongsToManyRelation;
use Tinoleaf\Relations\HasManyRelation;
use Tinoleaf\Relations\RelationManager;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\TextColumn as SchemaTextColumn;
use Tinoleaf\Tables\Columns\ImageColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\CsvExport;
use Tinoleaf\Tables\CsvImport;
use Tinoleaf\Tables\Filters\SelectFilter;
use Tinoleaf\Tables\SortDirection;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\TestCase;
use Tinoleaf\Widgets\ChartData;
use Tinoleaf\Widgets\ChartWidget;
use Tinoleaf\Widgets\Stat;
use Tinoleaf\Widgets\StatsWidget;
use Tinoleaf\Widgets\TableWidget;

final class PanelCheckTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Gate::policy(CheckCategoryModel::class, CheckAllowAllPolicy::class);
        Gate::policy(CheckProductModel::class, CheckAllowAllPolicy::class);
        Gate::policy(CheckComboModel::class, CheckAllowAllPolicy::class);
        Gate::policy(CheckUnregisteredTagModel::class, CheckAllowAllPolicy::class);

        CheckConfigurableProductResource::resetHooks();
    }

    public function test_valid_panel_checks_builders_twice_without_touching_database(): void
    {
        CheckConfigurableProductResource::$tableHook = static fn (Table $t): Table => $t
            ->column(TextColumn::make('name')->searchable()->sortable())
            ->column(TextColumn::make('category_id')->belongsTo(CheckCategoryModel::class, 'name')->sortable()->searchable())
            ->column(ImageColumn::make('cover_path')->circular())
            ->filter(SelectFilter::make('category_id')->relationship('category', 'name'))
            ->viewAction()
            ->editAction()
            ->defaultSort('category_id', SortDirection::Asc)
            ->perPage(50)
            ->emptyState('Chưa có sản phẩm', 'Thêm sản phẩm đầu tiên.')
            ->emptyAction('Xem danh mục', '/admin/categories')
            ->action(
                Action::make('feature', 'Nổi bật')
                    ->canRun(static fn (): bool => true)
                    ->handle(static fn (): ActionOutcome => ActionOutcome::success('OK')),
            )
            ->exportCsv(CsvExport::make()->canExport(static fn (): bool => true))
            ->importCsv(
                CsvImport::make()
                    ->canImport(static fn (): bool => true)
                    ->column('name', 'Tên sản phẩm', true),
            );

        CheckConfigurableProductResource::$formHook = static fn (Form $f): Form => $f
            ->columns(4)
            ->tabs(
                Tab::make('thong-tin', 'Thông tin')
                    ->icon(Icon::Cube)
                    ->section(
                        Section::make('Chi tiết')
                            ->columns(3)
                            ->field(TextInput::make('name')->columnSpan(2)->required())
                            ->field(Select::make('category_id')->relationship('category', 'name'))
                            ->field(FileUpload::make('cover_path')->image()->directory('products/covers'))
                            ->fieldset(
                                Fieldset::make('Nhóm')
                                    ->columns(4)
                                    ->field(TextInput::make('tier')->columnSpan(3)),
                            ),
                    ),
            );

        CheckConfigurableProductResource::$infolistHook = static fn (Infolist $i): Infolist => $i
            ->columns(2)
            ->entry(TextEntry::make('name'))
            ->entry(TextEntry::make('category_id')->relationship(CheckCategoryModel::class, 'name'))
            ->entry(ImageEntry::make('cover_path'));

        CheckConfigurableProductResource::$headerActionsHook = static fn (): array => [
            Action::make('feature', 'Nổi bật')
                ->canRun(static fn (): bool => true)
                ->handle(static fn (): ActionOutcome => ActionOutcome::success('OK')),
        ];

        $panel = self::basePanel()
            ->resource(CheckCategoryResource::class)
            ->resource(CheckConfigurableProductResource::class)
            ->resource(CheckValidComboResource::class)
            ->widget(StatsWidget::make('kpi')->stat(Stat::number('Tổng', static fn (): int => 1)))
            ->widget(
                TableWidget::make(
                    'recent-products',
                    CheckConfigurableProductResource::class,
                    5,
                    static fn (): array => [
                        TextColumn::make('name'),
                        TextColumn::make('category_id')->relationship(CheckCategoryModel::class, 'name'),
                    ],
                ),
            )
            ->widget(ChartWidget::make('revenue', 'Doanh thu')->load(static fn (): ChartData => ChartData::make([])));

        DB::enableQueryLog();
        DB::flushQueryLog();

        $panel->check();
        $panel->check();

        $this->assertSame([], DB::getQueryLog());
        DB::disableQueryLog();
    }

    public function test_panel_mistakes_throw_configuration_exception(): void
    {
        $shortPasswordProfile = Profile::make()->passwordMinLength(6);
        $colonIssuerProfile = Profile::make()->twoFactor('Tiệm: Lá');
        $blankIssuerProfile = Profile::make()->twoFactor('   ');
        $validProfile = Profile::make();

        $cases = [
            'no access' => [Panel::make('admin'), 'no access(..)'],
            'bad id' => [self::basePanel()->id('Admin'), 'the id must use lowercase letters'],
            'bad path' => [self::basePanel()->path('/Admin'), 'path `/Admin`'],
            'vendor path' => [self::basePanel()->path('/vendor/tinoleaf'), 'is under `/vendor`'],
            'vendor root' => [self::basePanel()->path('/vendor'), 'is under `/vendor`'],
            'bad brand color' => [self::basePanel()->brandColor('1a40a0'), 'brand colour `1a40a0`'],
            'bad time zone' => [self::basePanel()->timezone('Saigon'), 'time zone `Saigon`'],
            'offset time zone' => [self::basePanel()->timezone('+07:00'), 'time zone `+07:00`'],
            'bad slug' => [self::basePanel()->resource(CheckBadSlugResource::class), 'slug `Products`'],
            'same slug' => [
                self::basePanel()->resource(CheckCategoryResource::class)->resource(CheckDuplicateSlugProductResource::class),
                'two resources use the slug `categories`',
            ],
            'profile slug' => [
                self::basePanel()->profile($validProfile)->resource(CheckProfileSlugResource::class),
                'the slug `profile` is the profile page\'s',
            ],
            'same model' => [
                self::basePanel()->resource(CheckProductResource::class)->resource(CheckDuplicateModelResource::class),
                'a model has one resource in a panel',
            ],
            'environment label too long' => [
                self::basePanel()->environmentLabel(str_repeat('a', 41)),
                'EnvironmentLabel must be 1 to 40 characters',
            ],
            'environment label blank' => [
                self::basePanel()->environmentLabel('   '),
                'EnvironmentLabel must be 1 to 40 characters',
            ],
            'empty entry text blank' => [
                self::basePanel()->emptyEntryText(' '),
                'EmptyEntryText must be 1 to 40 characters',
            ],
            'empty global search placeholder' => [
                self::basePanel()->globalSearchPlaceholder('   '),
                'GlobalSearchPlaceholder cannot be empty',
            ],
            'poll seconds without database notifications' => [
                self::basePanel()->notificationsPollSeconds(60),
                'NotificationsPollSeconds without DatabaseNotifications()',
            ],
            'poll seconds out of range' => [
                self::basePanel()->databaseNotifications()->notificationsPollSeconds(5),
                'NotificationsPollSeconds(5) must be 30 to 300',
            ],
            'short password' => [
                self::basePanel()->profile($shortPasswordProfile),
                'PasswordMinLength(6) must be 8 to 128',
            ],
            'issuer colon' => [
                self::basePanel()->profile($colonIssuerProfile),
                'TwoFactor(issuer) needs 1 to 60 characters without `:`',
            ],
            'issuer blank' => [
                self::basePanel()->profile($blankIssuerProfile),
                'TwoFactor(issuer) needs 1 to 60 characters without `:`',
            ],
            'missing resource policy' => [
                self::basePanel()->resource(CheckMissingPolicyResource::class),
                'no Policy found',
            ],
            'incomplete resource policy' => [
                self::basePanel()->resource(CheckIncompletePolicyResource::class),
                'no `delete` policy method',
            ],
            'global search bad identifier' => [
                self::basePanel()->resource(CheckBadSearchIdentifierResource::class),
                'must have a plain identifier',
            ],
            'global search duplicate column' => [
                self::basePanel()->resource(CheckDuplicateSearchColumnResource::class),
                'duplicate column `name`',
            ],
            'global search sensitive password column' => [
                self::basePanel()->resource(CheckSensitiveSearchColumnResource::class),
                'sensitive column `api_token`',
            ],
            'global search hidden model column' => [
                self::basePanel()->resource(CheckHiddenSearchColumnResource::class),
                'sensitive column `internal_note`',
            ],
            'table has no column' => [
                self::basePanel()->resource(CheckEmptyTableResource::class),
                'table has no column',
            ],
            'form has no field' => [
                self::basePanel()->resource(CheckEmptyFormResource::class),
                'form has no field',
            ],
        ];

        foreach ($cases as $name => [$panel, $expected]) {
            self::assertPanelFails($panel, $expected, $name);
        }
    }

    public function test_table_infolist_and_relationship_builder_boot_checks(): void
    {
        $checkProduct = function (
            ?callable $tableFn = null,
            ?callable $infolistFn = null,
            bool $includeCategory = true,
        ): void {
            CheckConfigurableProductResource::resetHooks();
            if ($tableFn !== null) {
                CheckConfigurableProductResource::$tableHook = $tableFn;
            }
            if ($infolistFn !== null) {
                CheckConfigurableProductResource::$infolistHook = $infolistFn;
            }

            $panel = self::basePanel();
            if ($includeCategory) {
                $panel->resource(CheckCategoryResource::class);
            }
            $panel->resource(CheckConfigurableProductResource::class)->check();
        };

        $cases = [
            'perPage 30' => [
                static fn () => $checkProduct(static fn (Table $t): Table => $t->column(TextColumn::make('name'))->perPage(30)),
                'perPage(30) must be 10, 25, 50 or 100',
            ],
            'searchable non-identifier column' => [
                static fn () => $checkProduct(static fn (Table $t): Table => $t->column(TextColumn::make('odd-name')->searchable())),
                'searchable column `odd-name` must have a plain name',
            ],
            'non-string searchable relationship column' => [
                static fn () => $checkProduct(
                    static fn (Table $t): Table => $t->column(TextColumn::make('category_id')->belongsTo(CheckCategoryModel::class, 'id')->searchable()),
                ),
                'searchable relationship column `category.id` must target a string column',
            ],
            'non-identifier relationship title column' => [
                static fn () => $checkProduct(
                    static fn (Table $t): Table => $t->column(TextColumn::make('category_id')->belongsTo(CheckCategoryModel::class, 'odd-name')->sortable()),
                ),
                'target title `odd-name` must have a plain name',
            ],
            'relationship column without resource in panel' => [
                static fn () => $checkProduct(
                    static fn (Table $t): Table => $t->column(TextColumn::make('category_id')->relationship(CheckCategoryModel::class)),
                    includeCategory: false,
                ),
                'no resource for `'.CheckCategoryModel::class.'`',
            ],
            'relationship filter without resource in panel' => [
                static fn () => $checkProduct(
                    static fn (Table $t): Table => $t
                        ->column(TextColumn::make('name'))
                        ->filter(SelectFilter::make('category_id')->relationship('category', 'name')),
                    includeCategory: false,
                ),
                'no resource for `'.CheckCategoryModel::class.'`',
            ],
            'column limit out of range' => [
                static fn () => $checkProduct(static fn (Table $t): Table => $t->column(TextColumn::make('name')->limit(501))),
                'limit(501) must be between 1 and 500',
            ],
            'schema text column limit 0' => [
                static fn () => $checkProduct(static fn (Table $t): Table => $t->column(new SchemaTextColumn(name: 'name', label: 'Tên', limit: 0))),
                'limit(0) must be between 1 and 500',
            ],
            'column lines out of range' => [
                static fn () => $checkProduct(static fn (Table $t): Table => $t->column(TextColumn::make('name')->lines(5))),
                'lines(5) must be between 2 and 4',
            ],
            'schema text column lines 1' => [
                static fn () => $checkProduct(static fn (Table $t): Table => $t->column(new SchemaTextColumn(name: 'name', label: 'Tên', lines: 1))),
                'lines(1) must be between 2 and 4',
            ],
            'column min width out of range' => [
                static fn () => $checkProduct(static fn (Table $t): Table => $t->column(TextColumn::make('name')->minWidth(601))),
                'minWidth(601) must be between 80 and 600',
            ],
            'schema text column min width 79' => [
                static fn () => $checkProduct(static fn (Table $t): Table => $t->column(new SchemaTextColumn(name: 'name', label: 'Tên', min_width: 79))),
                'min_width(79) must be between 80 and 600',
            ],
            'column download without url' => [
                static fn () => $checkProduct(static fn (Table $t): Table => $t->column(TextColumn::make('name')->download())),
                'sets download() without url(..)',
            ],
            'viewAction without infolist' => [
                static fn () => $checkProduct(static fn (Table $t): Table => $t->column(TextColumn::make('name'))->viewAction()),
                'uses viewAction(), but the resource has no Infolist',
            ],
            'restoreAction without SoftDeletes' => [
                static fn () => $checkProduct(static fn (Table $t): Table => $t->column(TextColumn::make('name'))->restoreAction()),
                'restoreAction() requires the model to use SoftDeletes',
            ],
            'infolist columns out of range' => [
                static fn () => $checkProduct(
                    infolistFn: static fn (Infolist $i): Infolist => $i->columns(4)->entry(TextEntry::make('name')),
                ),
                'infolist: columns(4) must be 1, 2 or 3',
            ],
            'infolist empty section' => [
                static fn () => $checkProduct(
                    infolistFn: static fn (Infolist $i): Infolist => $i->section(InfolistSection::make('Chi tiết')),
                ),
                'section 1 ("Chi tiết") has no entry',
            ],
            'infolist entry download without url' => [
                static fn () => $checkProduct(
                    infolistFn: static fn (Infolist $i): Infolist => $i->entry(TextEntry::make('code')->download()),
                ),
                'sets download() without url(..)',
            ],
            'infolist relationship without resource' => [
                static fn () => $checkProduct(
                    infolistFn: static fn (Infolist $i): Infolist => $i->entry(TextEntry::make('category_id')->relationship(CheckCategoryModel::class)),
                    includeCategory: false,
                ),
                'no resource for `'.CheckCategoryModel::class.'`',
            ],
        ];

        foreach ($cases as $name => [$run, $expected]) {
            self::assertClosureFails($run, $expected, $name);
        }
    }

    public function test_form_layout_and_multi_value_field_boot_checks(): void
    {
        $runForm = static function (callable $formFn): void {
            CheckConfigurableProductResource::resetHooks();
            CheckConfigurableProductResource::$formHook = $formFn;

            self::basePanel()
                ->resource(CheckCategoryResource::class)
                ->resource(CheckConfigurableProductResource::class)
                ->check();
        };

        $cases = [
            'form columns 0' => [
                static fn () => $runForm(static fn (Form $f): Form => $f->columns(0)->field(TextInput::make('name'))),
                'columns(0) must be 1, 2, 3 or 4',
            ],
            'form columns 5' => [
                static fn () => $runForm(static fn (Form $f): Form => $f->columns(5)->field(TextInput::make('name'))),
                'columns(5) must be 1, 2, 3 or 4',
            ],
            'section columns 5' => [
                static fn () => $runForm(static fn (Form $f): Form => $f->section(Section::make('Main')->columns(5)->field(TextInput::make('name')))),
                'columns(5) must be 1, 2, 3 or 4',
            ],
            'empty section' => [
                static fn () => $runForm(static fn (Form $f): Form => $f->field(TextInput::make('name'))->section(Section::make('Giá'))),
                'Section `Giá` has no field',
            ],
            'fieldset columns 0' => [
                static fn () => $runForm(static fn (Form $f): Form => $f->section(Section::make('Main')->fieldset(Fieldset::make('Group')->columns(0)->field(TextInput::make('name'))))),
                'columns(0) must be 1, 2, 3 or 4',
            ],
            'empty fieldset' => [
                static fn () => $runForm(static fn (Form $f): Form => $f->section(Section::make('Main')->fieldset(Fieldset::make('Empty')))),
                'Fieldset `Empty` has no field',
            ],
            'empty fieldset title' => [
                static fn () => $runForm(static fn (Form $f): Form => $f->section(Section::make('Main')->fieldset(Fieldset::make(' ')->field(TextInput::make('name'))))),
                'Fieldset title cannot be empty',
            ],
            'field span 0' => [
                static fn () => $runForm(static fn (Form $f): Form => $f->field(TextInput::make('name')->columnSpan(0))),
                'columnSpan(0) must be 1, 2, 3 or 4',
            ],
            'field span 5' => [
                static fn () => $runForm(static fn (Form $f): Form => $f->field(TextInput::make('name')->columnSpan(5))),
                'columnSpan(5) must be 1, 2, 3 or 4',
            ],
            'mix sections and tabs' => [
                static fn () => $runForm(
                    static fn (Form $f): Form => $f
                        ->section(Section::make('Root')->field(TextInput::make('name')))
                        ->tabs(Tab::make('info', 'Info')->field(TextInput::make('tier'))),
                ),
                'cannot mix top-level sections/fields with tabs()',
            ],
            'empty tab' => [
                static fn () => $runForm(static fn (Form $f): Form => $f->tabs(Tab::make('info', 'Info'))),
                'Tab `info` has no section',
            ],
            'empty tab label' => [
                static fn () => $runForm(static fn (Form $f): Form => $f->tabs(Tab::make('info', '  ')->field(TextInput::make('name')))),
                'Tab `info` label cannot be empty',
            ],
            'bad tab slug' => [
                static fn () => $runForm(static fn (Form $f): Form => $f->tabs(Tab::make('Tab_1', 'Info')->field(TextInput::make('name')))),
                'Tab id `Tab_1` must use lowercase letters, digits and `-`',
            ],
            'duplicate tab id' => [
                static fn () => $runForm(
                    static fn (Form $f): Form => $f->tabs(
                        Tab::make('info', 'A')->field(TextInput::make('name')),
                        Tab::make('info', 'B')->field(TextInput::make('tier')),
                    ),
                ),
                'two tabs with the same id `info`',
            ],
            'duplicate field across tabs' => [
                static fn () => $runForm(
                    static fn (Form $f): Form => $f->tabs(
                        Tab::make('first', 'First')->section(Section::make('A')->fieldset(Fieldset::make('Group')->field(TextInput::make('name')))),
                        Tab::make('second', 'Second')->section(Section::make('B')->field(TextInput::make('name'))),
                    ),
                ),
                'duplicate field `name`',
            ],
            'multi_select without options or relation' => [
                static fn () => $runForm(static fn (Form $f): Form => $f->field(MultiSelect::make('allergens'))),
                'MultiSelect `allergens` needs static options()',
            ],
            'multi_select min > max' => [
                static fn () => $runForm(
                    static fn (Form $f): Form => $f->field(MultiSelect::make('allergens')->option('milk', 'Sữa')->minItems(4)->maxItems(2)),
                ),
                'minItems(4) cannot exceed maxItems(2)',
            ],
            'checkbox_list empty options' => [
                static fn () => $runForm(static fn (Form $f): Form => $f->field(CheckboxList::make('channels'))),
                'CheckboxList `channels` needs at least one option',
            ],
            'checkbox_list columns out of range' => [
                static fn () => $runForm(
                    static fn (Form $f): Form => $f->field(CheckboxList::make('channels')->option('web', 'Web')->columns(4)),
                ),
                'columns(4) must be 1, 2 or 3',
            ],
            'radio empty options' => [
                static fn () => $runForm(static fn (Form $f): Form => $f->field(Radio::make('tier'))),
                'Radio `tier` needs at least one option',
            ],
            'tags max_items over 100' => [
                static fn () => $runForm(static fn (Form $f): Form => $f->field(TagsInput::make('options')->maxItems(101))),
                'maxItems(101) must be between 1 and 100',
            ],
            'tags zero max_tag_length' => [
                static fn () => $runForm(static fn (Form $f): Form => $f->field(TagsInput::make('options')->maxTagLength(0))),
                'maxTagLength(0) must be at least 1',
            ],
        ];

        foreach ($cases as $name => [$run, $expected]) {
            self::assertClosureFails($run, $expected, $name);
        }
    }

    public function test_file_fields_and_image_sources_boot_checks(): void
    {
        $runWithField = static function (callable $fieldFactory, ?callable $tableFn = null, ?callable $infolistFn = null): void {
            CheckConfigurableProductResource::resetHooks();
            if ($tableFn !== null) {
                CheckConfigurableProductResource::$tableHook = $tableFn;
            }
            if ($infolistFn !== null) {
                CheckConfigurableProductResource::$infolistHook = $infolistFn;
            }
            CheckConfigurableProductResource::$formHook = static fn (Form $f): Form => $f
                ->field(TextInput::make('name'))
                ->field($fieldFactory());

            self::basePanel()
                ->resource(CheckConfigurableProductResource::class)
                ->check();
        };

        $cases = [
            'svg mime rejected' => [
                static fn () => $runWithField(static fn (): Field => FileUpload::make('tier')->acceptedTypes('image/svg+xml')),
                '`image/svg+xml` can run script',
            ],
            'csv mime rejected' => [
                static fn () => $runWithField(static fn (): Field => FileUpload::make('tier')->acceptedTypes('text/csv')),
                '`text/csv` cannot be recognised',
            ],
            'no accepted type' => [
                static fn () => $runWithField(static fn (): Field => FileUpload::make('tier')),
                'accepts no type',
            ],
            'image with pdf' => [
                static fn () => $runWithField(static fn (): Field => FileUpload::make('tier')->image()->acceptedTypes('application/pdf')),
                'is image() but accepts `application/pdf`',
            ],
            'traversal directory' => [
                static fn () => $runWithField(static fn (): Field => FileUpload::make('tier')->image()->directory('../secrets')),
                'directory("../secrets")',
            ],
            'maxKb over cap' => [
                static fn () => $runWithField(static fn (): Field => FileUpload::make('tier')->image()->maxKb(30_000)),
                'maxKb(30000) must be 1 to 20480',
            ],
            'maxFiles without multiple' => [
                static fn () => $runWithField(static fn (): Field => FileUpload::make('options')->image()->maxFiles(3)),
                'maxFiles without multiple()',
            ],
            'maxFiles over cap' => [
                static fn () => $runWithField(static fn (): Field => FileUpload::make('options')->image()->multiple()->maxFiles(30)),
                'maxFiles(30) must be 1 to 20',
            ],
            'ImageColumn without matching FileUpload' => [
                static fn () => $runWithField(
                    static fn (): Field => FileUpload::make('tier')->image(),
                    tableFn: static fn (Table $t): Table => $t->column(TextColumn::make('name'))->column(ImageColumn::make('odd')),
                ),
                'has no `FileUpload` field `odd`',
            ],
            'ImageEntry without matching FileUpload' => [
                static fn () => $runWithField(
                    static fn (): Field => FileUpload::make('tier')->image(),
                    infolistFn: static fn (Infolist $i): Infolist => $i->entry(ImageEntry::make('odd')),
                ),
                'has no `FileUpload` field `odd`',
            ],
        ];

        foreach ($cases as $name => [$run, $expected]) {
            self::assertClosureFails($run, $expected, $name);
        }

        // Valid ImageColumn + FileUpload passes
        $runWithField(
            static fn (): Field => FileUpload::make('tier')->image()->directory('products/covers'),
            tableFn: static fn (Table $t): Table => $t->column(TextColumn::make('name'))->column(ImageColumn::make('tier')->circular()),
        );
        $this->addToAssertionCount(1);
    }

    public function test_belongs_to_many_join_field_boots_in_resource_form_and_fails_on_invalid_usages(): void
    {
        // Valid belongsToMany field in resource form boots cleanly when target resource is registered.
        self::basePanel()
            ->resource(CheckCategoryResource::class)
            ->resource(CheckValidComboResource::class)
            ->check();

        // Missing target resource for belongsToMany fails.
        self::assertPanelFails(
            self::basePanel()->resource(CheckValidComboResource::class),
            'no resource for `'.CheckCategoryModel::class.'`',
            'belongsToMany without target resource',
        );

        // Missing belongsToMany method on model fails.
        self::assertClosureFails(
            static function (): void {
                CheckConfigurableProductResource::resetHooks();
                CheckConfigurableProductResource::$formHook = static fn (Form $f): Form => $f
                    ->field(TextInput::make('name'))
                    ->field(MultiSelect::make('tag_ids')->belongsToMany('tags', 'name'));

                self::basePanel()
                    ->resource(CheckCategoryResource::class)
                    ->resource(CheckConfigurableProductResource::class)
                    ->check();
            },
            'names the relationship "tags", but `'.CheckProductModel::class.'` has no `belongsToMany` method',
            'missing belongsToMany method',
        );

        // Method returning BelongsTo instead of BelongsToMany fails.
        self::assertClosureFails(
            static function (): void {
                CheckConfigurableProductResource::resetHooks();
                CheckConfigurableProductResource::$formHook = static fn (Form $f): Form => $f
                    ->field(TextInput::make('name'))
                    ->field(MultiSelect::make('tag_ids')->belongsToMany('category', 'name'));

                self::basePanel()
                    ->resource(CheckCategoryResource::class)
                    ->resource(CheckConfigurableProductResource::class)
                    ->check();
            },
            'does not return `BelongsToMany`',
            'belongsTo method passed to belongsToMany',
        );

        // belongsToMany inside an action dialog fails.
        self::assertClosureFails(
            static function (): void {
                CheckConfigurableProductResource::resetHooks();
                CheckConfigurableProductResource::$tableHook = static fn (Table $t): Table => $t
                    ->column(TextColumn::make('name'))
                    ->action(
                        Action::make('regroup', 'Đổi nhãn')
                            ->field(MultiSelect::make('tag_ids')->belongsToMany('tags', 'name'))
                            ->canRun(static fn (): bool => true)
                            ->handle(static fn (): ActionOutcome => ActionOutcome::success('ok')),
                    );

                self::basePanel()
                    ->resource(CheckCategoryResource::class)
                    ->resource(CheckConfigurableProductResource::class)
                    ->check();
            },
            'dialog field `tag_ids` uses belongsToMany(..)',
            'belongsToMany in action dialog',
        );
    }

    public function test_conditions_options_repeater_actions_csv_relations_and_widgets_boot_checks(): void
    {
        // Valid 2-level repeater with itemKey + lockField + condition targeting lockField boots cleanly.
        CheckConfigurableProductResource::resetHooks();
        CheckConfigurableProductResource::$formHook = static fn (Form $f): Form => $f
            ->field(TextInput::make('name')->required())
            ->field(
                Repeater::make('option_groups')
                    ->itemKey('code')
                    ->itemLabel('name')
                    ->lockField('locked')
                    ->columns(2)
                    ->field(TextInput::make('name')->required())
                    ->field(
                        Select::make('display')
                            ->option('buttons', 'Nút')
                            ->option('swatch', 'Ô màu')
                            ->disabledWhen(Condition::eq('locked', true)),
                    )
                    ->field(
                        Repeater::make('values')
                            ->visibleWhen(Condition::eq('display', 'buttons'))
                            ->columnSpanFull()
                            ->field(TextInput::make('label')->required()),
                    ),
            );
        self::basePanel()->resource(CheckConfigurableProductResource::class)->check();

        $cases = [
            'visibleWhen cycle' => [
                static function (): void {
                    CheckConfigurableProductResource::resetHooks();
                    CheckConfigurableProductResource::$formHook = static fn (Form $f): Form => $f
                        ->field(TextInput::make('a')->visibleWhen(Condition::eq('b', 'x')))
                        ->field(TextInput::make('b')->visibleWhen(Condition::eq('a', 'y')));
                    self::basePanel()->resource(CheckConfigurableProductResource::class)->check();
                },
                '`visibleWhen` conditions form a cycle',
            ],
            'disabledWhen chaining' => [
                static function (): void {
                    CheckConfigurableProductResource::resetHooks();
                    CheckConfigurableProductResource::$formHook = static fn (Form $f): Form => $f
                        ->field(Toggle::make('flag'))
                        ->field(TextInput::make('a')->disabledWhen(Condition::eq('flag', false)))
                        ->field(TextInput::make('b')->disabledWhen(Condition::eq('a', 'x')));
                    self::basePanel()->resource(CheckConfigurableProductResource::class)->check();
                },
                'chaining is not supported',
            ],
            'disabledWhen on FileUpload' => [
                static function (): void {
                    CheckConfigurableProductResource::resetHooks();
                    CheckConfigurableProductResource::$formHook = static fn (Form $f): Form => $f
                        ->field(Toggle::make('flag'))
                        ->field(FileUpload::make('cover')->image()->disabledWhen(Condition::eq('flag', false)));
                    self::basePanel()->resource(CheckConfigurableProductResource::class)->check();
                },
                'is a `FileUpload`, which does not support `disabledWhen`',
            ],
            'condition type mismatch toggle vs string' => [
                static function (): void {
                    CheckConfigurableProductResource::resetHooks();
                    CheckConfigurableProductResource::$formHook = static fn (Form $f): Form => $f
                        ->field(Toggle::make('flag'))
                        ->field(TextInput::make('note')->visibleWhen(Condition::eq('flag', 'yes')));
                    self::basePanel()->resource(CheckConfigurableProductResource::class)->check();
                },
                'compares `flag` (`toggle`) against a string; pass a boolean',
            ],
            'condition undeclared static option' => [
                static function (): void {
                    CheckConfigurableProductResource::resetHooks();
                    CheckConfigurableProductResource::$formHook = static fn (Form $f): Form => $f
                        ->field(Select::make('kind')->option('a', 'A'))
                        ->field(TextInput::make('note')->visibleWhen(Condition::eq('kind', 'missing')));
                    self::basePanel()->resource(CheckConfigurableProductResource::class)->check();
                },
                'is not among its static options',
            ],
            'condition eq on multi_select' => [
                static function (): void {
                    CheckConfigurableProductResource::resetHooks();
                    CheckConfigurableProductResource::$formHook = static fn (Form $f): Form => $f
                        ->field(MultiSelect::make('tags')->option('a', 'A'))
                        ->field(TextInput::make('note')->visibleWhen(Condition::eq('tags', 'a')));
                    self::basePanel()->resource(CheckConfigurableProductResource::class)->check();
                },
                'is not a single-value field',
            ],
            'dependsOn unknown field' => [
                static function (): void {
                    CheckConfigurableProductResource::resetHooks();
                    CheckConfigurableProductResource::$formHook = static fn (Form $f): Form => $f
                        ->field(
                            Select::make('sub')
                                ->optionsUsing(static fn (): array => [new Choice(value: '1', label: 'Một')])
                                ->dependsOn('unknown_parent'),
                        );
                    self::basePanel()->resource(CheckConfigurableProductResource::class)->check();
                },
                'dependsOn("unknown_parent") must name a declared field in the same scope',
            ],
            'repeater 3 levels rejected' => [
                static function (): void {
                    CheckConfigurableProductResource::resetHooks();
                    CheckConfigurableProductResource::$formHook = static fn (Form $f): Form => $f->field(
                        Repeater::make('l1')->field(
                            Repeater::make('l2')->field(
                                Repeater::make('l3')->field(TextInput::make('x')),
                            ),
                        ),
                    );
                    self::basePanel()->resource(CheckConfigurableProductResource::class)->check();
                },
                'exceeds maximum nesting depth of 2 levels',
            ],
            'repeater with JsonInput rejected' => [
                static function (): void {
                    CheckConfigurableProductResource::resetHooks();
                    CheckConfigurableProductResource::$formHook = static fn (Form $f): Form => $f->field(
                        Repeater::make('items')->field(JsonInput::make('payload')),
                    );
                    self::basePanel()->resource(CheckConfigurableProductResource::class)->check();
                },
                'JsonInput, which cannot be used inside a Repeater',
            ],
            'action dialog with FileUpload rejected' => [
                static function (): void {
                    CheckConfigurableProductResource::resetHooks();
                    CheckConfigurableProductResource::$tableHook = static fn (Table $t): Table => $t
                        ->column(TextColumn::make('name'))
                        ->action(
                            Action::make('attach-doc', 'Đính kèm')
                                ->field(FileUpload::make('doc')->image())
                                ->canRun(static fn (): bool => true)
                                ->handle(static fn (): ActionOutcome => ActionOutcome::success('ok')),
                        );
                    self::basePanel()->resource(CheckConfigurableProductResource::class)->check();
                },
                'dialog field `doc` is a `FileUpload`',
            ],
            'row action and page header action schema mismatch' => [
                static function (): void {
                    CheckConfigurableProductResource::resetHooks();
                    CheckConfigurableProductResource::$tableHook = static fn (Table $t): Table => $t
                        ->column(TextColumn::make('name'))
                        ->action(
                            Action::make('approve', 'Duyệt')
                                ->canRun(static fn (): bool => true)
                                ->handle(static fn (): ActionOutcome => ActionOutcome::success('ok')),
                        );
                    CheckConfigurableProductResource::$headerActionsHook = static fn (): array => [
                        Action::make('approve', 'Duyệt ngay')
                            ->canRun(static fn (): bool => true)
                            ->handle(static fn (): ActionOutcome => ActionOutcome::success('ok')),
                    ];
                    self::basePanel()->resource(CheckConfigurableProductResource::class)->check();
                },
                'must share the same schema',
            ],
            'page header action colliding with bulk action' => [
                static function (): void {
                    CheckConfigurableProductResource::resetHooks();
                    CheckConfigurableProductResource::$tableHook = static fn (Table $t): Table => $t
                        ->column(TextColumn::make('name'))
                        ->bulkAction(
                            BulkAction::make('archive', 'Lưu trữ')
                                ->canRun(static fn (): bool => true)
                                ->handle(static fn (): ActionOutcome => ActionOutcome::success('ok')),
                        );
                    CheckConfigurableProductResource::$headerActionsHook = static fn (): array => [
                        Action::make('archive', 'Lưu trữ')
                            ->canRun(static fn (): bool => true)
                            ->handle(static fn (): ActionOutcome => ActionOutcome::success('ok')),
                    ];
                    self::basePanel()->resource(CheckConfigurableProductResource::class)->check();
                },
                'cannot be registered as both a page header action and a bulk or list header action',
            ],
            'CSV import without Resource::form' => [
                static function (): void {
                    CheckConfigurableProductResource::resetHooks();
                    CheckConfigurableProductResource::$tableHook = static fn (Table $t): Table => $t
                        ->column(TextColumn::make('name'))
                        ->headerAction(
                            HeaderAction::make('ping', 'Ping')
                                ->canRun(static fn (): bool => true)
                                ->handle(static fn (): ActionOutcome => ActionOutcome::success('ok')),
                        )
                        ->importCsv(
                            CsvImport::make()
                                ->canImport(static fn (): bool => true)
                                ->column('name', 'Tên'),
                        );
                    // CheckProductResource does NOT override form()
                    self::basePanel()->resource(CheckCsvNoFormResource::class)->check();
                },
                'CSV import requires Resource::form(..)',
            ],
            'CSV import sensitive column blocked' => [
                static function (): void {
                    CheckConfigurableProductResource::resetHooks();
                    CheckConfigurableProductResource::$formHook = static fn (Form $f): Form => $f
                        ->field(TextInput::make('name'))
                        ->field(TextInput::make('api_token'));
                    CheckConfigurableProductResource::$tableHook = static fn (Table $t): Table => $t
                        ->column(TextColumn::make('name'))
                        ->importCsv(
                            CsvImport::make()
                                ->canImport(static fn (): bool => true)
                                ->column('api_token', 'Token'),
                        );
                    self::basePanel()->resource(CheckConfigurableProductResource::class)->check();
                },
                'CSV import column `api_token` is blocked because it is sensitive',
            ],
            'CSV import column not on create form' => [
                static function (): void {
                    CheckConfigurableProductResource::resetHooks();
                    CheckConfigurableProductResource::$formHook = static fn (Form $f): Form => $f->field(TextInput::make('name'));
                    CheckConfigurableProductResource::$tableHook = static fn (Table $t): Table => $t
                        ->column(TextColumn::make('name'))
                        ->importCsv(
                            CsvImport::make()
                                ->canImport(static fn (): bool => true)
                                ->column('sku', 'Mã SKU'),
                        );
                    self::basePanel()->resource(CheckConfigurableProductResource::class)->check();
                },
                'CSV import column `sku` is not a field of the create form',
            ],
            'relation manager unregistered child resource' => [
                static function (): void {
                    CheckConfigurableProductResource::resetHooks();
                    CheckConfigurableProductResource::$relationsHook = static fn (): array => [
                        HasManyRelation::make('products', CheckCategoryResource::class, 'product_id'),
                    ];
                    self::basePanel()->resource(CheckConfigurableProductResource::class)->check();
                },
                'which is not registered in this panel',
            ],
            'relation manager hiddenOnEdit without parent infolist' => [
                static function (): void {
                    CheckConfigurableProductResource::resetHooks();
                    CheckConfigurableProductResource::$relationsHook = static fn (): array => [
                        HasManyRelation::make('categories', CheckCategoryResource::class, 'product_id')->hiddenOnEdit(),
                    ];
                    self::basePanel()
                        ->resource(CheckCategoryResource::class)
                        ->resource(CheckConfigurableProductResource::class)
                        ->check();
                },
                'hiddenOnEdit() requires a view page, but the parent resource has no Infolist',
            ],
            'has_many relation form includes parent foreign key' => [
                static function (): void {
                    CheckConfigurableProductResource::resetHooks();
                    CheckConfigurableProductResource::$relationsHook = static fn (): array => [
                        HasManyRelation::make('categories', CheckCategoryResource::class, 'product_id')
                            ->form(static fn (Form $f): Form => $f->field(TextInput::make('name'))->field(TextInput::make('product_id'))),
                    ];
                    self::basePanel()
                        ->resource(CheckCategoryResource::class)
                        ->resource(CheckConfigurableProductResource::class)
                        ->check();
                },
                'has_many form must not include the parent foreign-key column `product_id`',
            ],
            'has_many relation form forbids optionsUsing' => [
                static function (): void {
                    CheckConfigurableProductResource::resetHooks();
                    CheckConfigurableProductResource::$relationsHook = static fn (): array => [
                        HasManyRelation::make('categories', CheckCategoryResource::class, 'product_id')
                            ->form(
                                static fn (Form $f): Form => $f->field(
                                    Select::make('kind')->optionsUsing(static fn (): array => []),
                                ),
                            ),
                    ];
                    self::basePanel()
                        ->resource(CheckCategoryResource::class)
                        ->resource(CheckConfigurableProductResource::class)
                        ->check();
                },
                'not supported in a RelationManager form',
            ],
            'belongs_to_many relation model mismatch' => [
                static function (): void {
                    self::basePanel()
                        ->resource(CheckCategoryResource::class)
                        ->resource(CheckProductResource::class)
                        ->resource(CheckMismatchedBelongsToManyComboResource::class)
                        ->check();
                },
                'holds `'.CheckCategoryModel::class.'`, not child resource model `'.CheckProductModel::class.'`',
            ],
            'duplicate widget id' => [
                static function (): void {
                    self::basePanel()
                        ->widget(StatsWidget::make('kpi'))
                        ->widget(StatsWidget::make('kpi'))
                        ->check();
                },
                'two widgets use the id `kpi`',
            ],
            'table widget targeting unregistered resource' => [
                static function (): void {
                    self::basePanel()
                        ->widget(
                            TableWidget::make(
                                'recent',
                                CheckCategoryResource::class,
                                5,
                                static fn (): array => [TextColumn::make('name')],
                            ),
                        )
                        ->check();
                },
                'the panel has no resource `'.CheckCategoryResource::class.'`',
            ],
            'chart widget without load handler' => [
                static function (): void {
                    self::basePanel()
                        ->widget(ChartWidget::make('sales', 'Doanh số'))
                        ->check();
                },
                'chart widget `sales` has no load(..) handler',
            ],
        ];

        foreach ($cases as $name => [$run, $expected]) {
            self::assertClosureFails($run, $expected, $name);
        }
    }

    public function test_v110_chrome_color_boot_checks(): void
    {
        foreach (['#12345', 'blue', '#12345g', '#1234567', '0f2a6e', '   '] as $badColor) {
            self::assertPanelFails(
                self::basePanel()->chromeColor($badColor),
                'chrome colour',
                "chromeColor({$badColor})",
            );
        }

        self::basePanel()->chromeColor('#0f2a6e')->check();
        $this->addToAssertionCount(1);
    }

    public function test_asset_prefix_validation_and_prefix_asset_url(): void
    {
        foreach (['', '/go', '/app/go', '/v1.0/admin_ui'] as $valid) {
            self::basePanel()->assetPrefix($valid)->check();
        }

        foreach ([
            '/',
            'go',
            '/go/',
            '//evil.com',
            '/go//sub',
            '/\\evil.com',
            '/go?a=1',
            '/go#frag',
            '/go"x',
            '/go admin',
            "/go\n",
            'https://example.com',
        ] as $invalid) {
            self::assertPanelFails(
                self::basePanel()->assetPrefix($invalid),
                'asset prefix',
                "assetPrefix({$invalid})",
            );
        }

        $this->assertSame(
            'https://tinoleaf.tino.page/vendor/tinoleaf/tinoleaf.js?id=abc123',
            ShellController::prefixAssetUrl('', 'https://tinoleaf.tino.page/vendor/tinoleaf/tinoleaf.js?id=abc123'),
        );
        $this->assertSame(
            '/go/vendor/tinoleaf/tinoleaf.js?id=abc123',
            ShellController::prefixAssetUrl('/go', 'https://tinoleaf.tino.page/vendor/tinoleaf/tinoleaf.js?id=abc123'),
        );
        $this->assertSame(
            '/go/vendor/tinoleaf/tinoleaf.css?id=def456',
            ShellController::prefixAssetUrl('/go', 'http://127.0.0.1:8132/vendor/tinoleaf/tinoleaf.css?id=def456'),
        );
        $this->assertSame(
            '/app/go/vendor/tinoleaf/tinoleaf.js?id=abc123',
            ShellController::prefixAssetUrl('/app/go', '/vendor/tinoleaf/tinoleaf.js?id=abc123'),
        );
    }

    public function test_demo_login_validation(): void
    {
        self::basePanel()->demoLogin('Quản trị', 'a@example.com', 'x')->check();

        $six = self::basePanel();
        for ($i = 0; $i < 6; $i++) {
            $six->demoLogin("Tài khoản {$i}", "u{$i}@example.com", 'x');
        }
        self::assertPanelFails($six, 'at most 5', 'six demo logins');

        foreach ([
            ['', 'a@example.com', 'x'],
            ['Quản trị', '', 'x'],
            ['Quản trị', 'a@example.com', ''],
        ] as [$label, $email, $password]) {
            self::assertPanelFails(
                self::basePanel()->demoLogin($label, $email, $password),
                'demo login',
                "demoLogin({$label}, {$email})",
            );
        }
    }

    public function test_password_reset_boot_checks(): void
    {
        $cases = [
            'ttl' => [
                self::basePanel()->passwordReset(PasswordReset::make()->ttlMinutes(10)),
                'PasswordReset TTLMinutes(10) must be 15 to 120',
            ],
            'length' => [
                self::basePanel()->passwordReset(PasswordReset::make()->minPasswordLength(6)),
                'PasswordReset MinPasswordLength(6) must be 8 to 128',
            ],
            'weaker than the profile' => [
                self::basePanel()->profile(Profile::make()->passwordMinLength(14))->passwordReset(PasswordReset::make()->minPasswordLength(10)),
                "below the profile's PasswordMinLength(14)",
            ],
            'base url' => [
                self::basePanel()->passwordReset(PasswordReset::make()->baseUrl('shop.example.com')),
                'must be an absolute http(s) URL',
            ],
            'cluster slug' => [
                self::basePanel()->passwordReset(PasswordReset::make())->cluster('reset-password', 'Đặt lại', Icon::Gear)->resource(CheckCategoryResource::class),
                'the slug `reset-password` is the password reset page\'s',
            ],
        ];
        foreach ($cases as $name => [$panel, $expected]) {
            self::assertPanelFails($panel, $expected, $name);
        }

        config()->set('app.key', 'base64:short');
        self::assertPanelFails(self::basePanel()->passwordReset(PasswordReset::make()), 'shorter than 32 characters', 'short APP_KEY');
        config()->set('app.key', str_repeat('k', 32));
        self::basePanel()->passwordReset(PasswordReset::make())->check();
        // A fresh install has no key yet: the boot goes on so that key:generate can run.
        config()->set('app.key', '');
        self::basePanel()->passwordReset(PasswordReset::make())->check();
        $this->assertTrue(PasswordReset::validBaseUrl('https://shop.example.com/base'));
        $this->assertFalse(PasswordReset::validBaseUrl('https://user@shop.example.com'));
        $this->assertFalse(PasswordReset::validBaseUrl('https://shop.example.com/?a=1'));
    }

    public function test_v112_cluster_boot_checks(): void
    {
        $cases = [
            'empty cluster slug' => [
                self::basePanel()->cluster('', 'Cài đặt', Icon::Gear)->resource(CheckCategoryResource::class),
                'cluster slug `` must use lowercase letters, digits and `-`',
            ],
            'uppercase cluster slug' => [
                self::basePanel()->cluster('CaiDat', 'Cài đặt', Icon::Gear)->resource(CheckCategoryResource::class),
                'cluster slug `CaiDat` must use lowercase letters, digits and `-`',
            ],
            'leading hyphen cluster slug' => [
                self::basePanel()->cluster('-cai-dat', 'Cài đặt', Icon::Gear)->resource(CheckCategoryResource::class),
                'cluster slug `-cai-dat` must use lowercase letters, digits and `-`',
            ],
            'too long cluster slug' => [
                self::basePanel()->cluster(str_repeat('a', 65), 'Cài đặt', Icon::Gear)->resource(CheckCategoryResource::class),
                'must use lowercase letters, digits and `-`',
            ],
            'reserved cluster slug profile even without profile()' => [
                self::basePanel()->cluster('profile', 'Hồ sơ', Icon::User)->resource(CheckCategoryResource::class),
                'cluster slug `profile` is a reserved panel page',
            ],
            'reserved cluster slug login' => [
                self::basePanel()->cluster('login', 'Đăng nhập', Icon::Lock)->resource(CheckCategoryResource::class),
                'cluster slug `login` is a reserved panel page',
            ],
            'reserved cluster slug logout' => [
                self::basePanel()->cluster('logout', 'Đăng xuất', Icon::Lock)->resource(CheckCategoryResource::class),
                'cluster slug `logout` is a reserved panel page',
            ],
            'reserved underscore prefix cluster slug' => [
                self::basePanel()->cluster('_settings', 'Cài đặt', Icon::Gear)->resource(CheckCategoryResource::class),
                'cluster slug `_settings` is reserved',
            ],
            'cluster slug collides with resource before it' => [
                self::basePanel()
                    ->resource(CheckProductResource::class)
                    ->cluster('products', 'Cài đặt', Icon::Gear)
                    ->resource(CheckCategoryResource::class),
                'cluster slug `products` collides with resource `products`',
            ],
            'cluster slug collides with resource inside it' => [
                self::basePanel()->cluster('categories', 'Danh mục', Icon::Tag)->resource(CheckCategoryResource::class),
                'cluster slug `categories` collides with resource `categories`',
            ],
            'duplicate cluster slug' => [
                self::basePanel()
                    ->cluster('cai-dat', 'Cài đặt 1', Icon::Gear)->resource(CheckCategoryResource::class)
                    ->cluster('cai-dat', 'Cài đặt 2', Icon::Gear)->resource(CheckProductResource::class),
                'two clusters use the slug `cai-dat`',
            ],
            'empty cluster at end of panel' => [
                self::basePanel()->cluster('cai-dat', 'Cài đặt', Icon::Gear),
                'cluster `cai-dat` has no resource',
            ],
            'empty cluster closed by navigationGroup' => [
                self::basePanel()->cluster('cai-dat', 'Cài đặt', Icon::Gear)->navigationGroup('Hàng hoá')->resource(CheckCategoryResource::class),
                'cluster `cai-dat` has no resource',
            ],
            'empty cluster closed by another cluster' => [
                self::basePanel()->cluster('mot', 'Một', Icon::Gear)->cluster('hai', 'Hai', Icon::Gear)->resource(CheckCategoryResource::class),
                'cluster `mot` has no resource',
            ],
            'empty cluster with section only' => [
                self::basePanel()->cluster('cai-dat', 'Cài đặt', Icon::Gear)->clusterSection('Trống'),
                'cluster `cai-dat` has no resource',
            ],
            'clusterSection at start of panel' => [
                self::basePanel()->clusterSection('Mồ côi')->resource(CheckCategoryResource::class),
                'ClusterSection("Mồ côi") called outside a cluster',
            ],
            'clusterSection after navigationGroup' => [
                self::basePanel()->navigationGroup('Hàng hoá')->clusterSection('Lạc')->resource(CheckCategoryResource::class),
                'ClusterSection("Lạc") called outside a cluster',
            ],
            'clusterSection after navigationGroup closed a cluster' => [
                self::basePanel()
                    ->cluster('cai-dat', 'Cài đặt', Icon::Gear)->resource(CheckCategoryResource::class)
                    ->navigationGroup('Hàng hoá')
                    ->clusterSection('Lạc')->resource(CheckProductResource::class),
                'ClusterSection("Lạc") called outside a cluster',
            ],
            'empty cluster label' => [
                self::basePanel()->cluster('cai-dat', '   ', Icon::Gear)->resource(CheckCategoryResource::class),
                'cluster `cai-dat` label cannot be empty',
            ],
            'empty cluster section label' => [
                self::basePanel()->cluster('cai-dat', 'Cài đặt', Icon::Gear)->clusterSection(" \t ")->resource(CheckCategoryResource::class),
                'cluster `cai-dat` section label cannot be empty',
            ],
        ];

        foreach ($cases as $name => [$panel, $expected]) {
            self::assertPanelFails($panel, $expected, $name);
        }
    }

    public function test_v113_login_hero_and_context_picker_check_rules(): void
    {
        $url2049 = '/'.str_repeat('a', 2048);

        $cases = [
            'login_hero and login_scene together' => [
                self::basePanel()->loginScene()->loginHero(LoginHero::make('/anh/dang-nhap.svg')),
                'cannot combine LoginHero(..) with LoginScene()',
            ],
            'null login_hero' => [
                self::basePanel()->loginHero(null),
                'LoginHero(..) requires non-null',
            ],
            'login_hero protocol-relative url' => [
                self::basePanel()->loginHero(LoginHero::make('//evil.example/hero.svg')),
                'LoginHero image_url',
            ],
            'login_hero relative without leading slash' => [
                self::basePanel()->loginHero(LoginHero::make('anh/hero.svg')),
                'LoginHero image_url',
            ],
            'login_hero backslash url' => [
                self::basePanel()->loginHero(LoginHero::make('/anh\\hero.svg')),
                'LoginHero image_url',
            ],
            'login_hero whitespace url' => [
                self::basePanel()->loginHero(LoginHero::make('/anh/dang nhap.svg')),
                'LoginHero image_url',
            ],
            'login_hero oversized url' => [
                self::basePanel()->loginHero(LoginHero::make($url2049)),
                'LoginHero image_url',
            ],
            'login_hero empty label' => [
                self::basePanel()->loginHero(LoginHero::make('/anh/hero.svg')->label('   ')),
                'LoginHero label must be 1 to 40 characters',
            ],
            'login_hero label too long' => [
                self::basePanel()->loginHero(LoginHero::make('/anh/hero.svg')->label(str_repeat('đ', 41))),
                'LoginHero label must be 1 to 40 characters',
            ],
            'login_hero empty title' => [
                self::basePanel()->loginHero(LoginHero::make('/anh/hero.svg')->title('')),
                'LoginHero title must be 1 to 120 characters',
            ],
            'login_hero title too long' => [
                self::basePanel()->loginHero(LoginHero::make('/anh/hero.svg')->title(str_repeat('đ', 121))),
                'LoginHero title must be 1 to 120 characters',
            ],
            'login_hero empty text' => [
                self::basePanel()->loginHero(LoginHero::make('/anh/hero.svg')->text("\t")),
                'LoginHero text must be 1 to 240 characters',
            ],
            'login_hero text too long' => [
                self::basePanel()->loginHero(LoginHero::make('/anh/hero.svg')->text(str_repeat('đ', 241))),
                'LoginHero text must be 1 to 240 characters',
            ],
            'null context_picker' => [
                self::basePanel()->contextPicker(null),
                'ContextPicker(..) requires non-null',
            ],
            'context_picker empty label' => [
                self::basePanel()->contextPicker(ContextPicker::make(' ', '/quan-ly/_don-vi')),
                'ContextPicker label must be 1 to 40 characters',
            ],
            'context_picker label too long' => [
                self::basePanel()->contextPicker(ContextPicker::make(str_repeat('đ', 41), '/quan-ly/_don-vi')),
                'ContextPicker label must be 1 to 40 characters',
            ],
            'context_picker unsafe endpoint' => [
                self::basePanel()->contextPicker(ContextPicker::make('Đơn vị làm việc', 'https://evil.example/ctx')),
                'ContextPicker endpoint',
            ],
            'context_picker oversized endpoint' => [
                self::basePanel()->contextPicker(ContextPicker::make('Đơn vị làm việc', $url2049)),
                'ContextPicker endpoint',
            ],
        ];

        foreach ($cases as $name => [$panel, $expected]) {
            self::assertPanelFails($panel, $expected, $name);
        }

        self::basePanel()
            ->compactTopbar()
            ->loginHero(
                LoginHero::make('/anh/dang-nhap.svg')
                    ->label(str_repeat('đ', 40))
                    ->title(str_repeat('đ', 120))
                    ->text(str_repeat('đ', 240)),
            )
            ->contextPicker(ContextPicker::make(str_repeat('đ', 40), '/quan-ly/_don-vi-lam-viec'))
            ->check();

        $this->addToAssertionCount(1);
    }

    private static function basePanel(): Panel
    {
        return Panel::make('admin')->access(static fn (): bool => true);
    }

    private static function assertPanelFails(Panel $panel, string $expectedSubstring, string $caseName): void
    {
        self::assertClosureFails(static fn () => $panel->check(), $expectedSubstring, $caseName);
    }

    private static function assertClosureFails(callable $callback, string $expectedSubstring, string $caseName): void
    {
        try {
            $callback();
            self::fail("Expected PanelConfigurationException for case [{$caseName}] containing [{$expectedSubstring}]");
        } catch (PanelConfigurationException $e) {
            self::assertStringContainsString(
                $expectedSubstring,
                $e->getMessage(),
                "Case [{$caseName}] got unexpected message: {$e->getMessage()}",
            );
        }
    }
}

final class CheckCategoryModel extends Model
{
    protected $table = 'check_categories';
}

final class CheckProductModel extends Model
{
    protected $table = 'check_products';

    protected $hidden = ['internal_note'];

    /** @return BelongsTo<CheckCategoryModel, $this> */
    public function category(): BelongsTo
    {
        return $this->belongsTo(CheckCategoryModel::class, 'category_id');
    }
}

final class CheckComboModel extends Model
{
    protected $table = 'check_combos';

    /** @return BelongsToMany<CheckCategoryModel, $this> */
    public function tags(): BelongsToMany
    {
        return $this->belongsToMany(CheckCategoryModel::class, 'check_combo_tag');
    }
}

final class CheckUnregisteredTagModel extends Model
{
    protected $table = 'check_unregistered_tags';
}

final class CheckUnpoliciedModel extends Model
{
    protected $table = 'check_unpolicied';
}

final class CheckAllowAllPolicy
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

final class CheckIncompletePolicy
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
}

abstract class CheckBaseTableResource extends Resource
{
    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name'));
    }
}

final class CheckCategoryResource extends CheckBaseTableResource
{
    protected static string $model = CheckCategoryModel::class;

    protected static ?string $slug = 'categories';

    public static function query(Authenticatable $user): Builder
    {
        return CheckCategoryModel::query();
    }
}

final class CheckProductResource extends CheckBaseTableResource
{
    protected static string $model = CheckProductModel::class;

    protected static ?string $slug = 'products';

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
    }
}

final class CheckValidComboResource extends CheckBaseTableResource
{
    protected static string $model = CheckComboModel::class;

    protected static ?string $slug = 'combos';

    public static function query(Authenticatable $user): Builder
    {
        return CheckComboModel::query();
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('name'))
            ->field(MultiSelect::make('tag_ids')->belongsToMany('tags', 'name'));
    }

    public static function relations(): array
    {
        return [
            BelongsToManyRelation::make('tags', 'tags', CheckCategoryResource::class, 'name'),
        ];
    }
}

final class CheckMismatchedBelongsToManyComboResource extends CheckBaseTableResource
{
    protected static string $model = CheckComboModel::class;

    protected static ?string $slug = 'combos';

    public static function query(Authenticatable $user): Builder
    {
        return CheckComboModel::query();
    }

    public static function relations(): array
    {
        return [
            BelongsToManyRelation::make('tags', 'tags', CheckProductResource::class, 'name'),
        ];
    }
}

final class CheckConfigurableProductResource extends Resource
{
    /** @var (callable(Table): Table)|null */
    public static $tableHook = null;

    /** @var (callable(Form): Form)|null */
    public static $formHook = null;

    /** @var (callable(Infolist): Infolist)|null */
    public static $infolistHook = null;

    /** @var (callable(): list<Action>)|null */
    public static $headerActionsHook = null;

    /** @var (callable(): list<RelationManager>)|null */
    public static $relationsHook = null;

    protected static string $model = CheckProductModel::class;

    protected static ?string $slug = 'products';

    public static function resetHooks(): void
    {
        self::$tableHook = null;
        self::$formHook = null;
        self::$infolistHook = null;
        self::$headerActionsHook = null;
        self::$relationsHook = null;
    }

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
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

        return $infolist;
    }

    public static function headerActions(): array
    {
        if (self::$headerActionsHook !== null) {
            return (self::$headerActionsHook)();
        }

        return [];
    }

    public static function relations(): array
    {
        if (self::$relationsHook !== null) {
            return (self::$relationsHook)();
        }

        return [];
    }
}

final class CheckEmptyTableResource extends Resource
{
    protected static string $model = CheckProductModel::class;

    protected static ?string $slug = 'empty-table';

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
    }
}

final class CheckEmptyFormResource extends CheckBaseTableResource
{
    protected static string $model = CheckProductModel::class;

    protected static ?string $slug = 'empty-form';

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
    }

    public static function form(Form $form): Form
    {
        return $form;
    }
}

final class CheckCsvNoFormResource extends Resource
{
    protected static string $model = CheckProductModel::class;

    protected static ?string $slug = 'csv-no-form';

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name'))
            ->importCsv(
                CsvImport::make()
                    ->canImport(static fn (): bool => true)
                    ->column('name', 'Tên'),
            );
    }
}

final class CheckBadSlugResource extends CheckBaseTableResource
{
    protected static string $model = CheckProductModel::class;

    protected static ?string $slug = 'Products';

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
    }
}

final class CheckDuplicateSlugProductResource extends CheckBaseTableResource
{
    protected static string $model = CheckProductModel::class;

    protected static ?string $slug = 'categories';

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
    }
}

final class CheckProfileSlugResource extends CheckBaseTableResource
{
    protected static string $model = CheckProductModel::class;

    protected static ?string $slug = 'profile';

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
    }
}

final class CheckDuplicateModelResource extends CheckBaseTableResource
{
    protected static string $model = CheckProductModel::class;

    protected static ?string $slug = 'items';

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
    }
}

final class CheckMissingPolicyResource extends CheckBaseTableResource
{
    protected static string $model = CheckUnpoliciedModel::class;

    protected static ?string $slug = 'unpolicied';

    public static function query(Authenticatable $user): Builder
    {
        return CheckUnpoliciedModel::query();
    }
}

final class CheckIncompletePolicyResource extends CheckBaseTableResource
{
    protected static string $model = CheckProductModel::class;

    protected static ?string $slug = 'incomplete';

    protected static ?string $policy = CheckIncompletePolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
    }
}

final class CheckBadSearchIdentifierResource extends CheckBaseTableResource
{
    protected static string $model = CheckProductModel::class;

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
    }

    public static function globallySearchableColumns(): array
    {
        return ['odd-name'];
    }
}

final class CheckDuplicateSearchColumnResource extends CheckBaseTableResource
{
    protected static string $model = CheckProductModel::class;

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
    }

    public static function globallySearchableColumns(): array
    {
        return ['name', 'name'];
    }
}

final class CheckSensitiveSearchColumnResource extends CheckBaseTableResource
{
    protected static string $model = CheckProductModel::class;

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
    }

    public static function globallySearchableColumns(): array
    {
        return ['name', 'api_token'];
    }
}

final class CheckHiddenSearchColumnResource extends CheckBaseTableResource
{
    protected static string $model = CheckProductModel::class;

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
    }

    public static function globallySearchableColumns(): array
    {
        return ['internal_note'];
    }
}
