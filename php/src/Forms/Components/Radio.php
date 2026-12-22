<?php

declare(strict_types=1);

namespace Tinoleaf\Forms\Components;

use Illuminate\Validation\Rule;
use InvalidArgumentException;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\ChoiceWithDescription;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\RadioField;

/**
 * Single-choice radio list, radio card, or choice button form field.
 */
final class Radio extends Field
{
    /** @var list<ChoiceWithDescription> */
    private array $options = [];

    private bool $cards = false;

    private bool $buttons = false;

    /** @var array<string, Icon> */
    private array $optionIcons = [];

    /** @var array<string, Color> */
    private array $optionColors = [];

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

    public function optionButton(
        string $value,
        string $label,
        ?Icon $icon = null,
        ?Color $color = null,
        ?string $description = null,
    ): self {
        $this->options[] = new ChoiceWithDescription(
            value: $value,
            label: $label,
            description: ($description === null || $description === '') ? null : $description,
            icon: $icon,
            color: $color,
        );

        return $this;
    }

    /** @param  array<string, Icon>  $icons */
    public function icons(array $icons): self
    {
        foreach ($icons as $value => $icon) {
            $this->optionIcons[(string) $value] = $icon;
        }

        return $this;
    }

    /** @param  array<string, Color>  $colors */
    public function colors(array $colors): self
    {
        foreach ($colors as $value => $color) {
            $this->optionColors[(string) $value] = $color;
        }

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

    public function buttons(bool $buttons = true): self
    {
        $this->buttons = $buttons;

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
        if ($this->optionIcons === [] && $this->optionColors === []) {
            return $this->options;
        }

        return array_map(
            fn (ChoiceWithDescription $opt): ChoiceWithDescription => new ChoiceWithDescription(
                value: $opt->value,
                label: $opt->label,
                description: $opt->description,
                icon: $this->optionIcons[$opt->value] ?? $opt->icon,
                color: $this->optionColors[$opt->value] ?? $opt->color,
            ),
            $this->options,
        );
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

    public function isButtons(): bool
    {
        return $this->buttons;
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
        if ($this->cards && $this->buttons) {
            throw new InvalidArgumentException("Radio `{$this->name}` cannot enable both cards() and buttons().");
        }
        if ($this->buttons) {
            $count = count($this->options);
            if ($count === 0 || $count > 6) {
                throw new InvalidArgumentException(
                    "Radio `{$this->name}` with buttons() supports 1 to 6 options (got {$count}); use Select or standard Radio for larger lists.",
                );
            }
        }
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
            options: $this->getOptions(),
            required: $this->required,
            disabled: $this->disabled,
            disabled_when: $this->disabledWhen?->toSchema(),
            visible_when: $this->visibleWhen?->toSchema(),
            hint: $this->optionalText($this->hint),
            placeholder: $this->optionalText($this->placeholder),
            span: $this->span,
            default: $this->default,
            cards: $this->cards,
            buttons: $this->buttons,
            keep_on_create_another: $this->keepOnCreateAnother,
        );
    }
}
