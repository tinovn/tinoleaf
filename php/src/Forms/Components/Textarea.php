<?php

declare(strict_types=1);

namespace Tinoleaf\Forms\Components;

use InvalidArgumentException;
use Tinoleaf\Schema\TextareaField;

/**
 * Multi-line text form field.
 */
final class Textarea extends Field
{
    private ?int $rows = null;

    private ?int $maxLength = null;

    private ?string $default = null;

    private bool $characterCount = true;

    public static function make(string $name): self
    {
        return new self($name);
    }

    public function rows(int $rows): self
    {
        if ($rows < 1) {
            throw new InvalidArgumentException("Textarea `{$this->name}` rows({$rows}) must be at least 1.");
        }
        $this->rows = $rows;

        return $this;
    }

    public function maxLength(int $length): self
    {
        if ($length < 1) {
            throw new InvalidArgumentException("Textarea `{$this->name}` maxLength({$length}) must be at least 1.");
        }
        $this->maxLength = $length;

        return $this;
    }

    public function characterCount(bool $enabled = true): self
    {
        $this->characterCount = $enabled;

        return $this;
    }

    public function hasCharacterCount(): bool
    {
        return $this->characterCount;
    }

    public function default(string $value): self
    {
        $this->default = $value;

        return $this;
    }

    public function getRows(): ?int
    {
        return $this->rows;
    }

    public function getMaxLength(): ?int
    {
        return $this->maxLength;
    }

    public function getDefault(): ?string
    {
        return $this->default;
    }

    public function fieldValidationRules(): array
    {
        $rules = ['string'];
        if ($this->maxLength !== null) {
            $rules[] = 'max:'.$this->maxLength;
        }

        return $rules;
    }

    public function toSchema(): TextareaField
    {
        return new TextareaField(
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
            max_length: $this->maxLength,
            rows: $this->rows,
            no_character_count: ! $this->characterCount,
            keep_on_create_another: $this->keepOnCreateAnother,
        );
    }
}
