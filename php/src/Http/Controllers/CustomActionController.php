<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Carbon\CarbonTimeZone;
use Closure;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;
use Symfony\Component\HttpFoundation\Response;
use Tinoleaf\Actions\Action;
use Tinoleaf\Actions\ActionContext;
use Tinoleaf\Actions\ActionOutcome;
use Tinoleaf\Actions\BulkAction;
use Tinoleaf\Actions\HeaderAction;
use Tinoleaf\Check\ResourceInspector;
use Tinoleaf\Database\OutOfScopeException;
use Tinoleaf\Database\RecordConflict;
use Tinoleaf\Database\RecordConflictBuilder;
use Tinoleaf\Database\RecordConflictException;
use Tinoleaf\Database\RecordScope;
use Tinoleaf\Database\RecordWriter;
use Tinoleaf\Forms\Components\Field;
use Tinoleaf\Forms\Components\JsonInput;
use Tinoleaf\Forms\Components\Repeater;
use Tinoleaf\Forms\Form;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Panel;
use Tinoleaf\Resource;
use Tinoleaf\Schema\ActionConfirm;
use Tinoleaf\Schema\ActionConfirmKind;
use Tinoleaf\Schema\ActionResult;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\Notification;
use Tinoleaf\Schema\NotificationStatus;
use Tinoleaf\Schema\RepeaterItem;
use Tinoleaf\Support\I18n;
use Tinoleaf\Support\ValidationText;
use Tinoleaf\Support\Values;
use Tinoleaf\Tables\Table;

/**
 * Answers `POST {path}/_action/{resource}/{action}` (`$defs/ActionResult`), enforcing strict security
 * check ordering (`http-contract.md` §4): link actions always `404` upfront; `Policy::viewAny` (`403`);
 * record/batch scope loading in `SCOPE_LIVE` (`404`); `canRun` (`403` before `reason`/`data` `422`);
 * reason, visibility/locking, Validator, relationship & `optionsUsing` re-validation; single-transaction
 * execution with post-write `Resource::query($user)` scope rollback (`403`), and `fill_form` filtering.
 */
final class CustomActionController
{
    public const int MAX_REASON_CHARS = 1000;

    public const int MAX_BATCH_IDS = 100;

    public function __invoke(Request $request, string $resource, string $action): Response
    {
        return $this->handle($request, $resource, $action);
    }

    public function handle(Request $request, string $resource, string $action): Response
    {
        $panel = $request->attributes->get(PanelAccess::ATTR_PANEL);
        $user = $request->attributes->get(PanelAccess::ATTR_USER);

        if (! $panel instanceof Panel || ! $user instanceof Authenticatable) {
            return self::errorResponse(401, 'Unauthenticated.');
        }

        $resourceClass = $panel->findResource($resource);
        if ($resourceClass === null) {
            return self::errorResponse(404, 'Not Found');
        }

        [$recordAction, $bulkAction, $headerAction] = self::findActions($resourceClass, $action);
        if ($recordAction === null && $bulkAction === null && $headerAction === null) {
            return self::errorResponse(404, 'Not Found');
        }

        // Link actions have no server handler and always return 404 before resource auth or body parsing.
        if ($recordAction !== null && $recordAction->isLink()) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $resourceClass::canViewAny($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        if ($recordAction !== null) {
            return self::executeRecordAction($panel, $user, $resourceClass, $recordAction, $request);
        }

        if ($bulkAction !== null) {
            return self::executeBulkAction($panel, $user, $resourceClass, $bulkAction, $request);
        }

        /** @var HeaderAction $headerAction */
        return self::executeHeaderAction($panel, $user, $resourceClass, $headerAction, $request);
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    private static function executeRecordAction(
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        Action $action,
        Request $request,
    ): Response {
        $raw = RecordWriter::decodeJsonObjectBody($request);
        if ($raw === null) {
            return self::errorResponse(400, 'Invalid JSON payload.');
        }

        if (! array_key_exists('key', $raw) || $raw['key'] === null || $raw['key'] === '') {
            return self::errorResponse(404, 'Not Found');
        }
        if (! is_string($raw['key'])) {
            return self::errorResponse(400, 'Invalid JSON payload.');
        }

        $modelClass = $resourceClass::modelClass();
        if ($modelClass === '' || ! class_exists($modelClass)) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $resourceClass::conflictCheck()) {
            $found = RecordScope::find($resourceClass, $user, $raw['key'], RecordScope::SCOPE_LIVE);
            if ($found === null) {
                return self::errorResponse(404, 'Not Found');
            }

            return self::runAuthorizedRecordAction($panel, $user, $resourceClass, $action, $found, $raw, inOpenTransaction: false);
        }

        $conn = (new $modelClass)->getConnectionName();

        try {
            /** @var Response $response */
            $response = DB::connection($conn)->transaction(
                static function () use ($panel, $user, $resourceClass, $action, $raw): Response {
                    $locked = RecordScope::find(
                        $resourceClass,
                        $user,
                        $raw['key'],
                        RecordScope::SCOPE_LIVE,
                        lockForUpdate: true,
                    );
                    if ($locked === null) {
                        throw RecordConflictException::abort(self::errorResponse(404, 'Not Found'));
                    }

                    $res = self::runAuthorizedRecordAction($panel, $user, $resourceClass, $action, $locked, $raw, inOpenTransaction: true);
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
     * @param  array<string, mixed>  $raw
     */
    private static function runAuthorizedRecordAction(
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        Action $action,
        Model $found,
        array $raw,
        bool $inOpenTransaction,
    ): Response {
        $canRun = $action->getCanRun();
        if ($canRun === null || ! RecordScope::evalAbility($canRun, $user, $found)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $handler = $action->getHandle();
        if ($handler === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $locale = $panel->getLocale();
        $actionLabels = ValidationText::fieldLabels($action->getFields());
        $verRes = RecordConflict::extractExpectedVersion($locale, $raw, 'expected_version', $actionLabels);
        if ($verRes['error'] !== null) {
            return $verRes['error'];
        }
        if ($resourceClass::conflictCheck() && $verRes['token'] !== null) {
            $currentVersion = RecordConflict::computeVersion($panel->getId(), $resourceClass, $found);
            if (! RecordConflict::versionsMatch($verRes['token'], $currentVersion)) {
                $conflict = RecordConflictBuilder::buildActionConflictError(
                    panel: $panel,
                    user: $user,
                    resourceClass: $resourceClass,
                    record: $found,
                    currentVersion: $currentVersion,
                    expectedVersion: $verRes['token'],
                );
                throw RecordConflictException::conflict($conflict);
            }
        }

        $payload = self::extractReasonAndData($raw);
        if ($payload === null) {
            return self::errorResponse(400, 'Invalid JSON payload.');
        }

        $recordKey = Values::key($found->getKey());
        $validated = self::validateActionInput(
            panel: $panel,
            user: $user,
            resourceClass: $resourceClass,
            confirm: $action->getConfirm(),
            rawFields: $action->getFields(),
            actionRules: $action->getRules(),
            rawReason: $payload['reason'],
            rawData: $payload['data'],
            recordKey: $recordKey,
        );
        if ($validated instanceof Response) {
            return $validated;
        }

        $ctx = new ActionContext(
            user: $user,
            locale: $locale,
            timezone: new CarbonTimeZone($panel->getTimezone()),
            reason: $validated['reason'],
        );
        $conn = $found->getConnectionName();

        try {
            if ($inOpenTransaction) {
                /** @var ActionOutcome $outcome */
                $outcome = $handler($ctx, $found, $validated['data']);
                if (! RecordScope::isInScope($resourceClass, $user, $found, RecordScope::SCOPE_ANY)) {
                    throw new OutOfScopeException;
                }
            } else {
                $outcome = self::runSingleTransaction(
                    conn: $conn,
                    handler: $handler,
                    ctx: $ctx,
                    record: $found,
                    data: $validated['data'],
                    resourceClass: $resourceClass,
                    user: $user,
                );
            }
        } catch (ValidationException $e) {
            return ValidationText::response(
                $locale,
                $e->errors(),
                $actionLabels,
                stripDataPrefix: true,
            );
        } catch (OutOfScopeException) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $allowedFormFields = [];
        if (ResourceInspector::hasDeclaredForm($resourceClass)) {
            foreach ($resourceClass::form(Form::make())->allFields() as $formField) {
                $allowedFormFields[] = $formField->getName();
            }
        }

        return new Response(
            Json::encode($outcome->toSchema($allowedFormFields)),
            200,
            ['Content-Type' => 'application/json'],
        );
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    private static function executeBulkAction(
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        BulkAction $action,
        Request $request,
    ): Response {
        $raw = RecordWriter::decodeJsonObjectBody($request);
        if ($raw === null) {
            return self::errorResponse(400, 'Invalid JSON payload.');
        }

        $ids = self::extractIds($raw);
        if ($ids === null) {
            return self::errorResponse(400, 'Invalid JSON payload.');
        }

        $locale = $panel->getLocale();
        $uniqueIds = [];
        $seen = [];
        foreach ($ids as $id) {
            if (! isset($seen[$id])) {
                $seen[$id] = true;
                $uniqueIds[] = $id;
            }
        }

        if (count($uniqueIds) < 1 || count($uniqueIds) > self::MAX_BATCH_IDS) {
            return ValidationText::response($locale, ['ids' => [I18n::get('ids_count', $locale)]]);
        }

        $records = RecordScope::findBatch($resourceClass, $user, $uniqueIds, RecordScope::SCOPE_LIVE);
        if ($records === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $allowedRecords = [];
        $canRun = $action->getCanRun();
        if ($canRun !== null) {
            foreach ($records as $record) {
                if (RecordScope::evalAbility($canRun, $user, $record)) {
                    $allowedRecords[] = $record;
                }
            }
        }

        if ($allowedRecords === []) {
            $noneResult = new ActionResult(
                notification: new Notification(
                    status: NotificationStatus::Warning,
                    title: I18n::get('action_none_allowed', $locale),
                ),
            );

            return new Response(
                Json::encode($noneResult),
                200,
                ['Content-Type' => 'application/json'],
            );
        }

        $handler = $action->getHandle();
        if ($handler === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $payload = self::extractReasonAndData($raw);
        if ($payload === null) {
            return self::errorResponse(400, 'Invalid JSON payload.');
        }

        $validated = self::validateActionInput(
            panel: $panel,
            user: $user,
            resourceClass: $resourceClass,
            confirm: $action->getConfirm(),
            rawFields: $action->getFields(),
            actionRules: $action->getRules(),
            rawReason: $payload['reason'],
            rawData: $payload['data'],
            recordKey: '',
        );
        if ($validated instanceof Response) {
            return $validated;
        }

        $modelClass = $resourceClass::modelClass();
        if ($modelClass === '' || ! class_exists($modelClass)) {
            return self::errorResponse(404, 'Not Found');
        }

        $ctx = new ActionContext(
            user: $user,
            locale: $locale,
            timezone: new CarbonTimeZone($panel->getTimezone()),
            reason: $validated['reason'],
        );
        $conn = (new $modelClass)->getConnectionName();
        $collection = new EloquentCollection($allowedRecords);

        try {
            /** @var ActionOutcome $outcome */
            $outcome = DB::connection($conn)->transaction(
                static fn (): ActionOutcome => $handler($ctx, $collection, $validated['data']),
            );
        } catch (ValidationException $e) {
            return ValidationText::response(
                $locale,
                $e->errors(),
                ValidationText::fieldLabels($action->getFields()),
                stripDataPrefix: true,
            );
        }

        $result = $outcome->toSchema([]);
        $skipped = count($uniqueIds) - count($allowedRecords);
        if ($skipped > 0) {
            $note = I18n::actionSkippedBody($locale, $skipped);
            $mergedBody = ($result->notification->body !== null && $result->notification->body !== '')
                ? $result->notification->body.' '.$note
                : $note;
            $mergedStatus = $result->notification->status === NotificationStatus::Success
                ? NotificationStatus::Warning
                : $result->notification->status;

            $result = new ActionResult(
                notification: new Notification(
                    status: $mergedStatus,
                    title: $result->notification->title,
                    body: $mergedBody,
                ),
                redirect: $result->redirect,
            );
        }

        return new Response(
            Json::encode($result),
            200,
            ['Content-Type' => 'application/json'],
        );
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    private static function executeHeaderAction(
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        HeaderAction $action,
        Request $request,
    ): Response {
        $canRun = $action->getCanRun();
        if ($canRun === null || ! RecordScope::evalAbility($canRun, $user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $handler = $action->getHandle();
        if ($handler === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $raw = RecordWriter::decodeJsonObjectBody($request);
        if ($raw === null) {
            return self::errorResponse(400, 'Invalid JSON payload.');
        }

        $payload = self::extractReasonAndData($raw);
        if ($payload === null) {
            return self::errorResponse(400, 'Invalid JSON payload.');
        }

        $validated = self::validateActionInput(
            panel: $panel,
            user: $user,
            resourceClass: $resourceClass,
            confirm: $action->getConfirm(),
            rawFields: $action->getFields(),
            actionRules: $action->getRules(),
            rawReason: $payload['reason'],
            rawData: $payload['data'],
            recordKey: '',
        );
        if ($validated instanceof Response) {
            return $validated;
        }

        $modelClass = $resourceClass::modelClass();
        if ($modelClass === '' || ! class_exists($modelClass)) {
            return self::errorResponse(404, 'Not Found');
        }

        $locale = $panel->getLocale();
        $ctx = new ActionContext(
            user: $user,
            locale: $locale,
            timezone: new CarbonTimeZone($panel->getTimezone()),
            reason: $validated['reason'],
        );
        $conn = (new $modelClass)->getConnectionName();

        try {
            /** @var ActionOutcome $outcome */
            $outcome = DB::connection($conn)->transaction(
                static fn (): ActionOutcome => $handler($ctx, $validated['data']),
            );
        } catch (ValidationException $e) {
            return ValidationText::response(
                $locale,
                $e->errors(),
                ValidationText::fieldLabels($action->getFields()),
                stripDataPrefix: true,
            );
        }

        return new Response(
            Json::encode($outcome->toSchema([])),
            200,
            ['Content-Type' => 'application/json'],
        );
    }

    /**
     * @param  array<string, mixed>  $data
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    private static function runSingleTransaction(
        ?string $conn,
        Closure $handler,
        ActionContext $ctx,
        Model $record,
        array $data,
        string $resourceClass,
        Authenticatable $user,
    ): ActionOutcome {
        /** @var ActionOutcome $outcome */
        $outcome = DB::connection($conn)->transaction(
            static function () use ($handler, $ctx, $record, $data, $resourceClass, $user): ActionOutcome {
                /** @var ActionOutcome $res */
                $res = $handler($ctx, $record, $data);
                if (! RecordScope::isInScope($resourceClass, $user, $record, RecordScope::SCOPE_ANY)) {
                    throw new OutOfScopeException;
                }

                return $res;
            },
        );

        return $outcome;
    }

    /**
     * Validates `reason` and dialog `data` (`visibleWhen`/`disabledWhen`, `JsonInput`, `Validator`,
     * `checkRelations`, and `checkFieldOptions`) after `canRun` has succeeded.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @param  list<object>  $rawFields
     * @param  array<string, mixed>  $actionRules
     * @param  array<string, mixed>  $rawData
     * @return array{reason: string, data: array<string, mixed>}|Response
     */
    private static function validateActionInput(
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        ?ActionConfirm $confirm,
        array $rawFields,
        array $actionRules,
        string $rawReason,
        array $rawData,
        string $recordKey,
    ): array|Response {
        $locale = $panel->getLocale();
        $reason = mb_trim($rawReason);
        $reasonLen = mb_strlen($reason, 'UTF-8');

        if ($reasonLen > self::MAX_REASON_CHARS) {
            return ValidationText::response($locale, ['reason' => [I18n::get('reason_too_long', $locale)]]);
        }

        if ($confirm !== null && $confirm->kind === ActionConfirmKind::Reason) {
            $minimum = max(1, $confirm->min_reason ?? 1);
            if ($reasonLen < $minimum) {
                return ValidationText::response($locale, ['reason' => [I18n::reasonTooShort($locale, $minimum)]]);
            }
        }

        /** @var list<Field> $fields */
        $fields = [];
        foreach ($rawFields as $rawField) {
            if ($rawField instanceof Field) {
                $fields[] = $rawField;
            }
        }

        $labels = ValidationText::fieldLabels($rawFields);
        $prep = RecordWriter::prepareFields($locale, $fields, $rawData, null, false, 'data.');
        if ($prep['errors'] !== []) {
            return ValidationText::response($locale, $prep['errors'], $labels, stripDataPrefix: true);
        }

        $body = $prep['body'];
        $skipped = $prep['skipped'];
        $hidden = $prep['hidden'];

        $validatorData = self::buildValidatorData($fields, $body);
        $mergedRules = self::mergeDialogRules($actionRules, $fields, $skipped);

        $validatorErrors = RecordWriter::runValidator($validatorData, $mergedRules);
        if ($validatorErrors !== []) {
            $prefixed = [];
            foreach ($validatorErrors as $errKey => $msgs) {
                $targetKey = str_starts_with($errKey, 'data.') ? $errKey : 'data.'.$errKey;
                $prefixed[$targetKey] = $msgs;
            }

            return ValidationText::response($locale, $prefixed, $labels, stripDataPrefix: true);
        }

        $modelClass = $resourceClass::modelClass();
        if ($modelClass !== '' && class_exists($modelClass)) {
            $relErrors = RecordWriter::checkRelations(
                $panel,
                $user,
                $modelClass,
                $fields,
                $validatorData,
                $skipped,
                'data.',
            );
            if ($relErrors !== []) {
                return ValidationText::response($locale, $relErrors, $labels, stripDataPrefix: true);
            }
        }

        $optCheck = RecordWriter::checkFieldOptions(
            panel: $panel,
            user: $user,
            resourceSlug: $resourceClass::slug(),
            fields: $fields,
            recordKey: $recordKey,
            body: $body,
            heldState: null,
            isUpdate: false,
            skipped: $skipped,
            hidden: $hidden,
            errorPrefix: 'data.',
        );

        if ($optCheck['serverError'] !== null) {
            return $optCheck['serverError'];
        }
        if ($optCheck['errors'] !== []) {
            return ValidationText::response($locale, $optCheck['errors'], $labels, stripDataPrefix: true);
        }

        $declaredNames = [];
        foreach ($fields as $field) {
            $declaredNames[$field->getName()] = true;
        }
        foreach (array_keys($actionRules) as $ruleKey) {
            $root = str_contains($ruleKey, '.') ? substr($ruleKey, 0, (int) strpos($ruleKey, '.')) : $ruleKey;
            if ($root !== '') {
                $declaredNames[$root] = true;
            }
        }

        $cleanData = [];
        foreach (array_keys($declaredNames) as $name) {
            if (array_key_exists($name, $validatorData)) {
                $cleanData[$name] = $validatorData[$name];
            }
        }

        return [
            'reason' => $reason,
            'data' => $cleanData,
        ];
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @return array{0: ?Action, 1: ?BulkAction, 2: ?HeaderAction}
     */
    private static function findActions(string $resourceClass, string $actionName): array
    {
        $table = $resourceClass::table(Table::make());

        $recordAction = null;
        foreach ($table->getCustomRowActions() as $rowAction) {
            if ($rowAction->getName() === $actionName) {
                $recordAction = $rowAction;
                break;
            }
        }
        if ($recordAction === null) {
            foreach ($resourceClass::headerActions() as $pageAction) {
                if ($pageAction->getName() === $actionName) {
                    $recordAction = $pageAction;
                    break;
                }
            }
        }

        $bulkAction = null;
        foreach ($table->getCustomBulkActions() as $bulk) {
            if ($bulk->getName() === $actionName) {
                $bulkAction = $bulk;
                break;
            }
        }

        $headerAction = null;
        foreach ($table->getHeaderActions() as $header) {
            if ($header->getName() === $actionName) {
                $headerAction = $header;
                break;
            }
        }

        return [$recordAction, $bulkAction, $headerAction];
    }

    /**
     * @param  array<string, mixed>  $raw
     * @return list<string>|null
     */
    private static function extractIds(array $raw): ?array
    {
        if (! array_key_exists('ids', $raw) || $raw['ids'] === null) {
            return [];
        }

        if (! is_array($raw['ids']) || ($raw['ids'] !== [] && ! array_is_list($raw['ids']))) {
            return null;
        }

        $ids = [];
        foreach ($raw['ids'] as $item) {
            if (! is_string($item)) {
                return null;
            }
            $ids[] = $item;
        }

        return $ids;
    }

    /**
     * Validates and extracts `reason` and `data` (plus optional `key`/`ids` types) AFTER scope & `canRun` checks.
     *
     * @param  array<string, mixed>  $raw
     * @return array{reason: string, data: array<string, mixed>}|null
     */
    private static function extractReasonAndData(array $raw): ?array
    {
        if (array_key_exists('key', $raw) && $raw['key'] !== null && ! is_string($raw['key'])) {
            return null;
        }

        if (self::extractIds($raw) === null) {
            return null;
        }

        $reason = '';
        if (array_key_exists('reason', $raw) && $raw['reason'] !== null) {
            if (! is_string($raw['reason'])) {
                return null;
            }
            $reason = $raw['reason'];
        }

        $data = [];
        if (array_key_exists('data', $raw) && $raw['data'] !== null) {
            if (! ($raw['data'] instanceof stdClass)) {
                return null;
            }
            foreach (get_object_vars($raw['data']) as $k => $v) {
                $data[(string) $k] = $v;
            }
        }

        return [
            'reason' => $reason,
            'data' => $data,
        ];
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
     * @param  array<string, mixed>  $actionRules
     * @param  list<Field>  $fields
     * @param  array<string, bool>  $skipped
     * @return array<string, mixed>
     */
    private static function mergeDialogRules(array $actionRules, array $fields, array $skipped): array
    {
        $rules = $actionRules;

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

        foreach ($fields as $field) {
            if ($field instanceof Repeater) {
                continue;
            }
            $name = $field->getName();
            if (isset($skipped[$name]) || array_key_exists($name, $rules)) {
                continue;
            }

            $fieldRules = $field->getRules();
            if ($field->isRequired() && ! self::hasRequiredRule($fieldRules)) {
                array_unshift($fieldRules, 'required');
            } elseif (! $field->isRequired() && $fieldRules !== [] && ! in_array('nullable', $fieldRules, true) && ! self::hasRequiredRule($fieldRules)) {
                array_unshift($fieldRules, 'nullable');
            }

            if ($fieldRules !== []) {
                $rules[$name] = $fieldRules;
            }
        }

        return $rules;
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

    private static function errorResponse(int $status, string $message): Response
    {
        return new Response(
            Json::encode(new SchemaError(message: $message)),
            $status,
            ['Content-Type' => 'application/json'],
        );
    }
}
