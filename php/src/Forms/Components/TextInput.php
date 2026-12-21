<?php

declare(strict_types=1);

namespace Tinoleaf\Forms\Components;

use InvalidArgumentException;
use Tinoleaf\Schema\TextField;
use Tinoleaf\Schema\TextInputType;

/**
 * Single-line text form field.
 */
final class TextInput extends Field
{
    private ?TextInputType $input = null;

    private ?int $maxLength = null;

    private bool $mono = false;

    private ?string $suffix = null;

    private ?string $default = null;

    public static function make(string $name): self
    {
        return new self($name);
    }

    public function email(): self
    {
        $this->input = TextInputType::Email;

        return $this;
    }

    public function tel(): self
    {
        $this->input = TextInputType::Tel;

        return $this;
    }

    public function url(): self
    {
        $this->input = TextInputType::Url;

        return $this;
    }

    public function maxLength(int $length): self
    {
        if ($length < 1) {
            throw new InvalidArgumentException("TextInput `{$this->name}` maxLength({$length}) must be at least 1.");
        }
        $this->maxLength = $length;

        return $this;
    }

    public function mono(bool $mono = true): self
    {
        $this->mono = $mono;

        return $this;
    }

    public function suffix(string $suffix): self
    {
        $this->suffix = $suffix;

        return $this;
    }

    public function default(string $value): self
    {
        $this->default = $value;

        return $this;
    }

    public function getInputType(): ?TextInputType
    {
        return $this->input;
    }

    public function getMaxLength(): ?int
    {
        return $this->maxLength;
    }

    public function isMono(): bool
    {
        return $this->mono;
    }

    public function getSuffix(): ?string
    {
        return $this->suffix;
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

    public function toSchema(): TextField
    {
        return new TextField(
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
            input: $this->input,
            max_length: $this->maxLength,
            mono: $this->mono,
            suffix: $this->optionalText($this->suffix),
        );
    }
}
