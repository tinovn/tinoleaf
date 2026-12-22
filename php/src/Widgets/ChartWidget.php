<?php

declare(strict_types=1);

namespace Tinoleaf\Widgets;

use Closure;
use InvalidArgumentException;
use RuntimeException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tinoleaf\Schema\ChartRangeOption;
use Tinoleaf\Schema\ChartSeriesData;
use Tinoleaf\Schema\ChartValueFormat;
use Tinoleaf\Schema\ChartVariant;
use Tinoleaf\Schema\ChartWidget as SchemaChartWidget;
use Tinoleaf\Schema\ChartWidgetData;

/** Dashboard chart widget loaded from GET {path}/_widgets/{id}?range=<key>. */
final class ChartWidget extends Widget
{
    public const int MAX_LABELS = 366;

    public const int MAX_SERIES = 8;

    public const int MAX_RANGES = 6;

    private ?string $subtitle = null;

    private ChartVariant $variant = ChartVariant::Bar;

    private ?ChartValueFormat $format = null;

    private ?string $currency = null;

    private bool $yAxis = false;

    private bool $highlightLast = false;

    private ?int $every = null;

    /** @var list<ChartRange> */
    private array $ranges = [];

    private ?string $defaultRange = null;

    private bool $tableView = false;

    private bool $csvDownload = false;

    private ?Closure $fetch = null;

    private function __construct(string $id, string $title)
    {
        parent::__construct($id);
        $this->title = $title;
    }

    public static function make(string $id, string $title): self
    {
        return new self($id, $title);
    }

    public function subtitle(string $subtitle): self
    {
        $this->subtitle = $subtitle;

        return $this;
    }

    public function variant(ChartVariant $variant): self
    {
        $this->variant = $variant;

        return $this;
    }

    public function bar(): self
    {
        $this->variant = ChartVariant::Bar;

        return $this;
    }

    public function groupedBar(): self
    {
        $this->variant = ChartVariant::GroupedBar;

        return $this;
    }

    public function line(): self
    {
        $this->variant = ChartVariant::Line;

        return $this;
    }

    public function areaHero(): self
    {
        $this->variant = ChartVariant::AreaHero;

        return $this;
    }

    public function donut(): self
    {
        $this->variant = ChartVariant::Donut;

        return $this;
    }

    public function tableView(bool $on = true): self
    {
        $this->tableView = $on;

        return $this;
    }

    public function csvDownload(bool $on = true): self
    {
        $this->csvDownload = $on;

        return $this;
    }

    public function format(ChartValueFormat $format): self
    {
        $this->format = $format;

        return $this;
    }

    public function number(): self
    {
        $this->format = ChartValueFormat::Number;
        $this->currency = null;

        return $this;
    }

    public function money(string $currency = 'VND'): self
    {
        $this->format = ChartValueFormat::Money;
        $this->currency = $currency;

        return $this;
    }

    public function percent(): self
    {
        $this->format = ChartValueFormat::Percent;
        $this->currency = null;

        return $this;
    }

    public function currency(string $code): self
    {
        $this->currency = $code;

        return $this;
    }

    public function yAxis(bool $on = true): self
    {
        $this->yAxis = $on;

        return $this;
    }

    public function highlightLast(bool $on = true): self
    {
        $this->highlightLast = $on;

        return $this;
    }

    public function every(int $n): self
    {
        $this->every = $n;

        return $this;
    }

    public function ranges(ChartRange ...$ranges): self
    {
        $this->ranges = array_values($ranges);

        return $this;
    }

    public function defaultRange(string $key): self
    {
        $this->defaultRange = $key;

        return $this;
    }

    /** Registers the callback computing ChartData from WidgetContext. */
    public function load(Closure $fetch): self
    {
        $this->fetch = $fetch;

        return $this;
    }

    public function getVariant(): ChartVariant
    {
        return $this->variant;
    }

    /** @return list<ChartRangeOption> */
    public function getRanges(): array
    {
        return array_map(static fn (ChartRange $r): ChartRangeOption => $r->toSchema(), $this->ranges);
    }

    public function getDefaultRange(): ?string
    {
        return $this->defaultRange;
    }

    public function hasLoader(): bool
    {
        return $this->fetch !== null;
    }

    public function getLoader(): ?Closure
    {
        return $this->fetch;
    }

    public function isValidRange(string $key): bool
    {
        if ($key === '' || $this->ranges === []) {
            return false;
        }
        foreach ($this->ranges as $range) {
            if ($range->key === $key) {
                return true;
            }
        }

        return false;
    }

    public function resolveRange(string $rangeKey = ''): string
    {
        if ($rangeKey !== '') {
            return $rangeKey;
        }
        if ($this->defaultRange !== null && $this->defaultRange !== '') {
            return $this->defaultRange;
        }
        if ($this->ranges !== []) {
            return $this->ranges[0]->key;
        }

        return '';
    }

    public function validate(): void
    {
        parent::validate();

        if ($this->title === null || trim($this->title) === '') {
            throw new InvalidArgumentException("chart widget `{$this->id}` needs a non-empty title.");
        }
        if ($this->fetch === null) {
            throw new InvalidArgumentException("chart widget `{$this->id}` has no load(..) handler.");
        }
        if ($this->every !== null && ($this->every < 1 || $this->every > 31)) {
            throw new InvalidArgumentException(
                sprintf('chart widget `%s`: every(%d) must be between 1 and 31.', $this->id, $this->every),
            );
        }
        if ($this->currency !== null && $this->currency !== '' && preg_match('/^[A-Z]{3}$/', $this->currency) !== 1) {
            throw new InvalidArgumentException(
                "chart widget `{$this->id}`: currency `{$this->currency}` must be a 3-letter uppercase ISO 4217 code.",
            );
        }
        if (count($this->ranges) > self::MAX_RANGES) {
            throw new InvalidArgumentException(
                sprintf('chart widget `%s` has %d ranges; at most %d.', $this->id, count($this->ranges), self::MAX_RANGES),
            );
        }

        $keys = [];
        foreach ($this->ranges as $range) {
            if (! self::isValidSlug($range->key)) {
                throw new InvalidArgumentException(
                    "chart widget `{$this->id}`: range key `{$range->key}` must use lowercase letters, digits and `-`.",
                );
            }
            if (isset($keys[$range->key])) {
                throw new InvalidArgumentException(
                    "chart widget `{$this->id}`: duplicate range key `{$range->key}`.",
                );
            }
            $keys[$range->key] = true;
            if (trim($range->label) === '') {
                throw new InvalidArgumentException(
                    "chart widget `{$this->id}`: range `{$range->key}` needs a non-empty label.",
                );
            }
        }

        if ($this->defaultRange !== null && $this->defaultRange !== '') {
            if (! self::isValidSlug($this->defaultRange)) {
                throw new InvalidArgumentException(
                    "chart widget `{$this->id}`: default_range `{$this->defaultRange}` must use lowercase letters, digits and `-`.",
                );
            }
            if (! isset($keys[$this->defaultRange])) {
                throw new InvalidArgumentException(
                    "chart widget `{$this->id}`: default_range `{$this->defaultRange}` is not listed in ranges.",
                );
            }
        }
    }

    public function toSchema(): SchemaChartWidget
    {
        return new SchemaChartWidget(
            id: $this->id,
            title: $this->title ?? '',
            variant: $this->variant,
            subtitle: ($this->subtitle !== null && $this->subtitle !== '') ? $this->subtitle : null,
            span: $this->span,
            format: $this->format,
            currency: ($this->currency !== null && $this->currency !== '') ? $this->currency : null,
            y_axis: $this->yAxis,
            highlight_last: $this->highlightLast,
            every: $this->every,
            ranges: $this->getRanges(),
            default_range: ($this->defaultRange !== null && $this->defaultRange !== '') ? $this->defaultRange : null,
            table_view: $this->tableView,
            csv_download: $this->csvDownload,
        );
    }

    /**
     * Evaluates the load() callback for $context and optional $rangeKey, validating the payload
     * against schema v1 limits (<= 366 labels, <= 8 series, <= 1 series for area_hero, finite numbers).
     */
    public function data(WidgetContext $context, string $rangeKey = ''): ChartWidgetData
    {
        if ($rangeKey !== '' && ! $this->isValidRange($rangeKey)) {
            throw new HttpException(
                422,
                "chart widget `{$this->id}` does not accept range `{$rangeKey}`",
            );
        }
        if ($this->fetch === null) {
            throw new RuntimeException("chart widget `{$this->id}` has no load handler");
        }

        $effectiveRange = $rangeKey !== ''
            ? $rangeKey
            : ($context->period === null ? $this->resolveRange('') : '');

        $effectiveContext = new WidgetContext(
            user: $context->user,
            timezone: $context->timezone,
            range: $effectiveRange,
            period: $context->period,
        );

        $raw = ($this->fetch)($effectiveContext);
        if (! ($raw instanceof ChartData)) {
            throw new InvalidArgumentException(
                sprintf('chart widget `%s` load callback must return %s.', $this->id, ChartData::class),
            );
        }

        return $this->validateChartData($raw);
    }

    private function validateChartData(ChartData $raw): ChartWidgetData
    {
        $labels = $raw->getLabels();
        $rawSeries = $raw->getSeries();

        if (count($labels) > self::MAX_LABELS) {
            throw new InvalidArgumentException(
                sprintf(
                    'chart widget `%s` returned %d labels; maximum is %d',
                    $this->id,
                    count($labels),
                    self::MAX_LABELS,
                ),
            );
        }
        if (count($rawSeries) > self::MAX_SERIES) {
            throw new InvalidArgumentException(
                sprintf(
                    'chart widget `%s` returned %d series; maximum is %d',
                    $this->id,
                    count($rawSeries),
                    self::MAX_SERIES,
                ),
            );
        }
        if ($this->variant === ChartVariant::AreaHero && count($rawSeries) > 1) {
            throw new InvalidArgumentException(
                sprintf(
                    'chart widget `%s` with variant `area_hero` returned %d series; at most 1 is allowed',
                    $this->id,
                    count($rawSeries),
                ),
            );
        }
        if ($this->variant === ChartVariant::Donut && count($rawSeries) > 1) {
            throw new InvalidArgumentException(
                sprintf(
                    'chart widget `%s` with variant `donut` returned %d series; at most 1 is allowed',
                    $this->id,
                    count($rawSeries),
                ),
            );
        }

        $labelCount = count($labels);
        $series = [];
        foreach ($rawSeries as $idx => $entry) {
            if (trim($entry->getName()) === '') {
                throw new InvalidArgumentException(
                    sprintf('chart widget `%s` series #%d has an empty name', $this->id, $idx),
                );
            }
            $rawValues = $entry->getValues();
            if (count($rawValues) !== $labelCount) {
                throw new InvalidArgumentException(
                    sprintf(
                        'chart widget `%s` series "%s" has %d values, expected %d to match labels',
                        $this->id,
                        $entry->getName(),
                        count($rawValues),
                        $labelCount,
                    ),
                );
            }

            $values = [];
            foreach ($rawValues as $i => $v) {
                if (is_float($v)) {
                    if (! is_finite($v)) {
                        throw new InvalidArgumentException(
                            sprintf(
                                'chart widget `%s` series "%s" has a non-finite number at index %d',
                                $this->id,
                                $entry->getName(),
                                $i,
                            ),
                        );
                    }
                    if ($v == 0.0) {
                        $v = 0.0;
                    }
                }
                if ($this->variant === ChartVariant::Donut && $v < 0) {
                    throw new InvalidArgumentException(
                        sprintf(
                            'chart widget `%s` with variant `donut` series "%s" has a negative value at index %d',
                            $this->id,
                            $entry->getName(),
                            $i,
                        ),
                    );
                }
                $values[] = $v;
            }

            $series[] = new ChartSeriesData(
                name: $entry->getName(),
                values: $values,
                color: $entry->getColor(),
            );
        }

        $summary = $raw->getSummary();
        $delta = $raw->getDelta();

        return new ChartWidgetData(
            labels: $labels,
            series: $series,
            summary: ($summary !== null && $summary !== '') ? $summary : null,
            delta: ($delta !== null && $delta !== '') ? $delta : null,
            delta_tone: $raw->getDeltaTone(),
        );
    }

    private static function isValidSlug(string $slug): bool
    {
        return $slug !== '' && strlen($slug) <= 64 && preg_match('/^[a-z0-9][a-z0-9-]*$/', $slug) === 1;
    }
}
