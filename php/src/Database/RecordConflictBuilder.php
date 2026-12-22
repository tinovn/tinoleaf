<?php

declare(strict_types=1);

namespace Tinoleaf\Database;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Tinoleaf\Check\ResourceInspector;
use Tinoleaf\Console\Support\SensitiveFields;
use Tinoleaf\Console\Support\SensitiveReason;
use Tinoleaf\Contracts\PivotStorageContract;
use Tinoleaf\Forms\Components\CheckboxList;
use Tinoleaf\Forms\Components\DateTimePicker;
use Tinoleaf\Forms\Components\Field;
use Tinoleaf\Forms\Components\FileUpload;
use Tinoleaf\Forms\Components\JsonInput;
use Tinoleaf\Forms\Components\MultiSelect;
use Tinoleaf\Forms\Components\Repeater;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\TagsInput;
use Tinoleaf\Forms\ConditionEvaluator;
use Tinoleaf\Forms\Form;
use Tinoleaf\Forms\RepeaterWriter;
use Tinoleaf\Panel;
use Tinoleaf\Relations\PivotSynchronizer;
use Tinoleaf\Schema\RecordConflictError;
use Tinoleaf\Support\I18n;
use Tinoleaf\Support\Values;
use Tinoleaf\Tables\Columns\Column;

/**
 * Security-redacted `409 RecordConflictError` builders (`schema/v1` 1.19):
 *  - `!canView($user, $record)` omits `current_data`, `current_labels`, `current_multi_labels`, and
 *    `changed_fields` (except `PATCH /_cell`, which returns only the single edited cell).
 *  - Evaluates `visibleWhen` on the REAL unmasked server state (`buildHeldState` + full `rawJoins`),
 *    never on masked `current_data`, so dependent fields controlled by an out-of-scope relationship
 *    cannot leak into `current_data`, `current_labels`, or `changed_fields`.
 *  - Strips credential fields (`SensitiveReason::Credential`).
 *  - Filters relationships through `TargetResource::query($user)` (masking out-of-scope `belongs_to`
 *    foreign keys to `null` without a label while keeping them in `changed_fields`).
 */
final class RecordConflictBuilder
{
    public const int MAX_CHANGED_FIELDS = 128;

    /**
     * Builds `409 RecordConflictError` for `PATCH /_records/{resource}/{key}` and `has_many` `_relations`.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @param  array<string, mixed>  $submittedBody
     */
    public static function buildFormConflictError(
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        Model $record,
        Form $form,
        string $currentVersion,
        string $expectedVersion,
        array $submittedBody = [],
    ): RecordConflictError {
        $message = I18n::get('record_conflict', $panel->getLocale());
        if (! $resourceClass::canView($user, $record)) {
            return new RecordConflictError(
                message: $message,
                current_version: $currentVersion,
            );
        }

        $fields = $form->allFields();
        $slug = $resourceClass::slug();
        $modelClass = $resourceClass::modelClass();
        $isUserModel = $modelClass !== '' && is_a($modelClass, Authenticatable::class, true);
        $recordKey = Values::key($record->getKey());

        $pivotStorage = app()->bound(PivotStorageContract::class)
            ? app(PivotStorageContract::class)
            : new PivotSynchronizer;

        /** @var array<string, mixed> $currentData */
        $currentData = [];
        /** @var array<string, string> $currentLabels */
        $currentLabels = [];
        /** @var array<string, array<string, string>> $currentMultiLabels */
        $currentMultiLabels = [];
        /** @var array<string, list<string>> $rawJoins */
        $rawJoins = [];
        /** @var array<string, bool> $outOfScopeFk */
        $outOfScopeFk = [];

        foreach ($fields as $field) {
            $name = $field->getName();
            $btm = $field->getBelongsToMany();

            if ($btm !== null) {
                $rawJoins[$name] = RecordConflict::singlePivotKeys($record, $btm['relation']);
                $joined = $pivotStorage->read($panel, $user, $record, $btm['relation'], $btm['titleColumn']);
                $currentData[$name] = $joined['keys'];
                if ($joined['labels'] !== []) {
                    $currentMultiLabels[$name] = $joined['labels'];
                }

                continue;
            }

            $rawAttr = $record->getAttribute($name);

            if ($field instanceof JsonInput) {
                $currentData[$name] = Values::jsonForRead($rawAttr);

                continue;
            }

            if ($field instanceof Repeater) {
                $currentData[$name] = RepeaterWriter::readForRecord($rawAttr);

                continue;
            }

            if ($field instanceof FileUpload) {
                $currentData[$name] = $field->isMultiple()
                    ? Values::stringListForRead($rawAttr)
                    : ($rawAttr === null ? null : Values::scalar($rawAttr));

                continue;
            }

            if ($field instanceof MultiSelect || $field instanceof CheckboxList || $field instanceof TagsInput) {
                $list = Values::stringListForRead($rawAttr);
                $rel = $field->getRelationship();

                if ($rel !== null && $list !== [] && $modelClass !== '') {
                    $titles = RecordScope::relatedTitles(
                        $panel,
                        $user,
                        $modelClass,
                        $rel['target'],
                        $rel['titleColumn'],
                        $list,
                    );
                    $scopedKeys = [];
                    foreach ($list as $k) {
                        if (! array_key_exists($k, $titles)) {
                            continue;
                        }
                        $scopedKeys[] = $k;
                        if ($titles[$k] !== null) {
                            $currentMultiLabels[$name][$k] = (string) $titles[$k];
                        }
                    }
                    $currentData[$name] = $scopedKeys;
                } else {
                    $currentData[$name] = $list;
                }

                continue;
            }

            if ($field instanceof Select) {
                $scalar = Values::scalar($rawAttr);
                $strVal = $scalar !== null ? (string) $scalar : null;
                $rel = $field->getRelationship();

                if ($rel !== null && $strVal !== null && $modelClass !== '') {
                    $titles = RecordScope::relatedTitles(
                        $panel,
                        $user,
                        $modelClass,
                        $rel['target'],
                        $rel['titleColumn'],
                        [$strVal],
                    );
                    if (array_key_exists($strVal, $titles)) {
                        $currentData[$name] = $strVal;
                        if ($titles[$strVal] !== null) {
                            $currentLabels[$name] = (string) $titles[$strVal];
                        }
                    } else {
                        // Outside TargetResource::query($user): mask FK to null without label.
                        $currentData[$name] = null;
                        $outOfScopeFk[$name] = true;
                    }
                } else {
                    $currentData[$name] = $strVal;
                }

                continue;
            }

            $currentData[$name] = $field instanceof DateTimePicker
                ? Values::modelDatetime($record, $name)
                : RecordWriter::readFieldScalar($field, $rawAttr);
        }

        // Evaluate `visibleWhen` on the REAL unmasked server state (`buildHeldState` + `$rawJoins`),
        // never on masked `$currentData` where out-of-scope FKs became null or join keys were filtered.
        $hidden = self::evaluateRealHidden($record, $fields, $rawJoins);

        /** @var array<string, bool> $blocked */
        $blocked = [];
        foreach ($fields as $field) {
            $name = $field->getName();
            if (
                isset($hidden[$name])
                || SensitiveFields::reason($name, false, false, $isUserModel) === SensitiveReason::Credential
            ) {
                $blocked[$name] = true;
            }
        }

        foreach (array_keys($blocked) as $blockedName) {
            unset(
                $currentData[$blockedName],
                $currentLabels[$blockedName],
                $currentMultiLabels[$blockedName],
                $outOfScopeFk[$blockedName],
            );
        }

        $prevDigests = RecordConflict::lookupSnapshot($panel->getId(), $slug, $recordKey, $expectedVersion);
        $nowDigests = RecordConflict::computeFieldDigests($record, $fields, $rawJoins);

        $changedFields = [];
        foreach ($fields as $field) {
            if (count($changedFields) >= self::MAX_CHANGED_FIELDS) {
                break;
            }
            $name = $field->getName();
            if (isset($blocked[$name])) {
                continue;
            }

            if ($prevDigests !== null) {
                $changed = ($prevDigests[$name] ?? null) !== ($nowDigests[$name] ?? null);
            } else {
                $changed = isset($outOfScopeFk[$name])
                    || (array_key_exists($name, $submittedBody)
                        && ! self::valuesEquivalent($field, $submittedBody[$name], $currentData[$name] ?? null));
            }

            if ($changed) {
                $changedFields[] = $name;
            }
        }

        return new RecordConflictError(
            message: $message,
            current_version: $currentVersion,
            current_data: $currentData,
            current_labels: $currentLabels,
            current_multi_labels: $currentMultiLabels,
            changed_fields: $changedFields,
        );
    }

    /**
     * Builds `409 RecordConflictError` for `PATCH /_records/{resource}/{key}/_cell`: projects ONLY
     * the edited table column scalar (never other form fields).
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @param  list<Field>  $fields
     */
    public static function buildCellConflictError(
        Panel $panel,
        string $resourceClass,
        Model $record,
        Column $column,
        array $fields,
        string $currentVersion,
    ): RecordConflictError {
        $message = I18n::get('record_conflict', $panel->getLocale());
        $modelClass = $resourceClass::modelClass();
        $isUserModel = $modelClass !== '' && is_a($modelClass, Authenticatable::class, true);
        $sourceCol = $column->column();
        $colName = $column->name();

        $rawJoins = [];
        foreach ($fields as $f) {
            $btm = $f->getBelongsToMany();
            if ($btm !== null) {
                $rawJoins[$f->getName()] = RecordConflict::singlePivotKeys($record, $btm['relation']);
            }
        }
        $hidden = self::evaluateRealHidden($record, $fields, $rawJoins);

        if (
            isset($hidden[$sourceCol])
            || SensitiveFields::reason($sourceCol, false, false, $isUserModel) === SensitiveReason::Credential
        ) {
            return new RecordConflictError(
                message: $message,
                current_version: $currentVersion,
            );
        }

        $cellValue = RowProjector::formatCellScalar($column, $record, $sourceCol);

        return new RecordConflictError(
            message: $message,
            current_version: $currentVersion,
            current_data: [$colName => $cellValue],
            changed_fields: [$colName],
        );
    }

    /**
     * Builds `409 RecordConflictError` for single-record `POST /_action/{resource}/{action}`.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    public static function buildActionConflictError(
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        Model $record,
        string $currentVersion,
        string $expectedVersion,
    ): RecordConflictError {
        $message = I18n::get('record_conflict', $panel->getLocale());
        if (! $resourceClass::canView($user, $record) || ! ResourceInspector::hasDeclaredForm($resourceClass)) {
            return new RecordConflictError(
                message: $message,
                current_version: $currentVersion,
            );
        }

        return self::buildFormConflictError(
            panel: $panel,
            user: $user,
            resourceClass: $resourceClass,
            record: $record,
            form: $resourceClass::form(Form::make()),
            currentVersion: $currentVersion,
            expectedVersion: $expectedVersion,
        );
    }

    /**
     * @param  list<Field>  $fields
     * @param  array<string, list<string>>  $rawJoins
     * @return array<string, bool>
     */
    private static function evaluateRealHidden(Model $record, array $fields, array $rawJoins): array
    {
        $hasVisibleWhen = false;
        foreach ($fields as $field) {
            if ($field->getVisibleWhen() !== null) {
                $hasVisibleWhen = true;
                break;
            }
        }
        if (! $hasVisibleWhen) {
            return [];
        }

        $realState = RecordWriter::buildHeldState($record, $fields);
        foreach ($rawJoins as $fieldName => $keys) {
            $realState[$fieldName] = $keys;
        }
        $condState = ConditionEvaluator::buildConditionState($fields, [], $realState, true, []);

        return ConditionEvaluator::evaluateVisibility($fields, $condState);
    }

    private static function valuesEquivalent(Field $field, mixed $submitted, mixed $current): bool
    {
        if ($field instanceof Select && (is_int($submitted) || is_float($submitted))) {
            $submitted = (string) $submitted;
        }

        return json_encode($submitted) === json_encode($current);
    }
}
