<?php

declare(strict_types=1);

namespace Tinoleaf\Forms\Components;

use InvalidArgumentException;
use Tinoleaf\Schema\MoneyField;
use Tinoleaf\Support\Values;

/**
 * Integer minor-unit currency form field, defaulting to VND with min 0.
 */
final class MoneyInput extends Field
{
    public const string DEFAULT_CURRENCY = 'VND';

    private string $currency = self::DEFAULT_CURRENCY;

    private ?int $decimals = null;

    private int $min = 0;

    private ?int $max = null;

    private ?int $default = null;

    private bool $inWords = false;

    public static function make(string $name): self
    {
        return new self($name);
    }

    public function currency(string $code): self
    {
        if (preg_match('/\A[A-Z]{3}\z/', $code) !== 1) {
            throw new InvalidArgumentException("MoneyInput `{$this->name}` currency(`{$code}`) must be a 3-letter uppercase ISO 4217 code.");
        }
        $this->currency = $code;

        return $this;
    }

    public function decimals(int $decimals): self
    {
        if ($decimals < 0 || $decimals > 6) {
            throw new InvalidArgumentException("MoneyInput `{$this->name}` decimals({$decimals}) must be between 0 and 6.");
        }
        $this->decimals = $decimals;

        return $this;
    }

    public function min(int $min): self
    {
        $this->min = $min;

        return $this;
    }

    public function max(int $max): self
    {
        $this->max = $max;

        return $this;
    }

    public function default(int $value): self
    {
        $this->default = $value;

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

    public function getMin(): int
    {
        return $this->min;
    }

    public function getMax(): ?int
    {
        return $this->max;
    }

    public function getDefault(): ?int
    {
        return $this->default;
    }

    /** Renders the live Vietnamese (or English) amount in words below the input (`schema/v1` 1.19). */
    public function inWords(bool $inWords = true): self
    {
        $this->inWords = $inWords;

        return $this;
    }

    public function isInWords(): bool
    {
        return $this->inWords;
    }

    public function fieldValidationRules(): array
    {
        $minBound = max(-Values::MAX_SAFE_INTEGER, $this->min);
        $maxBound = $this->max !== null
            ? min(Values::MAX_SAFE_INTEGER, $this->max)
            : Values::MAX_SAFE_INTEGER;

        return [
            'integer',
            'min:'.$minBound,
            'max:'.$maxBound,
        ];
    }

    public function toSchema(): MoneyField
    {
        return new MoneyField(
            name: $this->name,
            label: $this->getLabel(),
            currency: $this->currency,
            required: $this->required,
            disabled: $this->disabled,
            disabled_when: $this->disabledWhen?->toSchema(),
            visible_when: $this->visibleWhen?->toSchema(),
            hint: $this->optionalText($this->hint),
            placeholder: $this->optionalText($this->placeholder),
            span: $this->span,
            default: $this->default,
            decimals: $this->decimals,
            min: $this->min,
            max: $this->max,
            in_words: $this->inWords,
            keep_on_create_another: $this->keepOnCreateAnother,
        );
    }
}
