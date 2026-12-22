<?php

declare(strict_types=1);

namespace Tinoleaf\Widgets;

use RoundingMode;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Schema\StatBadge;

/** Value returned by a Stat callback: a finite number plus optional trend chip, custom badge, and description. */
final class StatValue
{
    public const int MAX_SPARKLINE_POINTS = 60;

    private ?float $trend = null;

    private ?StatBadge $badge = null;

    private ?string $description = null;

    private ?string $previousValue = null;

    private ?float $previousRaw = null;

    /** @var list<int|float> */
    private array $sparkline = [];

    private function __construct(
        private readonly int|float $value,
        private readonly bool $finite,
    ) {}

    /**
     * Constructs a StatValue from an integer or float.
     * Non-finite numbers (NAN, INF, -INF) are marked invalid so the widget fails rather than emitting invalid JSON.
     */
    public static function of(int|float $value): self
    {
        if (is_float($value)) {
            if (! is_finite($value)) {
                return new self(0, false);
            }
            if ($value == 0.0) {
                $value = 0.0;
            }
        }

        return new self($value, true);
    }

    /** Sets a period-over-period trend chip (e.g. "+12,1%" in vi, "+12.1%" in en); NAN/INF omits the chip. */
    public function trend(float $percent): self
    {
        $copy = clone $this;
        $copy->trend = $percent;

        return $copy;
    }

    /** Sets a custom status chip next to the number. Wins over trend(). */
    public function badge(string $label, Color $color): self
    {
        $copy = clone $this;
        $copy->badge = new StatBadge(label: $label, color: $color);

        return $copy;
    }

    /** Overrides Stat::description() for this load. */
    public function description(string $text): self
    {
        $copy = clone $this;
        $copy->description = $text;

        return $copy;
    }

    /** Sets the formatted value from the previous comparison period (e.g. "42.100.000 đ"). */
    public function previousValue(string $text): self
    {
        $copy = clone $this;
        $copy->previousValue = $text;

        return $copy;
    }

    /**
     * Records the previous period's raw value, formatting previous_value in the stat's format and
     * panel locale and setting the percent trend chip when $previous > 0.
     */
    public function comparePrevious(int|float $current, int|float $previous): self
    {
        $copy = clone $this;
        $prevFloat = (float) $previous;
        $currFloat = (float) $current;
        if (is_finite($prevFloat)) {
            $copy->previousRaw = $prevFloat;
            if (is_finite($currFloat) && $prevFloat > 0.0) {
                $copy->trend = (($currFloat - $prevFloat) / $prevFloat) * 100.0;
            }
        }

        return $copy;
    }

    /**
     * Attaches 2..=60 finite trend points drawn as a compact sparkline inside the KPI card.
     * Lists with fewer than 2 points are omitted; > 60 points or NAN/INF fails the widget with 500.
     *
     * @param  list<int|float>  $points
     */
    public function sparkline(array $points): self
    {
        $copy = clone $this;
        $copy->sparkline = $points;

        return $copy;
    }

    public function isFinite(): bool
    {
        return $this->finite;
    }

    public function getValue(): int|float
    {
        return $this->value;
    }

    public function getTrend(): ?float
    {
        return $this->trend;
    }

    public function getBadge(): ?StatBadge
    {
        return $this->badge;
    }

    public function getDescription(): ?string
    {
        return $this->description;
    }

    public function getPreviousValue(): ?string
    {
        return $this->previousValue;
    }

    public function getPreviousRaw(): ?float
    {
        return $this->previousRaw;
    }

    /** @return list<int|float> */
    public function getSparkline(): array
    {
        return $this->sparkline;
    }

    /**
     * Formats a finite trend percentage into a StatBadge: "+12,1%" in Vietnamese, "+12.1%" in English;
     * one decimal (half away from zero); green up, red down, neutral at zero.
     */
    public static function trendBadge(float $percent, Locale $locale): StatBadge
    {
        $rounded = round($percent, 1, RoundingMode::HalfAwayFromZero);
        if ($rounded == 0.0) {
            $rounded = 0.0;
        }
        $sign = $rounded > 0.0 ? '+' : '';
        $label = sprintf('%s%.1f%%', $sign, $rounded);
        if ($locale === Locale::Vi) {
            $label = str_replace('.', ',', $label);
        }
        $color = match (true) {
            $rounded > 0.0 => Color::Success,
            $rounded < 0.0 => Color::Danger,
            default => Color::Neutral,
        };

        return new StatBadge(label: $label, color: $color);
    }
}
