<?php

declare(strict_types=1);

namespace Tinoleaf\Widgets;

use Closure;
use InvalidArgumentException;
use Tinoleaf\Schema\Widget as SchemaWidget;
use Tinoleaf\Schema\WidgetSpan;

/** Base builder for dashboard widgets (StatsWidget, TableWidget, ChartWidget). */
abstract class Widget
{
    protected ?string $title = null;

    protected ?WidgetSpan $span = null;

    /** @var Closure|array{0: class-string|object, 1: string}|null */
    protected Closure|array|null $canView = null;

    protected function __construct(
        protected readonly string $id,
    ) {}

    public function title(string $title): static
    {
        $this->title = $title;

        return $this;
    }

    public function span(WidgetSpan $span): static
    {
        $this->span = $span;

        return $this;
    }

    /** @param  Closure|array{0: class-string|object, 1: string}  $callback */
    public function canView(Closure|array $callback): static
    {
        $this->canView = $callback;

        return $this;
    }

    public function getId(): string
    {
        return $this->id;
    }

    public function getTitle(): ?string
    {
        return $this->title;
    }

    public function getSpan(): ?WidgetSpan
    {
        return $this->span;
    }

    public function hasCanView(): bool
    {
        return $this->canView !== null;
    }

    /** @return Closure|array{0: class-string|object, 1: string}|null */
    public function getCanView(): Closure|array|null
    {
        return $this->canView;
    }

    public function validate(): void
    {
        if ($this->id === '' || strlen($this->id) > 64 || preg_match('/^[a-z0-9][a-z0-9-]*$/', $this->id) !== 1) {
            throw new InvalidArgumentException(
                "widget `{$this->id}`: id must use lowercase letters, digits and `-` (1 to 64 characters).",
            );
        }
    }

    abstract public function toSchema(): SchemaWidget;
}
