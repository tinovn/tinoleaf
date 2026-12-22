<?php

declare(strict_types=1);

namespace Tinoleaf\Widgets;

use Closure;
use InvalidArgumentException;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Schema\Stat as SchemaStat;
use Tinoleaf\Schema\StatFormat;

/** One KPI tile of a StatsWidget. */
final class Stat
{
    private ?string $currency = null;

    private ?int $decimals = null;

    private ?string $description = null;

    private ?Icon $icon = null;

    private ?Color $color = null;

    private function __construct(
        private readonly string $label,
        private readonly StatFormat $format,
        private readonly Closure $fetch,
    ) {}

    public static function number(string $label, Closure $fetch): self
    {
        return new self($label, StatFormat::Number, $fetch);
    }

    public static function money(string $label, Closure $fetch): self
    {
        $stat = new self($label, StatFormat::Money, $fetch);
        $stat->currency = 'VND';

        return $stat;
    }

    public static function percent(string $label, Closure $fetch): self
    {
        return new self($label, StatFormat::Percent, $fetch);
    }

    public function currency(string $code): self
    {
        $this->currency = $code;

        return $this;
    }

    public function decimals(int $decimals): self
    {
        $this->decimals = $decimals;

        return $this;
    }

    public function description(string $text): self
    {
        $this->description = $text;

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

    public function getDescription(): ?string
    {
        return $this->description;
    }

    public function getIcon(): ?Icon
    {
        return $this->icon;
    }

    public function getColor(): ?Color
    {
        return $this->color;
    }

    public function getFetcher(): Closure
    {
        return $this->fetch;
    }

    /** Evaluates this stat's callback for $context and formats it for $locale. */
    public function load(WidgetContext $context, Locale $locale = Locale::Vi): SchemaStat
    {
        $value = ($this->fetch)($context);
        if (! ($value instanceof StatValue)) {
            throw new InvalidArgumentException(
                sprintf('Stat "%s" callback must return %s.', $this->label, StatValue::class),
            );
        }

        return $this->toSchema($value, $locale);
    }

    /** Converts a computed StatValue into the wire schema Stat DTO. */
    public function toSchema(StatValue $value, Locale $locale = Locale::Vi): SchemaStat
    {
        if (! $value->isFinite()) {
            throw new InvalidArgumentException(
                sprintf('the stat "%s" is not a finite number', $this->label),
            );
        }

        $badge = $value->getBadge();
        if ($badge === null) {
            $trend = $value->getTrend();
            if ($trend !== null && is_finite($trend)) {
                $badge = StatValue::trendBadge($trend, $locale);
            }
        }

        $description = $value->getDescription();
        if ($description === null || $description === '') {
            $description = ($this->description !== null && $this->description !== '') ? $this->description : null;
        }

        $previousValue = $value->getPreviousValue();
        if ($previousValue === null || $previousValue === '') {
            $prevRaw = $value->getPreviousRaw();
            $previousValue = ($prevRaw !== null && is_finite($prevRaw))
                ? self::formatStatValue($prevRaw, $this->format, $this->currency, $this->decimals, $locale)
                : null;
        }

        $sparkline = self::validateSparkline($this->label, $value->getSparkline());

        return new SchemaStat(
            label: $this->label,
            value: $value->getValue(),
            format: $this->format,
            currency: ($this->currency !== null && $this->currency !== '') ? $this->currency : null,
            decimals: $this->decimals,
            description: $description,
            badge: $badge,
            icon: $this->icon,
            color: $this->color,
            previous_value: $previousValue,
            sparkline: $sparkline,
        );
    }

    /**
     * @param  list<int|float>  $raw
     * @return list<int|float>
     */
    private static function validateSparkline(string $label, array $raw): array
    {
        if (count($raw) > StatValue::MAX_SPARKLINE_POINTS) {
            throw new InvalidArgumentException(
                sprintf(
                    'the stat "%s" has %d sparkline points; maximum is %d',
                    $label,
                    count($raw),
                    StatValue::MAX_SPARKLINE_POINTS,
                ),
            );
        }

        $points = [];
        foreach ($raw as $index => $point) {
            if (is_float($point)) {
                if (! is_finite($point)) {
                    throw new InvalidArgumentException(
                        sprintf('the stat "%s" has a non-finite sparkline value at index %d', $label, $index),
                    );
                }
                if ($point == 0.0) {
                    $point = 0.0;
                }
            }
            $points[] = $point;
        }

        if (count($points) < 2) {
            return [];
        }

        return $points;
    }

    private static function formatStatValue(
        float $value,
        StatFormat $format,
        ?string $currency,
        ?int $decimals,
        Locale $locale,
    ): string {
        if ($format === StatFormat::Money) {
            $code = ($currency !== null && $currency !== '') ? $currency : 'VND';
            $dec = $decimals ?? 0;
            $scaled = $dec > 0 ? $value / (10 ** $dec) : $value;
            $formatted = self::formatGroupedNumber($scaled, $dec, $locale);
            if ($code === 'VND') {
                return $locale === Locale::Vi ? $formatted.' đ' : '₫'.$formatted;
            }

            return $formatted.' '.$code;
        }

        if ($format === StatFormat::Percent) {
            $dec = $decimals ?? 1;

            return self::formatGroupedNumber($value, $dec, $locale).'%';
        }

        $dec = $decimals ?? 0;

        return self::formatGroupedNumber($value, $dec, $locale);
    }

    private static function formatGroupedNumber(float $value, int $decimals, Locale $locale): string
    {
        if ($value == 0.0) {
            $value = 0.0;
        }
        $decSep = $locale === Locale::En ? '.' : ',';
        $thousandsSep = $locale === Locale::En ? ',' : '.';

        return number_format($value, $decimals, $decSep, $thousandsSep);
    }
}
