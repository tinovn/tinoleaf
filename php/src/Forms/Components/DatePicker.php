<?php

declare(strict_types=1);

namespace Tinoleaf\Forms\Components;

use Tinoleaf\Schema\DateField;

/**
 * Calendar date form field exchanging YYYY-MM-DD strings.
 */
final class DatePicker extends Field
{
    private ?string $default = null;

    private bool $lunar = false;

    public static function make(string $name): self
    {
        return new self($name);
    }

    public function default(string $ymd): self
    {
        $this->default = $ymd;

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
        return ['string', 'date_format:Y-m-d'];
    }

    public function toSchema(): DateField
    {
        return new DateField(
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
