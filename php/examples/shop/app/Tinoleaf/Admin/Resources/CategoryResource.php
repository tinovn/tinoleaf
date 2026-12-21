<?php

declare(strict_types=1);

namespace App\Tinoleaf\Admin\Resources;

use App\Models\Category;
use App\Models\Product;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Relations\HasManyRelation;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\NumberColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Columns\ToggleColumn;
use Tinoleaf\Tables\Table;

final class CategoryResource extends Resource
{
    protected static string $model = Category::class;

    protected static ?string $slug = 'categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    public static function query(Authenticatable $user): Builder
    {
        return Category::query();
    }

    // docs:start category-reorderable

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name')->label('Tên')->searchable()->sortable())
            ->column(TextColumn::make('slug')->label('Đường dẫn')->mono()->searchable())
            ->reorderable('position')
            ->editAction()
            ->deleteAction()
            ->bulkDeleteAction();
    }

    // docs:end

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('name')->label('Tên')->required())
            ->field(
                TextInput::make('slug')
                    ->label('Đường dẫn')
                    ->mono()
                    ->hint('Chữ thường, số và dấu gạch ngang, ví dụ banh-kem.')
                    ->required(),
            );
    }

    // docs:start category-products-reorder

    public static function relations(): array
    {
        return [
            HasManyRelation::make('products', ProductResource::class, 'category_id')
                ->title('Sản phẩm trong danh mục')
                ->table(static fn (Table $table): Table => $table
                    ->column(TextColumn::make('name')->label('Sản phẩm')->searchable()->sortable())
                    ->column(TextColumn::make('sku')->label('SKU')->mono()->searchable())
                    ->column(MoneyColumn::make('price')->label('Giá')->sortable())
                    ->column(NumberColumn::make('stock')->label('Tồn kho')->suffix('cái')->sortable())
                    ->column(ToggleColumn::make('is_visible')->label('Hiện'))
                    ->reorderable('position')
                    ->beforeReorder(static function (Authenticatable $user, Collection $records): void {
                        $seenHidden = false;
                        foreach ($records as $product) {
                            if (! $product instanceof Product) {
                                continue;
                            }
                            if (! $product->is_visible) {
                                $seenHidden = true;
                            } elseif ($seenHidden) {
                                throw ValidationException::withMessages([
                                    'keys' => ['Sản phẩm đang ẩn phải đứng sau sản phẩm đang hiện.'],
                                ]);
                            }
                        }
                    })
                    ->editAction()),
        ];
    }

    // docs:end

    public static function rules(?Model $record = null): array
    {
        $slugUnique = Rule::unique('categories', 'slug');
        if ($record !== null) {
            $slugUnique = $slugUnique->ignore($record->getKey());
        }

        return [
            'name' => ['required', 'string', 'max:255'],
            'slug' => ['required', 'string', 'max:255', 'alpha_dash:ascii', 'lowercase', $slugUnique],
        ];
    }

    // docs:start category-delete

    public static function deleteRecord(Model $record, Authenticatable $user): void
    {
        /** @var Category $record */
        $products = Product::withTrashed()
            ->where('category_id', $record->getKey())
            ->count();

        if ($products > 0) {
            throw new HttpException(
                409,
                sprintf(
                    'Danh mục %s còn %d sản phẩm: chuyển sản phẩm sang danh mục khác trước khi xoá.',
                    $record->name,
                    $products,
                ),
            );
        }

        $record->delete();
    }

    // docs:end
}
