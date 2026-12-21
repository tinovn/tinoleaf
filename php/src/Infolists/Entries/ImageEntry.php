<?php

declare(strict_types=1);

namespace Tinoleaf\Infolists\Entries;

use Tinoleaf\Schema\ImageEntry as SchemaImageEntry;

/** Displays a read-only image or image grid on a record view page. */
final class ImageEntry extends Entry
{
    private bool $multiple = false;

    public static function make(string $column): self
    {
        return new self($column);
    }

    /** Renders a grid of multiple images when the underlying FileUpload stores a list of files. */
    public function multiple(bool $multiple = true): self
    {
        $this->multiple = $multiple;

        return $this;
    }

    public function isMultiple(): bool
    {
        return $this->multiple;
    }

    public function toSchema(): SchemaImageEntry
    {
        return new SchemaImageEntry(
            name: $this->name(),
            label: $this->resolvedLabel(),
            multiple: $this->multiple,
            span: $this->span,
        );
    }
}
