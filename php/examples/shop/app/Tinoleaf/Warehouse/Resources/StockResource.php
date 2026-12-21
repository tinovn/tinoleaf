<?php

declare(strict_types=1);

namespace App\Tinoleaf\Warehouse\Resources;

use App\Models\Product;
use App\Policies\StockPolicy;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Tinoleaf\Forms\Components\NumberInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Breakpoint;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\NumberColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Filters\TernaryFilter;
use Tinoleaf\Tables\SortDirection;
use Tinoleaf\Tables\Table;

final class StockResource extends Resource
{
    protected static string $model = Product::class;

    protected static ?string $policy = StockPolicy::class;

    protected static ?string $slug = 'stock';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'tồn kho';

    protected static string $pluralLabel = 'Tồn kho';

    public static function query(Authenticatable $user): Builder
    {
        return Product::query()->withoutTrashed();
    }

    // docs:start stock-filter-default

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name')->label('Sản phẩm')->searchable()->sortable())
            ->column(TextColumn::make('sku')->label('SKU')->mono()->hideBelow(Breakpoint::Md))
            ->column(NumberColumn::make('stock')->label('Tồn kho')->suffix('cái')->sortable())
            ->filter(
                TernaryFilter::make('is_visible')
                    ->label('Trên cửa hàng')
                    ->trueLabel('Đang hiện')
                    ->falseLabel('Đang ẩn')
                    ->default(true),
            )
            ->defaultSort('stock', SortDirection::Asc)
            ->editAction();
    }

    // docs:end

    public static function form(Form $form): Form
    {
        return $form->field(
            NumberInput::make('stock')
                ->label('Tồn kho')
                ->min(0)
                ->suffix('cái')
                ->required(),
        );
    }

    public static function rules(?Model $record = null): array
    {
        return [
            'stock' => ['required', 'integer', 'min:0', 'max:1000000'],
        ];
    }

    public static function updateRecord(Model $record, array $data, Authenticatable $user): Model
    {
        if (array_key_exists('stock', $data)) {
            $record->forceFill(['stock' => $data['stock']]);
            $record->save();
        }

        return $record;
    }
}
