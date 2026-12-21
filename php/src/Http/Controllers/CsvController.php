<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Closure;
use Illuminate\Cache\RateLimiter;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use JsonException;
use RuntimeException;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\Response;
use Throwable;
use Tinoleaf\Check\ResourceInspector;
use Tinoleaf\Contracts\PivotStorageContract;
use Tinoleaf\Contracts\UploadStorageContract;
use Tinoleaf\Database\ListQueryBuilder;
use Tinoleaf\Database\RecordScope;
use Tinoleaf\Database\RecordWriter;
use Tinoleaf\Database\RowProjector;
use Tinoleaf\Forms\Components\CheckboxList;
use Tinoleaf\Forms\Components\DateTimePicker;
use Tinoleaf\Forms\Components\Field;
use Tinoleaf\Forms\Components\FileUpload;
use Tinoleaf\Forms\Components\JsonInput;
use Tinoleaf\Forms\Components\MoneyInput;
use Tinoleaf\Forms\Components\MultiSelect;
use Tinoleaf\Forms\Components\NumberInput;
use Tinoleaf\Forms\Components\Repeater;
use Tinoleaf\Forms\Components\TagsInput;
use Tinoleaf\Forms\Components\Toggle;
use Tinoleaf\Forms\Form;
use Tinoleaf\Forms\RepeaterWriter;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Panel;
use Tinoleaf\Schema\Column as SchemaColumn;
use Tinoleaf\Schema\CsvImportFailed;
use Tinoleaf\Schema\CsvImportResult;
use Tinoleaf\Schema\CsvImportRowError;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\Notification;
use Tinoleaf\Schema\NotificationStatus;
use Tinoleaf\Schema\RepeaterItem;
use Tinoleaf\Support\I18n;
use Tinoleaf\Support\ValidationText;
use Tinoleaf\Support\Values;
use Tinoleaf\Tables\Columns\Column as BuilderColumn;
use Tinoleaf\Tables\CsvFormulaGuard;
use Tinoleaf\Tables\CsvImport;
use Tinoleaf\Tables\Table;
use Tinoleaf\Uploads\StagedUploads;
use Tinoleaf\Uploads\UploadSecurity;

/**
 * Answers `GET {path}/_export/{resource}`, `GET {path}/_import/{resource}/template`, and
 * `POST {path}/_import/{resource}` (`schema/v1/http-contract.md` §4, §5, §6).
 */
final class CsvController
{
    public const int RATE_LIMIT_MAX_ATTEMPTS = 10;

    public const int RATE_LIMIT_DECAY_SECONDS = 60;

    /**
     * `GET {path}/_export/{resource}`
     */
    public function export(Request $request, string $resource): Response
    {
        [$panel, $user, $resourceClass] = self::resolveTarget($request, $resource);
        if ($panel instanceof Response) {
            return $panel;
        }

        $table = $resourceClass::table(Table::make());
        $export = $table->getCsvExport();
        if ($export === null) {
            return self::errorResponse(404, 'Not Found');
        }

        // Permissions BEFORE rate limiter and BEFORE reading query parameters (`403` beats `422`/`429`).
        if (! $resourceClass::canViewAny($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $canExport = $export->getCanExport();
        if ($canExport === null || ! RecordScope::evalAbility($canExport, $user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $rateLimited = self::attemptCsvRateLimit($panel, $user);
        if ($rateLimited !== null) {
            return $rateLimited;
        }

        $locale = $panel->getLocale();
        $narrow = null;

        if ($request->query->has('ids') || $request->query->has('ids[]')) {
            $rawIds = $request->query->has('ids') ? $request->query('ids') : $request->query('ids[]');
            if (! is_array($rawIds)
                || ($rawIds !== [] && ! array_is_list($rawIds))
                || count($rawIds) < 1
                || count($rawIds) > CsvFormulaGuard::MAX_IDS) {
                return ValidationText::response($locale, [
                    'ids' => [I18n::get('ids_count', $locale)],
                ]);
            }

            $rawKeyStrings = [];
            foreach ($rawIds as $item) {
                if ($item === null) {
                    $rawKeyStrings[] = '';
                } elseif (is_string($item) || is_int($item)) {
                    $rawKeyStrings[] = (string) $item;
                } else {
                    return ValidationText::response($locale, [
                        'ids' => [I18n::get('ids_count', $locale)],
                    ]);
                }
            }

            $visibleBatch = RecordScope::findBatch($resourceClass, $user, $rawKeyStrings, RecordScope::SCOPE_ANY);
            if ($visibleBatch === null) {
                return self::errorResponse(404, 'Not Found');
            }

            $parsedKeys = [];
            foreach ($visibleBatch as $visibleRecord) {
                $parsedKeys[] = $visibleRecord->getKey();
            }

            $narrow = static function (Builder $query) use ($parsedKeys): Builder {
                $model = $query->getModel();

                return $query->whereIn($model->qualifyColumn($model->getKeyName()), $parsedKeys);
            };
        }

        $queryOrResp = ListQueryBuilder::build($request, $panel, $user, $resourceClass, $table, $narrow);
        if ($queryOrResp instanceof Response) {
            return $queryOrResp;
        }

        $spec = $export->toSchema();
        $maxRows = $spec->max_rows;
        $columns = $table->getColumns();
        /** @var list<SchemaColumn> $schemaColumns */
        $schemaColumns = [];
        /** @var list<string> $columnNames */
        $columnNames = [];
        /** @var list<string> $headerLabels */
        $headerLabels = [];

        foreach ($columns as $col) {
            /** @var SchemaColumn $schemaCol */
            $schemaCol = $col instanceof SchemaColumn ? $col : $col->toSchema();
            $schemaColumns[] = $schemaCol;
            $vars = get_object_vars($schemaCol);
            $columnNames[] = $col instanceof BuilderColumn
                ? $col->name()
                : (isset($vars['name']) && is_string($vars['name']) ? $vars['name'] : '');
            $headerLabels[] = isset($vars['label']) && is_string($vars['label']) ? $vars['label'] : '';
        }

        $buffer = CsvFormulaGuard::BOM.CsvFormulaGuard::encodeHeader($headerLabels);

        for ($written = 0; $written < $maxRows;) {
            $take = min(CsvFormulaGuard::EXPORT_BATCH, $maxRows - $written);
            $records = (clone $queryOrResp)->offset($written)->limit($take)->get();
            if ($records->isEmpty()) {
                break;
            }

            $rows = RowProjector::project($panel, $user, $resourceClass, $records, $table, $columns);
            foreach ($rows as $row) {
                $cells = [];
                foreach ($schemaColumns as $idx => $schemaCol) {
                    $colKey = $columnNames[$idx];
                    $cells[] = CsvFormulaGuard::formatCell($locale, $schemaCol, $row->values[$colKey] ?? null);
                }
                $buffer .= CsvFormulaGuard::encodeRecord($cells);
            }

            $batchCount = $records->count();
            $written += $batchCount;
            if ($batchCount < $take) {
                break;
            }
        }

        $filename = ($spec->filename !== null && $spec->filename !== '')
            ? $spec->filename
            : ($resourceClass::slug().'.csv');

        return self::csvDownloadResponse($filename, $buffer);
    }

    /**
     * `GET {path}/_import/{resource}/template`
     */
    public function template(Request $request, string $resource): Response
    {
        [$panel, $user, $resourceClass] = self::resolveTarget($request, $resource);
        if ($panel instanceof Response) {
            return $panel;
        }

        $table = $resourceClass::table(Table::make());
        $import = $table->getCsvImport();
        if ($import === null) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! self::mayImport($resourceClass, $import, $user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $csv = CsvFormulaGuard::template($import->toSchema());

        return self::csvDownloadResponse($resourceClass::slug().'-mau.csv', $csv);
    }

    /**
     * `POST {path}/_import/{resource}`
     */
    public function import(Request $request, string $resource): Response
    {
        [$panel, $user, $resourceClass] = self::resolveTarget($request, $resource);
        if ($panel instanceof Response) {
            return $panel;
        }

        $table = $resourceClass::table(Table::make());
        $import = $table->getCsvImport();
        if ($import === null) {
            return self::errorResponse(404, 'Not Found');
        }

        // Permissions BEFORE rate limiter and BEFORE reading the uploaded file (`403` beats `413`/`422`).
        if (! self::mayImport($resourceClass, $import, $user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $rateLimited = self::attemptCsvRateLimit($panel, $user);
        if ($rateLimited !== null) {
            return $rateLimited;
        }

        $locale = $panel->getLocale();
        $spec = $import->toSchema();
        $maxBytes = $spec->max_kb * 1024;

        $uploaded = $request->files->get('file');
        if (! $uploaded instanceof UploadedFile) {
            return ValidationText::response($locale, [
                'file' => [CsvFormulaGuard::fileMissingMessage($locale)],
            ]);
        }

        $uploadErr = $uploaded->getError();
        if ($uploadErr === UPLOAD_ERR_INI_SIZE || $uploadErr === UPLOAD_ERR_FORM_SIZE) {
            return self::errorResponse(413, CsvFormulaGuard::tooLargeMessage($spec->max_kb, $locale));
        }
        if ($uploadErr !== UPLOAD_ERR_OK) {
            return ValidationText::response($locale, [
                'file' => [CsvFormulaGuard::fileMissingMessage($locale)],
            ]);
        }

        $reportedSize = $uploaded->getSize();
        if (is_int($reportedSize) && $reportedSize > $maxBytes) {
            return self::errorResponse(413, CsvFormulaGuard::tooLargeMessage($spec->max_kb, $locale));
        }

        $filePath = $uploaded->getRealPath();
        $pathToRead = is_string($filePath) && $filePath !== '' ? $filePath : $uploaded->getPathname();
        if ($pathToRead === '' || ! is_file($pathToRead) || ! is_readable($pathToRead)) {
            return ValidationText::response($locale, [
                'file' => [CsvFormulaGuard::fileMissingMessage($locale)],
            ]);
        }

        $actualSize = @filesize($pathToRead);
        if (is_int($actualSize) && $actualSize > $maxBytes) {
            return self::errorResponse(413, CsvFormulaGuard::tooLargeMessage($spec->max_kb, $locale));
        }

        $bytes = @file_get_contents($pathToRead, false, null, 0, $maxBytes + 1);
        if (! is_string($bytes)) {
            return ValidationText::response($locale, [
                'file' => [CsvFormulaGuard::fileMissingMessage($locale)],
            ]);
        }
        if (strlen($bytes) > $maxBytes) {
            return self::errorResponse(413, CsvFormulaGuard::tooLargeMessage($spec->max_kb, $locale));
        }

        $parsed = CsvFormulaGuard::readRows($spec, $bytes, $locale);
        if ($parsed['error'] !== null) {
            return ValidationText::response($locale, [
                'file' => [$parsed['error']],
            ]);
        }

        $modelClass = $resourceClass::modelClass();
        if ($modelClass === '' || ! class_exists($modelClass)) {
            return self::errorResponse(404, 'Not Found');
        }

        /** @var Model $prototype */
        $prototype = new $modelClass;
        $conn = $prototype->getConnectionName();
        $form = $resourceClass::form(Form::make());
        $fields = $form->allFields();
        $labels = ValidationText::fieldLabels($fields);
        $slug = $resourceClass::slug();

        /** @var list<Closure(): void> $commitHooks */
        $commitHooks = [];
        /** @var list<Closure(): void> $rollbackHooks */
        $rollbackHooks = [];
        /** @var ?CsvImportFailed $failedResult */
        $failedResult = null;
        /** @var ?Response $serverError */
        $serverError = null;
        $imported = 0;

        $rollbackOnRowErrors = new RuntimeException('Tinoleaf CSV import rolled back due to row errors.');
        $rollbackOnServerError = new RuntimeException('Tinoleaf CSV import rolled back due to options callback error.');

        try {
            DB::connection($conn)->transaction(
                static function () use (
                    $parsed,
                    $panel,
                    $user,
                    $resourceClass,
                    $modelClass,
                    $prototype,
                    $fields,
                    $labels,
                    $slug,
                    $locale,
                    $rollbackOnRowErrors,
                    $rollbackOnServerError,
                    &$commitHooks,
                    &$rollbackHooks,
                    &$failedResult,
                    &$serverError,
                    &$imported,
                ): void {
                    /** @var list<CsvImportRowError> $rowErrors */
                    $rowErrors = [];
                    $failed = 0;

                    foreach ($parsed['rows'] as $row) {
                        // Valid rows are created even after an earlier row fails so later rows clashing
                        // on unique constraints within the same CSV file are reported too; rollback drops all.
                        $outcome = self::importSingleRow(
                            panel: $panel,
                            user: $user,
                            resourceClass: $resourceClass,
                            modelClass: $modelClass,
                            prototype: $prototype,
                            fields: $fields,
                            slug: $slug,
                            cells: $row['cells'],
                            commitHooks: $commitHooks,
                            rollbackHooks: $rollbackHooks,
                        );

                        if ($outcome['serverError'] !== null) {
                            $serverError = $outcome['serverError'];
                            throw $rollbackOnServerError;
                        }

                        if ($outcome['errors'] === []) {
                            $imported++;

                            continue;
                        }

                        $failed++;
                        if (count($rowErrors) < CsvFormulaGuard::MAX_ROW_ERRORS) {
                            $translated = ValidationText::translateErrors($locale, $outcome['errors'], $labels);
                            $rowErrors[] = new CsvImportRowError(
                                line: $row['line'],
                                errors: $translated,
                            );
                        }
                    }

                    if ($failed > 0) {
                        $failedResult = new CsvImportFailed(
                            message: CsvFormulaGuard::failedMessage($failed, $locale),
                            row_errors: $rowErrors,
                            total_errors: $failed,
                        );
                        throw $rollbackOnRowErrors;
                    }
                },
            );
        } catch (Throwable $e) {
            self::runHooks($rollbackHooks);

            if ($e === $rollbackOnServerError && $serverError !== null) {
                return $serverError;
            }

            if ($e === $rollbackOnRowErrors && $failedResult !== null) {
                return new Response(
                    Json::encode($failedResult),
                    422,
                    ['Content-Type' => 'application/json'],
                );
            }

            throw $e;
        }

        self::runHooks($commitHooks);

        $result = new CsvImportResult(
            imported: $imported,
            notification: new Notification(
                status: NotificationStatus::Success,
                title: CsvFormulaGuard::importedMessage($imported, $resourceClass::label(), $locale),
            ),
        );

        return new Response(
            Json::encode($result),
            200,
            ['Content-Type' => 'application/json'],
        );
    }

    /**
     * Validates and persists a single CSV row inside the active import transaction.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @param  class-string<Model>  $modelClass
     * @param  list<Field>  $fields
     * @param  array<string, string>  $cells
     * @param  list<Closure(): void>  $commitHooks
     * @param  list<Closure(): void>  $rollbackHooks
     * @return array{errors: array<string, list<string>>, serverError: ?Response}
     */
    private static function importSingleRow(
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        string $modelClass,
        Model $prototype,
        array $fields,
        string $slug,
        array $cells,
        array &$commitHooks,
        array &$rollbackHooks,
    ): array {
        $locale = $panel->getLocale();
        $rawBody = self::coerceCsvCells($fields, $cells);
        $prep = RecordWriter::prepareFields($locale, $fields, $rawBody, null, false);
        if ($prep['errors'] !== []) {
            return ['errors' => $prep['errors'], 'serverError' => null];
        }

        $body = $prep['body'];
        $skipped = $prep['skipped'];
        $hidden = $prep['hidden'];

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
                        null,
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
            return ['errors' => $uploadErrors, 'serverError' => null];
        }

        $validatorData = self::buildValidatorData($fields, $body);
        $rules = self::mergeImportRules($resourceClass::createRules(), $fields, $skipped, $prototype);
        $validatorErrors = RecordWriter::runValidator($validatorData, $rules);
        if ($validatorErrors !== []) {
            return ['errors' => $validatorErrors, 'serverError' => null];
        }

        $relErrors = RecordWriter::checkRelations($panel, $user, $modelClass, $fields, $validatorData, $skipped);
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
            return ['errors' => $relErrors, 'serverError' => null];
        }

        if (RecordWriter::fieldsHaveOptionsUsing($fields)) {
            $optCheck = RecordWriter::checkFieldOptions(
                panel: $panel,
                user: $user,
                resourceSlug: $slug,
                fields: $fields,
                recordKey: '',
                body: $body,
                heldState: null,
                isUpdate: false,
                skipped: $skipped,
                hidden: $hidden,
            );

            if ($optCheck['serverError'] !== null) {
                return ['errors' => [], 'serverError' => $optCheck['serverError']];
            }
            if ($optCheck['errors'] !== []) {
                return ['errors' => $optCheck['errors'], 'serverError' => null];
            }
        }

        $writeData = self::buildPersistenceData($prototype, $fields, $body, $validatorData);

        try {
            $mutated = $resourceClass::mutateFormDataBeforeCreate($writeData, $user);
            $saved = $resourceClass::createRecord($mutated, $user);

            foreach ($validatedPivots as $pivotInfo) {
                if ($pivotStorage !== null) {
                    $pivotStorage->sync($panel, $user, $saved, $pivotInfo['relation'], $pivotInfo['keys']);
                } else {
                    self::fallbackSyncBelongsToMany($panel, $user, $saved, $pivotInfo['relation'], $pivotInfo['keys']);
                }
            }
        } catch (ValidationException $e) {
            /** @var array<string, list<string>> $veErrors */
            $veErrors = [];
            foreach ($e->errors() as $errKey => $msgs) {
                foreach ($msgs as $msg) {
                    $veErrors[$errKey][] = $msg;
                }
            }

            return ['errors' => $veErrors, 'serverError' => null];
        }

        if (! RecordScope::isInScope($resourceClass, $user, $saved, RecordScope::SCOPE_ANY)) {
            return [
                'errors' => [
                    CsvFormulaGuard::ROW_ERROR_KEY => [CsvFormulaGuard::outOfScopeMessage($locale)],
                ],
                'serverError' => null,
            ];
        }

        return ['errors' => [], 'serverError' => null];
    }

    /**
     * Coerces non-empty CSV string cells to typed scalar/list values according to their declared `Field`.
     *
     * @param  list<Field>  $fields
     * @param  array<string, string>  $cells
     * @return array<string, mixed>
     */
    private static function coerceCsvCells(array $fields, array $cells): array
    {
        /** @var array<string, Field> $byName */
        $byName = [];
        foreach ($fields as $field) {
            $byName[$field->getName()] = $field;
        }

        $coerced = [];
        foreach ($cells as $name => $raw) {
            $field = $byName[$name] ?? null;
            if ($field === null) {
                continue;
            }

            if ($field instanceof Toggle) {
                $lower = strtolower($raw);
                if ($raw === '1' || $lower === 'true') {
                    $coerced[$name] = true;
                } elseif ($raw === '0' || $lower === 'false') {
                    $coerced[$name] = false;
                } else {
                    $coerced[$name] = $raw;
                }

                continue;
            }

            if ($field instanceof MoneyInput) {
                if (preg_match('/\A-?[0-9]+\z/', $raw) === 1) {
                    $intVal = filter_var($raw, FILTER_VALIDATE_INT);
                    if (is_int($intVal) && $intVal >= -Values::MAX_SAFE_INTEGER && $intVal <= Values::MAX_SAFE_INTEGER) {
                        $coerced[$name] = $intVal;

                        continue;
                    }
                }
                $coerced[$name] = $raw;

                continue;
            }

            if ($field instanceof NumberInput) {
                if (preg_match('/\A-?[0-9]+\z/', $raw) === 1) {
                    $intVal = filter_var($raw, FILTER_VALIDATE_INT);
                    if (is_int($intVal)) {
                        $coerced[$name] = $intVal;

                        continue;
                    }
                }
                if (is_numeric($raw)) {
                    $floatVal = (float) $raw;
                    if (is_finite($floatVal)) {
                        $coerced[$name] = $floatVal;

                        continue;
                    }
                }
                $coerced[$name] = $raw;

                continue;
            }

            if (($field instanceof MultiSelect || $field instanceof CheckboxList || $field instanceof TagsInput)
                && str_starts_with($raw, '[')) {
                try {
                    $decoded = json_decode($raw, false, 512, JSON_THROW_ON_ERROR);
                    if (is_array($decoded) && array_is_list($decoded)) {
                        $coerced[$name] = $decoded;

                        continue;
                    }
                } catch (JsonException) {
                    // Leave as string so validator reports array shape error.
                }
            }

            $coerced[$name] = $raw;
        }

        return $coerced;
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
            $out[$k] = $v;
        }

        return $out;
    }

    /**
     * Merges `Resource::createRules()` with field-declared rules and typed scalar guards (`boolean`,
     * `integer`, `numeric`) so malformed CSV cell text always produces `422` across SQLite/PostgreSQL/MySQL.
     *
     * @param  array<string, mixed>  $rules
     * @param  list<Field>  $fields
     * @param  array<string, bool>  $skipped
     * @return array<string, mixed>
     */
    private static function mergeImportRules(
        array $rules,
        array $fields,
        array $skipped,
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

            $typeRule = match (true) {
                $field instanceof Toggle => 'boolean',
                $field instanceof MoneyInput => 'integer',
                $field instanceof NumberInput => 'numeric',
                default => null,
            };

            if (array_key_exists($name, $rules)) {
                if ($typeRule !== null) {
                    $existing = $rules[$name];
                    $parts = is_string($existing)
                        ? ($existing !== '' ? explode('|', $existing) : [])
                        : (is_array($existing) ? array_values($existing) : [$existing]);
                    if (! in_array($typeRule, $parts, true)) {
                        $parts[] = $typeRule;
                        $rules[$name] = $parts;
                    }
                }

                continue;
            }

            $fieldRules = $field->getRules();
            if ($typeRule !== null && ! in_array($typeRule, $fieldRules, true)) {
                $fieldRules[] = $typeRule;
            }
            if ($field->isRequired() && ! self::hasRequiredRule($fieldRules)) {
                array_unshift($fieldRules, 'required');
            } elseif (! $field->isRequired() && $fieldRules !== [] && ! in_array('nullable', $fieldRules, true) && ! self::hasRequiredRule($fieldRules)) {
                array_unshift($fieldRules, 'nullable');
            }

            if ($fieldRules !== []) {
                $rules[$name] = $fieldRules;
            }
        }

        return RecordWriter::mergeFieldRules($rules, $fields, $skipped, false, $prototype);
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
                    $writeData[$name] = $prototype->hasCast($name)
                        ? $jsonObjects
                        : json_encode($jsonObjects, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
                }

                continue;
            }

            $val = $validatorData[$name] ?? null;
            if ($field instanceof DateTimePicker) {
                $writeData[$name] = RecordWriter::normalizeDateTimeForPersistence($prototype, $name, $val);

                continue;
            }
            if (($field instanceof MultiSelect
                    || $field instanceof CheckboxList
                    || $field instanceof TagsInput
                    || ($field instanceof FileUpload && $field->isMultiple()))
                && is_array($val)
                && ! $prototype->hasCast($name)) {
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
        if ($wantedKeys === [] || ! method_exists($record, $relationName)) {
            return;
        }

        $rel = $record->{$relationName}();
        if (! ($rel instanceof BelongsToMany)) {
            return;
        }

        $targetResource = $panel->findResourceByModel($rel->getRelated()::class);
        if ($targetResource === null) {
            return;
        }

        $attach = [];
        foreach ($wantedKeys as $k) {
            $parsed = RecordScope::parseKey($targetResource, $k);
            if ($parsed !== null) {
                $attach[] = $parsed;
            }
        }

        if ($attach !== []) {
            $rel->attach($attach);
        }
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    private static function mayImport(string $resourceClass, CsvImport $import, Authenticatable $user): bool
    {
        if (! ResourceInspector::hasDeclaredForm($resourceClass) || ! $resourceClass::canCreate($user)) {
            return false;
        }

        $canImport = $import->getCanImport();

        return $canImport !== null && RecordScope::evalAbility($canImport, $user);
    }

    private static function attemptCsvRateLimit(Panel $panel, Authenticatable $user): ?Response
    {
        $rateKey = sprintf('tinoleaf:%s:csv:%s', $panel->getId(), StagedUploads::userId($user));
        /** @var RateLimiter $limiter */
        $limiter = app(RateLimiter::class);
        $hits = $limiter->increment($rateKey, self::RATE_LIMIT_DECAY_SECONDS);
        if ($hits > self::RATE_LIMIT_MAX_ATTEMPTS) {
            $retryAfter = max(1, $limiter->availableIn($rateKey));

            return new Response(
                Json::encode(new SchemaError(message: 'Too Many Attempts.')),
                429,
                [
                    'Content-Type' => 'application/json',
                    'Retry-After' => (string) $retryAfter,
                ],
            );
        }

        return null;
    }

    private static function csvDownloadResponse(string $filename, string $contents): Response
    {
        return new Response(
            $contents,
            200,
            [
                'Content-Type' => CsvFormulaGuard::CONTENT_TYPE,
                'Content-Disposition' => UploadSecurity::contentDisposition('text/csv', $filename),
            ],
        );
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

    /**
     * @return array{0: Panel, 1: Authenticatable, 2: class-string<\Tinoleaf\Resource>}|array{0: Response, 1: null, 2: null}
     */
    private static function resolveTarget(Request $request, string $resource): array
    {
        $panel = $request->attributes->get(PanelAccess::ATTR_PANEL);
        $user = $request->attributes->get(PanelAccess::ATTR_USER);

        if (! $panel instanceof Panel || ! $user instanceof Authenticatable) {
            return [self::errorResponse(401, 'Unauthenticated.'), null, null];
        }

        $resourceClass = $panel->findResource($resource);
        if ($resourceClass === null) {
            return [self::errorResponse(404, 'Not Found'), null, null];
        }

        return [$panel, $user, $resourceClass];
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
