<?php

declare(strict_types=1);

namespace Tinoleaf\Tables\Filters;

use Tinoleaf\Schema\TernaryFilter as SchemaTernaryFilter;

/** Boolean table filter sent as filter[name]=true or false. */
final class TernaryFilter extends Filter
{
    private ?string $trueLabel = null;

    private ?string $falseLabel = null;

    private ?bool $default = null;

    public static function make(string $column): self
    {
        return new self($column);
    }

    public function trueLabel(string $label): self
    {
        $this->trueLabel = $label;

        return $this;
    }

    public function falseLabel(string $label): self
    {
        $this->falseLabel = $label;

        return $this;
    }

    public function default(bool $value): self
    {
        $this->default = $value;

        return $this;
    }

    public function getTrueLabel(): ?string
    {
        return $this->trueLabel;
    }

    public function getFalseLabel(): ?string
    {
        return $this->falseLabel;
    }

    public function getDefault(): ?bool
    {
        return $this->default;
    }

    public function toSchema(): SchemaTernaryFilter
    {
        return new SchemaTernaryFilter(
            name: $this->name,
            label: $this->getLabel(),
            true_label: ($this->trueLabel !== null && $this->trueLabel !== '') ? $this->trueLabel : null,
            false_label: ($this->falseLabel !== null && $this->falseLabel !== '') ? $this->falseLabel : null,
            default: $this->default,
        );
    }
}
