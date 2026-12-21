<?php

declare(strict_types=1);

namespace Tinoleaf\Tables\Filters;

use Tinoleaf\Schema\Filter as SchemaFilter;
use Tinoleaf\Support\Label;

/** Base builder for table filters emitted in Table.filters. */
abstract class Filter
{
    protected ?string $label = null;

    public function __construct(
        protected readonly string $name,
    ) {}

    public function label(string $label): static
    {
        $this->label = $label;

        return $this;
    }

    public function getName(): string
    {
        return $this->name;
    }

    public function getLabel(): string
    {
        return $this->label ?? Label::fromColumn($this->name);
    }

    public function hasExplicitLabel(): bool
    {
        return $this->label !== null;
    }

    public function validate(string $where = ''): void {}

    abstract public function toSchema(): SchemaFilter;
}
