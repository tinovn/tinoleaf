<?php

declare(strict_types=1);

namespace Tinoleaf\Tables\Columns;

use Tinoleaf\Schema\EditableCellKind;
use Tinoleaf\Schema\EditableCellSpec;
use Tinoleaf\Schema\MoneyColumn as SchemaMoneyColumn;

/** Displays an integer minor-unit money amount (VND by default, omitting decimals when unset). */
final class MoneyColumn extends Column
{
    private string $currency = 'VND';

    private ?int $decimals = null;

    public static function make(string $column): self
    {
        return new self($column);
    }

    /** Sets the ISO 4217 currency code, such as "USD". Default: "VND". */
    public function currency(string $isoCode): self
    {
        $this->currency = $isoCode;

        return $this;
    }

    /** Configures Vietnamese dong ("VND" with omitted 0 minor-unit decimals). */
    public function vnd(): self
    {
        $this->currency = 'VND';
        $this->decimals = null;

        return $this;
    }

    /** Sets the minor-unit digits of the currency (e.g. 2 for cents). Omitted by default. */
    public function decimals(int $decimals): self
    {
        $this->decimals = $decimals;

        return $this;
    }

    public function getCurrency(): string
    {
        return $this->currency;
    }

    public function getDecimals(): ?int
    {
        return $this->decimals;
    }

    public function toSchema(): SchemaMoneyColumn
    {
        return new SchemaMoneyColumn(
            name: $this->name(),
            label: $this->resolvedLabel(),
            currency: $this->currency,
            sortable: $this->sortable,
            searchable: false,
            hide_below: $this->hideBelow,
            decimals: $this->decimals,
            editable: $this->resolvedEditable ?? ($this->editable
                ? new EditableCellSpec(kind: EditableCellKind::Money)
                : null),
        );
    }
}
