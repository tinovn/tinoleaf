<?php

declare(strict_types=1);

namespace Tinoleaf\Forms\Components;

use Tinoleaf\Schema\ToggleField;

/**
 * Boolean switch form field.
 */
final class Toggle extends Field
{
    private ?bool $default = null;

    public static function make(string $name): self
    {
        return new self($name);
    }

    public function default(bool $value): self
    {
        $this->default = $value;

        return $this;
    }

    public function getDefault(): ?bool
    {
        return $this->default;
    }

    public function fieldValidationRules(): array
    {
        return ['boolean'];
    }

    public function toSchema(): ToggleField
    {
        return new ToggleField(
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
            keep_on_create_another: $this->keepOnCreateAnother,
        );
    }
}
