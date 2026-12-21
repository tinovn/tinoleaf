<?php

declare(strict_types=1);

namespace Tinoleaf\Infolists\Entries;

use Tinoleaf\Schema\JsonEntry as SchemaJsonEntry;

/** Displays a read-only formatted JSON string in a monospace block on a record view page. */
final class JsonEntry extends Entry
{
    private ?string $placeholder = null;

    public static function make(string $column): self
    {
        return new self($column);
    }

    /** Sets the muted text shown when the JSON value is null or empty. */
    public function placeholder(string $text): self
    {
        $this->placeholder = $text !== '' ? $text : null;

        return $this;
    }

    public function getPlaceholder(): ?string
    {
        return $this->placeholder;
    }

    public function toSchema(): SchemaJsonEntry
    {
        return new SchemaJsonEntry(
            name: $this->name(),
            label: $this->resolvedLabel(),
            span: $this->span,
            placeholder: $this->placeholder,
        );
    }
}
