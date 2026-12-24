<?php

declare(strict_types=1);

namespace Tinoleaf\Database;

use Carbon\CarbonImmutable;
use Closure;
use DateTimeInterface;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;
use JsonException;
use RuntimeException;
use stdClass;
use Stringable;
use Symfony\Component\HttpFoundation\Response;
use Throwable;
use Tinoleaf\Check\ResourceInspector;
use Tinoleaf\Contracts\PivotStorageContract;
use Tinoleaf\Contracts\UploadStorageContract;
use Tinoleaf\Forms\Components\CheckboxList;
use Tinoleaf\Forms\Components\DatePicker;
use Tinoleaf\Forms\Components\DateTimePicker;
use Tinoleaf\Forms\Components\Field;
use Tinoleaf\Forms\Components\FileUpload;
use Tinoleaf\Forms\Components\JsonInput;
use Tinoleaf\Forms\Components\MoneyInput;
use Tinoleaf\Forms\Components\MultiSelect;
use Tinoleaf\Forms\Components\NumberInput;
use Tinoleaf\Forms\Components\Radio;
use Tinoleaf\Forms\Components\Repeater;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\TagsInput;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Components\Toggle;
use Tinoleaf\Forms\ConditionEvaluator;
use Tinoleaf\Forms\Form;
use Tinoleaf\Forms\OptionsContext;
use Tinoleaf\Forms\RepeaterWriter;
use Tinoleaf\Panel;
use Tinoleaf\Relations\PivotSynchronizer;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\EditableCellKind;
use Tinoleaf\Schema\EditableCellSpec;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\FileItem;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Schema\Record as SchemaRecord;
use Tinoleaf\Schema\RepeaterItem;
use Tinoleaf\Schema\Saved;
use Tinoleaf\Schema\VnTextFormat;
use Tinoleaf\Support\I18n;
use Tinoleaf\Support\ValidationText;
use Tinoleaf\Support\Values;
use Tinoleaf\Support\VnRules;
use Tinoleaf\Tables\Columns\Column;
use Tinoleaf\Tables\Table;

/**
 * Projects `GET _records/{resource}/{key}` and executes the full security-ordered write pipeline for
 * `POST`/`PATCH`/`DELETE _records` (plus reusable helpers for `RelationsController`, `CustomActionController`,
 * and `CsvController`).
 */
final class RecordWriter
{
    /**
     * Answers `GET {path}/_records/{resource}/{key}` (`$defs/Record`).
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    public static function read(
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        string $rawKey,
    ): SchemaRecord|Response {
        if (! ResourceInspector::hasDeclaredForm($resourceClass)) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $resourceClass::canViewAny($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $record = RecordScope::find($resourceClass, $user, $rawKey, RecordScope::SCOPE_ANY);
        if ($record === null) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $resourceClass::canView($user, $record)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $can = RecordScope::recordCan($resourceClass, $user, $record);
        $form = $resourceClass::form(Form::make());
        $slug = $resourceClass::slug();
        $modelClass = $resourceClass::modelClass();
        $recordKey = Values::key($record->getKey());

        $pivotStorage = app()->bound(PivotStorageContract::class)
            ? app(PivotStorageContract::class)
            : null;
        $uploadStorage = app()->bound(UploadStorageContract::class)
            ? app(UploadStorageContract::class)
            : null;

        /** @var array<string, mixed> $data */
        $data = [];
        /** @var array<string, string> $labels */
        $labels = [];
        /** @var array<string, array<string, string>> $multiLabels */
        $multiLabels = [];
        /** @var array<string, list<FileItem>> $files */
        $files = [];

        foreach ($form->allFields() as $field) {
            $name = $field->getName();
            $btm = $field->getBelongsToMany();

            if ($btm !== null) {
                if ($pivotStorage !== null) {
                    $joined = $pivotStorage->read($panel, $user, $record, $btm['relation'], $btm['titleColumn']);
                    $data[$name] = $joined['keys'];
                    if ($joined['labels'] !== []) {
                        $multiLabels[$name] = $joined['labels'];
                    }
                } else {
                    [$keys, $joinedLabels] = self::fallbackReadBelongsToMany(
                        $panel,
                        $user,
                        $record,
                        $btm['relation'],
                        $btm['titleColumn'],
                    );
                    $data[$name] = $keys;
                    if ($joinedLabels !== []) {
                        $multiLabels[$name] = $joinedLabels;
                    }
                }

                continue;
            }

            $rawAttr = $record->getAttribute($name);

            if ($field instanceof JsonInput) {
                $data[$name] = Values::jsonForRead($rawAttr);

                continue;
            }

            if ($field instanceof Repeater) {
                $data[$name] = RepeaterWriter::readForRecord($rawAttr);

                continue;
            }

            if ($field instanceof FileUpload) {
                $data[$name] = $field->isMultiple()
                    ? Values::stringListForRead($rawAttr)
                    : ($rawAttr === null ? null : Values::scalar($rawAttr));

                if ($uploadStorage !== null) {
                    $fileItems = $uploadStorage->recordFiles(
                        $panel,
                        $slug,
                        $recordKey,
                        $name,
                        $rawAttr,
                        $field->resolveDirectory($slug),
                    );
                    if ($fileItems !== []) {
                        $files[$name] = $fileItems;
                    }
                }

                continue;
            }

            if ($field instanceof MultiSelect || $field instanceof CheckboxList || $field instanceof TagsInput) {
                $list = Values::stringListForRead($rawAttr);
                $data[$name] = $list;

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
                    foreach ($titles as $k => $title) {
                        if ($title !== null) {
                            $multiLabels[$name][$k] = (string) $title;
                        }
                    }
                }

                continue;
            }

            if ($field instanceof Select) {
                $scalar = Values::scalar($rawAttr);
                $strVal = $scalar !== null ? (string) $scalar : null;
                $data[$name] = $strVal;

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
                    if (isset($titles[$strVal])) {
                        $labels[$name] = (string) $titles[$strVal];
                    }
                }

                continue;
            }

            $data[$name] = $field instanceof DateTimePicker
                ? Values::modelDatetime($record, $name)
                : self::readFieldScalar($field, $rawAttr);
        }

        $version = $resourceClass::conflictCheck()
            ? RecordConflict::computeVersion($panel->getId(), $resourceClass, $record)
            : null;

        return new SchemaRecord(
            key: $recordKey,
            data: $data,
            can: $can,
            labels: $labels,
            multi_labels: $multiLabels,
            files: $files,
            version: $version,
        );
    }

    /**
     * Answers `POST {path}/_records/{resource}` (`201 Saved`), checking `canCreate` before input validation.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    public static function create(
        Request $request,
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
    ): Response {
        if (! $resourceClass::canCreate($user) || ! ResourceInspector::hasDeclaredForm($resourceClass)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        return self::createWithForm(
            $request,
            $panel,
            $user,
            $resourceClass,
            $resourceClass::form(Form::make()),
        );
    }

    /**
     * Answers `PATCH {path}/_records/{resource}/{key}` (`200 Saved`), loading through `Resource::query($user)`
     * and checking `canUpdate` before input validation.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    public static function update(
        Request $request,
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        string $rawKey,
    ): Response {
        if (! $resourceClass::conflictCheck()) {
            $record = RecordScope::find($resourceClass, $user, $rawKey, RecordScope::SCOPE_ANY);
            if ($record === null) {
                return self::errorResponse(404, 'Not Found');
            }

            if (
                ! $resourceClass::canUpdate($user, $record)
                || ! ResourceInspector::hasDeclaredForm($resourceClass)
                || RecordScope::isTrashed($resourceClass, $record)
            ) {
                return self::errorResponse(403, 'This action is unauthorized.');
            }

            return self::updateWithForm(
                $request,
                $panel,
                $user,
                $resourceClass,
                $record,
                $resourceClass::form(Form::make()),
            );
        }

        $modelClass = $resourceClass::modelClass();
        if ($modelClass === '' || ! class_exists($modelClass)) {
            return self::errorResponse(404, 'Not Found');
        }

        $conn = (new $modelClass)->getConnectionName();

        try {
            /** @var array{response: Response, commitHooks: list<Closure(): void>} $txOut */
            $txOut = DB::connection($conn)->transaction(
                static function () use ($request, $panel, $user, $resourceClass, $rawKey): array {
                    $locked = RecordScope::find(
                        $resourceClass,
                        $user,
                        $rawKey,
                        RecordScope::SCOPE_ANY,
                        lockForUpdate: true,
                    );
                    if ($locked === null) {
                        throw RecordConflictException::abort(self::errorResponse(404, 'Not Found'));
                    }

                    if (
                        ! $resourceClass::canUpdate($user, $locked)
                        || ! ResourceInspector::hasDeclaredForm($resourceClass)
                        || RecordScope::isTrashed($resourceClass, $locked)
                    ) {
                        throw RecordConflictException::abort(
                            self::errorResponse(403, 'This action is unauthorized.'),
                        );
                    }

                    return self::updateWithFormInTransaction(
                        request: $request,
                        panel: $panel,
                        user: $user,
                        resourceClass: $resourceClass,
                        record: $locked,
                        form: $resourceClass::form(Form::make()),
                    );
                },
            );
        } catch (RecordConflictException $e) {
            return $e->response;
        }

        self::runHooks($txOut['commitHooks']);

        return $txOut['response'];
    }

    /**
     * Computes `RowCan::$editable_columns` for a single live, updatable list row.
     *
     * @param  list<object>  $columns
     * @param  list<Field>  $fields
     * @return list<string>
     */
    public static function editableColumnsForRow(array $columns, array $fields, Model $record): array
    {
        /** @var array<string, Field> $fieldsByName */
        $fieldsByName = [];
        foreach ($fields as $field) {
            $fieldsByName[$field->getName()] = $field;
        }

        [$hidden, $locked] = self::evaluateStoredFieldConditions($record, $fields);
        $out = [];

        foreach ($columns as $column) {
            if (
                ! ($column instanceof Column)
                || ! $column->isEditable()
                || $column->getRelationship() !== null
                || $column->getUrlResolver() !== null
            ) {
                continue;
            }

            $colName = $column->name();
            $field = $fieldsByName[$colName] ?? null;
            if (
                $field === null
                || $field->isDisabled()
                || $field->getRelationship() !== null
                || $field->getBelongsToMany() !== null
                || isset($hidden[$colName])
                || isset($locked[$colName])
            ) {
                continue;
            }

            $out[] = $colName;
        }

        return $out;
    }

    /**
     * Answers `PATCH {path}/_records/{resource}/{key}/_cell` (`200 Saved`) under strict security ordering:
     * 1. `canViewAny` (`403`)
     * 2. `RecordScope::find(..., SCOPE_LIVE)` (`404` when missing, out of scope, or in trash)
     * 3. `canUpdate` (`403`) BEFORE reading or validating JSON (`403` beats `400` and `422`)
     * 4. `400` malformed/non-object JSON -> `422` payload keys, declared `.editable()` column,
     *    `visibleWhen`/`disabledWhen` on stored state, scalar bounds, and merged `Resource::updateRules($record)`
     * 5. Single-column transaction update (preserving pivots, repeaters, and uploads) + live `isInScope`
     *    check (`403` rollback if update moves record out of `Resource::query($user)`).
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    public static function updateCell(
        Request $request,
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        string $rawKey,
    ): Response {
        if (! $resourceClass::canViewAny($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $modelClass = $resourceClass::modelClass();
        if ($modelClass === '' || ! class_exists($modelClass)) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $resourceClass::conflictCheck()) {
            $record = RecordScope::find($resourceClass, $user, $rawKey, RecordScope::SCOPE_LIVE);
            if ($record === null) {
                return self::errorResponse(404, 'Not Found');
            }

            return self::executeCellWrite($request, $panel, $user, $resourceClass, $modelClass, $record, inOpenTransaction: false);
        }

        $conn = (new $modelClass)->getConnectionName();

        try {
            /** @var Response $response */
            $response = DB::connection($conn)->transaction(
                static function () use ($request, $panel, $user, $resourceClass, $modelClass, $rawKey): Response {
                    $locked = RecordScope::find(
                        $resourceClass,
                        $user,
                        $rawKey,
                        RecordScope::SCOPE_LIVE,
                        lockForUpdate: true,
                    );
                    if ($locked === null) {
                        throw RecordConflictException::abort(self::errorResponse(404, 'Not Found'));
                    }

                    $res = self::executeCellWrite($request, $panel, $user, $resourceClass, $modelClass, $locked, inOpenTransaction: true);
                    if ($res->getStatusCode() >= 400) {
                        throw RecordConflictException::abort($res);
                    }

                    return $res;
                },
            );

            return $response;
        } catch (RecordConflictException $e) {
            return $e->response;
        }
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @param  class-string<Model>  $modelClass
     */
    private static function executeCellWrite(
        Request $request,
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        string $modelClass,
        Model $record,
        bool $inOpenTransaction,
    ): Response {
        if (! $resourceClass::canUpdate($user, $record) || ! ResourceInspector::hasDeclaredForm($resourceClass)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        if (trim($request->getContent()) === '') {
            return self::errorResponse(400, 'Invalid JSON payload.');
        }

        $rawBody = self::decodeJsonObjectBody($request);
        if ($rawBody === null) {
            return self::errorResponse(400, 'Invalid JSON payload.');
        }

        $locale = $panel->getLocale();
        $form = $resourceClass::form(Form::make());
        $fields = $form->allFields();
        $labels = ValidationText::fieldLabels($fields);

        foreach (array_keys($rawBody) as $key) {
            if ($key !== 'column' && $key !== 'value' && $key !== 'expected_version') {
                return ValidationText::response(
                    $locale,
                    ['column' => [I18n::get('cell_request_invalid', $locale)]],
                    $labels,
                );
            }
        }

        if (! array_key_exists('column', $rawBody) || ! is_string($rawBody['column'])) {
            return ValidationText::response(
                $locale,
                ['column' => [I18n::get('cell_column_not_editable', $locale)]],
                $labels,
            );
        }
        $requestedCol = $rawBody['column'];

        $table = $resourceClass::table(Table::make())->withResolvedEditableColumns($form);
        $matchedColumn = null;
        foreach ($table->getColumns() as $col) {
            if (
                $col instanceof Column
                && $col->isEditable()
                && $col->getRelationship() === null
                && $col->getUrlResolver() === null
                && $col->name() === $requestedCol
            ) {
                $matchedColumn = $col;
                break;
            }
        }

        if ($matchedColumn === null) {
            return ValidationText::response(
                $locale,
                ['column' => [I18n::get('cell_column_not_editable', $locale)]],
                $labels,
            );
        }

        // Always take the field/column name from the server's column declaration, never the client string.
        $colName = $matchedColumn->column();
        $editableSpec = $matchedColumn->getResolvedEditable();
        if ($editableSpec === null) {
            return ValidationText::response(
                $locale,
                ['column' => [I18n::get('cell_column_not_editable', $locale)]],
                $labels,
            );
        }

        $targetField = null;
        foreach ($fields as $f) {
            if ($f->getName() === $colName) {
                $targetField = $f;
                break;
            }
        }
        if ($targetField === null) {
            return ValidationText::response(
                $locale,
                ['column' => [I18n::get('cell_column_not_editable', $locale)]],
                $labels,
            );
        }

        if (
            $targetField->isDisabled()
            || $targetField->getRelationship() !== null
            || $targetField->getBelongsToMany() !== null
        ) {
            return ValidationText::response(
                $locale,
                [$colName => [I18n::get('cell_field_locked', $locale)]],
                $labels,
            );
        }

        $verRes = RecordConflict::extractExpectedVersion($locale, $rawBody, 'expected_version', $labels);
        if ($verRes['error'] !== null) {
            return $verRes['error'];
        }
        if ($resourceClass::conflictCheck() && $verRes['token'] !== null) {
            $currentVersion = RecordConflict::computeVersion($panel->getId(), $resourceClass, $record);
            if (! RecordConflict::versionsMatch($verRes['token'], $currentVersion)) {
                $conflict = RecordConflictBuilder::buildCellConflictError(
                    panel: $panel,
                    resourceClass: $resourceClass,
                    record: $record,
                    column: $matchedColumn,
                    fields: $fields,
                    currentVersion: $currentVersion,
                );
                throw RecordConflictException::conflict($conflict);
            }
        }

        if (
            ! array_key_exists('value', $rawBody)
            || is_array($rawBody['value'])
            || $rawBody['value'] instanceof stdClass
        ) {
            return ValidationText::response(
                $locale,
                [$colName => [I18n::get('cell_request_invalid', $locale)]],
                $labels,
            );
        }

        [$hidden, $locked, $heldState] = self::evaluateStoredFieldConditions($record, $fields);
        if (isset($hidden[$colName]) || isset($locked[$colName])) {
            return ValidationText::response(
                $locale,
                [$colName => [I18n::get('cell_field_locked', $locale)]],
                $labels,
            );
        }

        [$normalized, $scalarError] = self::validateCellScalar(
            $locale,
            $colName,
            $targetField->getLabel(),
            $editableSpec,
            $rawBody['value'],
            $targetField instanceof TextInput ? $targetField->getVnFormat() : null,
            $targetField instanceof TextInput && $targetField->isPhoneE164(),
        );
        if ($scalarError !== null) {
            return ValidationText::response(
                $locale,
                [$colName => [$scalarError]],
                $labels,
            );
        }

        /** @var Model $prototype */
        $prototype = new $modelClass;
        $skipped = [];
        foreach ($fields as $f) {
            $fName = $f->getName();
            if ($f->isDisabled() || isset($hidden[$fName]) || isset($locked[$fName])) {
                $skipped[$fName] = true;
            }
        }

        $allRules = self::mergeFieldRules(
            $resourceClass::updateRules($record),
            $fields,
            $skipped,
            true,
            $prototype,
        );
        $targetRules = [];
        if (array_key_exists($colName, $allRules)) {
            $targetRules[$colName] = $allRules[$colName];
        }

        $validatorData = $heldState;
        $validatorData[$colName] = $normalized;
        $validatorErrors = self::runValidator($validatorData, $targetRules);
        if ($validatorErrors !== []) {
            return ValidationText::response($locale, $validatorErrors, $labels);
        }

        $writeData = [$colName => $normalized];
        $conn = $prototype->getConnectionName();

        $persist = static function () use ($resourceClass, $user, $record, $writeData): Model {
            $mutated = $resourceClass::mutateFormDataBeforeSave($record, $writeData, $user);
            $saved = $resourceClass::updateRecord($record, $mutated, $user);

            if (! RecordScope::isInScope($resourceClass, $user, $saved, RecordScope::SCOPE_LIVE)) {
                throw new OutOfScopeException;
            }

            return $saved;
        };

        try {
            /** @var Model $savedRecord */
            $savedRecord = $inOpenTransaction
                ? $persist()
                : DB::connection($conn)->transaction($persist);
        } catch (OutOfScopeException) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        return new Response(
            Json::encode(new Saved(key: Values::key($savedRecord->getKey()))),
            200,
            ['Content-Type' => 'application/json'],
        );
    }

    /**
     * @param  list<Field>  $fields
     * @return array{0: array<string, bool>, 1: array<string, bool>, 2: array<string, mixed>}
     */
    private static function evaluateStoredFieldConditions(Model $record, array $fields): array
    {
        $heldState = self::buildHeldState($record, $fields);
        $hasConditions = false;
        foreach ($fields as $field) {
            if ($field->getVisibleWhen() !== null || $field->getDisabledWhen() !== null) {
                $hasConditions = true;
                break;
            }
        }
        if (! $hasConditions) {
            return [[], [], $heldState];
        }

        $state = ConditionEvaluator::buildConditionState($fields, [], $heldState, true, []);
        $hidden = ConditionEvaluator::evaluateVisibility($fields, $state);
        $locked = [];
        foreach ($fields as $field) {
            $name = $field->getName();
            $disabledWhen = $field->getDisabledWhen();
            if (! isset($hidden[$name]) && $disabledWhen !== null && $disabledWhen->evaluate($state)) {
                $locked[$name] = true;
            }
        }

        return [$hidden, $locked, $heldState];
    }

    /**
     * @return array{0: string|int|float|null, 1: ?string}
     */
    private static function validateCellScalar(
        Locale $locale,
        string $colName,
        string $label,
        EditableCellSpec $spec,
        mixed $rawValue,
        ?VnTextFormat $vnFormat = null,
        bool $phoneE164 = false,
    ): array {
        $requiredMsg = static fn (): string => ValidationText::message(
            $locale,
            $label,
            "The {$colName} field is required.",
        );

        switch ($spec->kind) {
            case EditableCellKind::Text:
                if ($rawValue === null) {
                    return $spec->required ? [null, $requiredMsg()] : [null, null];
                }
                if (! is_string($rawValue)) {
                    return [null, I18n::get('repeater_expected_string', $locale)];
                }
                $trimmed = trim($rawValue);
                if ($trimmed === '') {
                    return $spec->required ? [null, $requiredMsg()] : [null, null];
                }
                if ($vnFormat !== null) {
                    try {
                        $trimmed = VnRules::normalize($vnFormat, $phoneE164, $trimmed);
                    } catch (InvalidArgumentException) {
                        return [null, VnRules::errorMessage($locale, $vnFormat, $label)];
                    }
                }
                if ($spec->max_length !== null && mb_strlen($trimmed, 'UTF-8') > $spec->max_length) {
                    return [null, I18n::repeaterMaxLength($locale, $spec->max_length)];
                }

                return [$trimmed, null];

            case EditableCellKind::Toggle:
                return is_bool($rawValue)
                    ? [$rawValue, null]
                    : [null, I18n::get('repeater_expected_bool', $locale)];

            case EditableCellKind::Select:
                if ($rawValue === null) {
                    return $spec->required ? [null, $requiredMsg()] : [null, null];
                }
                if (! is_string($rawValue)) {
                    return [null, I18n::get('choice_not_allowed', $locale)];
                }
                if ($rawValue === '') {
                    return $spec->required ? [null, $requiredMsg()] : [null, null];
                }
                $allowed = false;
                foreach ($spec->options as $choice) {
                    if ($choice->value === $rawValue) {
                        $allowed = true;
                        break;
                    }
                }
                if (! $allowed) {
                    return [null, I18n::get('choice_not_allowed', $locale)];
                }

                return [$rawValue, null];

            case EditableCellKind::Money:
                if ($rawValue === null) {
                    return $spec->required ? [null, $requiredMsg()] : [null, null];
                }
                if (is_string($rawValue)) {
                    if (trim($rawValue) === '') {
                        return $spec->required ? [null, $requiredMsg()] : [null, null];
                    }

                    return [null, I18n::get('repeater_expected_integer', $locale)];
                }
                if (! is_int($rawValue) || $rawValue < -Values::MAX_SAFE_INTEGER || $rawValue > Values::MAX_SAFE_INTEGER) {
                    return [null, I18n::get('repeater_expected_integer', $locale)];
                }
                if ($spec->min !== null && $rawValue < $spec->min) {
                    return [null, I18n::repeaterNumberMin($locale, (int) $spec->min)];
                }
                if ($spec->max !== null && $rawValue > $spec->max) {
                    return [null, I18n::repeaterNumberMax($locale, (int) $spec->max)];
                }

                return [$rawValue, null];

            case EditableCellKind::Number:
                if ($rawValue === null) {
                    return $spec->required ? [null, $requiredMsg()] : [null, null];
                }
                if (is_string($rawValue)) {
                    if (trim($rawValue) === '') {
                        return $spec->required ? [null, $requiredMsg()] : [null, null];
                    }

                    return [null, I18n::get('repeater_expected_number', $locale)];
                }
                if (! is_int($rawValue) && ! is_float($rawValue)) {
                    return [null, I18n::get('repeater_expected_number', $locale)];
                }
                if (is_float($rawValue) && ! is_finite($rawValue)) {
                    return [null, I18n::get('repeater_expected_number', $locale)];
                }
                if ($spec->min !== null && $rawValue < $spec->min) {
                    $minDisplay = (is_float($spec->min) && floor($spec->min) === $spec->min) ? (int) $spec->min : $spec->min;

                    return [null, I18n::repeaterNumberMin($locale, $minDisplay)];
                }
                if ($spec->max !== null && $rawValue > $spec->max) {
                    $maxDisplay = (is_float($spec->max) && floor($spec->max) === $spec->max) ? (int) $spec->max : $spec->max;

                    return [null, I18n::repeaterNumberMax($locale, $maxDisplay)];
                }

                return [$rawValue, null];
        }
    }

    /**
     * Answers `DELETE {path}/_records/{resource}/{key}` (`204`), operating only on live (non-trashed)
     * records within `Resource::query($user)`.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    public static function destroy(
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        string $rawKey,
    ): Response {
        $record = RecordScope::find($resourceClass, $user, $rawKey, RecordScope::SCOPE_LIVE);
        if ($record === null) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $resourceClass::canDelete($user, $record)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $isPermanent = $resourceClass::softDeleteColumn() === null;
        $uploadFields = $isPermanent ? self::collectUploadFields($resourceClass) : [];
        $conn = $record->getConnectionName();

        DB::connection($conn)->transaction(static function () use ($resourceClass, $record, $user): void {
            $resourceClass::deleteRecord($record, $user);
        });

        if ($isPermanent && $uploadFields !== [] && app()->bound(UploadStorageContract::class)) {
            app(UploadStorageContract::class)->purgeRecordFiles(
                $resourceClass::slug(),
                $record,
                $uploadFields,
            );
        }

        return new Response('', 204);
    }

    /**
     * Executes a validated create write using `$form` (shared by `_records` and `has_many` `_relations`).
     * Caller must have already authorized the user (`403` before `422`).
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @param  array<string, mixed>  $forcedAttributes
     * @param  array<string, mixed>|null  $rulesOverride
     */
    public static function createWithForm(
        Request $request,
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        Form $form,
        array $forcedAttributes = [],
        ?array $rulesOverride = null,
    ): Response {
        $result = self::executeWrite(
            request: $request,
            panel: $panel,
            user: $user,
            resourceClass: $resourceClass,
            existingRecord: null,
            form: $form,
            forcedAttributes: $forcedAttributes,
            rulesOverride: $rulesOverride,
            inOpenTransaction: false,
        );
        self::runHooks($result['commitHooks']);

        return $result['response'];
    }

    /**
     * Executes a validated update write on `$record` using `$form` (shared by `_records` and `has_many` `_relations`).
     * Caller must have already authorized the user (`403` before `422`).
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @param  array<string, mixed>  $forcedAttributes
     * @param  array<string, mixed>|null  $rulesOverride
     */
    public static function updateWithForm(
        Request $request,
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        Model $record,
        Form $form,
        array $forcedAttributes = [],
        ?array $rulesOverride = null,
    ): Response {
        try {
            $result = self::executeWrite(
                request: $request,
                panel: $panel,
                user: $user,
                resourceClass: $resourceClass,
                existingRecord: $record,
                form: $form,
                forcedAttributes: $forcedAttributes,
                rulesOverride: $rulesOverride,
                inOpenTransaction: false,
            );
        } catch (RecordConflictException $e) {
            return $e->response;
        }

        self::runHooks($result['commitHooks']);

        return $result['response'];
    }

    /**
     * Runs `updateWithForm` inside an already-open `SELECT ... FOR UPDATE` transaction, rolling back
     * on any non-2xx response via `RecordConflictException` and deferring `$commitHooks` to the caller.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @param  array<string, mixed>  $forcedAttributes
     * @param  array<string, mixed>|null  $rulesOverride
     * @return array{response: Response, commitHooks: list<Closure(): void>}
     */
    public static function updateWithFormInTransaction(
        Request $request,
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        Model $record,
        Form $form,
        array $forcedAttributes = [],
        ?array $rulesOverride = null,
    ): array {
        $result = self::executeWrite(
            request: $request,
            panel: $panel,
            user: $user,
            resourceClass: $resourceClass,
            existingRecord: $record,
            form: $form,
            forcedAttributes: $forcedAttributes,
            rulesOverride: $rulesOverride,
            inOpenTransaction: true,
        );
        if ($result['response']->getStatusCode() >= 400) {
            throw RecordConflictException::abort($result['response']);
        }

        return $result;
    }

    /**
     * Prepares a field map before `Validator` runs: enforces static `disabled`, `visibleWhen`,
     * `disabledWhen`, `JsonInput` validation/compaction, and 2-level `Repeater` normalization.
     *
     * @param  list<Field>  $fields
     * @param  array<string, mixed>  $rawBody
     * @param  array<string, mixed>|null  $heldState
     * @return array{
     *     body: array<string, mixed>,
     *     skipped: array<string, bool>,
     *     hidden: array<string, bool>,
     *     errors: array<string, list<string>>
     * }
     */
    public static function prepareFields(
        Locale $locale,
        array $fields,
        array $rawBody,
        ?array $heldState,
        bool $isUpdate,
        string $errorPrefix = '',
    ): array {
        $condRes = ConditionEvaluator::applyTopLevel($fields, $rawBody, $heldState, $isUpdate);
        $body = $condRes['body'];
        $skipped = $condRes['skipped'];
        $hidden = $condRes['hidden'];
        /** @var array<string, list<string>> $errors */
        $errors = [];

        foreach ($fields as $field) {
            $name = $field->getName();
            if (! ($field instanceof TextInput) || $field->getVnFormat() === null || isset($skipped[$name])) {
                continue;
            }
            if (! array_key_exists($name, $body) || $body[$name] === null) {
                continue;
            }
            $rawText = $body[$name];
            if (! is_string($rawText)) {
                $errors[$errorPrefix.$name][] = I18n::get('repeater_expected_string', $locale);

                continue;
            }
            if (mb_trim($rawText) === '') {
                $body[$name] = null;

                continue;
            }
            $vnFmt = $field->getVnFormat();
            try {
                $body[$name] = VnRules::normalize($vnFmt, $field->isPhoneE164(), $rawText);
            } catch (InvalidArgumentException) {
                $errors[$errorPrefix.$name][] = VnRules::errorMessage($locale, $vnFmt, $field->getLabel());
            }
        }

        foreach ($fields as $field) {
            $name = $field->getName();
            if (! ($field instanceof JsonInput) || isset($skipped[$name])) {
                continue;
            }
            if (! array_key_exists($name, $body)) {
                continue;
            }

            $parsed = self::parseJsonText($locale, $body[$name]);
            if ($parsed['error'] !== null) {
                $errors[$errorPrefix.$name][] = $parsed['error'];

                continue;
            }
            $body[$name] = $parsed['value'];
        }

        foreach ($fields as $field) {
            $name = $field->getName();
            if (! ($field instanceof Repeater) || isset($skipped[$name])) {
                continue;
            }

            if (! array_key_exists($name, $body)) {
                if ($isUpdate) {
                    continue;
                }
                $minReq = $field->isRequired() || (($field->getMinItems() ?? 0) > 0);
                if (! $minReq) {
                    continue;
                }
                $rawRep = null;
            } else {
                $rawRep = $body[$name];
            }

            $heldRep = ($isUpdate && $heldState !== null && array_key_exists($name, $heldState))
                ? $heldState[$name]
                : null;

            $repRes = RepeaterWriter::normalize(
                locale: $locale,
                repeater: $field,
                required: $field->isRequired(),
                submitted: $rawRep,
                heldRaw: $heldRep,
                isUpdate: $isUpdate,
                fieldPath: $name,
                skipped: $skipped,
                errorPrefix: $errorPrefix,
            );

            if ($repRes['errors'] !== []) {
                foreach ($repRes['errors'] as $errKey => $msgs) {
                    foreach ($msgs as $msg) {
                        $errors[$errKey][] = $msg;
                    }
                }

                continue;
            }

            $body[$name] = $repRes['items'];
        }

        return [
            'body' => $body,
            'skipped' => $skipped,
            'hidden' => $hidden,
            'errors' => $errors,
        ];
    }

    /**
     * Merges pre-validation field errors (Repeater subfields, JsonInput syntax, VnFormat) with
     * Laravel Validator errors on the remaining non-errored fields so one 422 reports all errors.
     *
     * @param  array<string, list<string>>  $prepErrors
     * @param  array<string, mixed>  $validatorData
     * @param  array<string, mixed>  $rules
     * @return array<string, list<string>>
     */
    public static function mergePrepAndValidatorErrors(
        array $prepErrors,
        array $validatorData,
        array $rules,
    ): array {
        $erroredRoots = [];
        foreach (array_keys($prepErrors) as $errKey) {
            $root = explode('.', (string) $errKey, 2)[0];
            $erroredRoots[$root] = true;
        }

        $remainingRules = [];
        foreach ($rules as $ruleKey => $ruleSet) {
            $root = explode('.', (string) $ruleKey, 2)[0];
            if (! isset($erroredRoots[$root])) {
                $remainingRules[$ruleKey] = $ruleSet;
            }
        }

        $merged = $remainingRules !== [] ? self::runValidator($validatorData, $remainingRules) : [];
        foreach ($prepErrors as $errKey => $msgs) {
            foreach ($msgs as $msg) {
                $merged[$errKey][] = $msg;
            }
        }

        return $merged;
    }

    /**
     * Checks that every `Select::relationship` and `MultiSelect::relationship` choice in `$body` belongs
     * to the target resource's `canViewAny($user)` policy and live `query($user)` scope.
     *
     * @param  class-string<Model>  $ownerModelClass
     * @param  list<Field>  $fields
     * @param  array<string, mixed>  $body
     * @param  array<string, bool>  $skipped
     * @return array<string, list<string>>
     */
    public static function checkRelations(
        Panel $panel,
        Authenticatable $user,
        string $ownerModelClass,
        array $fields,
        array $body,
        array $skipped = [],
        string $errorPrefix = '',
    ): array {
        $locale = $panel->getLocale();
        /** @var array<string, list<string>> $errors */
        $errors = [];

        foreach ($fields as $field) {
            $name = $field->getName();
            if (isset($skipped[$name]) || ! array_key_exists($name, $body) || $body[$name] === null) {
                continue;
            }

            $rel = $field->getRelationship();
            if ($rel === null) {
                continue;
            }

            $raw = $body[$name];
            $keys = [];
            if (is_array($raw)) {
                if ($raw !== [] && ! array_is_list($raw)) {
                    $errors[$errorPrefix.$name][] = I18n::get('choice_not_allowed', $locale);

                    continue;
                }
                $badItem = false;
                foreach ($raw as $item) {
                    if ($item === null) {
                        continue;
                    }
                    if (! is_string($item) && ! is_int($item)) {
                        $badItem = true;
                        break;
                    }
                    $keys[] = (string) $item;
                }
                if ($badItem) {
                    $errors[$errorPrefix.$name][] = I18n::get('choice_not_allowed', $locale);

                    continue;
                }
            } else {
                if (is_string($raw) && trim($raw) === '') {
                    continue;
                }
                if (! is_string($raw) && ! is_int($raw)) {
                    $errors[$errorPrefix.$name][] = I18n::get('choice_not_allowed', $locale);

                    continue;
                }
                $keys[] = (string) $raw;
            }

            $uniqueKeys = array_values(array_unique($keys));
            if ($uniqueKeys === []) {
                continue;
            }

            $titles = RecordScope::relatedTitles(
                $panel,
                $user,
                $ownerModelClass,
                $rel['target'],
                $rel['titleColumn'],
                $uniqueKeys,
            );

            foreach ($uniqueKeys as $k) {
                if (! array_key_exists($k, $titles)) {
                    $errors[$errorPrefix.$name][] = I18n::get('choice_not_allowed', $locale);
                    break;
                }
            }
        }

        return $errors;
    }

    /**
     * Re-validates every visible, unlocked `optionsUsing` field (top-level and inside Repeaters up to
     * 2 levels) carrying a non-empty submitted value.
     *
     * @param  list<Field>  $fields
     * @param  array<string, mixed>  $body
     * @param  array<string, mixed>|null  $heldState
     * @param  array<string, bool>  $skipped
     * @param  array<string, bool>  $hidden
     * @return array{errors: array<string, list<string>>, serverError: ?Response}
     */
    public static function checkFieldOptions(
        Panel $panel,
        Authenticatable $user,
        string $resourceSlug,
        array $fields,
        string $recordKey,
        array $body,
        ?array $heldState,
        bool $isUpdate,
        array $skipped,
        array $hidden,
        string $errorPrefix = '',
    ): array {
        if (! self::fieldsHaveOptionsUsing($fields)) {
            return ['errors' => [], 'serverError' => null];
        }

        $locale = $panel->getLocale();
        $formState = ($isUpdate && $heldState !== null) ? $heldState : [];
        /** @var array<string, Field> $byName */
        $byName = [];
        foreach ($fields as $field) {
            $byName[$field->getName()] = $field;
        }

        foreach ($body as $k => $v) {
            if (isset($byName[$k]) && ! ($byName[$k] instanceof JsonInput) && ! ($byName[$k] instanceof Repeater)) {
                $formState[$k] = ConditionEvaluator::normalizeSubmittedStateValue($byName[$k], $v);
            } elseif (is_array($v) && $v !== [] && $v[0] instanceof RepeaterItem) {
                /** @var list<RepeaterItem> $v */
                $formState[$k] = RepeaterWriter::toPlainArrays($v);
            } else {
                $formState[$k] = self::deepToArray($v);
            }
        }

        foreach (array_keys($hidden) as $hiddenName) {
            $formState[$hiddenName] = null;
        }

        /** @var array<string, list<string>> $errors */
        $errors = [];

        $walk = static function (
            array $scopeFields,
            array $values,
            ?array $item,
            array $itemIndex,
            string $pathPrefix,
        ) use (
            &$walk,
            &$errors,
            $user,
            $locale,
            $resourceSlug,
            $recordKey,
            $formState,
            $skipped,
            $errorPrefix,
        ): ?Response {
            foreach ($scopeFields as $f) {
                $fName = $f->getName();
                $fieldPath = $pathPrefix === '' ? $fName : "{$pathPrefix}.{$fName}";
                if (isset($skipped[$fieldPath])) {
                    continue;
                }
                if (! array_key_exists($fName, $values) || $values[$fName] === null) {
                    continue;
                }

                $raw = $values[$fName];
                if ($f instanceof Repeater) {
                    if (! self::fieldsHaveOptionsUsing($f->getFields()) || ! is_array($raw)) {
                        continue;
                    }
                    $plainElems = ($raw !== [] && $raw[0] instanceof RepeaterItem)
                        ? RepeaterWriter::toPlainArrays($raw)
                        : self::deepToArray($raw);
                    if (! is_array($plainElems)) {
                        continue;
                    }

                    foreach ($plainElems as $idx => $elem) {
                        $elemMap = is_array($elem) ? $elem : [];
                        $serverErr = $walk(
                            $f->getFields(),
                            $elemMap,
                            $elemMap,
                            [...$itemIndex, (int) $idx],
                            "{$fieldPath}.{$idx}",
                        );
                        if ($serverErr !== null) {
                            return $serverErr;
                        }
                    }

                    continue;
                }

                $callback = $f->getOptionsUsing();
                if ($callback === null) {
                    continue;
                }

                $isMulti = $f instanceof MultiSelect;
                [$submitted, $validShape] = self::extractSubmittedOptionStrings($raw, $isMulti, $item === null);
                if (! $validShape) {
                    $errors[$errorPrefix.$fieldPath][] = I18n::get('choice_not_allowed', $locale);

                    continue;
                }
                if ($submitted === []) {
                    continue;
                }

                $ctx = new OptionsContext(
                    user: $user,
                    locale: $locale,
                    record: $recordKey !== '' ? $recordKey : null,
                    form: $formState,
                    item: $item,
                    itemIndex: $itemIndex,
                    q: '',
                );

                try {
                    $choices = $callback($ctx);
                    if (! is_array($choices)) {
                        throw new RuntimeException('optionsUsing callback must return an array of Choice.');
                    }
                } catch (Throwable $e) {
                    report(new RuntimeException("Tinoleaf options `{$resourceSlug}.{$fieldPath}`: ".$e->getMessage(), 0, $e));

                    return self::errorResponse(500, 'Could not load options.');
                }

                $allowed = [];
                foreach ($choices as $choice) {
                    if ($choice instanceof Choice) {
                        $allowed[$choice->value] = true;
                    }
                }

                foreach ($submitted as $val) {
                    if (! isset($allowed[$val])) {
                        $errors[$errorPrefix.$fieldPath][] = I18n::get('choice_not_allowed', $locale);
                        break;
                    }
                }
            }

            return null;
        };

        $serverError = $walk($fields, $body, null, [], '');

        return ['errors' => $errors, 'serverError' => $serverError];
    }

    /**
     * Validates and compacts a `JsonInput` value (`null`/blank -> `null`; `> 65536` bytes -> `422`;
     * malformed syntax -> `422` with 1-based line and column).
     *
     * @return array{value: ?string, error: ?string}
     */
    public static function parseJsonText(Locale $locale, mixed $submitted): array
    {
        if ($submitted === null) {
            return ['value' => null, 'error' => null];
        }

        if (! is_string($submitted)) {
            return ['value' => null, 'error' => I18n::jsonInvalid($locale, 1, 1)];
        }

        if (strlen($submitted) > JsonInput::MAX_BYTES) {
            return ['value' => null, 'error' => I18n::get('json_too_large', $locale)];
        }

        if (trim($submitted) === '') {
            return ['value' => null, 'error' => null];
        }

        if (! json_validate($submitted)) {
            [$line, $col] = self::locateJsonError($submitted);

            return ['value' => null, 'error' => I18n::jsonInvalid($locale, $line, $col)];
        }

        try {
            $decoded = json_decode($submitted, false, 512, JSON_THROW_ON_ERROR);
            $compact = json_encode($decoded, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);

            return ['value' => $compact, 'error' => null];
        } catch (JsonException) {
            [$line, $col] = self::locateJsonError($submitted);

            return ['value' => null, 'error' => I18n::jsonInvalid($locale, $line, $col)];
        }
    }

    /**
     * Decodes a raw JSON HTTP body preserving `stdClass` (`{}`) vs `array` (`[]`).
     *
     * @return array<string, mixed>|null
     */
    public static function decodeJsonObjectBody(Request $request): ?array
    {
        $rawContent = $request->getContent();
        if (trim($rawContent) === '') {
            return [];
        }

        try {
            $decoded = json_decode($rawContent, false, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            return null;
        }

        if (! ($decoded instanceof stdClass)) {
            return null;
        }

        $out = [];
        foreach (get_object_vars($decoded) as $k => $v) {
            $out[(string) $k] = $v;
        }

        return $out;
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @param  array<string, mixed>  $forcedAttributes
     * @param  array<string, mixed>|null  $rulesOverride
     * @return array{response: Response, commitHooks: list<Closure(): void>}
     */
    private static function executeWrite(
        Request $request,
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        ?Model $existingRecord,
        Form $form,
        array $forcedAttributes,
        ?array $rulesOverride,
        bool $inOpenTransaction,
    ): array {
        $locale = $panel->getLocale();
        $isUpdate = $existingRecord !== null;
        $fields = $form->allFields();
        $labels = ValidationText::fieldLabels($fields);
        $slug = $resourceClass::slug();
        $modelClass = $resourceClass::modelClass();
        if ($modelClass === '' || ! class_exists($modelClass)) {
            return ['response' => self::errorResponse(404, 'Not Found'), 'commitHooks' => []];
        }

        /** @var Model $prototype */
        $prototype = new $modelClass;

        $rawBody = self::decodeJsonObjectBody($request);
        if ($rawBody === null) {
            return ['response' => self::errorResponse(400, 'Invalid JSON payload.'), 'commitHooks' => []];
        }

        if ($isUpdate) {
            $verRes = RecordConflict::extractExpectedVersion($locale, $rawBody, '_expected_version', $labels);
            if ($verRes['error'] !== null) {
                return ['response' => $verRes['error'], 'commitHooks' => []];
            }
            if ($resourceClass::conflictCheck() && $verRes['token'] !== null) {
                $currentVersion = RecordConflict::computeVersion($panel->getId(), $resourceClass, $existingRecord);
                if (! RecordConflict::versionsMatch($verRes['token'], $currentVersion)) {
                    $conflict = RecordConflictBuilder::buildFormConflictError(
                        panel: $panel,
                        user: $user,
                        resourceClass: $resourceClass,
                        record: $existingRecord,
                        form: $form,
                        currentVersion: $currentVersion,
                        expectedVersion: $verRes['token'],
                        submittedBody: $rawBody,
                    );
                    throw RecordConflictException::conflict($conflict);
                }
            }
        }

        $heldState = $isUpdate ? self::buildHeldState($existingRecord, $fields) : null;
        $prep = self::prepareFields($locale, $fields, $rawBody, $heldState, $isUpdate);
        $body = $prep['body'];
        $skipped = $prep['skipped'];
        $hidden = $prep['hidden'];

        if ($prep['errors'] !== []) {
            $validatorData = self::buildValidatorData($fields, $body);
            $rules = $rulesOverride ?? ($isUpdate ? $resourceClass::updateRules($existingRecord) : $resourceClass::createRules());
            $rules = self::mergeFieldRules($rules, $fields, $skipped, $isUpdate, $prototype);
            $mergedPrepErrors = self::mergePrepAndValidatorErrors($prep['errors'], $validatorData, $rules);

            return ['response' => ValidationText::response($locale, $mergedPrepErrors, $labels), 'commitHooks' => []];
        }

        // FileUpload staging / ownership verification via UploadStorageContract.
        /** @var list<Closure(): void> $commitHooks */
        $commitHooks = [];
        /** @var list<Closure(): void> $rollbackHooks */
        $rollbackHooks = [];
        $uploadStorage = app()->bound(UploadStorageContract::class)
            ? app(UploadStorageContract::class)
            : null;

        /** @var array<string, list<string>> $uploadErrors */
        $uploadErrors = [];
        foreach ($fields as $field) {
            $name = $field->getName();
            if (! ($field instanceof FileUpload) || isset($skipped[$name]) || ! array_key_exists($name, $body)) {
                continue;
            }

            $submittedFiles = $body[$name];
            if ($uploadStorage !== null) {
                try {
                    $preparedFile = $uploadStorage->prepareWrite(
                        $panel,
                        $user,
                        $slug,
                        $field,
                        $submittedFiles,
                        $isUpdate ? $existingRecord->getAttribute($name) : null,
                    );
                    $body[$name] = $preparedFile['value'];
                    $commitHooks[] = $preparedFile['commit'];
                    $rollbackHooks[] = $preparedFile['rollback'];
                } catch (ValidationException $e) {
                    foreach ($e->errors() as $errKey => $msgs) {
                        foreach ($msgs as $msg) {
                            $uploadErrors[$errKey][] = $msg;
                        }
                    }
                }
            } elseif ($submittedFiles !== null && $submittedFiles !== '' && $submittedFiles !== []) {
                $uploadErrors[$name][] = I18n::get('file_refused', $locale);
            }
        }

        if ($uploadErrors !== []) {
            self::runHooks($rollbackHooks);

            return ['response' => ValidationText::response($locale, $uploadErrors, $labels), 'commitHooks' => []];
        }

        // Normalize strings (TrimStrings + ConvertEmptyStringsToNull) and run Laravel Validator.
        $validatorData = self::buildValidatorData($fields, $body);
        $rules = $rulesOverride ?? ($isUpdate ? $resourceClass::updateRules($existingRecord) : $resourceClass::createRules());
        $rules = self::mergeFieldRules($rules, $fields, $skipped, $isUpdate, $prototype);

        $validatorErrors = self::runValidator($validatorData, $rules);
        if ($validatorErrors !== []) {
            self::runHooks($rollbackHooks);

            return ['response' => ValidationText::response($locale, $validatorErrors, $labels), 'commitHooks' => []];
        }

        // BelongsTo / MultiSelect::relationship scope check.
        $relErrors = self::checkRelations($panel, $user, $modelClass, $fields, $validatorData, $skipped);

        // BelongsToMany pivot scope check.
        $pivotStorage = app()->bound(PivotStorageContract::class)
            ? app(PivotStorageContract::class)
            : null;
        /** @var array<string, array{relation: string, keys: list<string>}> $validatedPivots */
        $validatedPivots = [];

        foreach ($fields as $field) {
            $name = $field->getName();
            $btm = $field->getBelongsToMany();
            if ($btm === null || isset($skipped[$name]) || ! array_key_exists($name, $validatorData)) {
                continue;
            }

            if ($pivotStorage !== null) {
                try {
                    $validKeys = $pivotStorage->validate(
                        $panel,
                        $user,
                        $modelClass,
                        $name,
                        $btm['relation'],
                        $validatorData[$name],
                    );
                    $validatedPivots[$name] = ['relation' => $btm['relation'], 'keys' => $validKeys];
                } catch (ValidationException $e) {
                    foreach ($e->errors() as $errKey => $msgs) {
                        foreach ($msgs as $msg) {
                            $relErrors[$errKey][] = $msg;
                        }
                    }
                }
            } else {
                [$validKeys, $ok] = self::fallbackValidateBelongsToMany(
                    $panel,
                    $user,
                    $modelClass,
                    $btm['relation'],
                    $btm['titleColumn'],
                    $validatorData[$name],
                );
                if (! $ok) {
                    $relErrors[$name][] = I18n::get('choice_not_allowed', $locale);
                } else {
                    $validatedPivots[$name] = ['relation' => $btm['relation'], 'keys' => $validKeys];
                }
            }
        }

        if ($relErrors !== []) {
            self::runHooks($rollbackHooks);

            return ['response' => ValidationText::response($locale, $relErrors, $labels), 'commitHooks' => []];
        }

        // optionsUsing server re-validation.
        if (self::fieldsHaveOptionsUsing($fields)) {
            $heldWithJoins = $heldState;
            if ($isUpdate) {
                foreach ($fields as $field) {
                    $name = $field->getName();
                    $btm = $field->getBelongsToMany();
                    if ($btm === null || array_key_exists($name, $body)) {
                        continue;
                    }
                    $heldWithJoins[$name] = self::readAllJoinedKeys($existingRecord, $btm['relation']);
                }
            }

            $recordKey = $isUpdate ? Values::key($existingRecord->getKey()) : '';
            $optCheck = self::checkFieldOptions(
                panel: $panel,
                user: $user,
                resourceSlug: $slug,
                fields: $fields,
                recordKey: $recordKey,
                body: $body,
                heldState: $heldWithJoins,
                isUpdate: $isUpdate,
                skipped: $skipped,
                hidden: $hidden,
            );

            if ($optCheck['serverError'] !== null) {
                self::runHooks($rollbackHooks);

                return ['response' => $optCheck['serverError'], 'commitHooks' => []];
            }
            if ($optCheck['errors'] !== []) {
                self::runHooks($rollbackHooks);

                return ['response' => ValidationText::response($locale, $optCheck['errors'], $labels), 'commitHooks' => []];
            }
        }

        // Build mass-assignment-safe persistence payload containing only declared non-pivot form fields.
        $writeData = self::buildPersistenceData($prototype, $fields, $body, $validatorData);
        foreach ($forcedAttributes as $forcedCol => $forcedVal) {
            $writeData[$forcedCol] = $forcedVal;
        }

        $conn = $prototype->getConnectionName();
        $persist = static function () use (
            $resourceClass,
            $user,
            $panel,
            $isUpdate,
            $existingRecord,
            $writeData,
            $validatedPivots,
            $pivotStorage,
        ): Model {
            if ($isUpdate) {
                $mutated = $resourceClass::mutateFormDataBeforeSave($existingRecord, $writeData, $user);
                $saved = $resourceClass::updateRecord($existingRecord, $mutated, $user);
            } else {
                $mutated = $resourceClass::mutateFormDataBeforeCreate($writeData, $user);
                $saved = $resourceClass::createRecord($mutated, $user);
            }

            foreach ($validatedPivots as $pivotInfo) {
                if ($pivotStorage !== null) {
                    $pivotStorage->sync($panel, $user, $saved, $pivotInfo['relation'], $pivotInfo['keys']);
                } else {
                    self::fallbackSyncBelongsToMany($panel, $user, $saved, $pivotInfo['relation'], $pivotInfo['keys']);
                }
            }

            if (! RecordScope::isInScope($resourceClass, $user, $saved, RecordScope::SCOPE_ANY)) {
                throw new OutOfScopeException;
            }

            return $saved;
        };

        try {
            /** @var Model $savedRecord */
            $savedRecord = $inOpenTransaction
                ? $persist()
                : DB::connection($conn)->transaction($persist);
        } catch (Throwable $e) {
            self::runHooks($rollbackHooks);

            if ($e instanceof OutOfScopeException) {
                return ['response' => self::errorResponse(403, 'This action is unauthorized.'), 'commitHooks' => []];
            }

            throw $e;
        }

        return [
            'response' => new Response(
                Json::encode(new Saved(key: Values::key($savedRecord->getKey()))),
                $isUpdate ? 200 : 201,
                ['Content-Type' => 'application/json'],
            ),
            'commitHooks' => $commitHooks,
        ];
    }

    /**
     * @param  list<Field>  $fields
     * @return array<string, mixed>
     */
    public static function buildHeldState(Model $record, array $fields): array
    {
        $held = [];
        foreach ($fields as $field) {
            if ($field->getBelongsToMany() !== null) {
                continue;
            }

            $name = $field->getName();
            $raw = $record->getAttribute($name);

            if ($field instanceof JsonInput) {
                $held[$name] = Values::jsonForRead($raw);
            } elseif ($field instanceof Repeater) {
                $items = RepeaterWriter::readForRecord($raw);
                $held[$name] = $items !== null ? RepeaterWriter::toPlainArrays($items) : null;
            } elseif ($field instanceof Select || $field instanceof Radio) {
                $scalar = Values::scalar($raw);
                $held[$name] = $scalar !== null ? (string) $scalar : null;
            } elseif ($field instanceof MultiSelect || $field instanceof CheckboxList || $field instanceof TagsInput) {
                $held[$name] = Values::stringListForRead($raw);
            } elseif ($field instanceof Toggle) {
                $held[$name] = $raw === null ? null : (is_bool($raw) ? $raw : (bool) $raw);
            } elseif ($field instanceof DateTimePicker) {
                $held[$name] = Values::modelDatetime($record, $name);
            } elseif ($field instanceof DatePicker) {
                $held[$name] = Values::date($raw);
            } else {
                $held[$name] = Values::scalar($raw);
            }
        }

        return $held;
    }

    /**
     * @param  list<Field>  $fields
     * @param  array<string, mixed>  $body
     * @return array<string, mixed>
     */
    private static function buildValidatorData(array $fields, array $body): array
    {
        /** @var array<string, Field> $byName */
        $byName = [];
        foreach ($fields as $field) {
            $byName[$field->getName()] = $field;
        }

        $out = [];
        foreach ($body as $k => $v) {
            $field = $byName[$k] ?? null;
            if ($field instanceof JsonInput) {
                $out[$k] = $v;

                continue;
            }
            if ($field instanceof Repeater && is_array($v) && ($v === [] || $v[0] instanceof RepeaterItem)) {
                /** @var list<RepeaterItem> $v */
                $out[$k] = RepeaterWriter::toPlainArrays($v);

                continue;
            }
            if (is_string($v)) {
                $trimmed = trim($v);
                $out[$k] = $trimmed === '' ? null : $trimmed;

                continue;
            }
            $out[$k] = self::deepToArray($v);
        }

        return $out;
    }

    /**
     * Merges `Resource::rules()` with `Field::getRules()`, `Field::isRequired()`, and intrinsic
     * builder constraints (`maxLength`, `min`/`max`, static choices, `minItems`/`maxItems`,
     * `maxTagLength`, strict `YYYY-MM-DD` / RFC 3339 formats, and protocol bounds).
     *
     * @param  array<string, mixed>  $rules
     * @param  list<Field>  $fields
     * @param  array<string, bool>  $skipped
     * @return array<string, mixed>
     */
    public static function mergeFieldRules(
        array $rules,
        array $fields,
        array $skipped,
        bool $isUpdate,
        ?Model $prototype = null,
    ): array {
        foreach ($fields as $field) {
            if ($field instanceof Repeater) {
                continue;
            }
            $name = $field->getName();
            if (isset($skipped[$name])) {
                continue;
            }

            $hasExisting = array_key_exists($name, $rules);
            $merged = $hasExisting ? self::normalizeRuleList($rules[$name]) : [];

            if ($field instanceof DatePicker || $field instanceof DateTimePicker) {
                $merged = self::withoutPlainDateRule($merged);
            }

            foreach ($field->getRules() as $explicitRule) {
                self::appendFieldRule($merged, $explicitRule);
            }

            foreach ($field->fieldValidationRules() as $builderRule) {
                self::appendFieldRule($merged, $builderRule);
            }

            if (self::isIntegerValidatedField($field, $merged, $prototype)) {
                self::appendFieldRule($merged, 'integer');
                $minBound = $field instanceof MoneyInput
                    ? max(-Values::MAX_SAFE_INTEGER, $field->getMin())
                    : -Values::MAX_SAFE_INTEGER;
                $maxBound = ($field instanceof MoneyInput && $field->getMax() !== null)
                    ? min(Values::MAX_SAFE_INTEGER, $field->getMax())
                    : Values::MAX_SAFE_INTEGER;
                $merged = self::tightenMinRule($merged, $minBound);
                $merged = self::tightenMaxRule($merged, $maxBound);
            }

            if ($field->isRequired()) {
                $merged = array_values(array_filter(
                    $merged,
                    static fn (mixed $r): bool => ! (is_string($r) && strtolower($r) === 'nullable'),
                ));
                if (! self::hasRequiredRule($merged)) {
                    array_unshift($merged, 'required');
                }
            } elseif (
                $merged !== []
                && ! self::hasNamedRule($merged, ['nullable'])
                && ! self::hasRequiredRule($merged)
            ) {
                array_unshift($merged, 'nullable');
            }

            if ($isUpdate && $merged !== []) {
                $merged = array_values(array_filter(
                    $merged,
                    static fn (mixed $r): bool => ! (is_string($r) && strtolower($r) === 'sometimes'),
                ));
                array_unshift($merged, 'sometimes');
            }

            if ($merged !== []) {
                $rules[$name] = $merged;
            }

            $itemBuilderRules = $field->itemValidationRules();
            if ($itemBuilderRules !== []) {
                $itemKey = $name.'.*';
                $itemMerged = array_key_exists($itemKey, $rules)
                    ? self::normalizeRuleList($rules[$itemKey])
                    : [];
                foreach ($itemBuilderRules as $itemRule) {
                    self::appendFieldRule($itemMerged, $itemRule);
                }
                $rules[$itemKey] = $itemMerged;
            }
        }

        // Remove rules for skipped (hidden or locked) fields on update so omitted values are kept.
        if ($isUpdate) {
            foreach (array_keys($skipped) as $skippedKey) {
                if (str_contains($skippedKey, '.')) {
                    continue;
                }
                unset($rules[$skippedKey]);
                foreach (array_keys($rules) as $ruleKey) {
                    if (str_starts_with($ruleKey, $skippedKey.'.')) {
                        unset($rules[$ruleKey]);
                    }
                }
            }
        }

        return $rules;
    }

    /**
     * Appends `$rule` into `$merged`, tightening numeric `min:`/`max:` bounds and avoiding duplicates.
     *
     * @param  list<mixed>  $merged
     */
    private static function appendFieldRule(array &$merged, mixed $rule): void
    {
        if (is_string($rule)) {
            $lower = strtolower($rule);
            if (str_starts_with($lower, 'min:')) {
                $rawParam = substr($rule, 4);
                if (is_numeric($rawParam)) {
                    $merged = self::tightenMinRule($merged, self::parseNumericBound($rawParam));

                    return;
                }
            }
            if (str_starts_with($lower, 'max:')) {
                $rawParam = substr($rule, 4);
                if (is_numeric($rawParam)) {
                    $merged = self::tightenMaxRule($merged, self::parseNumericBound($rawParam));

                    return;
                }
            }
            if ($lower === 'numeric') {
                if (! self::hasNamedRule($merged, ['integer', 'int', 'numeric'])) {
                    $merged[] = 'numeric';
                }

                return;
            }
            if ($lower === 'integer' || $lower === 'int') {
                $merged = array_values(array_filter(
                    $merged,
                    static fn (mixed $r): bool => ! (is_string($r) && strtolower($r) === 'numeric'),
                ));
                if (! self::hasNamedRule($merged, ['integer', 'int'])) {
                    $merged[] = 'integer';
                }

                return;
            }
            if (! in_array($rule, $merged, true)) {
                $merged[] = $rule;
            }

            return;
        }

        if ($rule instanceof Stringable) {
            $rendered = (string) $rule;
            foreach ($merged as $existing) {
                if ((is_string($existing) || $existing instanceof Stringable) && (string) $existing === $rendered) {
                    return;
                }
            }
            $merged[] = $rule;

            return;
        }

        $merged[] = $rule;
    }

    private static function parseNumericBound(string $rawParam): int|float
    {
        if (preg_match('/\A[+-]?\d+\z/', $rawParam) === 1) {
            $intVal = filter_var($rawParam, FILTER_VALIDATE_INT);
            if (is_int($intVal)) {
                return $intVal;
            }
        }

        return (float) $rawParam;
    }

    /**
     * @param  list<mixed>  $ruleList
     * @return list<mixed>
     */
    private static function withoutPlainDateRule(array $ruleList): array
    {
        return array_values(array_filter(
            $ruleList,
            static fn (mixed $r): bool => ! (is_string($r) && strtolower($r) === 'date'),
        ));
    }

    /**
     * @return list<mixed>
     */
    private static function normalizeRuleList(mixed $rawRules): array
    {
        if (is_string($rawRules)) {
            return $rawRules === '' ? [] : explode('|', $rawRules);
        }
        if (is_array($rawRules)) {
            return array_values($rawRules);
        }

        return [$rawRules];
    }

    /**
     * @param  list<mixed>  $ruleList
     * @param  list<string>  $names
     */
    private static function hasNamedRule(array $ruleList, array $names): bool
    {
        foreach ($ruleList as $rule) {
            if (! is_string($rule)) {
                continue;
            }
            $head = strtolower((string) strtok($rule, ':'));
            if (in_array($head, $names, true)) {
                return true;
            }
        }

        return false;
    }

    /**
     * @param  list<mixed>  $fieldRules
     */
    private static function isIntegerValidatedField(Field $field, array $fieldRules, ?Model $prototype): bool
    {
        if ($field instanceof MoneyInput) {
            return true;
        }
        if (self::hasNamedRule($fieldRules, ['integer', 'int']) || self::hasNamedRule($field->getRules(), ['integer', 'int'])) {
            return true;
        }

        return $field instanceof NumberInput
            && $prototype !== null
            && $prototype->hasCast($field->getName(), ['int', 'integer']);
    }

    /**
     * Ensures at least `$minBound` without emitting duplicate `min:` rules.
     *
     * @param  list<mixed>  $ruleList
     * @return list<mixed>
     */
    private static function tightenMinRule(array $ruleList, int|float $minBound): array
    {
        $found = false;
        foreach ($ruleList as $idx => $rule) {
            if (! is_string($rule) || ! str_starts_with(strtolower($rule), 'min:')) {
                continue;
            }
            $rawParam = substr($rule, 4);
            if (! is_numeric($rawParam)) {
                continue;
            }
            $found = true;
            $existing = preg_match('/\A[+-]?\d+\z/', $rawParam) === 1
                ? filter_var($rawParam, FILTER_VALIDATE_INT)
                : false;
            if (is_int($existing) && is_int($minBound)) {
                $tighter = max($existing, $minBound);
            } else {
                $tighter = ((float) $rawParam > (float) $minBound) ? $rawParam : $minBound;
            }
            $ruleList[$idx] = 'min:'.$tighter;
        }

        if (! $found) {
            $ruleList[] = 'min:'.$minBound;
        }

        return $ruleList;
    }

    /**
     * Ensures at most `$maxBound` without emitting duplicate `max:` rules.
     *
     * @param  list<mixed>  $ruleList
     * @return list<mixed>
     */
    private static function tightenMaxRule(array $ruleList, int|float $maxBound): array
    {
        $found = false;
        foreach ($ruleList as $idx => $rule) {
            if (! is_string($rule) || ! str_starts_with(strtolower($rule), 'max:')) {
                continue;
            }
            $rawParam = substr($rule, 4);
            if (! is_numeric($rawParam)) {
                continue;
            }
            $found = true;
            $existing = preg_match('/\A[+-]?\d+\z/', $rawParam) === 1
                ? filter_var($rawParam, FILTER_VALIDATE_INT)
                : false;
            if (is_int($existing) && is_int($maxBound)) {
                $tighter = min($existing, $maxBound);
            } else {
                $tighter = ((float) $rawParam < (float) $maxBound) ? $rawParam : $maxBound;
            }
            $ruleList[$idx] = 'max:'.$tighter;
        }

        if (! $found) {
            $ruleList[] = 'max:'.$maxBound;
        }

        return $ruleList;
    }

    /**
     * @param  list<mixed>  $fieldRules
     */
    private static function hasRequiredRule(array $fieldRules): bool
    {
        foreach ($fieldRules as $rule) {
            if (is_string($rule) && ($rule === 'required' || str_starts_with($rule, 'required_') || str_starts_with($rule, 'required:'))) {
                return true;
            }
        }

        return false;
    }

    /**
     * @param  array<string, mixed>  $data
     * @param  array<string, mixed>  $rules
     * @return array<string, list<string>>
     */
    public static function runValidator(array $data, array $rules): array
    {
        if ($rules === []) {
            return [];
        }

        $translator = app('translator');
        $previousLocale = $translator->getLocale();
        $translator->setLocale('en');

        try {
            $validator = Validator::make(
                $data,
                $rules,
                [],
                ValidationText::identityAttributes($data, $rules),
            );
            if (! $validator->fails()) {
                return [];
            }

            /** @var array<string, list<string>> $rawMessages */
            $rawMessages = $validator->errors()->messages();
            $messages = [];
            foreach ($rawMessages as $key => $list) {
                $messages[$key] = array_values(array_unique($list));
            }

            return $messages;
        } finally {
            $translator->setLocale($previousLocale);
        }
    }

    /**
     * Builds the `forceFill`-safe persistence map containing ONLY declared non-`belongsToMany` form fields,
     * adapting JSON and array values to `$prototype`'s Eloquent `$casts`.
     *
     * @param  list<Field>  $fields
     * @param  array<string, mixed>  $body
     * @param  array<string, mixed>  $validatorData
     * @return array<string, mixed>
     */
    private static function buildPersistenceData(
        Model $prototype,
        array $fields,
        array $body,
        array $validatorData,
    ): array {
        $jsonCastTypes = [
            'array', 'json', 'object', 'collection',
            'encrypted:array', 'encrypted:json', 'encrypted:object', 'encrypted:collection',
        ];
        $writeData = [];

        foreach ($fields as $field) {
            if ($field->getBelongsToMany() !== null) {
                continue;
            }

            $name = $field->getName();
            if (! array_key_exists($name, $body)) {
                continue;
            }

            if ($field instanceof JsonInput) {
                $compact = $body[$name];
                if ($compact === null) {
                    $writeData[$name] = null;
                } elseif (is_string($compact) && $prototype->hasCast($name, $jsonCastTypes)) {
                    $asObject = $prototype->hasCast($name, ['object', 'encrypted:object']);
                    $writeData[$name] = json_decode($compact, ! $asObject, 512, JSON_THROW_ON_ERROR);
                } else {
                    $writeData[$name] = $compact;
                }

                continue;
            }

            if ($field instanceof Repeater) {
                $items = $body[$name];
                if ($items === null) {
                    $writeData[$name] = null;
                } elseif (is_array($items)) {
                    /** @var list<RepeaterItem> $repItems */
                    $repItems = ($items === [] || $items[0] instanceof RepeaterItem)
                        ? $items
                        : (RepeaterWriter::readForRecord($items) ?? []);
                    $jsonObjects = RepeaterWriter::toJsonObjects($repItems);
                    if ($prototype->hasCast($name)) {
                        $writeData[$name] = $jsonObjects;
                    } else {
                        $writeData[$name] = json_encode(
                            $jsonObjects,
                            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR,
                        );
                    }
                }

                continue;
            }

            $val = $validatorData[$name] ?? null;

            if ($field instanceof DateTimePicker) {
                $writeData[$name] = self::normalizeDateTimeForPersistence($prototype, $name, $val);

                continue;
            }

            if (
                ($field instanceof MultiSelect || $field instanceof CheckboxList || $field instanceof TagsInput || ($field instanceof FileUpload && $field->isMultiple()))
                && is_array($val)
                && ! $prototype->hasCast($name)
            ) {
                $writeData[$name] = json_encode(
                    array_values($val),
                    JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR,
                );

                continue;
            }

            $writeData[$name] = $val;
        }

        return $writeData;
    }

    public static function readFieldScalar(
        Field $field,
        mixed $raw,
    ): string|int|float|bool|null {
        if ($raw === null) {
            return null;
        }

        if ($field instanceof Toggle) {
            return is_bool($raw) ? $raw : (bool) $raw;
        }

        if ($field instanceof MoneyInput) {
            return Values::moneyForRead($raw);
        }

        if ($field instanceof NumberInput) {
            if (is_int($raw) || is_float($raw)) {
                return Values::scalar($raw);
            }
            if (is_string($raw) && is_numeric($raw)) {
                $trimmed = trim($raw);
                if (preg_match('/\A[+-]?\d+\z/', $trimmed) === 1) {
                    $parsed = filter_var($trimmed, FILTER_VALIDATE_INT);
                    if (is_int($parsed)) {
                        return $parsed;
                    }
                }
                $floatVal = (float) $trimmed;

                return is_finite($floatVal) ? $floatVal : null;
            }

            return Values::scalar($raw);
        }

        if ($field instanceof DatePicker) {
            return Values::date($raw);
        }

        if ($field instanceof DateTimePicker) {
            return Values::datetime($raw);
        }

        if ($field instanceof Radio) {
            $scalar = Values::scalar($raw);

            return $scalar !== null ? (string) $scalar : null;
        }

        return Values::scalar($raw);
    }

    /**
     * Converts a `DateTimePicker` timestamp to `Values::appTimezone()` before Eloquent persistence
     * so `HasAttributes::fromDateTime()` never strips a non-app client offset.
     */
    public static function normalizeDateTimeForPersistence(
        Model $prototype,
        string $column,
        mixed $value,
    ): mixed {
        if ($value === null) {
            return null;
        }

        $appTz = Values::appTimezone();
        if ($value instanceof DateTimeInterface) {
            $instant = CarbonImmutable::instance($value)->setTimezone($appTz);
        } elseif (is_string($value)) {
            $trimmed = trim($value);
            if ($trimmed === '') {
                return null;
            }
            $instant = CarbonImmutable::parse($trimmed, $appTz)->setTimezone($appTz);
        } else {
            return $value;
        }

        $hasDateTimeCast = $prototype->hasCast($column, [
            'datetime',
            'immutable_datetime',
            'custom_datetime',
            'immutable_custom_datetime',
            'timestamp',
        ]) || in_array($column, $prototype->getDates(), true);

        return $hasDateTimeCast ? $instant : $instant->format($prototype->getDateFormat());
    }

    /**
     * @param  list<Field>  $fields
     */
    public static function fieldsHaveOptionsUsing(array $fields): bool
    {
        foreach ($fields as $field) {
            if ($field->getOptionsUsing() !== null) {
                return true;
            }
            if ($field instanceof Repeater && self::fieldsHaveOptionsUsing($field->getFields())) {
                return true;
            }
        }

        return false;
    }

    /**
     * @return array{0: list<string>, 1: bool}
     */
    private static function extractSubmittedOptionStrings(
        mixed $raw,
        bool $isMulti,
        bool $trimTopLevel,
    ): array {
        if ($isMulti) {
            if (! is_array($raw) || ($raw !== [] && ! array_is_list($raw))) {
                return [[], false];
            }
            $out = [];
            foreach ($raw as $el) {
                if ($el === null) {
                    continue;
                }
                if (is_string($el)) {
                    $out[] = $trimTopLevel ? trim($el) : $el;
                } elseif (is_int($el)) {
                    $out[] = (string) $el;
                } else {
                    return [[], false];
                }
            }

            return [$out, true];
        }

        if (is_string($raw)) {
            if (trim($raw) === '') {
                return [[], true];
            }
            $val = $trimTopLevel ? trim($raw) : $raw;

            return [[$val], true];
        }

        if (is_int($raw)) {
            return [[(string) $raw], true];
        }

        return [[], false];
    }

    /**
     * @return list<string>
     */
    private static function readAllJoinedKeys(Model $record, string $relationName): array
    {
        if (! method_exists($record, $relationName)) {
            return [];
        }
        $rel = $record->{$relationName}();
        if (! ($rel instanceof BelongsToMany)) {
            return [];
        }

        $qualifiedRelatedKey = $rel->getQualifiedRelatedKeyName();
        $keys = [];
        $seen = [];
        foreach ($rel->getQuery()->toBase()->pluck($qualifiedRelatedKey) as $rawKey) {
            if ($rawKey === null) {
                continue;
            }
            $key = Values::key($rawKey);
            if (! isset($seen[$key])) {
                $seen[$key] = true;
                $keys[] = $key;
            }
        }

        return $keys;
    }

    /**
     * @return array{0: list<string>, 1: array<string, string>}
     */
    private static function fallbackReadBelongsToMany(
        Panel $panel,
        Authenticatable $user,
        Model $record,
        string $relationName,
        string $titleColumn,
    ): array {
        $result = (new PivotSynchronizer)->read($panel, $user, $record, $relationName, $titleColumn);

        return [$result['keys'], $result['labels']];
    }

    /**
     * @param  class-string<Model>  $ownerModelClass
     * @return array{0: list<string>, 1: bool}
     */
    private static function fallbackValidateBelongsToMany(
        Panel $panel,
        Authenticatable $user,
        string $ownerModelClass,
        string $relationName,
        string $titleColumn,
        mixed $submitted,
    ): array {
        if ($submitted === null) {
            return [[], true];
        }
        if (! is_array($submitted) || ($submitted !== [] && ! array_is_list($submitted))) {
            return [[], false];
        }

        $wanted = [];
        foreach ($submitted as $item) {
            if ($item === null) {
                continue;
            }
            if (! is_string($item) && ! is_int($item)) {
                return [[], false];
            }
            $wanted[] = (string) $item;
        }

        $unique = array_values(array_unique($wanted));
        if ($unique === []) {
            return [[], true];
        }

        $targetModel = RecordScope::resolveTargetModel($ownerModelClass, $relationName);
        if ($targetModel === null) {
            return [[], false];
        }

        $titles = RecordScope::relatedTitles($panel, $user, $ownerModelClass, $targetModel, $titleColumn, $unique);
        foreach ($unique as $k) {
            if (! array_key_exists($k, $titles)) {
                return [[], false];
            }
        }

        return [$unique, true];
    }

    /**
     * @param  list<string>  $wantedKeys
     */
    private static function fallbackSyncBelongsToMany(
        Panel $panel,
        Authenticatable $user,
        Model $record,
        string $relationName,
        array $wantedKeys,
    ): void {
        (new PivotSynchronizer)->sync($panel, $user, $record, $relationName, $wantedKeys);
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @return list<FileUpload>
     */
    private static function collectUploadFields(string $resourceClass): array
    {
        if (! ResourceInspector::hasDeclaredForm($resourceClass)) {
            return [];
        }

        $uploads = [];
        foreach ($resourceClass::form(Form::make())->allFields() as $field) {
            if ($field instanceof FileUpload) {
                $uploads[] = $field;
            }
        }

        return $uploads;
    }

    /**
     * @param  list<Closure(): void>  $hooks
     */
    private static function runHooks(array $hooks): void
    {
        foreach ($hooks as $hook) {
            try {
                $hook();
            } catch (Throwable $e) {
                report($e);
            }
        }
    }

    private static function deepToArray(mixed $val): mixed
    {
        if ($val instanceof RepeaterItem) {
            return self::deepToArray($val->values);
        }
        if ($val instanceof stdClass) {
            $out = [];
            foreach (get_object_vars($val) as $k => $v) {
                $out[(string) $k] = self::deepToArray($v);
            }

            return $out;
        }
        if (is_array($val)) {
            $out = [];
            foreach ($val as $k => $v) {
                $out[$k] = self::deepToArray($v);
            }

            return $out;
        }

        return $val;
    }

    /**
     * Finds the 1-based `(line, column)` of the first syntax error in malformed JSON text `$raw`.
     *
     * @return array{0: int, 1: int}
     */
    private static function locateJsonError(string $raw): array
    {
        $len = strlen($raw);
        $pos = 0;

        $skipWs = static function () use ($raw, $len, &$pos): void {
            while ($pos < $len) {
                $c = $raw[$pos];
                if ($c === ' ' || $c === "\t" || $c === "\n" || $c === "\r") {
                    $pos++;
                } else {
                    break;
                }
            }
        };

        $scanString = static function () use ($raw, $len, &$pos): bool {
            if ($pos >= $len || $raw[$pos] !== '"') {
                return false;
            }
            $pos++;
            while ($pos < $len) {
                $ch = $raw[$pos];
                if ($ch === '"') {
                    $pos++;

                    return true;
                }
                if (ord($ch) < 0x20) {
                    return false;
                }
                if ($ch === '\\') {
                    $pos++;
                    if ($pos >= $len) {
                        return false;
                    }
                    $esc = $raw[$pos];
                    if ($esc === 'u') {
                        if ($pos + 4 >= $len || preg_match('/\A[0-9A-Fa-f]{4}/', substr($raw, $pos + 1, 4)) !== 1) {
                            return false;
                        }
                        $pos += 5;

                        continue;
                    }
                    if (! in_array($esc, ['"', '\\', '/', 'b', 'f', 'n', 'r', 't'], true)) {
                        return false;
                    }
                }
                $pos++;
            }

            return false;
        };

        $scanValue = null;
        $scanValue = static function () use ($raw, $len, &$pos, $skipWs, $scanString, &$scanValue): bool {
            $skipWs();
            if ($pos >= $len) {
                return false;
            }
            $ch = $raw[$pos];

            if ($ch === '"') {
                return $scanString();
            }

            if ($ch === '{') {
                $pos++;
                $skipWs();
                if ($pos < $len && $raw[$pos] === '}') {
                    $pos++;

                    return true;
                }
                while (true) {
                    $skipWs();
                    if (! $scanString()) {
                        return false;
                    }
                    $skipWs();
                    if ($pos >= $len || $raw[$pos] !== ':') {
                        return false;
                    }
                    $pos++;
                    if (! $scanValue()) {
                        return false;
                    }
                    $skipWs();
                    if ($pos >= $len) {
                        return false;
                    }
                    if ($raw[$pos] === '}') {
                        $pos++;

                        return true;
                    }
                    if ($raw[$pos] !== ',') {
                        return false;
                    }
                    $pos++;
                }
            }

            if ($ch === '[') {
                $pos++;
                $skipWs();
                if ($pos < $len && $raw[$pos] === ']') {
                    $pos++;

                    return true;
                }
                while (true) {
                    if (! $scanValue()) {
                        return false;
                    }
                    $skipWs();
                    if ($pos >= $len) {
                        return false;
                    }
                    if ($raw[$pos] === ']') {
                        $pos++;

                        return true;
                    }
                    if ($raw[$pos] !== ',') {
                        return false;
                    }
                    $pos++;
                }
            }

            foreach (['true', 'false', 'null'] as $lit) {
                if (substr($raw, $pos, strlen($lit)) === $lit) {
                    $pos += strlen($lit);

                    return true;
                }
            }

            if ($ch === '-' || ($ch >= '0' && $ch <= '9')) {
                if (preg_match('/\A-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/', substr($raw, $pos), $m) === 1) {
                    $pos += strlen($m[0]);

                    return true;
                }
            }

            return false;
        };

        $ok = $scanValue();
        if ($ok) {
            $skipWs();
        }

        $offset = min($pos, $len);
        $prefix = substr($raw, 0, $offset);
        $lines = explode("\n", $prefix);
        $lineNum = count($lines);
        $lastLine = $lines[$lineNum - 1];
        $colNum = mb_check_encoding($lastLine, 'UTF-8')
            ? mb_strlen($lastLine, 'UTF-8') + 1
            : strlen($lastLine) + 1;

        return [max(1, $lineNum), max(1, $colNum)];
    }

    private static function errorResponse(int $status, string $message): Response
    {
        return new Response(
            Json::encode(new SchemaError(message: $message)),
            $status,
            ['Content-Type' => 'application/json'],
        );
    }
}
