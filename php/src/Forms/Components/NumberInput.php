<?php

declare(strict_types=1);

namespace Tinoleaf\Forms\Components;

use InvalidArgumentException;
use Tinoleaf\Schema\NumberField;

/**
 * Numeric form field with optional bounds, step and unit suffix.
 */
final class NumberInput extends Field
{
    private int|float|null $min = null;

    private int|float|null $max = null;

    private int|float|null $step = null;

    private ?string $suffix = null;

    private int|float|null $default = null;

    public static function make(string $name): self
    {
        return new self($name);
    }

    public function min(int|float $min): self
    {
        $this->min = self::normalizeFinite($min, 'min');

        return $this;
    }

    public function max(int|float $max): self
    {
        $this->max = self::normalizeFinite($max, 'max');

        return $this;
    }

    public function step(int|float $step): self
    {
        $normalized = self::normalizeFinite($step, 'step');
        if ($normalized <= 0) {
            throw new InvalidArgumentException("NumberInput `{$this->name}` step must be greater than 0.");
        }
        $this->step = $normalized;

        return $this;
    }

    public function suffix(string $suffix): self
    {
        $this->suffix = $suffix;

        return $this;
    }

    public function default(int|float $value): self
    {
        $this->default = self::normalizeFinite($value, 'default');

        return $this;
    }

    public function getMin(): int|float|null
    {
        return $this->min;
    }

    public function getMax(): int|float|null
    {
        return $this->max;
    }

    public function getStep(): int|float|null
    {
        return $this->step;
    }

    public function getSuffix(): ?string
    {
        return $this->suffix;
    }

    public function getDefault(): int|float|null
    {
        return $this->default;
    }

    public function fieldValidationRules(): array
    {
        $rules = ['numeric'];
        if ($this->min !== null) {
            $rules[] = 'min:'.$this->min;
        }
        if ($this->max !== null) {
            $rules[] = 'max:'.$this->max;
        }

        return $rules;
    }

    public function toSchema(): NumberField
    {
        return new NumberField(
            name: $this->name,
            label: $this->getLabel(),
            required: $this->required,
            disabled: $this->disabled,
            disabled_when: $this->disabledWhen?->toSchema(),
            visible_when: $this->visibleWhen?->toSchema(),
            hint: $this->optionalText($this->hint),
            placeholder: $this->optionalText($this->placeholder),
            span: $this->span,
            default: $this->default,
            min: $this->min,
            max: $this->max,
            step: $this->step,
            suffix: $this->optionalText($this->suffix),
            keep_on_create_another: $this->keepOnCreateAnother,
        );
    }

    private static function normalizeFinite(int|float $value, string $method): int|float
    {
        if (! is_float($value)) {
            return $value;
        }
        if (! is_finite($value)) {
            $label = is_nan($value) ? 'NAN' : ($value > 0 ? 'INF' : '-INF');
            throw new InvalidArgumentException("NumberInput::{$method}() takes a finite number, not {$label}.");
        }
        if ($value == 0.0) {
            return 0;
        }
        if (floor($value) === $value && abs($value) < 9e15) {
            return (int) $value;
        }

        return $value;
    }
}
