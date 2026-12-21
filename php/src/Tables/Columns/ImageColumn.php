<?php

declare(strict_types=1);

namespace Tinoleaf\Tables\Columns;

use LogicException;
use Tinoleaf\Schema\ImageColumn as SchemaImageColumn;
use Tinoleaf\Schema\ImageRounded;

/** Displays a thumbnail image loaded from Row.media. Not sortable. */
final class ImageColumn extends Column
{
    private ?ImageRounded $rounded = null;

    public static function make(string $column): self
    {
        return new self($column);
    }

    /** Shows a round thumbnail (rounded: "full"), as for an avatar. */
    public function circular(bool $circular = true): self
    {
        $this->rounded = $circular ? ImageRounded::Full : null;

        return $this;
    }

    public function sortable(bool $sortable = true): static
    {
        if ($sortable) {
            throw new LogicException('ImageColumn cannot be sortable.');
        }

        return $this;
    }

    public function getRounded(): ?ImageRounded
    {
        return $this->rounded;
    }

    public function isCircular(): bool
    {
        return $this->rounded === ImageRounded::Full;
    }

    public function toSchema(): SchemaImageColumn
    {
        return new SchemaImageColumn(
            name: $this->name(),
            label: $this->resolvedLabel(),
            sortable: false,
            searchable: false,
            hide_below: $this->hideBelow,
            rounded: $this->rounded,
        );
    }
}
