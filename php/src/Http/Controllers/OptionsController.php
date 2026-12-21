<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use JsonException;
use RuntimeException;
use stdClass;
use Symfony\Component\HttpFoundation\Response;
use Throwable;
use Tinoleaf\Actions\Action;
use Tinoleaf\Actions\BulkAction;
use Tinoleaf\Actions\HeaderAction;
use Tinoleaf\Check\ResourceInspector;
use Tinoleaf\Database\ListQueryBuilder;
use Tinoleaf\Database\RecordScope;
use Tinoleaf\Forms\Components\Field;
use Tinoleaf\Forms\Components\Repeater;
use Tinoleaf\Forms\Form;
use Tinoleaf\Forms\OptionsContext;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Panel;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Schema\Options;
use Tinoleaf\Search\Fold;
use Tinoleaf\Search\Search;
use Tinoleaf\Support\I18n;
use Tinoleaf\Support\ValidationText;
use Tinoleaf\Support\Values;
use Tinoleaf\Tables\Filters\SelectFilter;
use Tinoleaf\Tables\Table;

/**
 * Answers `GET {path}/_options/{resource}/{field}` (<= 50 relationship choices) and
 * `POST {path}/_options/{resource}/{field_path}` (<= 200 server-computed `optionsUsing` choices,
 * accent-folded via `Fold::fold`).
 */
final class OptionsController
{
    public const int MAX_RELATION_CHOICES = 50;

    public const int MAX_SERVER_CHOICES = 200;

    public const int MAX_RECORD_KEY_CHARS = 255;

    /**
     * `GET {path}/_options/{resource}/{field}?q=&record=&action=`
     */
    public function index(Request $request, string $resource, string $field): Response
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

        $modelClass = $resourceClass::modelClass();
        if ($modelClass === '' || ! class_exists($modelClass)) {
            return self::errorResponse(404, 'Not Found');
        }

        if ($request->query->has('action')) {
            $rawAction = $request->query('action');
            $actionName = is_string($rawAction) ? $rawAction : '';
            $rawRecord = $request->query('record');
            $recordStr = is_string($rawRecord) ? $rawRecord : '';
            $relOrResp = self::actionRelationFor($resourceClass, $user, $field, $actionName, $recordStr);
        } else {
            $editing = $request->query->has('record');
            $rawRecord = $request->query('record');
            $recordStr = is_string($rawRecord) ? $rawRecord : '';
            $relOrResp = self::relationFor($resourceClass, $modelClass, $user, $field, $recordStr, $editing);
        }

        if ($relOrResp instanceof Response) {
            return $relOrResp;
        }

        $targetResource = RecordScope::resolveTargetResource($panel, $modelClass, $relOrResp['target']);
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

        $titleCol = $relOrResp['titleColumn'];
        $targetQuery = RecordScope::query($targetResource, $user, RecordScope::SCOPE_LIVE);
        $targetModel = $targetQuery->getModel();
        Search::apply($targetQuery, $targetModel->getTable(), [$titleCol], $q);

        $records = $targetQuery
            ->orderBy($targetModel->qualifyColumn($titleCol), 'asc')
            ->limit(self::MAX_RELATION_CHOICES)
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
     * `POST {path}/_options/{resource}/{field_path}`
     */
    public function compute(Request $request, string $resource, string $field_path): Response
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

        $recordStr = '';
        if (array_key_exists('record', $rawProps)) {
            $rawRec = $rawProps['record'];
            if (! is_string($rawRec)) {
                return ValidationText::response($locale, ['record' => [I18n::get('options_key_invalid', $locale)]]);
            }
            $recLen = mb_strlen($rawRec, 'UTF-8');
            if ($recLen < 1 || $recLen > self::MAX_RECORD_KEY_CHARS) {
                return ValidationText::response($locale, ['record' => [I18n::get('options_key_invalid', $locale)]]);
            }
            $recordStr = $rawRec;
        }

        $actionStr = '';
        if (array_key_exists('action', $rawProps)) {
            $rawAct = $rawProps['action'];
            if (! is_string($rawAct)) {
                return ValidationText::response($locale, ['action' => [I18n::get('options_key_invalid', $locale)]]);
            }
            if ($rawAct === '') {
                return self::errorResponse(404, 'Not Found');
            }
            $actionStr = $rawAct;
        }

        $resolved = self::optionsFieldFor($resourceClass, $user, $field_path, $recordStr, $actionStr);
        if ($resolved instanceof Response) {
            return $resolved;
        }

        $callback = $resolved['field']->getOptionsUsing();
        if ($callback === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $parsedBody = self::parseOptionsRequestBody($locale, $rawProps);
        if ($parsedBody['errors'] !== []) {
            return ValidationText::response($locale, $parsedBody['errors']);
        }

        $ctx = new OptionsContext(
            user: $user,
            locale: $locale,
            record: $resolved['record'] !== '' ? $resolved['record'] : null,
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
            $slug = $resourceClass::slug();
            report(new RuntimeException("Tinoleaf options `{$slug}.{$field_path}`: ".$e->getMessage(), 0, $e));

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
            if (count($out) >= self::MAX_SERVER_CHOICES) {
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
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @param  class-string<Model>  $ownerModelClass
     * @return array{target: string, titleColumn: string}|Response
     */
    private static function relationFor(
        string $resourceClass,
        string $ownerModelClass,
        Authenticatable $user,
        string $name,
        string $recordKey,
        bool $editing,
    ): array|Response {
        $formRel = null;
        if (ResourceInspector::hasDeclaredForm($resourceClass)) {
            foreach ($resourceClass::form(Form::make())->allFields() as $f) {
                if ($f->getName() !== $name) {
                    continue;
                }
                if ($f->getRelationship() !== null) {
                    $formRel = $f->getRelationship();
                    break;
                }
                $btm = $f->getBelongsToMany();
                if ($btm !== null) {
                    $targetModel = RecordScope::resolveTargetModel($ownerModelClass, $btm['relation']);
                    if ($targetModel !== null) {
                        $formRel = ['target' => $targetModel, 'titleColumn' => $btm['titleColumn']];
                    }
                    break;
                }
            }
        }

        if ($editing) {
            if ($formRel === null) {
                return self::errorResponse(404, 'Not Found');
            }
            $found = RecordScope::find($resourceClass, $user, $recordKey, RecordScope::SCOPE_ANY);
            if ($found === null) {
                return self::errorResponse(404, 'Not Found');
            }
            if (! $resourceClass::canUpdate($user, $found)) {
                return self::errorResponse(403, 'This action is unauthorized.');
            }

            return $formRel;
        }

        $filterRel = null;
        foreach ($resourceClass::table(Table::make())->getFilters() as $filter) {
            if ($filter instanceof SelectFilter && $filter->getName() === $name && $filter->hasRelationship()) {
                $filterRel = [
                    'target' => (string) $filter->getRelationshipTarget(),
                    'titleColumn' => $filter->getRelationshipTitleColumn() ?? 'name',
                ];
                break;
            }
        }

        if ($formRel === null && $filterRel === null) {
            return self::errorResponse(404, 'Not Found');
        }

        if ($formRel !== null && $resourceClass::canCreate($user)) {
            return $formRel;
        }

        if ($filterRel !== null && $resourceClass::canViewAny($user)) {
            return $filterRel;
        }

        return self::errorResponse(403, 'This action is unauthorized.');
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @return array{target: string, titleColumn: string}|Response
     */
    private static function actionRelationFor(
        string $resourceClass,
        Authenticatable $user,
        string $fieldName,
        string $actionName,
        string $recordKey,
    ): array|Response {
        if ($actionName === '') {
            return self::errorResponse(404, 'Not Found');
        }

        $actionResult = self::authorizeActionFields($resourceClass, $user, $actionName, $recordKey);
        if ($actionResult instanceof Response) {
            return $actionResult;
        }

        foreach ($actionResult['fields'] as $f) {
            if ($f->getName() === $fieldName && $f->getRelationship() !== null) {
                return $f->getRelationship();
            }
        }

        return self::errorResponse(404, 'Not Found');
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @return array{field: Field, record: string}|Response
     */
    private static function optionsFieldFor(
        string $resourceClass,
        Authenticatable $user,
        string $path,
        string $recordKey,
        string $actionName,
    ): array|Response {
        if ($actionName !== '') {
            $authorized = self::authorizeActionFields($resourceClass, $user, $actionName, $recordKey);
        } else {
            $authorized = self::authorizeFormFields($resourceClass, $user, $recordKey);
        }

        if ($authorized instanceof Response) {
            return $authorized;
        }

        $field = self::fieldAtPath($authorized['fields'], $path);
        if ($field === null) {
            return self::errorResponse(404, 'Not Found');
        }

        return [
            'field' => $field,
            'record' => $authorized['record'],
        ];
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @return array{fields: list<Field>, record: string}|Response
     */
    private static function authorizeFormFields(
        string $resourceClass,
        Authenticatable $user,
        string $recordKey,
    ): array|Response {
        if (! ResourceInspector::hasDeclaredForm($resourceClass)) {
            return self::errorResponse(404, 'Not Found');
        }

        $fields = $resourceClass::form(Form::make())->allFields();

        if ($recordKey !== '') {
            $found = RecordScope::find($resourceClass, $user, $recordKey, RecordScope::SCOPE_ANY);
            if ($found === null) {
                return self::errorResponse(404, 'Not Found');
            }
            if (! $resourceClass::canUpdate($user, $found)) {
                return self::errorResponse(403, 'This action is unauthorized.');
            }

            return ['fields' => $fields, 'record' => $recordKey];
        }

        if (! $resourceClass::canCreate($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        return ['fields' => $fields, 'record' => ''];
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @return array{fields: list<Field>, record: string}|Response
     */
    private static function authorizeActionFields(
        string $resourceClass,
        Authenticatable $user,
        string $actionName,
        string $recordKey,
    ): array|Response {
        [$recordAction, $bulkAction, $headerAction] = self::findExecutableActions($resourceClass, $actionName);
        if ($recordAction === null && $bulkAction === null && $headerAction === null) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $resourceClass::canViewAny($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        if ($recordAction !== null) {
            if ($recordKey === '') {
                return self::errorResponse(404, 'Not Found');
            }
            $found = RecordScope::find($resourceClass, $user, $recordKey, RecordScope::SCOPE_LIVE);
            if ($found === null) {
                return self::errorResponse(404, 'Not Found');
            }
            $canRun = $recordAction->getCanRun();
            if ($canRun === null || ! RecordScope::evalAbility($canRun, $user, $found)) {
                return self::errorResponse(403, 'This action is unauthorized.');
            }

            return [
                'fields' => self::onlyFieldBuilders($recordAction->getFields()),
                'record' => $recordKey,
            ];
        }

        if ($bulkAction !== null) {
            return [
                'fields' => self::onlyFieldBuilders($bulkAction->getFields()),
                'record' => '',
            ];
        }

        $canRun = $headerAction->getCanRun();
        if ($canRun === null || ! RecordScope::evalAbility($canRun, $user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        return [
            'fields' => self::onlyFieldBuilders($headerAction->getFields()),
            'record' => '',
        ];
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @return array{0: ?Action, 1: ?BulkAction, 2: ?HeaderAction}
     */
    private static function findExecutableActions(string $resourceClass, string $actionName): array
    {
        $table = $resourceClass::table(Table::make());

        foreach ($table->getCustomRowActions() as $action) {
            if ($action->getName() === $actionName) {
                return $action->isLink() ? [null, null, null] : [$action, null, null];
            }
        }
        foreach ($resourceClass::headerActions() as $action) {
            if ($action->getName() === $actionName) {
                return $action->isLink() ? [null, null, null] : [$action, null, null];
            }
        }
        foreach ($table->getCustomBulkActions() as $bulk) {
            if ($bulk->getName() === $actionName) {
                return [null, $bulk, null];
            }
        }
        foreach ($table->getHeaderActions() as $header) {
            if ($header->getName() === $actionName) {
                return [null, null, $header];
            }
        }

        return [null, null, null];
    }

    /**
     * @param  list<Field>  $fields
     */
    private static function fieldAtPath(array $fields, string $path): ?Field
    {
        if ($path === '') {
            return null;
        }

        $segments = explode('.', $path);
        $found = null;

        foreach ($segments as $idx => $segment) {
            if ($idx > 0) {
                if (! ($found instanceof Repeater)) {
                    return null;
                }
                $fields = $found->getFields();
            }

            $matched = null;
            foreach ($fields as $f) {
                if ($f->getName() === $segment) {
                    $matched = $f;
                    break;
                }
            }
            if ($matched === null) {
                return null;
            }
            $found = $matched;
        }

        return $found;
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
    private static function parseOptionsRequestBody(Locale $locale, array $rawProps): array
    {
        /** @var array<string, list<string>> $errors */
        $errors = [];
        $allowedKeys = ['record' => true, 'action' => true, 'form' => true, 'item' => true, 'item_index' => true, 'q' => true];

        $keys = array_keys($rawProps);
        sort($keys);
        foreach ($keys as $k) {
            if (! isset($allowedKeys[$k])) {
                $errors[$k][] = I18n::get('options_unknown_field', $locale);
            }
        }

        $form = [];
        if (! array_key_exists('form', $rawProps) || ! ($rawProps['form'] instanceof stdClass)) {
            $errors['form'][] = I18n::get('options_form_required', $locale);
        } else {
            $form = self::objectToAssocArray($rawProps['form']);
        }

        $item = null;
        if (array_key_exists('item', $rawProps)) {
            if (! ($rawProps['item'] instanceof stdClass)) {
                $errors['item'][] = I18n::get('options_item_invalid', $locale);
            } else {
                $item = self::objectToAssocArray($rawProps['item']);
            }
        }

        $itemIndex = [];
        if (array_key_exists('item_index', $rawProps)) {
            $rawIdx = $rawProps['item_index'];
            if (! is_array($rawIdx) || ! array_is_list($rawIdx) || count($rawIdx) < 1 || count($rawIdx) > 2) {
                $errors['item_index'][] = I18n::get('options_item_index_invalid', $locale);
            } else {
                $validIdx = true;
                $parsedIdx = [];
                foreach ($rawIdx as $el) {
                    if (! is_int($el) || $el < 0) {
                        $validIdx = false;
                        break;
                    }
                    $parsedIdx[] = $el;
                }
                if (! $validIdx) {
                    $errors['item_index'][] = I18n::get('options_item_index_invalid', $locale);
                } else {
                    $itemIndex = $parsedIdx;
                }
            }
        }

        $q = '';
        if (array_key_exists('q', $rawProps)) {
            $rawQ = $rawProps['q'];
            if (! is_string($rawQ)) {
                $errors['q'][] = I18n::get('repeater_expected_string', $locale);
            } elseif (mb_strlen($rawQ, 'UTF-8') > ListQueryBuilder::MAX_QUERY_CHARS) {
                $errors['q'][] = I18n::get('search_too_long', $locale);
            } else {
                $q = $rawQ;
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

    /**
     * @param  list<object>  $fields
     * @return list<Field>
     */
    private static function onlyFieldBuilders(array $fields): array
    {
        $out = [];
        foreach ($fields as $f) {
            if ($f instanceof Field) {
                $out[] = $f;
            }
        }

        return $out;
    }

    /**
     * @return array<string, mixed>
     */
    private static function objectToAssocArray(stdClass $obj): array
    {
        $out = [];
        foreach (get_object_vars($obj) as $k => $v) {
            $out[(string) $k] = self::deepConvert($v);
        }

        return $out;
    }

    private static function deepConvert(mixed $val): mixed
    {
        if ($val instanceof stdClass) {
            return self::objectToAssocArray($val);
        }
        if (is_array($val)) {
            $out = [];
            foreach ($val as $k => $v) {
                $out[$k] = self::deepConvert($v);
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
