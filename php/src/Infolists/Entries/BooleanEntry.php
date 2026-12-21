<?php

declare(strict_types=1);

namespace Tinoleaf\Infolists\Entries;

use Tinoleaf\Schema\BooleanEntry as SchemaBooleanEntry;

/** Renders a read-only boolean indicator with optional custom true/false labels. */
final class BooleanEntry extends Entry
{
    private ?string $trueLabel = null;

    private ?string $falseLabel = null;

    public static function make(string $column): self
    {
        return new self($column);
    }

    /** Sets the text shown when the value is true. Default: renderer localized "Có" / "Yes". */
    public function trueLabel(string $label): self
    {
        $this->trueLabel = $label !== '' ? $label : null;

        return $this;
    }

    /** Sets the text shown when the value is false. Default: renderer localized "Không" / "No". */
    public function falseLabel(string $label): self
    {
        $this->falseLabel = $label !== '' ? $label : null;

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

    public function toSchema(): SchemaBooleanEntry
    {
        return new SchemaBooleanEntry(
            name: $this->name(),
            label: $this->resolvedLabel(),
            true_label: $this->trueLabel,
            false_label: $this->falseLabel,
            span: $this->span,
        );
    }
}
