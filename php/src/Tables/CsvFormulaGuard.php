<?php

declare(strict_types=1);

namespace Tinoleaf\Tables;

use Stringable;
use Tinoleaf\Schema\BadgeColumn as SchemaBadgeColumn;
use Tinoleaf\Schema\Column as SchemaColumn;
use Tinoleaf\Schema\CsvImportSpec;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Tables\Columns\Column as BuilderColumn;

/**
 * Pure CSV export/import utilities: spreadsheet formula-injection neutralization (`'` prefix),
 * UTF-8 BOM handling, RFC 4180 record encoding/parsing, and import UTF-8 + header + row validation
 * matching Go (`go/http_csv.go`) and Rust (`crates/tinoleaf/src/http/csv.rs`).
 */
final class CsvFormulaGuard
{
    public const string CONTENT_TYPE = 'text/csv; charset=utf-8';

    public const string BOM = "\xEF\xBB\xBF";

    public const int EXPORT_BATCH = 500;

    public const int MAX_ROW_ERRORS = 50;

    public const int MAX_IDS = 100;

    public const string ROW_ERROR_KEY = '_row';

    /** @var list<string> */
    public const array FORMULA_PREFIXES = ['=', '+', '-', '@', "\t", "\r"];

    private function __construct() {}

    /**
     * Neutralizes a CSV text cell that a spreadsheet could interpret as a formula by prepending `'`.
     * Cells starting (after leading ASCII spaces) with `=`, `+`, `-`, `@`, `\t`, or `\r` are prefixed
     * unless they are plain numbers such as `-12.5`. Phone numbers like `+84903123214` are prefixed too.
     */
    public static function defuse(string $cell): string
    {
        $start = ltrim($cell, ' ');
        if ($start !== '' && in_array($start[0], self::FORMULA_PREFIXES, true) && ! self::isPlainNumber($start)) {
            return "'".$cell;
        }

        return $cell;
    }

    /** Reports whether $text is an unsigned or negative decimal number (`-12`, `-12.5`, `100`). */
    public static function isPlainNumber(string $text): bool
    {
        return preg_match('/\A-?[0-9]+(?:\.[0-9]+)?\z/', $text) === 1;
    }

    /** Prepends the 3-byte UTF-8 BOM (`EF BB BF`) if not already present. */
    public static function withBom(string $csv = ''): string
    {
        if (str_starts_with($csv, self::BOM)) {
            return $csv;
        }

        return self::BOM.$csv;
    }

    /** Strips a leading 3-byte UTF-8 BOM (`EF BB BF`) when present. */
    public static function stripBom(string $bytes): string
    {
        return str_starts_with($bytes, self::BOM) ? substr($bytes, 3) : $bytes;
    }

    /**
     * Encodes one RFC 4180 CSV line ending in `\r\n`, quoting cells containing `,`, `"`, `\n`, or `\r`.
     *
     * @param  list<string>  $cells
     */
    public static function encodeRecord(array $cells): string
    {
        $encoded = [];
        foreach ($cells as $cell) {
            if (strpbrk($cell, ",\"\n\r") !== false) {
                $encoded[] = '"'.str_replace('"', '""', $cell).'"';
            } else {
                $encoded[] = $cell;
            }
        }

        return implode(',', $encoded)."\r\n";
    }

    /**
     * Formats a header row with formula-defused labels (without BOM; combine with `withBom()` or `template()`).
     *
     * @param  list<string>  $labels
     */
    public static function encodeHeader(array $labels): string
    {
        $defused = [];
        foreach ($labels as $label) {
            $defused[] = self::defuse($label);
        }

        return self::encodeRecord($defused);
    }

    /** Builds the UTF-8 BOM CSV import template header line for $spec. */
    public static function template(CsvImportSpec $spec): string
    {
        $labels = [];
        foreach ($spec->columns as $column) {
            $labels[] = $column->label;
        }

        return self::BOM.self::encodeHeader($labels);
    }

    /**
     * Formats one exported cell value according to column schema and locale (`Có`/`Không` or `Yes`/`No`,
     * badge option labels, plain numbers, and formula-defused text).
     */
    public static function formatCell(Locale $locale, SchemaColumn|BuilderColumn $column, mixed $value): string
    {
        if ($value === null) {
            return '';
        }

        $schemaCol = $column instanceof BuilderColumn ? $column->toSchema() : $column;
        if ($schemaCol instanceof SchemaBadgeColumn) {
            $raw = self::scalarText($value);
            foreach ($schemaCol->options as $option) {
                if ($option->value === $raw) {
                    return self::defuse($option->label);
                }
            }
        }

        if (is_bool($value)) {
            return self::yesNo($value, $locale);
        }

        if (is_int($value) || is_float($value)) {
            return (string) $value;
        }

        if (is_array($value)) {
            $parts = [];
            foreach ($value as $item) {
                if ($item !== null) {
                    $parts[] = self::scalarText($item);
                }
            }

            return self::defuse(implode(', ', $parts));
        }

        return self::defuse(self::scalarText($value));
    }

    /**
     * Parses RFC 4180 CSV text into raw rows, preserving blank lines as `['']` so line numbers match
     * spreadsheet rows. Returns null when a quoted cell is never closed.
     *
     * @return list<list<string>>|null
     */
    public static function parse(string $contents): ?array
    {
        $records = [];
        $record = [];
        $cell = '';
        $quoted = false;
        $started = false;
        $len = strlen($contents);

        for ($i = 0; $i < $len; $i++) {
            $c = $contents[$i];
            $next = ($i + 1 < $len) ? $contents[$i + 1] : "\0";

            if ($quoted) {
                if ($c === '"' && $next === '"') {
                    $cell .= '"';
                    $i++;
                } elseif ($c === '"') {
                    $quoted = false;
                } else {
                    $cell .= $c;
                }

                continue;
            }

            if ($c === '"' && $cell === '') {
                $quoted = true;
                $started = true;
            } elseif ($c === ',') {
                $record[] = $cell;
                $cell = '';
                $started = true;
            } elseif ($c === "\r" && $next === "\n") {
                // Handled on the following \n byte.
            } elseif ($c === "\r" || $c === "\n") {
                $record[] = $cell;
                $cell = '';
                $records[] = $record;
                $record = [];
                $started = false;
            } else {
                $cell .= $c;
                $started = true;
            }
        }

        if ($quoted) {
            return null;
        }

        if ($started) {
            $record[] = $cell;
            $records[] = $record;
        }

        return $records;
    }

    /**
     * Matches CSV header cells against $spec->columns by field name or template label (case-insensitive),
     * checking for unknown, duplicate, and missing required columns.
     *
     * @param  list<string>  $header
     * @return array{columns: list<?string>, error: ?string}
     */
    public static function matchHeader(CsvImportSpec $spec, array $header, Locale $locale = Locale::Vi): array
    {
        /** @var array<string, bool> $seen */
        $seen = [];
        $columns = [];

        foreach ($header as $cell) {
            $wanted = self::trimUnicode($cell);
            if ($wanted === '') {
                $columns[] = null;

                continue;
            }

            $lowerWanted = mb_strtolower($wanted, 'UTF-8');
            $matchedName = null;
            foreach ($spec->columns as $col) {
                $lowerName = mb_strtolower($col->name, 'UTF-8');
                $lowerLabel = mb_strtolower(self::trimUnicode($col->label), 'UTF-8');
                if ($lowerName === $lowerWanted || $lowerLabel === $lowerWanted) {
                    $matchedName = $col->name;
                    break;
                }
            }

            if ($matchedName === null) {
                return ['columns' => [], 'error' => self::unknownColumnMessage($wanted, $locale)];
            }

            if (isset($seen[$matchedName])) {
                return ['columns' => [], 'error' => self::duplicateColumnMessage($wanted, $locale)];
            }

            $seen[$matchedName] = true;
            $columns[] = $matchedName;
        }

        foreach ($spec->columns as $col) {
            if ($col->required && ! isset($seen[$col->name])) {
                return ['columns' => [], 'error' => self::missingColumnMessage($col->label, $locale)];
            }
        }

        return ['columns' => $columns, 'error' => null];
    }

    /**
     * Reads and validates an uploaded CSV import payload: strips BOM, checks UTF-8 encoding, parses
     * RFC 4180 records, validates the header against $spec, skips blank lines while preserving 1-based
     * line numbers (`line >= 2`), and enforces $spec->max_rows.
     *
     * @return array{rows: list<array{line: int, cells: array<string, string>}>, error: ?string}
     */
    public static function readRows(CsvImportSpec $spec, string $bytes, Locale $locale = Locale::Vi): array
    {
        $contents = self::stripBom($bytes);
        if (! self::isValidUtf8($contents)) {
            return ['rows' => [], 'error' => self::notUtf8Message($locale)];
        }

        $records = self::parse($contents);
        if ($records === null) {
            return ['rows' => [], 'error' => self::malformedMessage($locale)];
        }

        if ($records === []) {
            return ['rows' => [], 'error' => self::noRowsMessage($locale)];
        }

        $headerCheck = self::matchHeader($spec, $records[0], $locale);
        if ($headerCheck['error'] !== null) {
            return ['rows' => [], 'error' => $headerCheck['error']];
        }

        $columns = $headerCheck['columns'];
        $columnCount = count($columns);
        $rows = [];
        $recordCount = count($records);

        for ($i = 1; $i < $recordCount; $i++) {
            $record = $records[$i];
            $blank = true;
            foreach ($record as $cell) {
                if (self::trimUnicode($cell) !== '') {
                    $blank = false;
                    break;
                }
            }

            if ($blank) {
                continue;
            }

            if (count($rows) === $spec->max_rows) {
                return ['rows' => [], 'error' => self::tooManyRowsMessage($spec->max_rows, $locale)];
            }

            $cells = [];
            foreach ($record as $j => $cell) {
                if ($j < $columnCount && $columns[$j] !== null) {
                    $trimmed = self::trimUnicode($cell);
                    if ($trimmed !== '') {
                        $cells[$columns[$j]] = $trimmed;
                    }
                }
            }

            $rows[] = [
                'line' => $i + 1,
                'cells' => $cells,
            ];
        }

        if ($rows === []) {
            return ['rows' => [], 'error' => self::noRowsMessage($locale)];
        }

        return ['rows' => $rows, 'error' => null];
    }

    /** Reports whether $bytes is valid UTF-8 text. */
    public static function isValidUtf8(string $bytes): bool
    {
        return mb_check_encoding($bytes, 'UTF-8') && preg_match('//u', $bytes) === 1;
    }

    public static function yesNo(bool $value, Locale $locale = Locale::Vi): string
    {
        if ($locale === Locale::En) {
            return $value ? 'Yes' : 'No';
        }

        return $value ? 'Có' : 'Không';
    }

    public static function fileMissingMessage(Locale $locale = Locale::Vi): string
    {
        return $locale === Locale::En
            ? 'Choose a CSV file to import.'
            : 'Chọn một tệp CSV để nhập.';
    }

    public static function tooLargeMessage(int $maxKb, Locale $locale = Locale::Vi): string
    {
        return $locale === Locale::En
            ? sprintf('The file is larger than %d KB. Split it and import each part.', $maxKb)
            : sprintf('Tệp lớn hơn %d KB. Chia nhỏ tệp rồi nhập từng phần.', $maxKb);
    }

    public static function notUtf8Message(Locale $locale = Locale::Vi): string
    {
        return $locale === Locale::En
            ? 'The file must be UTF-8 text. In Excel, save it as CSV UTF-8.'
            : 'Tệp phải là văn bản UTF-8. Trong Excel, chọn lưu dạng CSV UTF-8.';
    }

    public static function malformedMessage(Locale $locale = Locale::Vi): string
    {
        return $locale === Locale::En
            ? 'The CSV file is malformed: a quoted cell is never closed.'
            : 'Tệp CSV sai định dạng: có ô mở dấu ngoặc kép mà không đóng.';
    }

    public static function noRowsMessage(Locale $locale = Locale::Vi): string
    {
        return $locale === Locale::En
            ? 'The file has no data rows below the header row.'
            : 'Tệp không có dòng dữ liệu nào dưới dòng tiêu đề.';
    }

    public static function tooManyRowsMessage(int $maxRows, Locale $locale = Locale::Vi): string
    {
        return $locale === Locale::En
            ? sprintf('The file has more than %d data rows. Split it and import each part.', $maxRows)
            : sprintf('Tệp có hơn %d dòng dữ liệu. Chia nhỏ tệp rồi nhập từng phần.', $maxRows);
    }

    public static function unknownColumnMessage(string $column, Locale $locale = Locale::Vi): string
    {
        return $locale === Locale::En
            ? sprintf('Column "%s" is not in the template.', $column)
            : sprintf('Cột "%s" không có trong tệp mẫu.', $column);
    }

    public static function duplicateColumnMessage(string $column, Locale $locale = Locale::Vi): string
    {
        return $locale === Locale::En
            ? sprintf('Column "%s" appears twice.', $column)
            : sprintf('Cột "%s" xuất hiện hai lần.', $column);
    }

    public static function missingColumnMessage(string $label, Locale $locale = Locale::Vi): string
    {
        return $locale === Locale::En
            ? sprintf('Column "%s" is missing.', $label)
            : sprintf('Thiếu cột "%s".', $label);
    }

    public static function outOfScopeMessage(Locale $locale = Locale::Vi): string
    {
        return $locale === Locale::En
            ? 'This row would create a record outside what you may see.'
            : 'Dòng này tạo ra bản ghi nằm ngoài phạm vi bạn được xem.';
    }

    public static function failedMessage(int $failedRows, Locale $locale = Locale::Vi): string
    {
        return $locale === Locale::En
            ? sprintf('Nothing was imported: %d rows have errors. Fix the file and upload it again.', $failedRows)
            : sprintf('Chưa nhập dòng nào: %d dòng có lỗi. Sửa tệp rồi tải lên lại.', $failedRows);
    }

    public static function importedMessage(int $importedRows, string $singularLabel, Locale $locale = Locale::Vi): string
    {
        return $locale === Locale::En
            ? sprintf('Imported %d %s', $importedRows, $singularLabel)
            : sprintf('Đã nhập %d %s', $importedRows, $singularLabel);
    }

    private static function trimUnicode(string $text): string
    {
        return preg_replace('/\A\s+|\s+\z/u', '', $text) ?? trim($text);
    }

    private static function scalarText(mixed $value): string
    {
        if (is_string($value)) {
            return $value;
        }
        if (is_bool($value)) {
            return $value ? 'true' : 'false';
        }
        if (is_int($value) || is_float($value) || $value instanceof Stringable) {
            return (string) $value;
        }

        return '';
    }
}
