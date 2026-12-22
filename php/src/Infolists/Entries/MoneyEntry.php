<?php

declare(strict_types=1);

namespace Tinoleaf\Infolists\Entries;

use Tinoleaf\Schema\MoneyEntry as SchemaMoneyEntry;

/** Displays a read-only integer minor-unit money amount (VND by default, omitting decimals when unset). */
final class MoneyEntry extends Entry
{
    private string $currency = 'VND';

    private ?int $decimals = null;

    private bool $inWords = false;

    public static function make(string $column): self
    {
        return new self($column);
    }

    /** Sets the ISO 4217 currency code, such as "USD". Default: "VND". */
    public function currency(string $code): self
    {
        $this->currency = $code;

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

    /** Renders the Vietnamese (or English) amount in words under the formatted figure (`schema/v1` 1.19). */
    public function inWords(bool $inWords = true): self
    {
        $this->inWords = $inWords;

        return $this;
    }

    public function isInWords(): bool
    {
        return $this->inWords;
    }

    public function toSchema(): SchemaMoneyEntry
    {
        return new SchemaMoneyEntry(
            name: $this->name(),
            label: $this->resolvedLabel(),
            currency: $this->currency,
            decimals: $this->decimals,
            span: $this->span,
            in_words: $this->inWords,
        );
    }
}
