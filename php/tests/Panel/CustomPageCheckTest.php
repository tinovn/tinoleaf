<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Panel;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Auth\User;
use Tinoleaf\Actions\ActionOutcome;
use Tinoleaf\Actions\HeaderAction;
use Tinoleaf\Exceptions\PanelConfigurationException;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\Textarea;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Forms\Section;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Infolists\InfolistSection;
use Tinoleaf\Pages\CustomPage;
use Tinoleaf\Pages\PageForm;
use Tinoleaf\Pages\PageFormContext;
use Tinoleaf\Pages\PageTable;
use Tinoleaf\Panel;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\TestCase;
use Tinoleaf\Widgets\Stat;
use Tinoleaf\Widgets\StatsWidget;
use Tinoleaf\Widgets\StatValue;

final class CustomPageCheckTest extends TestCase
{
    public function test_custom_page_boot_checks_enforce_deny_by_default_slugs_readonly_tables_and_sensitive_guards(): void
    {
        $validForm = static fn (Form $form): Form => $form->section(
            Section::make('Ghi chú ca')
                ->columns(2)
                ->field(Select::make('shift')->label('Ca trực')->options(['morning' => 'Ca sáng', 'evening' => 'Ca tối'])->required())
                ->field(Textarea::make('note')->label('Nội dung bàn giao')->rows(3)->maxLength(500)->required()),
        );

        $basePanel = static fn (): Panel => Panel::make('admin')
            ->access(static fn (Authenticatable $u): bool => true)
            ->resource(CpCheckCategoryResource::class)
            ->resource(CpCheckAccountResource::class);

        $cases = [
            'missing canAccess fails boot' => [
                $basePanel()->customPage(CustomPage::make('shift-ops', 'Vận hành ca')),
                'missing canAccess',
            ],
            'PageForm with save and missing canSave fails boot' => [
                $basePanel()->customPage(
                    CustomPage::make('shift-ops', 'Vận hành ca')
                        ->canAccess(static fn (Authenticatable $u): bool => true)
                        ->form(
                            PageForm::make('handover-note', 'Sổ bàn giao ca')
                                ->form($validForm)
                                ->save(static fn (PageFormContext $ctx, array $data): ActionOutcome => ActionOutcome::success('Đã lưu')),
                        ),
                ),
                'save(..) configured without canSave(..)',
            ],
            'headerAction missing canRun fails boot' => [
                $basePanel()->customPage(
                    CustomPage::make('shift-ops', 'Vận hành ca')
                        ->canAccess(static fn (Authenticatable $u): bool => true)
                        ->headerAction(
                            HeaderAction::make('ping-kitchen', 'Nhắc bếp')
                                ->handle(static fn (): ActionOutcome => ActionOutcome::success('Đã nhắc')),
                        ),
                ),
                'missing canRun',
            ],
            'reserved underscore slug fails boot' => [
                $basePanel()->customPage(
                    CustomPage::make('_internal', 'Nội bộ')->canAccess(static fn (Authenticatable $u): bool => true),
                ),
                'reserved',
            ],
            'reserved profile slug fails boot' => [
                $basePanel()->customPage(
                    CustomPage::make('profile', 'Hồ sơ')->canAccess(static fn (Authenticatable $u): bool => true),
                ),
                'reserved',
            ],
            'slug collision with resource fails boot' => [
                $basePanel()->customPage(
                    CustomPage::make('categories', 'Danh mục')->canAccess(static fn (Authenticatable $u): bool => true),
                ),
                'collides with resource',
            ],
            'slug collision with cluster fails boot' => [
                $basePanel()
                    ->cluster('van-hanh', 'Vận hành', Icon::Activity)
                    ->customPage(CustomPage::make('van-hanh', 'Vận hành')->canAccess(static fn (Authenticatable $u): bool => true)),
                'collides with custom page',
            ],
            'duplicate block IDs fail boot' => [
                $basePanel()->customPage(
                    CustomPage::make('shift-ops', 'Vận hành ca')
                        ->canAccess(static fn (Authenticatable $u): bool => true)
                        ->form(PageForm::make('dup', 'Một')->form($validForm))
                        ->form(PageForm::make('dup', 'Hai')->form($validForm)),
                ),
                'two blocks use the id `dup`',
            ],
            'duplicate widget ID across dashboard and custom page fails boot' => [
                $basePanel()
                    ->widget(StatsWidget::make('shared-kpi')->stat(Stat::number('A', static fn (): StatValue => StatValue::of(1))))
                    ->customPage(
                        CustomPage::make('shift-ops', 'Vận hành ca')
                            ->canAccess(static fn (Authenticatable $u): bool => true)
                            ->widgets('kpis', [
                                StatsWidget::make('shared-kpi')->stat(Stat::number('B', static fn (): StatValue => StatValue::of(2))),
                            ]),
                    ),
                'two widgets use the id `shared-kpi`',
            ],
            'PageTable targeting unregistered resource fails boot' => [
                $basePanel()->customPage(
                    CustomPage::make('shift-ops', 'Vận hành ca')
                        ->canAccess(static fn (Authenticatable $u): bool => true)
                        ->table(
                            PageTable::make('orphans', 'Mục rời', CpCheckOrphanResource::class)
                                ->table(static fn (Table $t): Table => $t->column(TextColumn::make('name')->label('Tên'))),
                        ),
                ),
                'not registered in this panel',
            ],
            'PageTable with deleteAction fails boot' => [
                $basePanel()->customPage(
                    CustomPage::make('shift-ops', 'Vận hành ca')
                        ->canAccess(static fn (Authenticatable $u): bool => true)
                        ->table(
                            PageTable::make('cats', 'Danh mục', CpCheckCategoryResource::class)
                                ->table(static fn (Table $t): Table => $t->column(TextColumn::make('name'))->deleteAction()),
                        ),
                ),
                'read-only',
            ],
            'PageTable exposing sensitive credential/hidden column fails boot' => [
                $basePanel()->customPage(
                    CustomPage::make('shift-ops', 'Vận hành ca')
                        ->canAccess(static fn (Authenticatable $u): bool => true)
                        ->table(
                            PageTable::make('accounts', 'Tài khoản', CpCheckAccountResource::class)
                                ->table(static fn (Table $t): Table => $t->column(TextColumn::make('password')->label('Mật khẩu'))),
                        ),
                ),
                'sensitive',
            ],
            'PageForm exposing sensitive credential field fails boot' => [
                $basePanel()->customPage(
                    CustomPage::make('shift-ops', 'Vận hành ca')
                        ->canAccess(static fn (Authenticatable $u): bool => true)
                        ->form(
                            PageForm::make('secrets', 'Khoá bí mật')
                                ->form(static fn (Form $f): Form => $f->section(
                                    Section::make('Khoá')->field(TextInput::make('api_token')->label('API Token')),
                                )),
                        ),
                ),
                'sensitive',
            ],
        ];

        foreach ($cases as $label => [$badPanel, $expectedSubstring]) {
            try {
                $badPanel->check();
                $this->fail("Expected PanelConfigurationException for case: {$label}");
            } catch (PanelConfigurationException $e) {
                $this->assertStringContainsString($expectedSubstring, $e->getMessage(), "Case failed: {$label}");
            }
        }

        // Valid custom page passes Panel::check() cleanly twice without touching DB.
        $good = $basePanel()->customPage(
            CustomPage::make('shift-ops', 'Vận hành ca')
                ->icon(Icon::Activity)
                ->description('Đơn cần xử lý ngay trong ca và sổ bàn giao giữa các ca trực.')
                ->canAccess(static fn (Authenticatable $u): bool => true)
                ->headerAction(
                    HeaderAction::make('ping-kitchen', 'Nhắc bếp nhận đơn')
                        ->canRun(static fn (Authenticatable $u): bool => true)
                        ->handle(static fn (): ActionOutcome => ActionOutcome::success('Đã gửi nhắc nhở tới quầy bếp')),
                )
                ->widgets('shift-kpis', [
                    StatsWidget::make('shift-summary')->stat(Stat::number('Đơn mới', static fn (): StatValue => StatValue::of(3))),
                ])
                ->table(
                    PageTable::make('cats', 'Danh mục', CpCheckCategoryResource::class)
                        ->table(static fn (Table $t): Table => $t->column(TextColumn::make('name')->label('Tên'))->viewAction()->perPage(10)),
                )
                ->form(
                    PageForm::make('handover-note', 'Sổ bàn giao ca')
                        ->submitLabel('Lưu bàn giao')
                        ->canSave(static fn (Authenticatable $u): bool => true)
                        ->form($validForm)
                        ->save(static fn (PageFormContext $ctx, array $data): ActionOutcome => ActionOutcome::success('Đã lưu')),
                ),
        );

        $good->check();
        $good->check();
    }
}

final class CpCheckCategoryModel extends Model
{
    protected $table = 'cp_check_categories';

    protected $guarded = [];
}

final class CpCheckOrphanModel extends Model
{
    protected $table = 'cp_check_orphans';

    protected $guarded = [];
}

final class CpCheckAccountModel extends User
{
    protected $table = 'cp_check_accounts';

    protected $hidden = ['password', 'remember_token'];
}

final class CpCheckAllowAllPolicy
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

final class CpCheckCategoryResource extends Resource
{
    protected static string $model = CpCheckCategoryModel::class;

    protected static ?string $policy = CpCheckAllowAllPolicy::class;

    protected static ?string $slug = 'categories';

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->section(InfolistSection::make('Thông tin')->entry(TextEntry::make('name')->label('Tên')));
    }

    public static function query(Authenticatable $user): Builder
    {
        return CpCheckCategoryModel::query();
    }
}

final class CpCheckOrphanResource extends Resource
{
    protected static string $model = CpCheckOrphanModel::class;

    protected static ?string $policy = CpCheckAllowAllPolicy::class;

    protected static ?string $slug = 'orphans';

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }

    public static function query(Authenticatable $user): Builder
    {
        return CpCheckOrphanModel::query();
    }
}

final class CpCheckAccountResource extends Resource
{
    protected static string $model = CpCheckAccountModel::class;

    protected static ?string $policy = CpCheckAllowAllPolicy::class;

    protected static ?string $slug = 'accounts';

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('email')->label('Email'));
    }

    public static function query(Authenticatable $user): Builder
    {
        return CpCheckAccountModel::query();
    }
}
