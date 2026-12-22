<?php

declare(strict_types=1);

namespace App\Tinoleaf\Admin\Resources;

use App\Models\Customer;
use App\Models\User;
use App\Policies\CustomerPolicy;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Validation\Rule;
use Tinoleaf\Actions\Action;
use Tinoleaf\Actions\ActionContext;
use Tinoleaf\Actions\ActionOutcome;
use Tinoleaf\Forms\Components\Radio;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Infolists\Entries\BadgeEntry;
use Tinoleaf\Infolists\Entries\DateEntry;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Infolists\InfolistSection;
use Tinoleaf\Relations\HasManyRelation;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\BadgeColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\CsvExport;
use Tinoleaf\Tables\Filters\SelectFilter;
use Tinoleaf\Tables\SortDirection;
use Tinoleaf\Tables\Table;

final class CustomerResource extends Resource
{
    protected static string $model = Customer::class;

    protected static ?string $slug = 'customers';

    protected static Icon $icon = Icon::Users;

    protected static string $label = 'khách hàng';

    protected static string $pluralLabel = 'Khách hàng';

    /**
     * @var list<array{value: string, label: string, color: Color}>
     */
    private const array TIERS = [
        ['value' => 'vip', 'label' => 'Thân thiết', 'color' => Color::Success],
        ['value' => 'new', 'label' => 'Mới', 'color' => Color::Info],
        ['value' => 'regular', 'label' => 'Thường', 'color' => Color::Neutral],
    ];

    public static function query(Authenticatable $user): Builder
    {
        return Customer::query();
    }

    // docs:start customer-table

    public static function table(Table $table): Table
    {
        $tierColumn = BadgeColumn::make('tier')->label('Hạng');
        $tierFilter = SelectFilter::make('tier')->label('Hạng');
        foreach (self::TIERS as $tier) {
            $tierColumn->option($tier['value'], $tier['label'], $tier['color']);
            $tierFilter->option($tier['value'], $tier['label']);
        }

        return $table
            ->column(
                TextColumn::make('name')
                    ->label('Khách')
                    ->description('email')
                    ->searchable()
                    ->sortable(),
            )
            ->column(
                TextColumn::make('phone')
                    ->label('Điện thoại')
                    ->mono()
                    ->maskVnPhone(),
            )
            ->column(
                TextColumn::make('id_card')
                    ->label('Số căn cước')
                    ->mono()
                    ->maskVnId(),
            )
            ->column($tierColumn)
            ->filter($tierFilter->chips())
            ->defaultSort('name', SortDirection::Asc)
            ->quickView()
            ->viewAction()
            ->editAction()
            ->deleteAction()
            ->bulkDeleteAction()
            ->exportCsv(
                CsvExport::make()
                    ->filename('khach-hang.csv')
                    ->canExport([CustomerPolicy::class, 'viewAny'])
                    ->canExportUnmasked(static fn (User $user): bool => $user->is_admin),
            );
    }

    // docs:end

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('name')->label('Tên')->required())
            ->field(TextInput::make('email')->label('Email')->email()->required())
            ->field(TextInput::make('phone')->label('Điện thoại')->vnPhone())
            ->field(TextInput::make('tax_code')->label('Mã số thuế')->mono()->vnTaxCode())
            ->field(TextInput::make('id_card')->label('Số căn cước')->mono()->vnIdCard())
            ->field(
                Radio::make('tier')
                    ->label('Hạng khách hàng')
                    ->optionWithDescription('regular', 'Thường', 'Tích điểm cơ bản 1%')
                    ->optionWithDescription('vip', 'Thân thiết', 'Ưu đãi sinh nhật và miễn phí giao gần')
                    ->optionWithDescription('new', 'Mới', 'Khách vừa đăng ký trong 30 ngày')
                    ->cards()
                    ->required(),
            );
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        $tierEntry = BadgeEntry::make('tier')->label('Hạng');
        foreach (self::TIERS as $tier) {
            $tierEntry->option($tier['value'], $tier['label'], $tier['color']);
        }

        return $infolist
            ->columns(2)
            ->section(
                InfolistSection::make('Hồ sơ khách hàng')
                    ->columns(2)
                    ->entry(TextEntry::make('name')->label('Tên'))
                    ->entry(TextEntry::make('email')->label('Email')->copyable())
                    ->entry(TextEntry::make('phone')->label('Điện thoại')->mono()->placeholder('Chưa có'))
                    ->entry(TextEntry::make('tax_code')->label('Mã số thuế')->mono()->placeholder('Chưa có'))
                    ->entry($tierEntry),
            )
            ->section(
                InfolistSection::make('Thời gian')
                    ->aside()
                    ->entry(DateEntry::make('created_at')->label('Ngày tạo')),
            );
    }

    public static function globallySearchableColumns(): array
    {
        return ['name', 'email'];
    }

    public static function globalSearchSubtitle(Model $record): ?string
    {
        /** @var Customer $record */
        return $record->email;
    }

    public static function headerActions(): array
    {
        return [
            self::upgradeVipAction(),
        ];
    }

    public static function upgradeVipAction(): Action
    {
        return Action::make('upgrade-vip', 'Nâng hạng Thân thiết')
            ->icon(Icon::Crown)
            ->color(Color::Success)
            ->confirm('Nâng hạng khách hàng?', 'Khách sẽ chuyển sang hạng Thân thiết.')
            ->canRun(static function (User $user, Customer $customer): bool {
                $policy = new CustomerPolicy;

                return $policy->update($user, $customer) && $customer->tier !== 'vip';
            })
            ->handle(static function (ActionContext $ctx, Customer $customer): ActionOutcome {
                $customer->forceFill(['tier' => 'vip'])->save();

                return ActionOutcome::success('Đã nâng hạng Thân thiết.');
            });
    }

    // docs:start customer-orders-view-only

    public static function relations(): array
    {
        return [
            HasManyRelation::make('orders', OrderResource::class, 'customer_id')
                ->title('Đơn hàng của khách')
                ->hiddenOnEdit()
                ->allowOnView()
                ->form(static fn (Form $form): Form => OrderResource::customerOrderForm($form)),
        ];
    }

    // docs:end

    public static function rules(?Model $record = null): array
    {
        $emailUnique = Rule::unique('customers', 'email');
        if ($record !== null) {
            $emailUnique = $emailUnique->ignore($record->getKey());
        }

        return [
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'max:255', 'email', $emailUnique],
            'phone' => ['nullable', 'string', 'max:255'],
            'tax_code' => ['nullable', 'string', 'max:255'],
            'id_card' => ['nullable', 'string', 'max:255'],
            'tier' => ['required', 'string', Rule::in(['vip', 'new', 'regular'])],
        ];
    }
}
