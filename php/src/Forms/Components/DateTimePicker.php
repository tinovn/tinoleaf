<?php

declare(strict_types=1);

namespace Tinoleaf\Forms\Components;

use Closure;
use Tinoleaf\Schema\DatetimeField;
use Tinoleaf\Support\Values;

/**
 * Date and time form field exchanging RFC 3339 strings with time-zone offset.
 */
final class DateTimePicker extends Field
{
    private ?string $default = null;

    private bool $lunar = false;

    public static function make(string $name): self
    {
        return new self($name);
    }

    public function default(string $rfc3339): self
    {
        $this->default = $rfc3339;

        return $this;
    }

    public function getDefault(): ?string
    {
        return $this->default;
    }

    /** Shows Vietnamese lunar calendar dates (`UTC+7`) in the picker and below the input (`schema/v1` 1.19). */
    public function lunar(bool $lunar = true): self
    {
        $this->lunar = $lunar;

        return $this;
    }

    public function isLunar(): bool
    {
        return $this->lunar;
    }

    public function fieldValidationRules(): array
    {
        return [
            'string',
            static function (string $attribute, mixed $value, Closure $fail): void {
                if (is_string($value) && ! Values::isValidRfc3339($value)) {
                    $fail("The {$attribute} field must be a valid date.");
                }
            },
        ];
    }

    public function toSchema(): DatetimeField
    {
        return new DatetimeField(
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
            lunar: $this->lunar,
            keep_on_create_another: $this->keepOnCreateAnother,
        );
    }
}
