<?php

declare(strict_types=1);

namespace Tinoleaf\Support;

/** Default labels and row keys derived from column names, shared by every builder. */
final class Label
{
    /**
     * The label of a column or field without ->label(): category_id → "Category", published_at → "Published at".
     * Panels in Vietnamese set their own.
     */
    public static function fromColumn(string $column): string
    {
        $spaced = str_replace('_', ' ', str_ends_with($column, '_id') ? substr($column, 0, -3) : $column);

        return mb_strtoupper(mb_substr($spaced, 0, 1)).mb_substr($spaced, 1);
    }

    /** The row key of a column shown through a relationship: category_id + name → category.name. */
    public static function relationKey(string $foreignKey, string $title): string
    {
        return (str_ends_with($foreignKey, '_id') ? substr($foreignKey, 0, -3) : $foreignKey).'.'.$title;
    }
}
