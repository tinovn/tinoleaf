<?php

declare(strict_types=1);

namespace Tinoleaf\Console\Support;

/**
 * Maps Eloquent model columns to Tinoleaf table columns, form fields, and validation rule hints.
 */
final class FieldMapper
{
    /** @var list<string> */
    public const array TITLE_COLUMNS = ['name', 'title', 'label', 'code', 'sku', 'email', 'slug'];

    /** @var list<string> */
    public const array UNIQUE_COLUMNS = ['sku', 'email', 'code', 'slug'];

    /** @var list<string> */
    public const array LONG_TEXT_COLUMNS = [
        'description',
        'content',
        'body',
        'note',
        'notes',
        'summary',
        'bio',
        'address',
        'details',
    ];

    /** @var list<string> */
    public const array MONEY_COLUMNS = ['price', 'amount', 'total'];

    /** @var list<string> */
    public const array MONEY_SUFFIXES = ['_price', '_amount', '_total', '_vnd'];

    /**
     * Maps one column of $model according to the generator rules:
     * - BelongsTo foreign key (default owner key, int/string) → Select::relationship + TextColumn::relationship
     * - string → TextInput/TextColumn (or Textarea with max 10000 and no table column for long-text names)
     * - bool → Toggle/ToggleColumn
     * - int named price/amount/total or ending in _price/_amount/_total/_vnd → MoneyInput/MoneyColumn
     * - other int/float → NumberInput/NumberColumn
     * - datetime → DateTimePicker/DateColumn
     * - date → DatePicker/DateColumn
     * - other (enum, json, array, binary, custom cast) → skipped with reason
     */
    public static function map(?InspectedModel $model, InspectedColumn $column): ColumnMapping
    {
        if ($column->name === '') {
            return new ColumnMapping(skip: 'không phải cột');
        }
        if ($column->kind === FieldKind::Other) {
            return self::skipUnsupported($column->rawType);
        }
        if (self::isRelationForeignKey($model, $column)) {
            return new ColumnMapping(
                input: InputType::SelectRelation,
                column: ColumnType::TextRelation,
            );
        }

        return match ($column->kind) {
            FieldKind::String => self::mapString($column->name),
            FieldKind::Bool => new ColumnMapping(
                input: InputType::Toggle,
                column: ColumnType::Toggle,
            ),
            FieldKind::Int => self::isMoneyColumn($column->name)
                ? new ColumnMapping(input: InputType::Money, column: ColumnType::Money)
                : new ColumnMapping(input: InputType::Number, column: ColumnType::Number),
            FieldKind::Float => new ColumnMapping(
                input: InputType::Number,
                column: ColumnType::Number,
            ),
            FieldKind::DateTime => new ColumnMapping(
                input: InputType::DateTime,
                column: ColumnType::Date,
            ),
            FieldKind::Date => new ColumnMapping(
                input: InputType::Date,
                column: ColumnType::Date,
            ),
        };
    }

    /**
     * Returns the column that names a record of $target in a relationship table column or select:
     * first non-sensitive string column matching TITLE_COLUMNS priority; when $allowFallback is true,
     * falls back to the first non-sensitive string column.
     */
    public static function titleColumn(?InspectedModel $target, bool $allowFallback = false): ?InspectedColumn
    {
        if ($target === null) {
            return null;
        }

        $candidates = [];
        foreach ($target->columns as $column) {
            if ($column->kind !== FieldKind::String) {
                continue;
            }
            if (SensitiveFields::reason($column->name, $column->hidden, $column->primaryKey, false) !== SensitiveReason::None) {
                continue;
            }
            $candidates[] = $column;
        }

        foreach (self::TITLE_COLUMNS as $preferred) {
            foreach ($candidates as $column) {
                if ($column->name === $preferred) {
                    return $column;
                }
            }
        }

        return $allowFallback && $candidates !== [] ? $candidates[0] : null;
    }

    public static function isMoneyColumn(string $column): bool
    {
        if (in_array($column, self::MONEY_COLUMNS, true)) {
            return true;
        }
        foreach (self::MONEY_SUFFIXES as $suffix) {
            if (str_ends_with($column, $suffix)) {
                return true;
            }
        }

        return false;
    }

    private static function mapString(string $column): ColumnMapping
    {
        if (in_array($column, self::LONG_TEXT_COLUMNS, true)) {
            return new ColumnMapping(
                input: InputType::Textarea,
                column: ColumnType::None,
                maxLength: 10000,
            );
        }

        return new ColumnMapping(
            input: InputType::Text,
            column: ColumnType::Text,
            searchable: in_array($column, self::TITLE_COLUMNS, true),
            unique: in_array($column, self::UNIQUE_COLUMNS, true),
        );
    }

    private static function skipUnsupported(string $typeName): ColumnMapping
    {
        if ($typeName === '') {
            return new ColumnMapping(skip: 'kiểu chưa hỗ trợ');
        }

        return new ColumnMapping(skip: "kiểu {$typeName} chưa hỗ trợ");
    }

    private static function isRelationForeignKey(?InspectedModel $model, InspectedColumn $column): bool
    {
        if ($model === null) {
            return false;
        }
        if ($column->kind !== FieldKind::Int && $column->kind !== FieldKind::String) {
            return false;
        }

        $relation = $model->belongsToForForeignKey($column->name);

        return $relation !== null && ! $relation->usesCustomOwnerKey;
    }
}
