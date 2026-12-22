<?php

declare(strict_types=1);

namespace App\Tinoleaf\Admin\Resources;

use App\Models\Customer;
use App\Models\Order;
use App\Models\User;
use App\Policies\CustomerPolicy;
use App\Policies\OrderPolicy;
use App\Providers\AdminPanelProvider;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\Rule;
use Throwable;
use Tinoleaf\Actions\Action;
use Tinoleaf\Actions\ActionContext;
use Tinoleaf\Actions\ActionOutcome;
use Tinoleaf\Actions\BulkAction;
use Tinoleaf\Forms\Components\DateTimePicker;
use Tinoleaf\Forms\Components\MoneyInput;
use Tinoleaf\Forms\Components\NumberInput;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\Textarea;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Components\Toggle;
use Tinoleaf\Forms\Condition;
use Tinoleaf\Forms\Form;
use Tinoleaf\Forms\Section;
use Tinoleaf\Infolists\Entries\BadgeEntry;
use Tinoleaf\Infolists\Entries\DateEntry;
use Tinoleaf\Infolists\Entries\MoneyEntry;
use Tinoleaf\Infolists\Entries\NumberEntry;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Infolists\InfolistSection;
use Tinoleaf\Notifications\PanelNotification;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Breakpoint;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\NotificationStatus;
use Tinoleaf\Tables\Columns\BadgeColumn;
use Tinoleaf\Tables\Columns\DateColumn;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\NumberColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\CsvExport;
use Tinoleaf\Tables\Filters\AdvancedFilterField;
use Tinoleaf\Tables\Filters\DateRangeFilter;
use Tinoleaf\Tables\Filters\SelectFilter;
use Tinoleaf\Tables\SortDirection;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tables\TableTab;
use Tinoleaf\Tinoleaf;
use Tinoleaf\Widgets\ChartData;
use Tinoleaf\Widgets\ChartSeries;
use Tinoleaf\Widgets\ChartWidget;
use Tinoleaf\Widgets\ListKpi;
use Tinoleaf\Widgets\ListKpis;
use Tinoleaf\Widgets\ListKpiValue;
use Tinoleaf\Widgets\WidgetContext;

final class OrderResource extends Resource
{
    protected static string $model = Order::class;

    protected static ?string $slug = 'orders';

    protected static Icon $icon = Icon::Clipboard;

    protected static string $label = 'đơn hàng';

    protected static string $pluralLabel = 'Đơn hàng';

    // docs:start order-badge

    /**
     * @var list<array{value: string, label: string, color: Color}>
     */
    private const array STATUSES = [
        ['value' => Order::STATUS_NEW, 'label' => 'Chờ xử lý', 'color' => Color::Warning],
        ['value' => Order::STATUS_SHIP, 'label' => 'Đang giao', 'color' => Color::Info],
        ['value' => Order::STATUS_PAID, 'label' => 'Đã thanh toán', 'color' => Color::Success],
        ['value' => Order::STATUS_CANCEL, 'label' => 'Đã huỷ', 'color' => Color::Neutral],
        ['value' => Order::STATUS_REFUND, 'label' => 'Hoàn tiền', 'color' => Color::Danger],
    ];

    public static function statusBadge(): BadgeColumn
    {
        $column = BadgeColumn::make('status')->label('Trạng thái');
        foreach (self::STATUSES as $status) {
            $column->option($status['value'], $status['label'], $status['color']);
        }

        return $column;
    }

    // docs:end

    public static function query(Authenticatable $user): Builder
    {
        return Order::query();
    }

    public static function table(Table $table): Table
    {
        $statusFilter = SelectFilter::make('status')->label('Trạng thái');
        foreach (self::STATUSES as $status) {
            $statusFilter->option($status['value'], $status['label']);
        }

        // docs:start order-table-customizable
        return $table
            ->customizable()
            // docs:start order-shortcuts-tabs
            ->savedViews()
            ->tabs([
                TableTab::all('Tất cả')->badge(),
                TableTab::make('pending', 'Chờ xử lý')
                    ->query(static fn (Builder $q, Authenticatable $user): Builder => $q->where('orders.status', Order::STATUS_NEW))
                    ->badge()
                    ->badgeColor(Color::Warning),
                TableTab::make('shipping', 'Đang giao')
                    ->query(static fn (Builder $q, Authenticatable $user): Builder => $q->where('orders.status', Order::STATUS_SHIP))
                    ->badge()
                    ->badgeColor(Color::Info),
                TableTab::make('cancelled', 'Đã huỷ')
                    ->query(static fn (Builder $q, Authenticatable $user): Builder => $q->where('orders.status', Order::STATUS_CANCEL)),
            ])
            // docs:end
            // docs:start order-table-columns
            // docs:start order-code-link
            ->column(
                TextColumn::make('code')
                    ->label('Đơn')
                    ->mono()
                    ->searchable()
                    ->sortable()
                    ->url(static fn (Order $order): string => AdminPanelProvider::adminPath()."/orders/{$order->id}"),
            )
            // docs:end
            ->column(
                TextColumn::make('customer_id')
                    ->label('Khách hàng')
                    ->belongsTo(Customer::class, 'name')
                    ->sortable()
                    ->searchable(),
            )
            ->column(
                NumberColumn::make('items_count')
                    ->label('Số món')
                    ->suffix('món')
                    ->hideBelow(Breakpoint::Md),
            )
            // docs:start order-column-summaries
            ->column(
                MoneyColumn::make('total')
                    ->label('Tổng')
                    ->sortable()
                    ->editable()
                    ->sum()
                    ->avg(),
            )
            // docs:end
            ->column(self::statusBadge()->editable())
            ->column(DateColumn::make('placed_at')->label('Lúc đặt')->sortable())
            ->column(TextColumn::make('note')->label('Ghi chú')->limit(40))
            // docs:end
            ->defaultHidden('note')
            // docs:end
            // docs:start order-advanced-filters
            ->filter($statusFilter)
            ->filter(DateRangeFilter::make('placed_at')->label('Ngày đặt')->presets())
            ->advancedFilters()
            ->advancedFilterField(AdvancedFilterField::text('note')->label('Ghi chú'))
            // docs:end
            ->defaultSort('placed_at', SortDirection::Desc)
            ->viewAction()
            ->action(self::confirmOrderAction())
            ->action(self::cancelOrderAction())
            ->action(self::viewCustomerAction())
            ->editAction()
            ->deleteAction()
            ->bulkAction(self::markPaidAction())
            ->bulkDeleteAction()
            ->exportCsv(
                CsvExport::make()
                    ->filename('don-hang.csv')
                    ->canExport([OrderPolicy::class, 'viewAny']),
            );
    }

    public static function form(Form $form): Form
    {
        $statusSelect = Select::make('status')->label('Trạng thái');
        foreach (self::STATUSES as $status) {
            $statusSelect->option($status['value'], $status['label']);
        }

        return $form
            ->section(
                Section::make('Đơn hàng')
                    ->field(TextInput::make('code')->label('Mã đơn')->mono()->required())
                    ->field(
                        Select::make('customer_id')
                            ->label('Khách')
                            ->relationship(Customer::class, 'name')
                            ->searchable()
                            ->hint('Để trống nếu là khách vãng lai.'),
                    )
                    ->field($statusSelect->required())
                    ->field(DateTimePicker::make('placed_at')->label('Đặt lúc')->lunar()->required())
                    ->field(Textarea::make('note')->label('Ghi chú')->rows(3)),
            )
            ->section(
                Section::make('Tiền')
                    ->aside()
                    ->field(NumberInput::make('items_count')->label('Số món')->min(1)->required())
                    ->field(
                        MoneyInput::make('total')
                            ->label('Tổng')
                            ->inWords()
                            ->required()
                            ->disabledWhen(Condition::in('status', [
                                Order::STATUS_CANCEL,
                                Order::STATUS_REFUND,
                            ])),
                    ),
            );
    }

    /**
     * Order form used inside CustomerResource's HasManyRelation: the server binds customer_id automatically.
     */
    public static function customerOrderForm(Form $form): Form
    {
        $statusSelect = Select::make('status')->label('Trạng thái');
        foreach (self::STATUSES as $status) {
            $statusSelect->option($status['value'], $status['label']);
        }

        return $form
            ->field(TextInput::make('code')->label('Mã đơn')->mono()->required())
            ->field($statusSelect->required())
            ->field(DateTimePicker::make('placed_at')->label('Đặt lúc')->required())
            ->field(NumberInput::make('items_count')->label('Số món')->min(1)->required())
            ->field(MoneyInput::make('total')->label('Tổng')->required());
    }

    // docs:start order-infolist

    public static function infolist(Infolist $infolist): Infolist
    {
        $statusEntry = BadgeEntry::make('status')->label('Trạng thái');
        foreach (self::STATUSES as $status) {
            $statusEntry->option($status['value'], $status['label'], $status['color']);
        }

        return $infolist
            ->columns(2)
            ->section(
                InfolistSection::make('Thông tin đơn hàng')
                    ->columns(2)
                    ->entry(TextEntry::make('code')->label('Mã đơn')->mono()->copyable())
                    ->entry(
                        TextEntry::make('customer_id')
                            ->label('Khách hàng')
                            ->relationship(Customer::class, 'name')
                            ->placeholder('Khách vãng lai'),
                    )
                    ->entry($statusEntry)
                    ->entry(DateEntry::make('placed_at')->label('Đặt lúc')->lunar())
                    ->entry(
                        TextEntry::make('note')
                            ->label('Ghi chú')
                            ->placeholder('Không có')
                            ->columnSpanFull(),
                    ),
            )
            ->section(
                InfolistSection::make('Giá trị đơn')
                    ->aside()
                    ->entry(NumberEntry::make('items_count')->label('Số món')->suffix('món'))
                    ->entry(MoneyEntry::make('total')->label('Tổng cộng')->inWords()),
            );
    }

    // docs:end

    public static function globallySearchableColumns(): array
    {
        return ['code'];
    }

    public static function globalSearchSubtitle(Model $record): ?string
    {
        /** @var Order $record */
        foreach (self::STATUSES as $status) {
            if ($status['value'] === $record->status) {
                return $status['label'];
            }
        }

        return '';
    }

    public static function headerActions(): array
    {
        return [
            self::confirmOrderAction(),
            self::cancelOrderAction(),
        ];
    }

    // docs:start order-navigation-badge

    public static function navigationBadge(Authenticatable $user): ?int
    {
        return self::query($user)
            ->where('status', Order::STATUS_NEW)
            ->count();
    }

    // docs:end

    public static function rules(?Model $record = null): array
    {
        $codeUnique = Rule::unique('orders', 'code');
        if ($record !== null) {
            $codeUnique = $codeUnique->ignore($record->getKey());
        }

        return [
            'code' => ['required', 'string', 'max:255', $codeUnique],
            'customer_id' => ['nullable', 'integer', 'exists:customers,id'],
            'items_count' => ['required', 'integer', 'min:1', 'max:9007199254740991'],
            'total' => ['required', 'integer', 'min:0', 'max:9007199254740991'],
            'status' => [
                'required',
                'string',
                Rule::in([
                    Order::STATUS_NEW,
                    Order::STATUS_SHIP,
                    Order::STATUS_PAID,
                    Order::STATUS_CANCEL,
                    Order::STATUS_REFUND,
                ]),
            ],
            'note' => ['nullable', 'string', 'max:1000'],
            'placed_at' => ['required', 'date'],
        ];
    }

    // docs:start order-custom-actions

    public static function confirmOrderAction(): Action
    {
        return Action::make('confirm-order', 'Xác nhận & giao')
            ->icon(Icon::Check)
            ->color(Color::Success)
            ->confirm('Xác nhận đơn hàng?', 'Đơn sẽ chuyển sang trạng thái Đang giao.')
            ->canRun(static fn (Authenticatable $user, Order $order): bool => $user instanceof User
                && app(OrderPolicy::class)->update($user, $order)
                && $order->status === Order::STATUS_NEW)
            ->handle(static function (ActionContext $ctx, Order $order): ActionOutcome {
                $order->forceFill(['status' => Order::STATUS_SHIP])->save();

                self::notifyAdmins(
                    PanelNotification::make(
                        NotificationStatus::Success,
                        "Đơn #{$order->code} đã chuyển sang Đang giao",
                    )->href(AdminPanelProvider::adminPath()."/orders/{$order->id}"),
                );

                return ActionOutcome::success("Đã xác nhận đơn #{$order->code}");
            });
    }

    public static function cancelOrderAction(): Action
    {
        return Action::make('cancel-order', 'Huỷ đơn')
            ->icon(Icon::Warning)
            ->color(Color::Danger)
            ->confirm('Huỷ đơn hàng', 'Nhập lý do huỷ đơn tối thiểu 10 ký tự để lưu lịch sử xử lý.')
            ->confirmLabel('Huỷ đơn')
            ->field(
                Textarea::make('reason')
                    ->label('Lý do huỷ')
                    ->required()
                    ->maxLength(500)
                    ->rows(3),
            )
            ->field(Toggle::make('restock')->label('Hoàn tồn kho')->default(true))
            ->rules([
                'reason' => ['required', 'string', 'min:10', 'max:500'],
                'restock' => ['boolean'],
            ])
            ->canRun(static fn (Authenticatable $user, Order $order): bool => $user instanceof User
                && app(OrderPolicy::class)->update($user, $order)
                && $order->status !== Order::STATUS_CANCEL
                && $order->status !== Order::STATUS_REFUND)
            ->handle(static function (ActionContext $ctx, Order $order, array $data = []): ActionOutcome {
                $order->forceFill(['status' => Order::STATUS_CANCEL])->save();

                $reason = is_string($data['reason'] ?? null) ? trim($data['reason']) : '';
                self::notifyAdmins(
                    PanelNotification::make(
                        NotificationStatus::Warning,
                        "Đơn #{$order->code} đã huỷ",
                    )->body($reason)->href(AdminPanelProvider::adminPath()."/orders/{$order->id}"),
                );

                $outcome = ActionOutcome::warning("Đã huỷ đơn #{$order->code}");
                if (($data['restock'] ?? false) === true) {
                    $outcome = $outcome->withBody('Đã ghi nhận hoàn tồn kho cho đơn hàng.');
                }

                return $outcome;
            });
    }

    public static function markPaidAction(): BulkAction
    {
        return BulkAction::make('mark-paid', 'Đánh dấu đã thanh toán')
            ->icon(Icon::Check)
            ->color(Color::Success)
            ->confirm(
                'Đánh dấu đã thanh toán?',
                'Các đơn đang Chờ xử lý hoặc Đang giao sẽ chuyển sang Đã thanh toán.',
            )
            ->canRun(static fn (Authenticatable $user, Order $order): bool => $user instanceof User
                && app(OrderPolicy::class)->update($user, $order)
                && ($order->status === Order::STATUS_NEW || $order->status === Order::STATUS_SHIP))
            ->handle(static function (ActionContext $ctx, Collection $orders): ActionOutcome {
                foreach ($orders as $order) {
                    if ($order instanceof Order) {
                        $order->forceFill(['status' => Order::STATUS_PAID])->save();
                    }
                }

                return ActionOutcome::success(sprintf('Đã đánh dấu %d đơn hàng đã thanh toán', $orders->count()));
            });
    }

    private static function notifyAdmins(PanelNotification $notification): void
    {
        if (! Schema::hasTable(Tinoleaf::NOTIFICATIONS_TABLE)) {
            return;
        }

        try {
            $admins = User::query()->where('is_admin', true)->get();
        } catch (Throwable $e) {
            Log::warning('shop: không tải được danh sách quản trị viên để gửi thông báo', ['error' => $e->getMessage()]);

            return;
        }

        foreach ($admins as $admin) {
            try {
                $notification->send('admin', $admin);
            } catch (Throwable $e) {
                Log::warning('shop: không gửi được thông báo đơn hàng', [
                    'user_id' => $admin->id,
                    'error' => $e->getMessage(),
                ]);
            }
        }
    }

    // docs:end

    // docs:start order-row-link-action

    public static function viewCustomerAction(): Action
    {
        return Action::make('view-customer', 'Xem khách hàng')
            ->icon(Icon::User)
            ->newTab()
            ->canRun(static fn (Authenticatable $user): bool => $user instanceof User && app(CustomerPolicy::class)->viewAny($user))
            ->url(static fn (Order $order): string => $order->customer_id !== null
                ? AdminPanelProvider::adminPath()."/customers/{$order->customer_id}"
                : '');
    }

    // docs:end

    // docs:start order-list-kpis

    public static function listKpis(): ?ListKpis
    {
        return ListKpis::make()
            ->kpis([
                ListKpi::number('pending', 'Chờ xử lý')
                    ->icon(Icon::Clock)
                    ->color(Color::Warning)
                    ->filterTab('pending'),
                ListKpi::number('shipping', 'Đang giao')
                    ->icon(Icon::Send)
                    ->color(Color::Info)
                    ->filterTab('shipping'),
                ListKpi::money('paid-revenue', 'Doanh thu đã thanh toán', 'VND')
                    ->icon(Icon::Coins)
                    ->color(Color::Success),
                ListKpi::number('cancelled', 'Đã huỷ')
                    ->icon(Icon::Warning)
                    ->color(Color::Neutral)
                    ->filterTab('cancelled'),
            ])
            ->loadBatch(static function (WidgetContext $ctx): array {
                $eloquent = self::query($ctx->user);
                $sub = $eloquent->toBase()->cloneWithout(['orders']);
                $row = $eloquent->getConnection()
                    ->query()
                    ->fromSub($sub, '_tl_kpi')
                    ->selectRaw(
                        "COUNT(CASE WHEN status = 'new' THEN 1 END) AS pending, ".
                        "COUNT(CASE WHEN status = 'ship' THEN 1 END) AS shipping, ".
                        "COALESCE(SUM(CASE WHEN status = 'paid' THEN total ELSE 0 END), 0) AS paid_revenue, ".
                        "COUNT(CASE WHEN status = 'cancel' THEN 1 END) AS cancelled",
                    )
                    ->first();

                return [
                    'pending' => ListKpiValue::of((int) ($row->pending ?? 0)),
                    'shipping' => ListKpiValue::of((int) ($row->shipping ?? 0)),
                    'paid-revenue' => ListKpiValue::of((int) ($row->paid_revenue ?? 0)),
                    'cancelled' => ListKpiValue::of((int) ($row->cancelled ?? 0)),
                ];
            })
            ->charts([
                ChartWidget::make('orders-list-trend', 'Xu hướng đơn hàng 14 ngày')
                    ->subtitle('Số đơn theo ngày trong 14 ngày gần nhất')
                    ->line()
                    ->number()
                    ->yAxis(true)
                    ->every(2)
                    ->tableView(true)
                    ->csvDownload(true)
                    ->canView([OrderPolicy::class, 'viewAny'])
                    ->load(static function (WidgetContext $ctx): ChartData {
                        $days = 14;
                        $now = CarbonImmutable::now($ctx->timezone);
                        $todayStart = $now->startOfDay();
                        $start = $todayStart->subDays($days - 1);
                        $end = $todayStart->addDay();

                        $labels = [];
                        $indexByKey = [];
                        for ($i = 0; $i < $days; $i++) {
                            $day = $start->addDays($i);
                            $labels[] = $day->format('d/m');
                            $indexByKey[$day->format('Y-m-d')] = $i;
                        }

                        /** @var Collection<int, Order> $orders */
                        $orders = self::query($ctx->user)
                            ->where('placed_at', '>=', $start->utc())
                            ->where('placed_at', '<', $end->utc())
                            ->get(['placed_at']);

                        $counts = array_fill(0, $days, 0);
                        $total = 0;
                        foreach ($orders as $order) {
                            if ($order->placed_at === null) {
                                continue;
                            }
                            $key = $order->placed_at->copy()->setTimezone($ctx->timezone)->format('Y-m-d');
                            if (isset($indexByKey[$key])) {
                                $counts[$indexByKey[$key]]++;
                                $total++;
                            }
                        }

                        return ChartData::make($labels)
                            ->summary(sprintf('%d đơn', $total))
                            ->series(ChartSeries::make('Số đơn', $counts)->color(Color::Info));
                    }),
            ]);
    }

    // docs:end
}
