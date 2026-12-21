<?php

declare(strict_types=1);

namespace App\Tinoleaf\Warehouse\Resources;

use App\Models\Order;
use App\Policies\PreparingOrderPolicy;
use App\Tinoleaf\Admin\Resources\OrderResource;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Tinoleaf\Infolists\Entries\DateEntry;
use Tinoleaf\Infolists\Entries\NumberEntry;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Infolists\InfolistSection;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\DateColumn;
use Tinoleaf\Tables\Columns\NumberColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\SortDirection;
use Tinoleaf\Tables\Table;

final class PreparingOrderResource extends Resource
{
    protected static string $model = Order::class;

    protected static ?string $policy = PreparingOrderPolicy::class;

    protected static ?string $slug = 'orders';

    protected static Icon $icon = Icon::Clipboard;

    protected static string $label = 'đơn cần chuẩn bị';

    protected static string $pluralLabel = 'Đơn cần chuẩn bị';

    public static function query(Authenticatable $user): Builder
    {
        return Order::query()->where('status', Order::STATUS_NEW);
    }

    // docs:start order-note-limit

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('code')->label('Đơn')->mono()->searchable())
            ->column(NumberColumn::make('items_count')->label('Số món')->suffix('món'))
            ->column(TextColumn::make('note')->label('Ghi chú')->limit(40))
            ->column(OrderResource::statusBadge())
            ->column(DateColumn::make('placed_at')->label('Lúc đặt')->sortable())
            ->defaultSort('placed_at', SortDirection::Asc)
            ->viewAction();
    }

    // docs:end

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->section(
            InfolistSection::make('Đơn cần chuẩn bị')
                ->columns(2)
                ->entry(TextEntry::make('code')->label('Mã đơn')->mono()->copyable())
                ->entry(NumberEntry::make('items_count')->label('Số món')->suffix('món'))
                ->entry(DateEntry::make('placed_at')->label('Đặt lúc'))
                ->entry(
                    TextEntry::make('note')
                        ->label('Ghi chú')
                        ->placeholder('Không có')
                        ->columnSpanFull(),
                ),
        );
    }

    public static function navigationBadge(Authenticatable $user): ?int
    {
        return self::query($user)->count();
    }
}
