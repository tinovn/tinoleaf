<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Carbon\CarbonTimeZone;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use JsonException;
use RuntimeException;
use stdClass;
use Symfony\Component\HttpFoundation\Response;
use Throwable;
use Tinoleaf\Actions\ActionContext;
use Tinoleaf\Actions\ActionOutcome;
use Tinoleaf\Actions\HeaderAction;
use Tinoleaf\Check\ResourceInspector;
use Tinoleaf\Database\ListQueryBuilder;
use Tinoleaf\Database\RecordScope;
use Tinoleaf\Database\RecordWriter;
use Tinoleaf\Database\RowProjector;
use Tinoleaf\Forms\Components\CheckboxList;
use Tinoleaf\Forms\Components\DatePicker;
use Tinoleaf\Forms\Components\DateTimePicker;
use Tinoleaf\Forms\Components\Field;
use Tinoleaf\Forms\Components\JsonInput;
use Tinoleaf\Forms\Components\MultiSelect;
use Tinoleaf\Forms\Components\Radio;
use Tinoleaf\Forms\Components\Repeater;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\TagsInput;
use Tinoleaf\Forms\Components\Toggle;
use Tinoleaf\Forms\OptionsContext;
use Tinoleaf\Forms\RepeaterWriter;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Pages\PageForm;
use Tinoleaf\Pages\PageFormContext;
use Tinoleaf\Panel;
use Tinoleaf\Resource;
use Tinoleaf\Schema\ActionConfirmKind;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Schema\Options;
use Tinoleaf\Schema\Record as SchemaRecord;
use Tinoleaf\Schema\RepeaterItem;
use Tinoleaf\Schema\RowCan;
use Tinoleaf\Search\Fold;
use Tinoleaf\Search\Search;
use Tinoleaf\Support\I18n;
use Tinoleaf\Support\ValidationText;
use Tinoleaf\Support\Values;

/**
 * Serves all six `/_pages/{page}/...` HTTP endpoints of standalone custom pages (`kind: "custom"`),
 * enforcing deny-by-default authorization before input/query parsing (`403` beats `413` and `422`),
 * `Resource::query($user)` + `RecordScope::narrow` row scoping, and sensitive-field stripping.
 */
final class CustomPageController
{
    public const int MAX_FORM_BODY_BYTES = 262_144;

    /**
     * `GET {path}/_pages/{page}/_tables/{block}` (`$defs/Rows`)
     */
    public function tableRows(Request $request, string $page, string $block): Response
    {
        $panel = $request->attributes->get(PanelAccess::ATTR_PANEL);
        $user = $request->attributes->get(PanelAccess::ATTR_USER);

        if (! $panel instanceof Panel || ! $user instanceof Authenticatable) {
            return self::errorResponse(401, 'Unauthenticated.');
        }

        $customPage = $panel->findCustomPage($page);
        if ($customPage === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $pageTable = $customPage->findTable($block);
        if ($pageTable === null) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $customPage->allows($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $resourceClass = $pageTable->getResourceClass();
        if (! is_subclass_of($resourceClass, Resource::class)) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $resourceClass::canViewAny($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $locale = $panel->getLocale();
        $rawTrashed = $request->query('trashed');
        if ($rawTrashed !== null && $rawTrashed !== '' && $rawTrashed !== 'without') {
            return ValidationText::response($locale, ['trashed' => [I18n::get('unknown_trashed', $locale)]]);
        }

        $table = $pageTable->buildTable();
        $narrowCallback = $pageTable->getNarrow();
        $narrowWrapper = $narrowCallback !== null
            ? static fn (Builder $q): Builder => RecordScope::narrow($q, $narrowCallback, $user)
            : null;

        $query = ListQueryBuilder::build($request, $panel, $user, $resourceClass, $table, $narrowWrapper);
        if ($query instanceof Response) {
            return $query;
        }

        $perPage = ListQueryBuilder::pageSize($request->query('per_page'), $table->getExplicitPerPage());
        $paginator = $query->paginate($perPage);
        $projected = RowProjector::project($panel, $user, $resourceClass, $paginator->items(), $table);
        $rows = RowProjector::toRows($paginator, $projected);

        return new Response(
            Json::encode($rows),
            200,
            ['Content-Type' => 'application/json'],
        );
    }

    /**
     * `GET {path}/_pages/{page}/_forms/{block}` (`$defs/Record`)
     */
    public function showForm(Request $request, string $page, string $block): Response
    {
        $panel = $request->attributes->get(PanelAccess::ATTR_PANEL);
        $user = $request->attributes->get(PanelAccess::ATTR_USER);

        if (! $panel instanceof Panel || ! $user instanceof Authenticatable) {
            return self::errorResponse(401, 'Unauthenticated.');
        }

        $customPage = $panel->findCustomPage($page);
        if ($customPage === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $formBlock = $customPage->findForm($block);
        if ($formBlock === null) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $customPage->allows($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $projected = self::projectFormFill($panel, $user, $formBlock);

        return new Response(
            Json::encode($projected['record']),
            200,
            ['Content-Type' => 'application/json'],
        );
    }

    /**
     * `PUT {path}/_pages/{page}/_forms/{block}` (`$defs/ActionResult`)
     */
    public function saveForm(Request $request, string $page, string $block): Response
    {
        $panel = $request->attributes->get(PanelAccess::ATTR_PANEL);
        $user = $request->attributes->get(PanelAccess::ATTR_USER);

        if (! $panel instanceof Panel || ! $user instanceof Authenticatable) {
            return self::errorResponse(401, 'Unauthenticated.');
        }

        $customPage = $panel->findCustomPage($page);
        if ($customPage === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $formBlock = $customPage->findForm($block);
        if ($formBlock === null) {
            return self::errorResponse(404, 'Not Found');
        }

        // Authorization checked strictly before reading or validating body (`403` beats `413` and `422`).
        if (! $customPage->allows($user) || ! $formBlock->allowsSave($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $saveHandler = $formBlock->getSave();
        if ($saveHandler === null) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        if (strlen($request->getContent()) > self::MAX_FORM_BODY_BYTES) {
            return self::errorResponse(413, 'Form payload exceeds 256 KB.');
        }

        $rawBody = RecordWriter::decodeJsonObjectBody($request);
        if ($rawBody === null) {
            return self::errorResponse(400, 'Invalid JSON payload.');
        }

        $locale = $panel->getLocale();
        $form = $formBlock->buildForm();
        $fields = $form->allFields();
        $labels = ValidationText::fieldLabels($fields);

        $filled = self::projectFormFill($panel, $user, $formBlock);
        $heldState = $filled['heldState'];

        $prep = RecordWriter::prepareFields($locale, $fields, $rawBody, $heldState, true);
        if ($prep['errors'] !== []) {
            return ValidationText::response($locale, $prep['errors'], $labels);
        }

        $body = $prep['body'];
        $skipped = $prep['skipped'];
        $hidden = $prep['hidden'];

        // Restore visible locked (`disabled` / `disabledWhen` = true) fields from current `fill` state so
        // client tampering is discarded while full-payload rules see the server's genuine value.
        $effectiveSkipped = $skipped;
        foreach ($fields as $field) {
            $fName = $field->getName();
            if (isset($skipped[$fName]) && ! isset($hidden[$fName])) {
                if (array_key_exists($fName, $heldState) && $heldState[$fName] !== null) {
                    $body[$fName] = $heldState[$fName];
                } else {
                    unset($body[$fName]);
                }
                unset($effectiveSkipped[$fName]);
            }
        }

        $validatorData = self::buildValidatorData($fields, $body);
        $mergedRules = self::mergeStandaloneRules($formBlock->getRules(), $fields, $effectiveSkipped);

        $validatorErrors = RecordWriter::runValidator($validatorData, $mergedRules);
        if ($validatorErrors !== []) {
            return ValidationText::response($locale, $validatorErrors, $labels);
        }

        $relErrors = self::checkStandaloneRelations($panel, $user, $fields, $validatorData, $skipped);
        if ($relErrors !== []) {
            return ValidationText::response($locale, $relErrors, $labels);
        }

        $optCheck = RecordWriter::checkFieldOptions(
            panel: $panel,
            user: $user,
            resourceSlug: $customPage->getSlug().'.'.$formBlock->getId(),
            fields: $fields,
            recordKey: $formBlock->getId(),
            body: $body,
            heldState: $heldState,
            isUpdate: true,
            skipped: $skipped,
            hidden: $hidden,
        );
        if ($optCheck['serverError'] !== null) {
            return $optCheck['serverError'];
        }
        if ($optCheck['errors'] !== []) {
            return ValidationText::response($locale, $optCheck['errors'], $labels);
        }

        $cleanData = [];
        $allowedFieldNames = [];
        foreach ($fields as $field) {
            $fName = $field->getName();
            $allowedFieldNames[] = $fName;
            if (array_key_exists($fName, $validatorData)) {
                $cleanData[$fName] = $validatorData[$fName];
            }
        }

        $ctx = new PageFormContext(
            user: $user,
            locale: $locale,
            timezone: new CarbonTimeZone($panel->getTimezone()),
        );

        try {
            /** @var ActionOutcome $outcome */
            $outcome = ($saveHandler)($ctx, $cleanData);
        } catch (ValidationException $e) {
            return ValidationText::response($locale, $e->errors(), $labels);
        }

        return new Response(
            Json::encode($outcome->toSchema($allowedFieldNames)),
            200,
            ['Content-Type' => 'application/json'],
        );
    }

    /**
     * `GET {path}/_pages/{page}/_forms/{block}/_options/{field}?q=&action=` (`$defs/Options`)
     */
    public function formOptions(Request $request, string $page, string $block, string $field): Response
    {
        $panel = $request->attributes->get(PanelAccess::ATTR_PANEL);
        $user = $request->attributes->get(PanelAccess::ATTR_USER);

        if (! $panel instanceof Panel || ! $user instanceof Authenticatable) {
            return self::errorResponse(401, 'Unauthenticated.');
        }

        $customPage = $panel->findCustomPage($page);
        if ($customPage === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $rel = null;
        if ($request->query->has('action')) {
            $rawAction = $request->query('action');
            $actionName = is_string($rawAction) ? $rawAction : '';
            $action = $customPage->findHeaderAction($actionName);
            if ($action === null) {
                return self::errorResponse(404, 'Not Found');
            }
            foreach ($action->getFields() as $f) {
                if ($f instanceof Field && $f->getName() === $field && $f->getRelationship() !== null) {
                    $rel = $f->getRelationship();
                    break;
                }
            }
            if ($rel === null) {
                return self::errorResponse(404, 'Not Found');
            }
            if (! $customPage->allows($user)) {
                return self::errorResponse(403, 'This action is unauthorized.');
            }
            $canRun = $action->getCanRun();
            if ($canRun === null || ! RecordScope::evalAbility($canRun, $user)) {
                return self::errorResponse(403, 'This action is unauthorized.');
            }
        } else {
            $formBlock = $customPage->findForm($block);
            if ($formBlock === null) {
                return self::errorResponse(404, 'Not Found');
            }
            foreach ($formBlock->buildForm()->allFields() as $f) {
                if ($f->getName() === $field && $f->getRelationship() !== null) {
                    $rel = $f->getRelationship();
                    break;
                }
            }
            if ($rel === null) {
                return self::errorResponse(404, 'Not Found');
            }
            if (! $customPage->allows($user)) {
                return self::errorResponse(403, 'This action is unauthorized.');
            }
        }

        $targetModelClass = $rel['target'];
        if (! class_exists($targetModelClass) || ! is_subclass_of($targetModelClass, Model::class)) {
            return self::errorResponse(404, 'Not Found');
        }

        $targetResource = $panel->findResourceByModel($targetModelClass);
        if ($targetResource === null) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $targetResource::canViewAny($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $locale = $panel->getLocale();
        $rawQ = $request->query('q');
        if ($rawQ !== null && ! is_string($rawQ)) {
            return ValidationText::response($locale, ['q' => [I18n::get('search_too_long', $locale)]]);
        }

        $q = (string) ($rawQ ?? '');
        if (mb_strlen($q, 'UTF-8') > ListQueryBuilder::MAX_QUERY_CHARS) {
            return ValidationText::response($locale, ['q' => [I18n::get('search_too_long', $locale)]]);
        }

        $titleCol = $rel['titleColumn'];
        $targetQuery = RecordScope::query($targetResource, $user, RecordScope::SCOPE_LIVE);
        $targetModel = $targetQuery->getModel();
        Search::apply($targetQuery, $targetModel->getTable(), [$titleCol], $q);

        $records = $targetQuery
            ->orderBy($targetModel->qualifyColumn($titleCol), 'asc')
            ->limit(OptionsController::MAX_RELATION_CHOICES)
            ->get();

        $choices = [];
        foreach ($records as $rec) {
            $labelScalar = Values::scalar($rec->getAttribute($titleCol));
            $choices[] = new Choice(
                value: Values::key($rec->getKey()),
                label: $labelScalar !== null ? (string) $labelScalar : '',
            );
        }

        return new Response(
            Json::encode(new Options(data: $choices)),
            200,
            ['Content-Type' => 'application/json'],
        );
    }

    /**
     * `POST {path}/_pages/{page}/_forms/{block}/_options/{field_path}` (`$defs/Options`)
     */
    public function computeFormOptions(Request $request, string $page, string $block, string $field_path): Response
    {
        $panel = $request->attributes->get(PanelAccess::ATTR_PANEL);
        $user = $request->attributes->get(PanelAccess::ATTR_USER);

        if (! $panel instanceof Panel || ! $user instanceof Authenticatable) {
            return self::errorResponse(401, 'Unauthenticated.');
        }

        $customPage = $panel->findCustomPage($page);
        if ($customPage === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $formBlock = $customPage->findForm($block);
        if ($formBlock === null && $block !== '_actions') {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $customPage->allows($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $locale = $panel->getLocale();
        $rawContent = $request->getContent();
        if (trim($rawContent) === '') {
            return ValidationText::response($locale, ['form' => [I18n::get('options_form_required', $locale)]]);
        }

        try {
            $rawObj = json_decode($rawContent, false, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            return ValidationText::response($locale, ['form' => [I18n::get('options_form_required', $locale)]]);
        }

        if ($rawObj === []) {
            $rawProps = [];
        } elseif ($rawObj instanceof stdClass) {
            $rawProps = get_object_vars($rawObj);
        } else {
            return ValidationText::response($locale, ['form' => [I18n::get('options_form_required', $locale)]]);
        }

        /** @var list<Field> $scopeFields */
        $scopeFields = [];
        if (array_key_exists('action', $rawProps)) {
            $rawAct = $rawProps['action'];
            if (! is_string($rawAct)) {
                return ValidationText::response($locale, ['action' => [I18n::get('options_key_invalid', $locale)]]);
            }
            if ($rawAct === '') {
                return self::errorResponse(404, 'Not Found');
            }
            $action = $customPage->findHeaderAction($rawAct);
            if ($action === null) {
                return self::errorResponse(404, 'Not Found');
            }
            $canRun = $action->getCanRun();
            if ($canRun === null || ! RecordScope::evalAbility($canRun, $user)) {
                return self::errorResponse(403, 'This action is unauthorized.');
            }
            foreach ($action->getFields() as $f) {
                if ($f instanceof Field) {
                    $scopeFields[] = $f;
                }
            }
        } else {
            if ($formBlock === null) {
                return self::errorResponse(404, 'Not Found');
            }
            $scopeFields = $formBlock->buildForm()->allFields();
        }

        $resolvedField = self::fieldAtPath($scopeFields, $field_path);
        $callback = $resolvedField?->getOptionsUsing();
        if ($resolvedField === null || $callback === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $parsedBody = self::parseOptionsBody($locale, $rawProps);
        if ($parsedBody['errors'] !== []) {
            return ValidationText::response($locale, $parsedBody['errors']);
        }

        $ctx = new OptionsContext(
            user: $user,
            locale: $locale,
            record: null,
            form: $parsedBody['form'],
            item: $parsedBody['item'],
            itemIndex: $parsedBody['itemIndex'],
            q: $parsedBody['q'],
        );

        try {
            $choices = $callback($ctx);
            if (! is_array($choices)) {
                throw new RuntimeException('optionsUsing callback must return an array of Choice.');
            }
        } catch (Throwable $e) {
            report(new RuntimeException("Tinoleaf options `{$customPage->getSlug()}.{$block}.{$field_path}`: ".$e->getMessage(), 0, $e));

            return self::errorResponse(500, 'Could not load options.');
        }

        $needle = Fold::fold(mb_trim($parsedBody['q']));
        $out = [];
        foreach ($choices as $choice) {
            if (! ($choice instanceof Choice)) {
                continue;
            }
            if ($needle !== '' && ! str_contains(Fold::fold($choice->label), $needle)) {
                continue;
            }
            $out[] = $choice;
            if (count($out) >= OptionsController::MAX_SERVER_CHOICES) {
                break;
            }
        }

        return new Response(
            Json::encode(new Options(data: $out)),
            200,
            ['Content-Type' => 'application/json'],
        );
    }

    /**
     * `POST {path}/_pages/{page}/_actions/{action}` (`$defs/ActionResult`)
     */
    public function runAction(Request $request, string $page, string $action): Response
    {
        $panel = $request->attributes->get(PanelAccess::ATTR_PANEL);
        $user = $request->attributes->get(PanelAccess::ATTR_USER);

        if (! $panel instanceof Panel || ! $user instanceof Authenticatable) {
            return self::errorResponse(401, 'Unauthenticated.');
        }

        $customPage = $panel->findCustomPage($page);
        if ($customPage === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $headerAction = $customPage->findHeaderAction($action);
        if ($headerAction === null) {
            return self::errorResponse(404, 'Not Found');
        }

        // Authorization checked strictly before body parsing/validation (`403` beats `400` and `422`).
        if (! $customPage->allows($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $canRun = $headerAction->getCanRun();
        if ($canRun === null || ! RecordScope::evalAbility($canRun, $user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $handler = $headerAction->getHandle();
        if ($handler === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $decoded = self::decodeActionBody($request);
        if ($decoded === null) {
            return self::errorResponse(400, 'Invalid JSON payload.');
        }

        $validated = self::validatePageActionInput($panel, $user, $customPage->getSlug(), $headerAction, $decoded['reason'], $decoded['data']);
        if ($validated instanceof Response) {
            return $validated;
        }

        $locale = $panel->getLocale();
        $ctx = new ActionContext(
            user: $user,
            locale: $locale,
            timezone: new CarbonTimeZone($panel->getTimezone()),
            reason: $validated['reason'],
        );

        try {
            /** @var ActionOutcome $outcome */
            $outcome = DB::transaction(
                static fn (): ActionOutcome => $handler($ctx, $validated['data']),
            );
        } catch (ValidationException $e) {
            return ValidationText::response(
                $locale,
                $e->errors(),
                ValidationText::fieldLabels($headerAction->getFields()),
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
     * Projects `PageForm::fill(...)` into ONLY declared non-credential fields (`$defs/Record` + `$heldState`).
     *
     * @return array{record: SchemaRecord, heldState: array<string, mixed>}
     */
    private static function projectFormFill(
        Panel $panel,
        Authenticatable $user,
        PageForm $formBlock,
    ): array {
        $ctx = new PageFormContext(
            user: $user,
            locale: $panel->getLocale(),
            timezone: new CarbonTimeZone($panel->getTimezone()),
        );

        $rawMap = [];
        $fillCallback = $formBlock->getFill();
        if ($fillCallback !== null) {
            $filled = ($fillCallback)($ctx);
            if (is_array($filled)) {
                $rawMap = $filled;
            }
        }

        $timezone = $panel->getTimezone();
        $fields = $formBlock->buildForm()->allFields();

        /** @var array<string, mixed> $data */
        $data = [];
        /** @var array<string, mixed> $heldState */
        $heldState = [];
        /** @var array<string, string> $labels */
        $labels = [];
        /** @var array<string, array<string, string>> $multiLabels */
        $multiLabels = [];

        foreach ($fields as $field) {
            $name = $field->getName();
            if (ResourceInspector::sensitiveReason($name, false, false, false) === 'credential or secret') {
                continue;
            }

            $rawVal = array_key_exists($name, $rawMap) ? $rawMap[$name] : null;

            if ($field instanceof JsonInput) {
                $jsonStr = Values::jsonForRead($rawVal);
                $data[$name] = $jsonStr;
                $heldState[$name] = $jsonStr;

                continue;
            }

            if ($field instanceof Repeater) {
                $items = RepeaterWriter::readForRecord($rawVal);
                $data[$name] = $items ?? [];
                $heldState[$name] = $items !== null ? RepeaterWriter::toPlainArrays($items) : [];

                continue;
            }

            if ($field instanceof MultiSelect || $field instanceof CheckboxList || $field instanceof TagsInput) {
                $list = Values::stringList($rawVal);
                $data[$name] = $list;
                $heldState[$name] = $list;

                $rel = $field->getRelationship();
                if ($rel !== null && $list !== [] && class_exists($rel['target']) && is_subclass_of($rel['target'], Model::class)) {
                    $titles = RecordScope::relatedTitles(
                        $panel,
                        $user,
                        $rel['target'],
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

            if ($field instanceof Select || $field instanceof Radio) {
                $scalar = Values::scalar($rawVal);
                $strVal = $scalar !== null ? (string) $scalar : null;
                $data[$name] = $strVal;
                $heldState[$name] = $strVal;

                $rel = $field->getRelationship();
                if ($field instanceof Select && $rel !== null && $strVal !== null && class_exists($rel['target']) && is_subclass_of($rel['target'], Model::class)) {
                    $titles = RecordScope::relatedTitles(
                        $panel,
                        $user,
                        $rel['target'],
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

            if ($field instanceof Toggle) {
                $boolVal = $rawVal === null ? null : (is_bool($rawVal) ? $rawVal : (bool) $rawVal);
                $data[$name] = $boolVal;
                $heldState[$name] = $boolVal;

                continue;
            }

            if ($field instanceof DatePicker) {
                $val = Values::date($rawVal);
                $data[$name] = $val;
                $heldState[$name] = $val;

                continue;
            }

            if ($field instanceof DateTimePicker) {
                $val = Values::datetime($rawVal, $timezone);
                $data[$name] = $val;
                $heldState[$name] = $val;

                continue;
            }

            $scalar = Values::scalar($rawVal);
            $data[$name] = $scalar;
            $heldState[$name] = $scalar;
        }

        return [
            'record' => new SchemaRecord(
                key: $formBlock->getId(),
                data: $data,
                can: new RowCan(update: $formBlock->allowsSave($user), delete: false),
                labels: $labels,
                multi_labels: $multiLabels,
            ),
            'heldState' => $heldState,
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

    private static function deepToArray(mixed $value): mixed
    {
        if ($value instanceof stdClass) {
            $out = [];
            foreach (get_object_vars($value) as $k => $v) {
                $out[(string) $k] = self::deepToArray($v);
            }

            return $out;
        }
        if (is_array($value)) {
            $out = [];
            foreach ($value as $k => $v) {
                $out[$k] = self::deepToArray($v);
            }

            return $out;
        }

        return $value;
    }

    /**
     * @param  array<string, mixed>  $explicitRules
     * @param  list<Field>  $fields
     * @param  array<string, bool>  $skipped
     * @return array<string, mixed>
     */
    private static function mergeStandaloneRules(array $explicitRules, array $fields, array $skipped): array
    {
        $rules = $explicitRules;
        foreach ($fields as $field) {
            if ($field instanceof Repeater) {
                continue;
            }
            $name = $field->getName();
            if (isset($skipped[$name])) {
                unset($rules[$name]);

                continue;
            }
            if (array_key_exists($name, $rules)) {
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

        foreach (array_keys($skipped) as $skippedKey) {
            if (! str_contains($skippedKey, '.')) {
                unset($rules[$skippedKey]);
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

    /**
     * @param  list<Field>  $fields
     * @param  array<string, mixed>  $validatorData
     * @param  array<string, bool>  $skipped
     * @return array<string, list<string>>
     */
    private static function checkStandaloneRelations(
        Panel $panel,
        Authenticatable $user,
        array $fields,
        array $validatorData,
        array $skipped,
        string $errorPrefix = '',
    ): array {
        /** @var array<string, list<string>> $errors */
        $errors = [];
        foreach ($fields as $field) {
            $rel = $field->getRelationship();
            if ($rel === null || ! class_exists($rel['target']) || ! is_subclass_of($rel['target'], Model::class)) {
                continue;
            }
            $fieldErrs = RecordWriter::checkRelations(
                $panel,
                $user,
                $rel['target'],
                [$field],
                $validatorData,
                $skipped,
                $errorPrefix,
            );
            foreach ($fieldErrs as $k => $msgs) {
                foreach ($msgs as $msg) {
                    $errors[$k][] = $msg;
                }
            }
        }

        return $errors;
    }

    /**
     * @param  array<string, mixed>  $rawData
     * @return array{reason: string, data: array<string, mixed>}|Response
     */
    private static function validatePageActionInput(
        Panel $panel,
        Authenticatable $user,
        string $pageSlug,
        HeaderAction $action,
        string $rawReason,
        array $rawData,
    ): array|Response {
        $locale = $panel->getLocale();
        $reason = mb_trim($rawReason);
        $reasonLen = mb_strlen($reason, 'UTF-8');

        if ($reasonLen > CustomActionController::MAX_REASON_CHARS) {
            return ValidationText::response($locale, ['reason' => [I18n::get('reason_too_long', $locale)]]);
        }

        $confirm = $action->getConfirm();
        if ($confirm !== null && $confirm->kind === ActionConfirmKind::Reason) {
            $minimum = max(1, $confirm->min_reason ?? 1);
            if ($reasonLen < $minimum) {
                return ValidationText::response($locale, ['reason' => [I18n::reasonTooShort($locale, $minimum)]]);
            }
        }

        $rawFields = $action->getFields();
        /** @var list<Field> $fields */
        $fields = [];
        foreach ($rawFields as $rf) {
            if ($rf instanceof Field) {
                $fields[] = $rf;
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
        $mergedRules = self::mergeStandaloneRules($action->getRules(), $fields, $skipped);

        $validatorErrors = RecordWriter::runValidator($validatorData, $mergedRules);
        if ($validatorErrors !== []) {
            $prefixed = [];
            foreach ($validatorErrors as $errKey => $msgs) {
                $targetKey = str_starts_with($errKey, 'data.') ? $errKey : 'data.'.$errKey;
                $prefixed[$targetKey] = $msgs;
            }

            return ValidationText::response($locale, $prefixed, $labels, stripDataPrefix: true);
        }

        $relErrors = self::checkStandaloneRelations($panel, $user, $fields, $validatorData, $skipped, 'data.');
        if ($relErrors !== []) {
            return ValidationText::response($locale, $relErrors, $labels, stripDataPrefix: true);
        }

        $optCheck = RecordWriter::checkFieldOptions(
            panel: $panel,
            user: $user,
            resourceSlug: $pageSlug.'.'.$action->getName(),
            fields: $fields,
            recordKey: '',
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
        foreach (array_keys($action->getRules()) as $ruleKey) {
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
     * @return array{reason: string, data: array<string, mixed>}|null
     */
    private static function decodeActionBody(Request $request): ?array
    {
        $raw = RecordWriter::decodeJsonObjectBody($request);
        if ($raw === null) {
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
            if ($raw['data'] === []) {
                $data = [];
            } elseif ($raw['data'] instanceof stdClass) {
                foreach (get_object_vars($raw['data']) as $k => $v) {
                    $data[(string) $k] = $v;
                }
            } else {
                return null;
            }
        }

        return [
            'reason' => $reason,
            'data' => $data,
        ];
    }

    /**
     * @param  list<Field>  $fields
     */
    private static function fieldAtPath(array $fields, string $path): ?Field
    {
        $segments = explode('.', $path);
        $current = null;
        foreach ($segments as $idx => $segment) {
            if ($idx > 0) {
                if (! ($current instanceof Repeater)) {
                    return null;
                }
                $fields = $current->getFields();
            }
            $found = null;
            foreach ($fields as $f) {
                if ($f->getName() === $segment) {
                    $found = $f;
                    break;
                }
            }
            if ($found === null) {
                return null;
            }
            $current = $found;
        }

        return $current;
    }

    /**
     * @param  array<string, mixed>  $rawProps
     * @return array{
     *     form: array<string, mixed>,
     *     item: ?array<string, mixed>,
     *     itemIndex: list<int>,
     *     q: string,
     *     errors: array<string, list<string>>
     * }
     */
    private static function parseOptionsBody(Locale $locale, array $rawProps): array
    {
        /** @var array<string, list<string>> $errors */
        $errors = [];
        $keys = array_keys($rawProps);
        sort($keys);
        foreach ($keys as $k) {
            if (! in_array($k, ['record', 'action', 'form', 'item', 'item_index', 'q'], true)) {
                $errors[$k][] = I18n::get('options_unknown_field', $locale);
            }
        }

        $form = [];
        if (! array_key_exists('form', $rawProps)) {
            $errors['form'][] = I18n::get('options_form_required', $locale);
        } elseif ($rawProps['form'] === []) {
            $form = [];
        } elseif ($rawProps['form'] instanceof stdClass) {
            /** @var array<string, mixed> $form */
            $form = self::deepToArray($rawProps['form']);
        } else {
            $errors['form'][] = I18n::get('options_form_required', $locale);
        }

        $item = null;
        if (array_key_exists('item', $rawProps)) {
            if ($rawProps['item'] === []) {
                $item = [];
            } elseif ($rawProps['item'] instanceof stdClass) {
                /** @var array<string, mixed> $item */
                $item = self::deepToArray($rawProps['item']);
            } else {
                $errors['item'][] = I18n::get('options_item_invalid', $locale);
            }
        }

        $itemIndex = [];
        if (array_key_exists('item_index', $rawProps)) {
            $rawIdx = $rawProps['item_index'];
            if (! is_array($rawIdx) || ! array_is_list($rawIdx) || count($rawIdx) < 1 || count($rawIdx) > 2) {
                $errors['item_index'][] = I18n::get('options_item_index_invalid', $locale);
            } else {
                $ok = true;
                foreach ($rawIdx as $el) {
                    if (! is_int($el) || $el < 0) {
                        $ok = false;
                        break;
                    }
                    $itemIndex[] = $el;
                }
                if (! $ok) {
                    $itemIndex = [];
                    $errors['item_index'][] = I18n::get('options_item_index_invalid', $locale);
                }
            }
        }

        $q = '';
        if (array_key_exists('q', $rawProps)) {
            if (! is_string($rawProps['q']) || mb_strlen($rawProps['q'], 'UTF-8') > ListQueryBuilder::MAX_QUERY_CHARS) {
                $errors['q'][] = I18n::get('search_too_long', $locale);
            } else {
                $q = $rawProps['q'];
            }
        }

        return [
            'form' => $form,
            'item' => $item,
            'itemIndex' => $itemIndex,
            'q' => $q,
            'errors' => $errors,
        ];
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
