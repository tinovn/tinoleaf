<?php

declare(strict_types=1);

namespace Tinoleaf\Forms;

use stdClass;
use Tinoleaf\Forms\Components\Field;
use Tinoleaf\Forms\Components\JsonInput;
use Tinoleaf\Forms\Components\Radio;
use Tinoleaf\Forms\Components\Repeater;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Schema\RepeaterItem;

/**
 * Evaluates static `disabled`, `visibleWhen` (in acyclic dependency order, treating hidden fields as
 * `null`), and `disabledWhen` across a form, action dialog, or repeater item scope.
 */
final class ConditionEvaluator
{
    /**
     * Evaluates visibility and locking on `$body` in place for top-level forms, relation forms, and
     * action dialogs:
     * - Statically disabled, hidden, or dynamically locked fields are removed from `$body` on update
     *   (keeping stored values) and replaced with declared defaults (or removed) on create/dialog.
     *
     * @param  list<Field>  $fields
     * @param  array<string, mixed>  $body
     * @param  array<string, mixed>|null  $heldState
     * @return array{
     *     body: array<string, mixed>,
     *     skipped: array<string, bool>,
     *     hidden: array<string, bool>,
     *     state: array<string, mixed>
     * }
     */
    public static function applyTopLevel(
        array $fields,
        array $body,
        ?array $heldState,
        bool $isUpdate,
    ): array {
        $skipped = [];
        $hidden = [];

        foreach ($fields as $field) {
            if (! $field->isDisabled()) {
                continue;
            }
            $name = $field->getName();
            $skipped[$name] = true;
            if ($isUpdate) {
                unset($body[$name]);
            } elseif (self::hasDefault($field)) {
                $body[$name] = self::defaultValue($field);
            } else {
                unset($body[$name]);
            }
        }

        $state = self::buildConditionState($fields, $body, $heldState, $isUpdate, []);

        $hasConditions = false;
        foreach ($fields as $field) {
            if ($field->getVisibleWhen() !== null || $field->getDisabledWhen() !== null) {
                $hasConditions = true;
                break;
            }
        }

        if ($hasConditions) {
            $hidden = self::evaluateVisibility($fields, $state);
            foreach ($fields as $field) {
                $name = $field->getName();
                $isHidden = isset($hidden[$name]);
                $disabledWhen = $field->getDisabledWhen();
                $isLocked = ! $isHidden && $disabledWhen !== null && $disabledWhen->evaluate($state);
                if (! $isHidden && ! $isLocked) {
                    continue;
                }

                $skipped[$name] = true;
                if ($isUpdate) {
                    unset($body[$name]);
                } elseif (self::hasDefault($field)) {
                    $body[$name] = self::defaultValue($field);
                } else {
                    unset($body[$name]);
                }
            }
        }

        return [
            'body' => $body,
            'skipped' => $skipped,
            'hidden' => $hidden,
            'state' => $state,
        ];
    }

    /**
     * Builds the merged condition evaluation state for a scope (`$heldState` when updating an existing
     * record/item, else field defaults, overlaid by non-disabled submitted values).
     *
     * @param  list<Field>  $fields
     * @param  array<string, mixed>  $submitted
     * @param  array<string, mixed>|null  $heldState
     * @param  array<string, mixed>  $extraState
     * @return array<string, mixed>
     */
    public static function buildConditionState(
        array $fields,
        array $submitted,
        ?array $heldState,
        bool $isUpdate,
        array $extraState = [],
    ): array {
        $state = $extraState;

        if ($isUpdate && $heldState !== null) {
            foreach ($fields as $field) {
                $name = $field->getName();
                $state[$name] = array_key_exists($name, $heldState)
                    ? self::unwrapForState($heldState[$name])
                    : null;
            }
        } else {
            foreach ($fields as $field) {
                $name = $field->getName();
                $state[$name] = self::hasDefault($field) ? self::defaultValue($field) : null;
            }
        }

        foreach ($fields as $field) {
            if ($field->isDisabled()) {
                continue;
            }
            $name = $field->getName();
            if (array_key_exists($name, $submitted)) {
                $state[$name] = self::normalizeSubmittedStateValue($field, $submitted[$name]);
            }
        }

        return $state;
    }

    /**
     * Evaluates `visibleWhen` in dependency order; hidden fields are marked `true` in the returned map
     * and reset to `null` in `$state` before any dependent `visibleWhen` or `disabledWhen` runs.
     *
     * @param  list<Field>  $fields
     * @param  array<string, mixed>  $state
     * @return array<string, bool>
     */
    public static function evaluateVisibility(array $fields, array &$state): array
    {
        /** @var array<string, Field> $byName */
        $byName = [];
        foreach ($fields as $field) {
            $byName[$field->getName()] = $field;
        }

        /** @var array<string, bool> $hidden */
        $hidden = [];
        /** @var array<string, bool> $done */
        $done = [];

        $visit = static function (string $name) use (&$visit, &$done, &$hidden, &$state, $byName): void {
            if (isset($done[$name])) {
                return;
            }
            $done[$name] = true;

            $field = $byName[$name] ?? null;
            $cond = $field?->getVisibleWhen();
            if ($field === null || $cond === null) {
                return;
            }

            $dep = $cond->getField();
            if (isset($byName[$dep])) {
                $visit($dep);
            }

            if (! $cond->evaluate($state)) {
                $hidden[$name] = true;
                $state[$name] = null;
            }
        };

        foreach ($fields as $field) {
            $visit($field->getName());
        }

        return $hidden;
    }

    /**
     * Normalizes a submitted value for condition evaluation (`Select`/`Radio` numeric values become
     * strings; whitespace-only non-JSON strings become `null`).
     */
    public static function normalizeSubmittedStateValue(Field $field, mixed $raw): mixed
    {
        if ($raw === null) {
            return null;
        }

        if (($field instanceof Select || $field instanceof Radio) && (is_int($raw) || is_float($raw))) {
            return (string) $raw;
        }

        if (! ($field instanceof JsonInput) && is_string($raw)) {
            $trimmed = trim($raw);

            return $trimmed === '' ? null : $trimmed;
        }

        return self::unwrapForState($raw);
    }

    public static function hasDefault(Field $field): bool
    {
        if ($field instanceof Repeater) {
            return $field->getDefault() !== [];
        }

        return $field->getDefault() !== null;
    }

    public static function defaultValue(Field $field): mixed
    {
        if ($field instanceof Repeater) {
            return array_map(
                static fn (RepeaterItem $item): array => $item->values,
                $field->getDefault(),
            );
        }

        return $field->getDefault();
    }

    private static function unwrapForState(mixed $val): mixed
    {
        if ($val instanceof RepeaterItem) {
            return self::unwrapForState($val->values);
        }
        if ($val instanceof stdClass) {
            $out = [];
            foreach (get_object_vars($val) as $k => $v) {
                $out[(string) $k] = self::unwrapForState($v);
            }

            // Preserve non-empty marker for Condition::filled on JSON object values.
            return $out === [] ? ['__object__' => true] : $out;
        }
        if (is_array($val)) {
            $out = [];
            foreach ($val as $k => $v) {
                $out[$k] = self::unwrapForState($v);
            }

            return $out;
        }

        return $val;
    }
}
