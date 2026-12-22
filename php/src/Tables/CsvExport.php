<?php

declare(strict_types=1);

namespace Tinoleaf\Tables;

use Closure;
use InvalidArgumentException;
use Tinoleaf\Schema\CsvExportSpec;

/** CSV export configuration builder for a resource table. */
final class CsvExport
{
    public const int DEFAULT_MAX_ROWS = 10_000;

    public const int MAX_ROWS = 50_000;

    private ?string $filename = null;

    private bool $filenameSet = false;

    private int $maxRows = self::DEFAULT_MAX_ROWS;

    /** @var Closure|array{0: class-string|object, 1: string}|null */
    private Closure|array|null $canExport = null;

    /** @var Closure|array{0: class-string|object, 1: string}|null */
    private Closure|array|null $canExportUnmasked = null;

    private function __construct() {}

    public static function make(): self
    {
        return new self;
    }

    public function filename(string $filename): self
    {
        $this->filename = $filename;
        $this->filenameSet = true;

        return $this;
    }

    public function maxRows(int $maxRows): self
    {
        $this->maxRows = $maxRows;

        return $this;
    }

    /** @param  Closure|array{0: class-string|object, 1: string}  $callback */
    public function canExport(Closure|array $callback): self
    {
        $this->canExport = $callback;

        return $this;
    }

    /**
     * Authorizes `?unmasked=1` exports of raw values on masked columns (`schema/v1` 1.19).
     * Denied by default when omitted.
     *
     * @param  Closure|array{0: class-string|object, 1: string}  $callback
     */
    public function canExportUnmasked(Closure|array $callback): self
    {
        $this->canExportUnmasked = $callback;

        return $this;
    }

    public function getFilename(): ?string
    {
        return $this->filename;
    }

    public function isFilenameSet(): bool
    {
        return $this->filenameSet;
    }

    public function getMaxRows(): int
    {
        return $this->maxRows;
    }

    public function hasCanExport(): bool
    {
        return $this->canExport !== null;
    }

    /** @return Closure|array{0: class-string|object, 1: string}|null */
    public function getCanExport(): Closure|array|null
    {
        return $this->canExport;
    }

    public function hasCanExportUnmasked(): bool
    {
        return $this->canExportUnmasked !== null;
    }

    /** @return Closure|array{0: class-string|object, 1: string}|null */
    public function getCanExportUnmasked(): Closure|array|null
    {
        return $this->canExportUnmasked;
    }

    public function validate(string $where = ''): void
    {
        $prefix = $where !== '' ? "{$where}: " : '';
        if ($this->canExport === null) {
            throw new InvalidArgumentException(
                "{$prefix}CSV export is missing canExport(..). Add ->canExport(..) to declare who may export rows.",
            );
        }
        if ($this->maxRows < 1 || $this->maxRows > self::MAX_ROWS) {
            throw new InvalidArgumentException(
                sprintf('%sCSV export maxRows(%d) must be between 1 and %d.', $prefix, $this->maxRows, self::MAX_ROWS),
            );
        }
        if ($this->filenameSet && ! self::isValidFilename((string) $this->filename)) {
            throw new InvalidArgumentException(
                sprintf(
                    '%sCSV export filename("%s") must be a non-empty file name without path separators, `..` or control characters.',
                    $prefix,
                    (string) $this->filename,
                ),
            );
        }
    }

    public function toSchema(bool $canExportUnmasked = false): CsvExportSpec
    {
        return new CsvExportSpec(
            max_rows: $this->maxRows,
            filename: ($this->filename !== null && $this->filename !== '') ? $this->filename : null,
            can_export_unmasked: $canExportUnmasked,
        );
    }

    private static function isValidFilename(string $name): bool
    {
        $trimmed = trim($name);
        if ($trimmed === '' || $trimmed === '.' || $trimmed === '..') {
            return false;
        }
        if (str_contains($name, '/') || str_contains($name, '\\') || str_contains($name, '..')) {
            return false;
        }

        return preg_match('/\p{Cc}/u', $name) !== 1;
    }
}
