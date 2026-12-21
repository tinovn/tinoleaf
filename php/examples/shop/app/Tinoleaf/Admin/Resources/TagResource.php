<?php

declare(strict_types=1);

namespace App\Tinoleaf\Admin\Resources;

use App\Models\Tag;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Validation\Rule;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\SortDirection;
use Tinoleaf\Tables\Table;

final class TagResource extends Resource
{
    protected static string $model = Tag::class;

    // docs:start tag-hidden-in-navigation
    protected static ?string $slug = 'tags';

    protected static Icon $icon = Icon::Tag;

    protected static bool $hiddenInNavigation = true;
    // docs:end

    protected static string $label = 'nhãn';

    protected static string $pluralLabel = 'Nhãn';

    public static function query(Authenticatable $user): Builder
    {
        return Tag::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name')->label('Tên')->searchable()->sortable())
            ->defaultSort('name', SortDirection::Asc)
            ->editAction()
            ->deleteAction()
            ->bulkDeleteAction();
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('name')->label('Tên')->required());
    }

    public static function rules(?Model $record = null): array
    {
        $nameUnique = Rule::unique('tags', 'name');
        if ($record !== null) {
            $nameUnique = $nameUnique->ignore($record->getKey());
        }

        return [
            'name' => ['required', 'string', 'max:64', $nameUnique],
        ];
    }
}
