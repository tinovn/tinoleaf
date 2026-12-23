<?php

declare(strict_types=1);

namespace Tinoleaf\Tables\Columns;

use Tinoleaf\Schema\EditableCellKind;
use Tinoleaf\Schema\EditableCellSpec;
use Tinoleaf\Schema\ToggleColumn as SchemaToggleColumn;

/** Displays a boolean switch in a table cell; ->editable() lets the user press it (schema/v1 1.22). */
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
            editable: $this->resolvedEditable ?? ($this->editable
                ? new EditableCellSpec(kind: EditableCellKind::Toggle)
                : null),
        );
    }
}
