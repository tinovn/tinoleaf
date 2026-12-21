<?php

declare(strict_types=1);

namespace Tinoleaf\Tables;

use Closure;
use InvalidArgumentException;
use Tinoleaf\Schema\CsvImportColumn;
use Tinoleaf\Schema\CsvImportSpec;

/** CSV import configuration builder for a resource table. */
final class CsvImport
{
    public const int DEFAULT_MAX_ROWS = 1_000;

    public const int DEFAULT_MAX_KB = 2_048;

    public const int MAX_ROWS = 50_000;

    public const int MAX_KB = 10_240;

    private int $maxRows = self::DEFAULT_MAX_ROWS;

    private int $maxKb = self::DEFAULT_MAX_KB;

    /** @var list<CsvImportColumn> */
    private array $columns = [];

    /** @var Closure|array{0: class-string|object, 1: string}|null */
    private Closure|array|null $canImport = null;

    private function __construct() {}

    public static function make(): self
    {
        return new self;
    }

    public function maxRows(int $maxRows): self
    {
        $this->maxRows = $maxRows;

        return $this;
    }

    public function maxKb(int $maxKb): self
    {
        $this->maxKb = $maxKb;

        return $this;
    }

    /** @param  Closure|array{0: class-string|object, 1: string}  $callback */
    public function canImport(Closure|array $callback): self
    {
        $this->canImport = $callback;

        return $this;
    }

    public function column(string $name, string $label, bool $required = false): self
    {
        $this->columns[] = new CsvImportColumn(
            name: $name,
            label: $label,
            required: $required,
        );

        return $this;
    }

    public function getMaxRows(): int
    {
        return $this->maxRows;
    }

    public function getMaxKb(): int
    {
        return $this->maxKb;
    }

    /** @return list<CsvImportColumn> */
    public function getColumns(): array
    {
        return $this->columns;
    }

    public function hasCanImport(): bool
    {
        return $this->canImport !== null;
    }

    /** @return Closure|array{0: class-string|object, 1: string}|null */
    public function getCanImport(): Closure|array|null
    {
        return $this->canImport;
    }

    public function validate(string $where = ''): void
    {
        $prefix = $where !== '' ? "{$where}: " : '';
        if ($this->canImport === null) {
            throw new InvalidArgumentException(
                "{$prefix}CSV import is missing canImport(..). Add ->canImport(..) to declare who may import rows.",
            );
        }
        if ($this->maxRows < 1 || $this->maxRows > self::MAX_ROWS) {
            throw new InvalidArgumentException(
                sprintf('%sCSV import maxRows(%d) must be between 1 and %d.', $prefix, $this->maxRows, self::MAX_ROWS),
            );
        }
        if ($this->maxKb < 1 || $this->maxKb > self::MAX_KB) {
            throw new InvalidArgumentException(
                sprintf('%sCSV import maxKb(%d) must be between 1 and %d.', $prefix, $this->maxKb, self::MAX_KB),
            );
        }
        if ($this->columns === []) {
            throw new InvalidArgumentException(
                "{$prefix}CSV import has no columns. Add at least one ->column(name, label, required).",
            );
        }

        $seenNames = [];
        $seenLabels = [];
        foreach ($this->columns as $col) {
            if (! self::isValidFieldName($col->name)) {
                throw new InvalidArgumentException(
                    sprintf(
                        '%sCSV import column `%s` must be a valid field name (letters, digits, `_`, `.`, up to 128 characters).',
                        $prefix,
                        $col->name,
                    ),
                );
            }
            if (trim($col->label) === '') {
                throw new InvalidArgumentException(
                    sprintf('%sCSV import column `%s` label cannot be empty. Pass a human-readable header label.', $prefix, $col->name),
                );
            }
            if (isset($seenNames[$col->name])) {
                throw new InvalidArgumentException(
                    sprintf('%sduplicate CSV import column `%s`. Remove the duplicate ->column(..) call.', $prefix, $col->name),
                );
            }
            $seenNames[$col->name] = true;

            $normalizedLabel = mb_strtolower(trim($col->label), 'UTF-8');
            if (isset($seenLabels[$normalizedLabel])) {
                throw new InvalidArgumentException(
                    sprintf('%sduplicate CSV import column label `%s`. Give each imported column a distinct label.', $prefix, $col->label),
                );
            }
            $seenLabels[$normalizedLabel] = true;
        }
    }

    public function toSchema(): CsvImportSpec
    {
        return new CsvImportSpec(
            max_rows: $this->maxRows,
            max_kb: $this->maxKb,
            columns: $this->columns,
        );
    }

    private static function isValidFieldName(string $name): bool
    {
        return $name !== ''
            && strlen($name) <= 128
            && preg_match('/^[A-Za-z_][A-Za-z0-9_.]*$/', $name) === 1;
    }
}
