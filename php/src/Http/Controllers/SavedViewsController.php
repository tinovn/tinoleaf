<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Illuminate\Cache\RateLimiter;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use JsonException;
use stdClass;
use Symfony\Component\HttpFoundation\Response;
use Tinoleaf\Database\ListQueryBuilder;
use Tinoleaf\Database\RecordScope;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Panel;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\FilterQuery;
use Tinoleaf\Schema\FilterRule;
use Tinoleaf\Schema\FilterRuleOp;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Schema\Omit;
use Tinoleaf\Schema\SavedViewsListResponse;
use Tinoleaf\Schema\SavedViewState;
use Tinoleaf\Schema\SortDirection as SchemaSortDirection;
use Tinoleaf\Schema\TabCountsResponse;
use Tinoleaf\Support\I18n;
use Tinoleaf\Support\ValidationText;
use Tinoleaf\Tables\Columns\Column;
use Tinoleaf\Tables\Filters\FilterQueryEvaluator;
use Tinoleaf\Tables\SavedViews;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tables\TablePreferencesManager;

/**
 * Answers `GET {path}/_tab-counts/{resource}`, `GET|POST {path}/_views/{resource}`, and
 * `PATCH|DELETE {path}/_views/{resource}/{id}` (`schema/v1/http-contract.md` §4).
 */
final class SavedViewsController
{
    public const int TAB_COUNTS_RATE_MAX_ATTEMPTS = 60;

    public const int WRITE_RATE_MAX_ATTEMPTS = 20;

    public const int RATE_DECAY_SECONDS = 60;

    public function __construct(
        private readonly RateLimiter $limiter,
    ) {}

    public function tabCounts(Request $request, string $resource): Response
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

        $table = $resourceClass::table(Table::make());
        if (! $table->hasBadgeTabs()) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $resourceClass::canViewAny($user)) {
            return self::errorResponse(403, 'Forbidden');
        }

        $userId = (string) $user->getAuthIdentifier();
        $throttled = $this->checkRateLimit(
            sprintf('tinoleaf:%s:tab-counts:%s', $panel->getId(), $userId),
            self::TAB_COUNTS_RATE_MAX_ATTEMPTS,
        );
        if ($throttled !== null) {
            return $throttled;
        }

        /** @var array<string, int> $counts */
        $counts = [];
        foreach ($table->getTabs() as $tab) {
            if (! $tab->hasBadge()) {
                continue;
            }
            $query = RecordScope::query($resourceClass, $user, RecordScope::SCOPE_LIVE);
            if (! $tab->isAll() && $tab->getQuery() !== null) {
                RecordScope::narrow($query, $tab->getQuery(), $user);
            }
            $counts[$tab->getSlug()] = max(0, $query->count());
        }

        return self::jsonResponse(new TabCountsResponse(counts: $counts));
    }

    public function index(Request $request, string $resource): Response
    {
        $resolved = self::resolveSavedViewsContext($request, $resource);
        if ($resolved instanceof Response) {
            return $resolved;
        }

        [$panel, $user, $userId, $resourceClass, $table] = $resolved;
        $items = SavedViews::listForUser(
            $panel,
            $user,
            $userId,
            $resource,
            $resourceClass::modelClass(),
            $table,
        );

        return self::jsonResponse(new SavedViewsListResponse(items: $items));
    }

    public function store(Request $request, string $resource): Response
    {
        $resolved = self::resolveSavedViewsContext($request, $resource);
        if ($resolved instanceof Response) {
            return $resolved;
        }

        [$panel, $user, $userId, $resourceClass, $table] = $resolved;
        $locale = $panel->getLocale();
        $canShare = $panel->canShareViews($user);

        $rawContent = $request->getContent();
        if (self::peekRequestedIsShared($rawContent) && ! $canShare) {
            return self::errorResponse(403, 'Forbidden');
        }

        $throttled = $this->checkRateLimit(
            sprintf('tinoleaf:%s:saved-views:%s', $panel->getId(), $userId),
            self::WRITE_RATE_MAX_ATTEMPTS,
        );
        if ($throttled !== null) {
            return $throttled;
        }

        $decoded = self::decodeBodyObject($rawContent, $locale);
        if ($decoded instanceof Response) {
            return $decoded;
        }

        $vars = get_object_vars($decoded);
        if (array_key_exists('is_shared', $vars) && $vars['is_shared'] === true && ! $canShare) {
            return self::errorResponse(403, 'Forbidden');
        }

        foreach (array_keys($vars) as $key) {
            if (! in_array($key, ['name', 'is_shared', 'state'], true)) {
                return ValidationText::response($locale, [
                    'body' => [I18n::get('saved_view_invalid_payload', $locale)],
                ]);
            }
        }

        $isShared = false;
        if (array_key_exists('is_shared', $vars)) {
            if (! is_bool($vars['is_shared'])) {
                return ValidationText::response($locale, [
                    'is_shared' => [I18n::get('saved_view_invalid_payload', $locale)],
                ]);
            }
            $isShared = $vars['is_shared'];
        }

        $name = self::validateName($vars['name'] ?? null, $locale);
        if ($name instanceof Response) {
            return $name;
        }

        if (! array_key_exists('state', $vars) || ! ($vars['state'] instanceof stdClass)) {
            return ValidationText::response($locale, [
                'state' => [I18n::get('saved_view_invalid_payload', $locale)],
            ]);
        }

        $state = self::validateState($panel, $user, $resourceClass, $table, $vars['state'], $locale);
        if ($state instanceof Response) {
            return $state;
        }

        if (SavedViews::countForOwner($panel->getId(), $resource, $userId) >= SavedViews::MAX_VIEWS_PER_USER_RESOURCE) {
            return ValidationText::response($locale, [
                'name' => [I18n::get('saved_view_limit_reached', $locale)],
            ]);
        }
        if ($isShared && SavedViews::countShared($panel->getId(), $resource) >= SavedViews::MAX_SHARED_VIEWS_PER_RESOURCE) {
            return ValidationText::response($locale, [
                'name' => [I18n::get('saved_view_limit_reached', $locale)],
            ]);
        }

        $row = SavedViews::insertView($panel->getId(), $resource, $userId, $name, $isShared, $state);
        $item = SavedViews::toItem($panel, $user, $userId, $canShare, $resourceClass::modelClass(), $table, $row);

        return self::jsonResponse($item, 201);
    }

    public function update(Request $request, string $resource, string $id): Response
    {
        $resolved = self::resolveSavedViewsContext($request, $resource);
        if ($resolved instanceof Response) {
            return $resolved;
        }

        [$panel, $user, $userId, $resourceClass, $table] = $resolved;
        $locale = $panel->getLocale();

        $parsedId = self::parseViewId($id);
        if ($parsedId === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $stored = SavedViews::findInResource($panel->getId(), $resource, $parsedId);
        if ($stored === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $storedShared = (bool) ($stored->is_shared ?? false);
        $storedOwner = (string) ($stored->owner_id ?? '');

        // Another user's personal shortcut is completely invisible (404, even for panel admins).
        if (! $storedShared && $storedOwner !== $userId) {
            return self::errorResponse(404, 'Not Found');
        }

        $canShare = $panel->canShareViews($user);
        if ($storedShared && ! $canShare) {
            return self::errorResponse(403, 'Forbidden');
        }

        $rawContent = $request->getContent();
        if (self::peekRequestedIsShared($rawContent) && ! $canShare) {
            return self::errorResponse(403, 'Forbidden');
        }

        $throttled = $this->checkRateLimit(
            sprintf('tinoleaf:%s:saved-views:%s', $panel->getId(), $userId),
            self::WRITE_RATE_MAX_ATTEMPTS,
        );
        if ($throttled !== null) {
            return $throttled;
        }

        $decoded = self::decodeBodyObject($rawContent, $locale);
        if ($decoded instanceof Response) {
            return $decoded;
        }

        $vars = get_object_vars($decoded);
        if (array_key_exists('is_shared', $vars) && $vars['is_shared'] === true && ! $canShare) {
            return self::errorResponse(403, 'Forbidden');
        }

        foreach (array_keys($vars) as $key) {
            if (! in_array($key, ['name', 'is_shared', 'state', 'position'], true)) {
                return ValidationText::response($locale, [
                    'body' => [I18n::get('saved_view_invalid_payload', $locale)],
                ]);
            }
        }

        $nextName = (string) ($stored->name ?? '');
        if (array_key_exists('name', $vars)) {
            $validatedName = self::validateName($vars['name'], $locale);
            if ($validatedName instanceof Response) {
                return $validatedName;
            }
            $nextName = $validatedName;
        }

        $nextShared = $storedShared;
        if (array_key_exists('is_shared', $vars)) {
            if (! is_bool($vars['is_shared'])) {
                return ValidationText::response($locale, [
                    'is_shared' => [I18n::get('saved_view_invalid_payload', $locale)],
                ]);
            }
            $nextShared = $vars['is_shared'];
        }

        if ($nextShared && ! $storedShared) {
            if (SavedViews::countShared($panel->getId(), $resource) >= SavedViews::MAX_SHARED_VIEWS_PER_RESOURCE) {
                return ValidationText::response($locale, [
                    'is_shared' => [I18n::get('saved_view_limit_reached', $locale)],
                ]);
            }
        }

        $nextStateJson = (string) ($stored->state ?? '{}');
        if (array_key_exists('state', $vars)) {
            if (! ($vars['state'] instanceof stdClass)) {
                return ValidationText::response($locale, [
                    'state' => [I18n::get('saved_view_invalid_payload', $locale)],
                ]);
            }
            $validatedState = self::validateState($panel, $user, $resourceClass, $table, $vars['state'], $locale);
            if ($validatedState instanceof Response) {
                return $validatedState;
            }
            $nextStateJson = Json::encode($validatedState);
        }

        $nextPosition = (int) ($stored->position ?? 0);
        if (array_key_exists('position', $vars)) {
            if (! is_int($vars['position']) || $vars['position'] < 0 || $vars['position'] > 10_000) {
                return ValidationText::response($locale, [
                    'position' => [I18n::get('saved_view_invalid_payload', $locale)],
                ]);
            }
            $nextPosition = $vars['position'];
        }

        $updated = SavedViews::updateView((int) $stored->id, $nextName, $nextShared, $nextStateJson, $nextPosition);
        $item = SavedViews::toItem($panel, $user, $userId, $canShare, $resourceClass::modelClass(), $table, $updated);

        return self::jsonResponse($item);
    }

    public function destroy(Request $request, string $resource, string $id): Response
    {
        $resolved = self::resolveSavedViewsContext($request, $resource);
        if ($resolved instanceof Response) {
            return $resolved;
        }

        [$panel, $user, $userId] = $resolved;

        $parsedId = self::parseViewId($id);
        if ($parsedId === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $stored = SavedViews::findInResource($panel->getId(), $resource, $parsedId);
        if ($stored === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $storedShared = (bool) ($stored->is_shared ?? false);
        $storedOwner = (string) ($stored->owner_id ?? '');

        if (! $storedShared && $storedOwner !== $userId) {
            return self::errorResponse(404, 'Not Found');
        }

        if ($storedShared && ! $panel->canShareViews($user)) {
            return self::errorResponse(403, 'Forbidden');
        }

        SavedViews::deleteView((int) $stored->id);

        return new Response('', 204);
    }

    /**
     * @return array{0: Panel, 1: Authenticatable, 2: string, 3: class-string<\Tinoleaf\Resource>, 4: Table}|Response
     */
    private static function resolveSavedViewsContext(Request $request, string $resource): array|Response
    {
        $panel = $request->attributes->get(PanelAccess::ATTR_PANEL);
        $user = $request->attributes->get(PanelAccess::ATTR_USER);

        if (! $panel instanceof Panel || ! $user instanceof Authenticatable) {
            return self::errorResponse(401, 'Unauthenticated.');
        }

        if (! $panel->hasSavedViews()) {
            return self::errorResponse(404, 'Not Found');
        }

        $resourceClass = $panel->findResource($resource);
        if ($resourceClass === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $table = $resourceClass::table(Table::make());
        if (! $table->hasSavedViews()) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $resourceClass::canViewAny($user)) {
            return self::errorResponse(403, 'Forbidden');
        }

        return [$panel, $user, (string) $user->getAuthIdentifier(), $resourceClass, $table];
    }

    private function checkRateLimit(string $rateKey, int $maxAttempts): ?Response
    {
        $hits = $this->limiter->increment($rateKey, self::RATE_DECAY_SECONDS);
        if ($hits <= $maxAttempts) {
            return null;
        }

        $retryAfter = max(1, $this->limiter->availableIn($rateKey));

        return new Response(
            Json::encode(new SchemaError(message: 'Too Many Attempts.')),
            429,
            [
                'Content-Type' => 'application/json',
                'Retry-After' => (string) $retryAfter,
            ],
        );
    }

    private static function parseViewId(string $raw): ?int
    {
        if ($raw === '' || (strlen($raw) > 1 && $raw[0] === '0') || preg_match('/\A[1-9][0-9]*\z/', $raw) !== 1) {
            return null;
        }

        $val = (int) $raw;

        return $val > 0 ? $val : null;
    }

    private static function peekRequestedIsShared(string $rawContent): bool
    {
        if ($rawContent === '' || strlen($rawContent) > SavedViews::MAX_BODY_BYTES) {
            return false;
        }
        $decoded = json_decode($rawContent, false, 16);
        if (! ($decoded instanceof stdClass)) {
            return false;
        }
        $vars = get_object_vars($decoded);

        return array_key_exists('is_shared', $vars) && $vars['is_shared'] === true;
    }

    private static function decodeBodyObject(string $rawContent, Locale $locale): stdClass|Response
    {
        if (strlen($rawContent) > SavedViews::MAX_BODY_BYTES) {
            return ValidationText::response($locale, [
                'body' => [I18n::get('saved_view_body_too_large', $locale)],
            ]);
        }

        try {
            $decoded = json_decode($rawContent, false, 32, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            return ValidationText::response($locale, [
                'body' => [I18n::get('saved_view_invalid_payload', $locale)],
            ]);
        }

        if (! ($decoded instanceof stdClass)) {
            return ValidationText::response($locale, [
                'body' => [I18n::get('saved_view_invalid_payload', $locale)],
            ]);
        }

        return $decoded;
    }

    private static function validateName(mixed $raw, Locale $locale): string|Response
    {
        if (! is_string($raw)) {
            return ValidationText::response($locale, [
                'name' => [I18n::get('saved_view_name_required', $locale)],
            ]);
        }

        $trimmed = mb_trim($raw);
        $len = mb_strlen($trimmed, 'UTF-8');
        if ($len < 1 || $len > SavedViews::MAX_NAME_CHARS) {
            return ValidationText::response($locale, [
                'name' => [I18n::get('saved_view_name_required', $locale)],
            ]);
        }

        return $trimmed;
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    private static function validateState(
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        Table $table,
        stdClass $stateObj,
        Locale $locale,
    ): SavedViewState|Response {
        $vars = get_object_vars($stateObj);
        foreach (array_keys($vars) as $key) {
            if (! in_array($key, ['tab', 'q', 'filters', 'rules', 'sort', 'dir', 'column_order', 'hidden_columns'], true)) {
                return ValidationText::response($locale, [
                    'state' => [I18n::get('saved_view_invalid_payload', $locale)],
                ]);
            }
        }

        $tab = null;
        if (array_key_exists('tab', $vars) && $vars['tab'] !== null) {
            if (! is_string($vars['tab'])) {
                return ValidationText::response($locale, [
                    'tab' => [I18n::get('unknown_tab', $locale)],
                ]);
            }
            if ($vars['tab'] !== '') {
                if ($table->findTab($vars['tab']) === null) {
                    return ValidationText::response($locale, [
                        'tab' => [I18n::get('unknown_tab', $locale)],
                    ]);
                }
                $tab = $vars['tab'];
            }
        }

        $q = null;
        if (array_key_exists('q', $vars) && $vars['q'] !== null) {
            if (! is_string($vars['q'])) {
                return ValidationText::response($locale, [
                    'q' => [I18n::get('saved_view_invalid_payload', $locale)],
                ]);
            }
            if (mb_strlen($vars['q'], 'UTF-8') > ListQueryBuilder::MAX_QUERY_CHARS) {
                return ValidationText::response($locale, [
                    'q' => [I18n::get('search_too_long', $locale)],
                ]);
            }
            $trimmedQ = mb_trim($vars['q']);
            if ($trimmedQ !== '') {
                $q = $trimmedQ;
            }
        }

        $probeQuery = RecordScope::query($resourceClass, $user, RecordScope::SCOPE_LIVE);
        $prototype = $probeQuery->getModel();
        /** @var class-string<Model> $modelClass */
        $modelClass = $prototype::class;

        /** @var array<string, string> $filters */
        $filters = [];
        if (array_key_exists('filters', $vars) && $vars['filters'] !== null) {
            if (! ($vars['filters'] instanceof stdClass)) {
                return ValidationText::response($locale, [
                    'filters' => [I18n::get('saved_view_invalid_payload', $locale)],
                ]);
            }
            foreach (get_object_vars($vars['filters']) as $name => $val) {
                $filterName = (string) $name;
                if ($val === null) {
                    continue;
                }
                if (! is_string($val)) {
                    return ValidationText::response($locale, [
                        'filter.'.$filterName => [I18n::get('unknown_filter', $locale)],
                    ]);
                }
                if ($val === '') {
                    continue;
                }
                if (mb_strlen($val, 'UTF-8') > 200) {
                    return ValidationText::response($locale, [
                        'filter.'.$filterName => [I18n::get('unknown_filter', $locale)],
                    ]);
                }
                $valid = ListQueryBuilder::validateFilterValueForSavedView(
                    $probeQuery,
                    $table,
                    $prototype,
                    $modelClass,
                    $filterName,
                    $val,
                    $panel->getTimezone(),
                );
                if ($valid === false) {
                    return ValidationText::response($locale, [
                        'filter.'.$filterName => [I18n::get('unknown_filter', $locale)],
                    ]);
                }
                if ($valid === true) {
                    $filters[$filterName] = $val;
                }
            }
        }

        $rules = null;
        if (array_key_exists('rules', $vars) && $vars['rules'] !== null) {
            if (! ($vars['rules'] instanceof stdClass)) {
                return ValidationText::response($locale, [
                    'rules' => [I18n::get('invalid_filter_rules', $locale)],
                ]);
            }
            $encodedRules = json_encode(
                $vars['rules'],
                JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR,
            );
            if (strlen($encodedRules) > FilterQueryEvaluator::MAX_RULES_BYTES) {
                return ValidationText::response($locale, [
                    'rules' => [I18n::get('invalid_filter_rules', $locale)],
                ]);
            }
            $probeReq = Request::create('/', 'GET', ['rules' => $encodedRules]);
            $ok = FilterQueryEvaluator::applyRules(
                clone $probeQuery,
                $panel,
                $user,
                $prototype,
                $modelClass,
                $table,
                $probeReq,
                $panel->getTimezone(),
            );
            if (! $ok) {
                return ValidationText::response($locale, [
                    'rules' => [I18n::get('invalid_filter_rules', $locale)],
                ]);
            }
            $rules = self::parseValidatedFilterQuery($vars['rules']);
            if ($rules === null) {
                return ValidationText::response($locale, [
                    'rules' => [I18n::get('invalid_filter_rules', $locale)],
                ]);
            }
        }

        $sort = null;
        if (array_key_exists('sort', $vars) && $vars['sort'] !== null) {
            if (! is_string($vars['sort'])) {
                return ValidationText::response($locale, [
                    'sort' => [I18n::get('unknown_sort', $locale)],
                ]);
            }
            if ($vars['sort'] !== '') {
                [$resolvedName, $relCol] = ListQueryBuilder::findSortableColumnForSavedView($table, $vars['sort']);
                if ($resolvedName === null) {
                    return ValidationText::response($locale, [
                        'sort' => [I18n::get('unknown_sort', $locale)],
                    ]);
                }
                if ($relCol instanceof Column && $relCol->getRelationship() !== null) {
                    $targetRes = RecordScope::resolveTargetResource($panel, $modelClass, $relCol->getRelationship()->target);
                    if ($targetRes === null || ! $targetRes::canViewAny($user)) {
                        return ValidationText::response($locale, [
                            'sort' => [I18n::get('unknown_sort', $locale)],
                        ]);
                    }
                }
                $sort = $resolvedName;
            }
        }

        $dir = null;
        if (array_key_exists('dir', $vars) && $vars['dir'] !== null) {
            if (! is_string($vars['dir'])) {
                return ValidationText::response($locale, [
                    'dir' => [I18n::get('unknown_direction', $locale)],
                ]);
            }
            if ($vars['dir'] !== '') {
                $dir = SchemaSortDirection::tryFrom($vars['dir']);
                if ($dir === null) {
                    return ValidationText::response($locale, [
                        'dir' => [I18n::get('unknown_direction', $locale)],
                    ]);
                }
            }
        }

        $declared = $table->declaredColumnNames();
        $declaredSet = array_fill_keys($declared, true);
        $lockedSet = array_fill_keys($table->resolvedLockedColumns(), true);

        /** @var list<string> $columnOrder */
        $columnOrder = [];
        if (array_key_exists('column_order', $vars) && $vars['column_order'] !== null) {
            $parsedOrder = self::parseColumnList($vars['column_order'], 'column_order', $declaredSet, null, $locale);
            if ($parsedOrder instanceof Response) {
                return $parsedOrder;
            }
            $columnOrder = $parsedOrder;
        }

        /** @var list<string> $hiddenColumns */
        $hiddenColumns = [];
        if (array_key_exists('hidden_columns', $vars) && $vars['hidden_columns'] !== null) {
            $parsedHidden = self::parseColumnList($vars['hidden_columns'], 'hidden_columns', $declaredSet, $lockedSet, $locale);
            if ($parsedHidden instanceof Response) {
                return $parsedHidden;
            }
            if ($declared !== [] && count($parsedHidden) >= count($declared)) {
                return ValidationText::response($locale, [
                    'hidden_columns' => [I18n::get('table_pref_locked_column', $locale)],
                ]);
            }
            $hiddenColumns = $parsedHidden;
        }

        return new SavedViewState(
            tab: $tab,
            q: $q,
            filters: $filters,
            rules: $rules,
            sort: $sort,
            dir: $dir,
            column_order: $columnOrder,
            hidden_columns: $hiddenColumns,
        );
    }

    private static function parseValidatedFilterQuery(stdClass $obj): ?FilterQuery
    {
        $top = get_object_vars($obj);
        $matchRaw = $top['match'] ?? null;
        $rulesRaw = $top['rules'] ?? null;
        if (($matchRaw !== 'all' && $matchRaw !== 'any') || ! is_array($rulesRaw)) {
            return null;
        }
        $match = $matchRaw;

        /** @var list<FilterRule> $rules */
        $rules = [];
        foreach ($rulesRaw as $r) {
            if (! ($r instanceof stdClass)) {
                return null;
            }
            $rv = get_object_vars($r);
            $field = $rv['field'] ?? null;
            $opRaw = $rv['op'] ?? null;
            if (! is_string($field) || ! is_string($opRaw)) {
                return null;
            }
            $op = FilterRuleOp::tryFrom($opRaw);
            if ($op === null) {
                return null;
            }
            /** @var bool|int|float|string|null $val */
            $val = $rv['value'] ?? null;
            /** @var bool|int|float|string|null $valTo */
            $valTo = $rv['value_to'] ?? null;
            $rules[] = new FilterRule(
                field: $field,
                op: $op,
                value: $val ?? Omit::Value,
                value_to: $valTo ?? Omit::Value,
            );
        }

        return new FilterQuery(match: $match, rules: $rules);
    }

    /**
     * @param  array<string, true>  $declared
     * @param  ?array<string, true>  $locked
     * @return list<string>|Response
     */
    private static function parseColumnList(
        mixed $value,
        string $field,
        array $declared,
        ?array $locked,
        Locale $locale,
    ): array|Response {
        if (! is_array($value) || ! array_is_list($value)) {
            return ValidationText::response($locale, [
                $field => [I18n::get('table_pref_invalid_payload', $locale)],
            ]);
        }

        if (count($value) > TablePreferencesManager::MAX_COLUMNS) {
            return ValidationText::response($locale, [
                $field => [I18n::get('table_pref_too_many_columns', $locale)],
            ]);
        }

        $seen = [];
        /** @var list<string> $out */
        $out = [];
        foreach ($value as $item) {
            if (! is_string($item)) {
                return ValidationText::response($locale, [
                    $field => [I18n::get('table_pref_invalid_payload', $locale)],
                ]);
            }
            if (isset($seen[$item])) {
                return ValidationText::response($locale, [
                    $field => [I18n::get('table_pref_duplicate_column', $locale)],
                ]);
            }
            $seen[$item] = true;

            if (! isset($declared[$item])) {
                return ValidationText::response($locale, [
                    $field => [I18n::get('table_pref_unknown_column', $locale)],
                ]);
            }
            if ($locked !== null && isset($locked[$item])) {
                return ValidationText::response($locale, [
                    $field => [I18n::get('table_pref_locked_column', $locale)],
                ]);
            }

            $out[] = $item;
        }

        return $out;
    }

    private static function jsonResponse(object $dto, int $status = 200): Response
    {
        return new Response(
            Json::encode($dto),
            $status,
            ['Content-Type' => 'application/json'],
        );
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
