<?php

declare(strict_types=1);

namespace Tinoleaf\Forms\Components;

use InvalidArgumentException;
use JsonException;
use stdClass;
use Tinoleaf\Schema\JsonField;

/**
 * Monospace JSON text form field exchanging validated JSON strings (at most 65536 UTF-8 bytes).
 */
final class JsonInput extends Field
{
    public const int MAX_BYTES = 65536;

    public const int DEFAULT_ROWS = 8;

    public const int MIN_ROWS = 4;

    public const int MAX_ROWS = 30;

    private ?int $rows = null;

    private ?string $default = null;

    public static function make(string $name): self
    {
        return new self($name);
    }

    /** Reports whether $text is valid UTF-8 JSON within the 65536-byte limit. */
    public static function isValidJson(string $text): bool
    {
        return strlen($text) <= self::MAX_BYTES && json_validate($text);
    }

    /** Validates and returns the compact single-line JSON representation of $text. */
    public static function compact(string $text): string
    {
        if (strlen($text) > self::MAX_BYTES) {
            throw new InvalidArgumentException('JSON text exceeds '.self::MAX_BYTES.' bytes.');
        }

        try {
            $decoded = json_decode($text, false, 512, JSON_THROW_ON_ERROR);

            return json_encode($decoded, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
        } catch (JsonException $e) {
            throw new InvalidArgumentException('Invalid JSON text: '.$e->getMessage(), 0, $e);
        }
    }

    /** Validates and returns $text formatted with 2-space indentation. */
    public static function format(string $text): string
    {
        if (strlen($text) > self::MAX_BYTES) {
            throw new InvalidArgumentException('JSON text exceeds '.self::MAX_BYTES.' bytes.');
        }

        try {
            $decoded = json_decode($text, false, 512, JSON_THROW_ON_ERROR);

            return self::formatValue($decoded, 0);
        } catch (JsonException $e) {
            throw new InvalidArgumentException('Invalid JSON text: '.$e->getMessage(), 0, $e);
        }
    }

    public function rows(int $rows): self
    {
        if ($rows < self::MIN_ROWS || $rows > self::MAX_ROWS) {
            throw new InvalidArgumentException("JsonInput `{$this->name}` rows({$rows}) must be between ".self::MIN_ROWS.' and '.self::MAX_ROWS.'.');
        }
        $this->rows = $rows;

        return $this;
    }

    public function default(string $jsonText): self
    {
        if (strlen($jsonText) > self::MAX_BYTES) {
            throw new InvalidArgumentException("JsonInput `{$this->name}` default exceeds ".self::MAX_BYTES.' bytes.');
        }
        if (trim($jsonText) !== '' && ! self::isValidJson($jsonText)) {
            throw new InvalidArgumentException("JsonInput `{$this->name}` default is not valid JSON.");
        }
        $this->default = $jsonText;

        return $this;
    }

    public function getRows(): int
    {
        return $this->rows ?? self::DEFAULT_ROWS;
    }

    public function getConfiguredRows(): ?int
    {
        return $this->rows;
    }

    public function getDefault(): ?string
    {
        return $this->default;
    }

    public function toSchema(): JsonField
    {
        return new JsonField(
            name: $this->name,
            label: $this->getLabel(),
            required: $this->required,
            disabled: $this->disabled,
            disabled_when: $this->disabledWhen?->toSchema(),
            visible_when: $this->visibleWhen?->toSchema(),
            hint: $this->optionalText($this->hint),
            placeholder: $this->optionalText($this->placeholder),
            span: $this->span,
            default: $this->default,
            rows: $this->rows,
            keep_on_create_another: $this->keepOnCreateAnother,
        );
    }

    /** @throws JsonException */
    private static function formatValue(mixed $value, int $depth): string
    {
        if ($value === null) {
            return 'null';
        }
        if (is_bool($value)) {
            return $value ? 'true' : 'false';
        }
        if (is_int($value) || is_float($value) || is_string($value)) {
            return json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
        }
        if ($value instanceof stdClass) {
            $vars = get_object_vars($value);
            if ($vars === []) {
                return '{}';
            }
            $indent = str_repeat('  ', $depth + 1);
            $closingIndent = str_repeat('  ', $depth);
            $lines = [];
            foreach ($vars as $k => $v) {
                $encodedKey = json_encode((string) $k, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
                $lines[] = $indent.$encodedKey.': '.self::formatValue($v, $depth + 1);
            }

            return "{\n".implode(",\n", $lines)."\n{$closingIndent}}";
        }
        if (is_array($value)) {
            if ($value === []) {
                return '[]';
            }
            $indent = str_repeat('  ', $depth + 1);
            $closingIndent = str_repeat('  ', $depth);
            $lines = [];
            foreach ($value as $item) {
                $lines[] = $indent.self::formatValue($item, $depth + 1);
            }

            return "[\n".implode(",\n", $lines)."\n{$closingIndent}]";
        }

        throw new InvalidArgumentException('Unsupported JSON value type.');
    }
}
