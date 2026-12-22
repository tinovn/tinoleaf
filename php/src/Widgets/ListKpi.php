<?php

declare(strict_types=1);

namespace Tinoleaf\Widgets;

use Closure;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\StatFormat;

/** Static metadata and optional per-tile loader for one KPI tile in ListKpis (1..=6 tiles). */
final class ListKpi
{
    private ?string $currency = null;

    private ?int $decimals = null;

    private ?Icon $icon = null;

    private ?Color $color = null;

    private ?string $filterTab = null;

    /** @var (Closure(WidgetContext): ListKpiValue)|null */
    private ?Closure $loader = null;

    private function __construct(
        private readonly string $id,
        private readonly string $label,
        private readonly StatFormat $format,
        ?string $currency = null,
    ) {
        $this->currency = $currency;
    }

    public static function number(string $id, string $label): self
    {
        return new self($id, $label, StatFormat::Number);
    }

    public static function money(string $id, string $label, string $currency = 'VND'): self
    {
        return new self($id, $label, StatFormat::Money, $currency);
    }

    public static function percent(string $id, string $label): self
    {
        return new self($id, $label, StatFormat::Percent);
    }

    public function decimals(int $decimals): self
    {
        $this->decimals = $decimals;

        return $this;
    }

    public function icon(Icon $icon): self
    {
        $this->icon = $icon;

        return $this;
    }

    public function color(Color $color): self
    {
        $this->color = $color;

        return $this;
    }

    /** Links clicking this tile to a declared non-all TableTab slug on the resource's table. */
    public function filterTab(string $tabSlug): self
    {
        $this->filterTab = $tabSlug;

        return $this;
    }

    /**
     * Sets an isolated per-tile loader callback.
     *
     * @param  Closure(WidgetContext): ListKpiValue  $loader
     */
    public function load(Closure $loader): self
    {
        $this->loader = $loader;

        return $this;
    }

    public function getId(): string
    {
        return $this->id;
    }

    public function getLabel(): string
    {
        return $this->label;
    }

    public function getFormat(): StatFormat
    {
        return $this->format;
    }

    public function getCurrency(): ?string
    {
        return $this->currency;
    }

    public function getDecimals(): ?int
    {
        return $this->decimals;
    }

    public function getIcon(): ?Icon
    {
        return $this->icon;
    }

    public function getColor(): ?Color
    {
        return $this->color;
    }

    public function getFilterTab(): ?string
    {
        return $this->filterTab;
    }

    /** @return (Closure(WidgetContext): ListKpiValue)|null */
    public function getLoader(): ?Closure
    {
        return $this->loader;
    }
}
