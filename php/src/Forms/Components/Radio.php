<?php

declare(strict_types=1);

namespace Tinoleaf\Forms\Components;

use Illuminate\Validation\Rule;
use InvalidArgumentException;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\ChoiceWithDescription;
use Tinoleaf\Schema\RadioField;

/**
 * Single-choice radio list or radio card form field.
 */
final class Radio extends Field
{
    /** @var list<ChoiceWithDescription> */
    private array $options = [];

    private bool $cards = false;

    private ?string $default = null;

    public static function make(string $name): self
    {
        return new self($name);
    }

    public function option(string $value, string $label): self
    {
        $this->options[] = new ChoiceWithDescription(value: $value, label: $label);

        return $this;
    }

    public function optionWithDescription(string $value, string $label, string $description): self
    {
        $this->options[] = new ChoiceWithDescription(
            value: $value,
            label: $label,
            description: $description === '' ? null : $description,
        );

        return $this;
    }

    /**
     * Replaces all choices in declaration order.
     *
     * @param  list<Choice|ChoiceWithDescription>|array<array-key, string>  $choices
     */
    public function options(array $choices): self
    {
        $out = [];
        foreach ($choices as $key => $value) {
            if ($value instanceof ChoiceWithDescription) {
                $out[] = $value;

                continue;
            }
            if ($value instanceof Choice) {
                $out[] = new ChoiceWithDescription(value: $value->value, label: $value->label);

                continue;
            }
            $out[] = new ChoiceWithDescription(value: (string) $key, label: $value);
        }
        $this->options = $out;

        return $this;
    }

    public function cards(bool $cards = true): self
    {
        $this->cards = $cards;

        return $this;
    }

    public function default(string $value): self
    {
        $this->default = $value;

        return $this;
    }

    /** @return list<ChoiceWithDescription> */
    public function getOptions(): array
    {
        return $this->options;
    }

    /** @return list<string> */
    public function getStaticChoices(): array
    {
        return array_map(static fn (ChoiceWithDescription $choice): string => $choice->value, $this->options);
    }

    public function isCards(): bool
    {
        return $this->cards;
    }

    public function getDefault(): ?string
    {
        return $this->default;
    }

    public function fieldValidationRules(): array
    {
        if ($this->options === []) {
            return [];
        }

        return [
            self::nonBooleanChoiceRule(),
            Rule::in($this->getStaticChoices()),
        ];
    }

    public function validate(): void
    {
        if ($this->options === []) {
            throw new InvalidArgumentException("Radio `{$this->name}` needs at least one option.");
        }
    }

    public function toSchema(): RadioField
    {
        $this->validate();

        return new RadioField(
            name: $this->name,
            label: $this->getLabel(),
            options: $this->options,
            required: $this->required,
            disabled: $this->disabled,
            disabled_when: $this->disabledWhen?->toSchema(),
            visible_when: $this->visibleWhen?->toSchema(),
            hint: $this->optionalText($this->hint),
            placeholder: $this->optionalText($this->placeholder),
            span: $this->span,
            default: $this->default,
            cards: $this->cards,
        );
    }
}
