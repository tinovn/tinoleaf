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
        );
    }
}
