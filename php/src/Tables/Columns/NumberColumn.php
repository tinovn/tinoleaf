<?php

declare(strict_types=1);

namespace Tinoleaf\Tables\Columns;

use Tinoleaf\Schema\EditableCellKind;
use Tinoleaf\Schema\EditableCellSpec;
use Tinoleaf\Schema\NumberColumn as SchemaNumberColumn;

/** Displays a numeric model attribute with optional decimal digits and suffix. */
final class NumberColumn extends Column
{
    private ?int $decimals = null;

    private ?string $suffix = null;

    public static function make(string $column): self
    {
        return new self($column);
    }

    /** Sets the number of digits shown after the decimal separator (0..6). */
    public function decimals(int $decimals): self
    {
        $this->decimals = $decimals;

        return $this;
    }

    /** Sets the unit shown after the number, such as "cái" or "kg". */
    public function suffix(string $suffix): self
    {
        $this->suffix = $suffix !== '' ? $suffix : null;

        return $this;
    }

    public function getDecimals(): ?int
    {
        return $this->decimals;
    }

    public function getSuffix(): ?string
    {
        return $this->suffix;
    }

    public function toSchema(): SchemaNumberColumn
    {
        return new SchemaNumberColumn(
            name: $this->name(),
            label: $this->resolvedLabel(),
            sortable: $this->sortable,
            searchable: false,
            hide_below: $this->hideBelow,
            decimals: $this->decimals,
            suffix: $this->suffix,
            editable: $this->resolvedEditable ?? ($this->editable
                ? new EditableCellSpec(kind: EditableCellKind::Number)
                : null),
        );
    }
}
