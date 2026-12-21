<?php

declare(strict_types=1);

namespace Tinoleaf\Tables\Filters;

use InvalidArgumentException;
use Tinoleaf\Check\PanelChecker;
use Tinoleaf\Schema\DateFormat;
use Tinoleaf\Schema\DateRangeFilter as SchemaDateRangeFilter;

/**
 * Date-range table filter sent as `filter[name]=YYYY-MM-DD..YYYY-MM-DD` (also open-ended `from..` or `..to`).
 *
 * Pure `Date` columns compare calendar dates inclusively (`col >= from AND col <= to`); `DateTime`/`Timestamp`
 * columns convert `[from, to]` into `[from 00:00:00, (to + 1 day) 00:00:00)` in the panel's timezone.
 */
final class DateRangeFilter extends Filter
{
    private ?string $defaultFrom = null;

    private ?string $defaultTo = null;

    private ?string $minDate = null;

    private ?string $maxDate = null;

    private bool $presets = false;

    private ?DateFormat $explicitFormat = null;

    public static function make(string $column): self
    {
        return new self($column);
    }

    public function defaultFrom(string $from): self
    {
        $this->defaultFrom = $from;

        return $this;
    }

    public function defaultTo(string $to): self
    {
        $this->defaultTo = $to;

        return $this;
    }

    public function defaultRange(string $from, string $to): self
    {
        $this->defaultFrom = $from;
        $this->defaultTo = $to;

        return $this;
    }

    public function minDate(string $min): self
    {
        $this->minDate = $min;

        return $this;
    }

    public function maxDate(string $max): self
    {
        $this->maxDate = $max;

        return $this;
    }

    public function presets(bool $presets = true): self
    {
        $this->presets = $presets;

        return $this;
    }

    /** Marks the underlying SQL column as a pure calendar `DATE` (`YYYY-MM-DD`). */
    public function date(): self
    {
        $this->explicitFormat = DateFormat::Date;

        return $this;
    }

    /** Marks the underlying SQL column as a `DATETIME`/`TIMESTAMP` evaluated in `panel.timezone`. */
    public function datetime(): self
    {
        $this->explicitFormat = DateFormat::Datetime;

        return $this;
    }

    public function getDefaultFrom(): ?string
    {
        return $this->defaultFrom;
    }

    public function getDefaultTo(): ?string
    {
        return $this->defaultTo;
    }

    public function getMinDate(): ?string
    {
        return $this->minDate;
    }

    public function getMaxDate(): ?string
    {
        return $this->maxDate;
    }

    public function hasPresets(): bool
    {
        return $this->presets;
    }

    public function getExplicitFormat(): ?DateFormat
    {
        return $this->explicitFormat;
    }

    /**
     * Parses a strict 10-byte `YYYY-MM-DD` real calendar date (`"2026-02-30"` returns `null`).
     */
    public static function parseIsoDateStrict(string $raw): ?string
    {
        if (strlen($raw) !== 10 || preg_match('/\A(\d{4})-(\d{2})-(\d{2})\z/', $raw, $m) !== 1) {
            return null;
        }

        $year = (int) $m[1];
        $month = (int) $m[2];
        $day = (int) $m[3];
        if ($year < 1 || $year > 9999 || ! checkdate($month, $day, $year)) {
            return null;
        }

        return $raw;
    }

    public function validate(string $where = ''): void
    {
        $prefix = $where !== '' ? "{$where}: " : '';
        if (! PanelChecker::isPlainIdentifier($this->name)) {
            throw new InvalidArgumentException(
                sprintf(
                    '%sdate_range filter `%s` must use a plain column identifier (letters, digits, `_`).',
                    $prefix,
                    $this->name,
                ),
            );
        }

        $checkAttr = function (string $attr, ?string $raw) use ($prefix): ?string {
            if ($raw === null || $raw === '') {
                return null;
            }
            $parsed = self::parseIsoDateStrict($raw);
            if ($parsed === null) {
                throw new InvalidArgumentException(
                    sprintf(
                        '%sdate_range filter `%s` `%s` `%s` must be a valid calendar date in `YYYY-MM-DD` format.',
                        $prefix,
                        $this->name,
                        $attr,
                        $raw,
                    ),
                );
            }

            return $parsed;
        };

        $defFrom = $checkAttr('default_from', $this->defaultFrom);
        $defTo = $checkAttr('default_to', $this->defaultTo);
        $minD = $checkAttr('min_date', $this->minDate);
        $maxD = $checkAttr('max_date', $this->maxDate);

        if ($defFrom !== null && $defTo !== null && strcmp($defFrom, $defTo) > 0) {
            throw new InvalidArgumentException(
                sprintf(
                    '%sdate_range filter `%s` `default_from` (`%s`) cannot be after `default_to` (`%s`).',
                    $prefix,
                    $this->name,
                    $defFrom,
                    $defTo,
                ),
            );
        }

        if ($minD !== null && $maxD !== null && strcmp($minD, $maxD) > 0) {
            throw new InvalidArgumentException(
                sprintf(
                    '%sdate_range filter `%s` `min_date` (`%s`) cannot be after `max_date` (`%s`).',
                    $prefix,
                    $this->name,
                    $minD,
                    $maxD,
                ),
            );
        }

        if ($minD !== null && (($defFrom !== null && strcmp($defFrom, $minD) < 0) || ($defTo !== null && strcmp($defTo, $minD) < 0))) {
            throw new InvalidArgumentException(
                sprintf(
                    '%sdate_range filter `%s` default range falls before `min_date` (`%s`).',
                    $prefix,
                    $this->name,
                    $minD,
                ),
            );
        }

        if ($maxD !== null && (($defFrom !== null && strcmp($defFrom, $maxD) > 0) || ($defTo !== null && strcmp($defTo, $maxD) > 0))) {
            throw new InvalidArgumentException(
                sprintf(
                    '%sdate_range filter `%s` default range falls after `max_date` (`%s`).',
                    $prefix,
                    $this->name,
                    $maxD,
                ),
            );
        }
    }

    public function toSchema(): SchemaDateRangeFilter
    {
        return new SchemaDateRangeFilter(
            name: $this->name,
            label: $this->getLabel(),
            default_from: ($this->defaultFrom !== null && $this->defaultFrom !== '') ? $this->defaultFrom : null,
            default_to: ($this->defaultTo !== null && $this->defaultTo !== '') ? $this->defaultTo : null,
            min_date: ($this->minDate !== null && $this->minDate !== '') ? $this->minDate : null,
            max_date: ($this->maxDate !== null && $this->maxDate !== '') ? $this->maxDate : null,
            presets: $this->presets,
        );
    }
}
