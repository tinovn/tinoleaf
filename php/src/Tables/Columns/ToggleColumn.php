<?php

declare(strict_types=1);

namespace Tinoleaf\Tables\Columns;

use Tinoleaf\Schema\ToggleColumn as SchemaToggleColumn;

/** Displays a read-only boolean indicator in a table cell. */
final class ToggleColumn extends Column
{
    public static function make(string $column): self
    {
        return new self($column);
    }

    public function toSchema(): SchemaToggleColumn
    {
        return new SchemaToggleColumn(
            name: $this->name(),
            label: $this->resolvedLabel(),
            sortable: $this->sortable,
            searchable: false,
            hide_below: $this->hideBelow,
        );
    }
}
