<?php

declare(strict_types=1);

namespace Tinoleaf\Forms;

use InvalidArgumentException;
use Tinoleaf\Schema\ConditionOp;
use Tinoleaf\Schema\FieldCondition;

/**
 * Condition that locks (disabledWhen) or shows (visibleWhen) a form field based on another field
 * in the same scope.
 */
final readonly class Condition
{
    public const int MIN_IN_VALUES = 1;

    public const int MAX_IN_VALUES = 50;

    /**
     * @param  list<string|int|float|bool>  $values
     */
    private function __construct(
        private string $field,
        private ConditionOp $op,
        private string|int|float|bool|null $value = null,
        private array $values = [],
    ) {}

    public static function eq(string $field, string|int|float|bool $value): self
    {
        return new self(
            field: self::requireField($field),
            op: ConditionOp::Eq,
            value: self::normalizeScalar($value),
        );
    }

    public static function neq(string $field, string|int|float|bool $value): self
    {
        return new self(
            field: self::requireField($field),
            op: ConditionOp::Neq,
            value: self::normalizeScalar($value),
        );
    }

    /**
     * @param  list<string|int|float|bool>  $values
     */
    public static function in(string $field, array $values): self
    {
        return new self(
            field: self::requireField($field),
            op: ConditionOp::In,
            values: self::normalizeValues($values, 'in'),
        );
    }

    /**
     * @param  list<string|int|float|bool>  $values
     */
    public static function notIn(string $field, array $values): self
    {
        return new self(
            field: self::requireField($field),
            op: ConditionOp::NotIn,
            values: self::normalizeValues($values, 'notIn'),
        );
    }

    public static function filled(string $field): self
    {
        return new self(
            field: self::requireField($field),
            op: ConditionOp::Filled,
        );
    }

    public static function blank(string $field): self
    {
        return new self(
            field: self::requireField($field),
            op: ConditionOp::Blank,
        );
    }

    public function getField(): string
    {
        return $this->field;
    }

    public function getOp(): ConditionOp
    {
        return $this->op;
    }

    public function getValue(): string|int|float|bool|null
    {
        return $this->value;
    }

    /** @return list<string|int|float|bool> */
    public function getValues(): array
    {
        return $this->values;
    }

    public function toSchema(): FieldCondition
    {
        return new FieldCondition(
            field: $this->field,
            op: $this->op,
            value: $this->value,
            values: $this->values,
        );
    }

    /**
     * Evaluates this condition against the merged form state (schema/v1/http-contract.md §4).
     *
     * @param  array<string, mixed>  $state
     */
    public function evaluate(array $state): bool
    {
        $actual = $state[$this->field] ?? null;

        return match ($this->op) {
            ConditionOp::Eq => $this->value !== null && self::matchesValue($actual, $this->value),
            ConditionOp::Neq => $this->value === null || ! self::matchesValue($actual, $this->value),
            ConditionOp::In => self::matchesAny($actual, $this->values),
            ConditionOp::NotIn => ! self::matchesAny($actual, $this->values),
            ConditionOp::Filled => ! self::isBlank($actual),
            ConditionOp::Blank => self::isBlank($actual),
        };
    }

    private static function requireField(string $field): string
    {
        if (trim($field) === '') {
            throw new InvalidArgumentException('Condition target field name cannot be empty.');
        }

        return $field;
    }

    private static function normalizeScalar(string|int|float|bool $value): string|int|float|bool
    {
        if (! is_float($value)) {
            return $value;
        }
        if (! is_finite($value)) {
            throw new InvalidArgumentException('Condition value must be a finite number.');
        }
        if ($value == 0.0) {
            return 0;
        }
        if (floor($value) === $value && abs($value) < 9e15) {
            return (int) $value;
        }

        return $value;
    }

    /**
     * @param  array<int, mixed>  $values
     * @return list<string|int|float|bool>
     */
    private static function normalizeValues(array $values, string $method): array
    {
        $count = count($values);
        if ($count < self::MIN_IN_VALUES || $count > self::MAX_IN_VALUES) {
            throw new InvalidArgumentException(
                "Condition::{$method}() needs ".self::MIN_IN_VALUES.' to '.self::MAX_IN_VALUES." values (got {$count})."
            );
        }

        $out = [];
        foreach ($values as $item) {
            if (! is_string($item) && ! is_int($item) && ! is_float($item) && ! is_bool($item)) {
                throw new InvalidArgumentException("Condition::{$method}() values must be non-null scalars.");
            }
            $out[] = self::normalizeScalar($item);
        }

        return $out;
    }

    /** @param  list<string|int|float|bool>  $expectedList */
    private static function matchesAny(mixed $actual, array $expectedList): bool
    {
        foreach ($expectedList as $expected) {
            if (self::matchesValue($actual, $expected)) {
                return true;
            }
        }

        return false;
    }

    private static function matchesValue(mixed $actual, string|int|float|bool $expected): bool
    {
        if (is_bool($expected)) {
            return is_bool($actual) && $actual === $expected;
        }
        if (is_string($expected)) {
            return is_string($actual) && $actual === $expected;
        }
        if (is_int($actual) && is_int($expected)) {
            return $actual === $expected;
        }
        if ((is_int($actual) || is_float($actual)) && is_finite((float) $actual)) {
            return (float) $actual === (float) $expected;
        }

        return false;
    }

    private static function isBlank(mixed $value): bool
    {
        if ($value === null) {
            return true;
        }
        if (is_string($value)) {
            return trim($value) === '';
        }
        if (is_array($value)) {
            return $value === [];
        }

        return false;
    }
}
