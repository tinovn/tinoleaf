<?php

declare(strict_types=1);

namespace Tinoleaf\Widgets;

use Carbon\CarbonImmutable;
use Carbon\CarbonTimeZone;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;
use Tinoleaf\Schema\DashboardPeriodSpec;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Schema\PeriodPreset;
use Tinoleaf\Schema\PeriodPresetKind;
use Tinoleaf\Support\I18n;

/**
 * Page-level period picker configuration attached to a Panel with Panel::dashboardPeriod() (schema/v1 1.14).
 */
final class DashboardPeriod
{
    public const int DEFAULT_MAX_DAYS = 366;

    public const int MAX_ALLOWED_DAYS = 731;

    private const int MAX_PRESETS = 6;

    /** @var list<array{value: PeriodPresetKind, label: ?string}> */
    private array $presets = [];

    private PeriodPresetKind $defaultPeriod = PeriodPresetKind::Days30;

    private bool $allowCustom = false;

    private bool $allowCompare = false;

    private bool $defaultCompare = false;

    private int $maxDays = self::DEFAULT_MAX_DAYS;

    private function __construct() {}

    /**
     * Standard 4-preset period picker (`today`, `7d`, `30d`, `quarter`) with localized labels,
     * defaulting to `30d` and `max_days = 366`.
     */
    public static function standard(): self
    {
        $self = new self;
        $self->presets = [
            ['value' => PeriodPresetKind::Today, 'label' => null],
            ['value' => PeriodPresetKind::Days7, 'label' => null],
            ['value' => PeriodPresetKind::Days30, 'label' => null],
            ['value' => PeriodPresetKind::Quarter, 'label' => null],
        ];

        return $self;
    }

    /** Starts an empty period picker so you can add only the presets you need via preset(). */
    public static function make(): self
    {
        return new self;
    }

    public function preset(PeriodPresetKind $value, string $label): self
    {
        $this->presets[] = ['value' => $value, 'label' => $label];

        return $this;
    }

    public function defaultPeriod(PeriodPresetKind $value): self
    {
        $this->defaultPeriod = $value;

        return $this;
    }

    public function allowCustom(bool $allow = true): self
    {
        $this->allowCustom = $allow;

        return $this;
    }

    public function allowCompare(bool $allow = true): self
    {
        $this->allowCompare = $allow;

        return $this;
    }

    public function defaultCompare(bool $default = true): self
    {
        $this->defaultCompare = $default;

        return $this;
    }

    public function maxDays(int $days): self
    {
        $this->maxDays = $days;

        return $this;
    }

    /** Boot-time checks run by PanelChecker. */
    public function validate(string $panelId): void
    {
        if ($this->presets === [] || count($this->presets) > self::MAX_PRESETS) {
            throw new InvalidArgumentException(
                sprintf(
                    'Tinoleaf panel `%s`: dashboard_period has %d presets; use 1 to %d.',
                    $panelId,
                    count($this->presets),
                    self::MAX_PRESETS,
                ),
            );
        }

        $seen = [];
        foreach ($this->presets as $entry) {
            $key = $entry['value']->value;
            if (isset($seen[$key])) {
                throw new InvalidArgumentException(
                    "Tinoleaf panel `{$panelId}`: dashboard_period: duplicate preset `{$key}`.",
                );
            }
            $seen[$key] = true;
            if ($entry['label'] !== null && trim($entry['label']) === '') {
                throw new InvalidArgumentException(
                    "Tinoleaf panel `{$panelId}`: dashboard_period: preset `{$key}` needs a non-empty label.",
                );
            }
        }

        if (! isset($seen[$this->defaultPeriod->value])) {
            throw new InvalidArgumentException(
                "Tinoleaf panel `{$panelId}`: dashboard_period: default_period `{$this->defaultPeriod->value}` is not listed in presets.",
            );
        }

        if ($this->maxDays < 1 || $this->maxDays > self::MAX_ALLOWED_DAYS) {
            throw new InvalidArgumentException(
                sprintf(
                    'Tinoleaf panel `%s`: dashboard_period: max_days(%d) must be between 1 and %d.',
                    $panelId,
                    $this->maxDays,
                    self::MAX_ALLOWED_DAYS,
                ),
            );
        }

        if ($this->defaultCompare && ! $this->allowCompare) {
            throw new InvalidArgumentException(
                "Tinoleaf panel `{$panelId}`: dashboard_period: default_compare requires allow_compare.",
            );
        }
    }

    public function toSchema(Locale $locale): DashboardPeriodSpec
    {
        $presets = [];
        foreach ($this->presets as $entry) {
            $label = $entry['label'];
            if ($label === null || trim($label) === '') {
                $label = self::defaultPresetLabel($entry['value'], $locale);
            }
            $presets[] = new PeriodPreset(value: $entry['value'], label: $label);
        }

        return new DashboardPeriodSpec(
            presets: $presets,
            default_period: $this->defaultPeriod,
            allow_custom: $this->allowCustom,
            allow_compare: $this->allowCompare,
            default_compare: $this->defaultCompare,
            max_days: $this->maxDays,
        );
    }

    /**
     * Validates query parameters and resolves [start, end) (plus optional previous period) at $now
     * in $timezone. Throws ValidationException on invalid input.
     */
    public function resolve(
        CarbonImmutable $now,
        CarbonTimeZone $timezone,
        Locale $locale,
        ?string $period = null,
        ?string $from = null,
        ?string $to = null,
        ?string $compare = null,
    ): ResolvedPeriod {
        $localNow = $now->setTimezone($timezone);
        $today = $localNow->startOfDay();

        $rawCompare = trim((string) ($compare ?? ''));
        $isCompare = match ($rawCompare) {
            '' => $this->defaultCompare && $this->allowCompare,
            '1', 'true' => $this->allowCompare
                ? true
                : throw ValidationException::withMessages(['compare' => [I18n::get('compare_not_allowed', $locale)]]),
            '0', 'false' => false,
            default => throw ValidationException::withMessages(['compare' => [I18n::get('compare_not_allowed', $locale)]]),
        };

        $rawPeriod = trim((string) ($period ?? ''));
        if ($rawPeriod === '') {
            $preset = $this->defaultPeriod->value;
            [$fromDate, $toDate] = self::presetDates($this->defaultPeriod, $today);
        } elseif ($rawPeriod === 'custom') {
            if (! $this->allowCustom) {
                throw ValidationException::withMessages(['period' => [I18n::get('custom_period_not_allowed', $locale)]]);
            }
            $fromDate = self::parseIsoDate($from, $timezone);
            if ($fromDate === null) {
                throw ValidationException::withMessages(['from' => [I18n::get('period_date_required', $locale)]]);
            }
            $toDate = self::parseIsoDate($to, $timezone);
            if ($toDate === null) {
                throw ValidationException::withMessages(['to' => [I18n::get('period_date_required', $locale)]]);
            }
            if ($fromDate->greaterThan($toDate)) {
                throw ValidationException::withMessages(['to' => [I18n::get('period_date_order', $locale)]]);
            }
            $daysCheck = self::inclusiveDays($fromDate, $toDate);
            if ($daysCheck > $this->maxDays) {
                throw ValidationException::withMessages(['to' => [I18n::periodMaxDays($locale, $this->maxDays)]]);
            }
            $preset = 'custom';
        } else {
            $kind = PeriodPresetKind::tryFrom($rawPeriod);
            if ($kind === null || ! $this->hasPreset($kind)) {
                throw ValidationException::withMessages(['period' => [I18n::get('unknown_period', $locale)]]);
            }
            $preset = $kind->value;
            [$fromDate, $toDate] = self::presetDates($kind, $today);
        }

        $days = self::inclusiveDays($fromDate, $toDate);
        $start = $fromDate->startOfDay()->utc();
        $end = $toDate->addDay()->startOfDay()->utc();

        $previousStart = null;
        $previousEnd = null;
        if ($isCompare) {
            $previousStart = $fromDate->subDays($days)->startOfDay()->utc();
            $previousEnd = $start;
        }

        return new ResolvedPeriod(
            preset: $preset,
            from: $fromDate->format('Y-m-d'),
            to: $toDate->format('Y-m-d'),
            days: $days,
            start: $start,
            end: $end,
            previousStart: $previousStart,
            previousEnd: $previousEnd,
            compare: $isCompare,
        );
    }

    private function hasPreset(PeriodPresetKind $kind): bool
    {
        foreach ($this->presets as $entry) {
            if ($entry['value'] === $kind) {
                return true;
            }
        }

        return false;
    }

    private static function defaultPresetLabel(PeriodPresetKind $kind, Locale $locale): string
    {
        if ($locale === Locale::En) {
            return match ($kind) {
                PeriodPresetKind::Today => 'Today',
                PeriodPresetKind::Days7 => '7 days',
                PeriodPresetKind::Days30 => '30 days',
                PeriodPresetKind::Quarter => 'This quarter',
                PeriodPresetKind::Year => 'This year',
            };
        }

        return match ($kind) {
            PeriodPresetKind::Today => 'Hôm nay',
            PeriodPresetKind::Days7 => '7 ngày',
            PeriodPresetKind::Days30 => '30 ngày',
            PeriodPresetKind::Quarter => 'Quý này',
            PeriodPresetKind::Year => 'Năm nay',
        };
    }

    /**
     * @return array{0: CarbonImmutable, 1: CarbonImmutable}
     */
    private static function presetDates(PeriodPresetKind $kind, CarbonImmutable $today): array
    {
        $from = match ($kind) {
            PeriodPresetKind::Today => $today,
            PeriodPresetKind::Days7 => $today->subDays(6),
            PeriodPresetKind::Days30 => $today->subDays(29),
            PeriodPresetKind::Quarter => $today->setDate(
                $today->year,
                (int) (intdiv($today->month - 1, 3) * 3 + 1),
                1,
            )->startOfDay(),
            PeriodPresetKind::Year => $today->setDate($today->year, 1, 1)->startOfDay(),
        };

        return [$from, $today];
    }

    private static function parseIsoDate(?string $raw, CarbonTimeZone $timezone): ?CarbonImmutable
    {
        $text = trim((string) ($raw ?? ''));
        if (preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $text, $matches) !== 1) {
            return null;
        }
        $year = (int) $matches[1];
        $month = (int) $matches[2];
        $day = (int) $matches[3];
        if (! checkdate($month, $day, $year)) {
            return null;
        }

        return CarbonImmutable::create($year, $month, $day, 0, 0, 0, $timezone);
    }

    private static function inclusiveDays(CarbonImmutable $from, CarbonImmutable $to): int
    {
        $a = CarbonImmutable::create($from->year, $from->month, $from->day, 0, 0, 0, 'UTC');
        $b = CarbonImmutable::create($to->year, $to->month, $to->day, 0, 0, 0, 'UTC');

        return (int) $a->diffInDays($b, true) + 1;
    }
}
