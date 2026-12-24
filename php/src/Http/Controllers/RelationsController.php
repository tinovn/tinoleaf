<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Closure;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;
use Tinoleaf\Check\ResourceInspector;
use Tinoleaf\Contracts\UploadStorageContract;
use Tinoleaf\Database\ListQueryBuilder;
use Tinoleaf\Database\RecordConflictException;
use Tinoleaf\Database\RecordScope;
use Tinoleaf\Database\RecordWriter;
use Tinoleaf\Database\ReorderRunner;
use Tinoleaf\Database\RowProjector;
use Tinoleaf\Forms\Components\FileUpload;
use Tinoleaf\Forms\Form;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Panel;
use Tinoleaf\Relations\BelongsToManyRelation;
use Tinoleaf\Relations\HasManyRelation;
use Tinoleaf\Relations\RelationManager;
use Tinoleaf\Resource;
use Tinoleaf\Schema\ActionResult;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\Notification;
use Tinoleaf\Schema\NotificationStatus;
use Tinoleaf\Schema\Options;
use Tinoleaf\Schema\RelationKind;
use Tinoleaf\Search\Search;
use Tinoleaf\Support\I18n;
use Tinoleaf\Support\KeyParser;
use Tinoleaf\Support\ValidationText;
use Tinoleaf\Support\Values;
use Tinoleaf\Tables\Table;

/**
 * Answers all 8 `/_relations/{resource}/{parent}/{relation}/...` endpoints (`http-contract.md` §4),
 * enforcing strict "parent first, then child" authorization ordering (`403` before `422`) and
 * `ChildResource::query($user)` intersection to prevent cross-parent IDOR.
 */
final class RelationsController
{
    public const int MAX_ATTACH_OPTIONS = 50;

    public const int MAX_DETACH_IDS = 100;

    /**
     * `GET {path}/_relations/{resource}/{parent}/{relation}/_rows`
     */
    public function rows(Request $request, string $resource, string $parent, string $relation): Response
    {
        $ctx = self::resolveContext($request, $resource, $parent, $relation, neededKind: null, requiresParentUpdate: false);
        if ($ctx instanceof Response) {
            return $ctx;
        }

        $panel = $ctx['panel'];
        $user = $ctx['user'];
        $parentRecord = $ctx['parentRecord'];
        $rel = $ctx['relation'];
        $childClass = $ctx['childClass'];
        $relTable = $rel->buildTable($childClass::table(Table::make()));

        if ($rel instanceof BelongsToManyRelation) {
            $btm = self::resolveBelongsToMany($parentRecord, $rel->getEloquentRelation());
            if ($btm === null) {
                return self::errorResponse(404, 'Not Found');
            }
            $narrow = self::belongsToManyNarrower($btm);
        } elseif ($rel instanceof HasManyRelation) {
            $narrow = self::ofParentNarrower($childClass, $rel->getForeignKey(), $parentRecord->getKey());
            if ($narrow === null) {
                return self::errorResponse(404, 'Not Found');
            }
        } else {
            return self::errorResponse(404, 'Not Found');
        }

        $query = ListQueryBuilder::build($request, $panel, $user, $childClass, $relTable, $narrow);
        if ($query instanceof Response) {
            return $query;
        }

        $summaryQuery = clone $query;
        $perPage = ListQueryBuilder::pageSize($request->query('per_page'), $relTable->getExplicitPerPage());
        $paginator = $query->paginate($perPage);
        $summaries = $paginator->total() > 0 ? RowProjector::summarize($summaryQuery, $relTable) : [];
        $hasEditForm = ($rel instanceof HasManyRelation) && self::resolveRelationForm($rel) !== null;
        $projected = RowProjector::project(
            $panel,
            $user,
            $childClass,
            $paginator->items(),
            $relTable,
            emitVersionOnUpdate: $hasEditForm,
        );
        $rows = RowProjector::toRows($paginator, $projected, $summaries);

        return new Response(
            Json::encode($rows),
            200,
            ['Content-Type' => 'application/json'],
        );
    }

    /**
     * `POST {path}/_relations/{resource}/{parent}/{relation}/_records` (`has_many`)
     */
    public function store(Request $request, string $resource, string $parent, string $relation): Response
    {
        $ctx = self::resolveContext($request, $resource, $parent, $relation, RelationKind::HasMany, requiresParentUpdate: true);
        if ($ctx instanceof Response) {
            return $ctx;
        }

        $rel = $ctx['relation'];
        if (! ($rel instanceof HasManyRelation)) {
            return self::errorResponse(404, 'Not Found');
        }

        $relForm = self::resolveRelationForm($rel);
        if ($relForm === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $childClass = $ctx['childClass'];
        $user = $ctx['user'];
        if (! $childClass::canCreate($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $fkCol = $rel->getForeignKey();
        $fkVal = self::resolveForeignKeyValue($childClass, $fkCol, $ctx['parentRecord']->getKey());
        if ($fkVal === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $rules = self::stripForeignKeyRules($childClass::createRules(), $fkCol);

        return RecordWriter::createWithForm(
            request: $request,
            panel: $ctx['panel'],
            user: $user,
            resourceClass: $childClass,
            form: $relForm,
            forcedAttributes: [$fkCol => $fkVal],
            rulesOverride: $rules,
        );
    }

    /**
     * `PATCH {path}/_relations/{resource}/{parent}/{relation}/_records/{key}` (`has_many`)
     */
    public function update(Request $request, string $resource, string $parent, string $relation, string $key): Response
    {
        $ctx = self::resolveContext($request, $resource, $parent, $relation, RelationKind::HasMany, requiresParentUpdate: true);
        if ($ctx instanceof Response) {
            return $ctx;
        }

        $rel = $ctx['relation'];
        if (! ($rel instanceof HasManyRelation)) {
            return self::errorResponse(404, 'Not Found');
        }

        $relForm = self::resolveRelationForm($rel);
        if ($relForm === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $childClass = $ctx['childClass'];
        $user = $ctx['user'];
        $fkCol = $rel->getForeignKey();
        $fkVal = self::resolveForeignKeyValue($childClass, $fkCol, $ctx['parentRecord']->getKey());
        if ($fkVal === null) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $childClass::conflictCheck()) {
            $childRecord = self::findChildOfParent($childClass, $user, $fkCol, $fkVal, $key, RecordScope::SCOPE_ANY);
            if ($childRecord === null) {
                return self::errorResponse(404, 'Not Found');
            }

            if (! $childClass::canUpdate($user, $childRecord) || RecordScope::isTrashed($childClass, $childRecord)) {
                return self::errorResponse(403, 'This action is unauthorized.');
            }

            $rules = self::stripForeignKeyRules($childClass::updateRules($childRecord), $fkCol);

            return RecordWriter::updateWithForm(
                request: $request,
                panel: $ctx['panel'],
                user: $user,
                resourceClass: $childClass,
                record: $childRecord,
                form: $relForm,
                forcedAttributes: [$fkCol => $fkVal],
                rulesOverride: $rules,
            );
        }

        $childModelClass = $childClass::modelClass();
        if ($childModelClass === '' || ! class_exists($childModelClass)) {
            return self::errorResponse(404, 'Not Found');
        }

        $conn = (new $childModelClass)->getConnectionName();

        try {
            /** @var array{response: Response, commitHooks: list<Closure(): void>} $txOut */
            $txOut = DB::connection($conn)->transaction(
                static function () use ($request, $ctx, $childClass, $user, $fkCol, $fkVal, $key, $relForm): array {
                    $lockedChild = self::findChildOfParent(
                        $childClass,
                        $user,
                        $fkCol,
                        $fkVal,
                        $key,
                        RecordScope::SCOPE_ANY,
                        lockForUpdate: true,
                    );
                    if ($lockedChild === null) {
                        throw RecordConflictException::abort(self::errorResponse(404, 'Not Found'));
                    }

                    if (! $childClass::canUpdate($user, $lockedChild) || RecordScope::isTrashed($childClass, $lockedChild)) {
                        throw RecordConflictException::abort(self::errorResponse(403, 'This action is unauthorized.'));
                    }

                    $rules = self::stripForeignKeyRules($childClass::updateRules($lockedChild), $fkCol);

                    return RecordWriter::updateWithFormInTransaction(
                        request: $request,
                        panel: $ctx['panel'],
                        user: $user,
                        resourceClass: $childClass,
                        record: $lockedChild,
                        form: $relForm,
                        forcedAttributes: [$fkCol => $fkVal],
                        rulesOverride: $rules,
                    );
                },
            );
        } catch (RecordConflictException $e) {
            return $e->response;
        }

        foreach ($txOut['commitHooks'] as $hook) {
            $hook();
        }

        return $txOut['response'];
    }

    /**
     * `DELETE {path}/_relations/{resource}/{parent}/{relation}/_records/{key}` (`has_many`)
     */
    public function destroy(Request $request, string $resource, string $parent, string $relation, string $key): Response
    {
        $ctx = self::resolveContext($request, $resource, $parent, $relation, RelationKind::HasMany, requiresParentUpdate: true);
        if ($ctx instanceof Response) {
            return $ctx;
        }

        $rel = $ctx['relation'];
        if (! ($rel instanceof HasManyRelation)) {
            return self::errorResponse(404, 'Not Found');
        }

        $childClass = $ctx['childClass'];
        $user = $ctx['user'];
        $fkCol = $rel->getForeignKey();
        $fkVal = self::resolveForeignKeyValue($childClass, $fkCol, $ctx['parentRecord']->getKey());
        if ($fkVal === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $childRecord = self::findChildOfParent($childClass, $user, $fkCol, $fkVal, $key, RecordScope::SCOPE_LIVE);
        if ($childRecord === null) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $childClass::canDelete($user, $childRecord)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $isPermanent = $childClass::softDeleteColumn() === null;
        $uploadFields = $isPermanent ? self::collectUploadFields($childClass) : [];
        $conn = $childRecord->getConnectionName();

        DB::connection($conn)->transaction(static function () use ($childClass, $childRecord, $user): void {
            $childClass::deleteRecord($childRecord, $user);
        });

        if ($isPermanent && $uploadFields !== [] && app()->bound(UploadStorageContract::class)) {
            app(UploadStorageContract::class)->purgeRecordFiles(
                $childClass::slug(),
                $childRecord,
                $uploadFields,
            );
        }

        return new Response('', 204);
    }

    /**
     * `POST {path}/_relations/{resource}/{parent}/{relation}/_reorder` (`has_many`)
     */
    public function reorder(Request $request, string $resource, string $parent, string $relation): Response
    {
        $ctx = self::resolveContext($request, $resource, $parent, $relation, RelationKind::HasMany, requiresParentUpdate: true);
        if ($ctx instanceof Response) {
            return $ctx;
        }

        $rel = $ctx['relation'];
        if (! ($rel instanceof HasManyRelation)) {
            return self::errorResponse(404, 'Not Found');
        }

        $childClass = $ctx['childClass'];
        $relTable = $rel->buildTable($childClass::table(Table::make()));
        if (! $relTable->isReorderable()) {
            return self::errorResponse(404, 'Not Found');
        }

        $fkCol = $rel->getForeignKey();
        $fkVal = self::resolveForeignKeyValue($childClass, $fkCol, $ctx['parentRecord']->getKey());
        if ($fkVal === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $user = $ctx['user'];
        $scope = RecordScope::query($childClass, $user, RecordScope::SCOPE_LIVE);
        $childModel = $scope->getModel();
        $scope->where($childModel->qualifyColumn($fkCol), '=', $fkVal);

        return ReorderRunner::runForScope($request, $ctx['panel'], $user, $childClass, $relTable, $scope);
    }

    /**
     * `GET {path}/_relations/{resource}/{parent}/{relation}/_attach-options?q=` (`belongs_to_many`)
     */
    public function attachOptions(Request $request, string $resource, string $parent, string $relation): Response
    {
        $ctx = self::resolveContext($request, $resource, $parent, $relation, RelationKind::BelongsToMany, requiresParentUpdate: true);
        if ($ctx instanceof Response) {
            return $ctx;
        }

        $rel = $ctx['relation'];
        if (! ($rel instanceof BelongsToManyRelation)) {
            return self::errorResponse(404, 'Not Found');
        }

        $panel = $ctx['panel'];
        $user = $ctx['user'];
        $childClass = $ctx['childClass'];
        $locale = $panel->getLocale();

        $btm = self::resolveBelongsToMany($ctx['parentRecord'], $rel->getEloquentRelation());
        if ($btm === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $rawQ = $request->query('q');
        if ($rawQ !== null && ! is_string($rawQ)) {
            return ValidationText::response($locale, ['q' => [I18n::get('search_too_long', $locale)]]);
        }

        $q = mb_trim((string) ($rawQ ?? ''));
        if (mb_strlen($q, 'UTF-8') > ListQueryBuilder::MAX_QUERY_CHARS) {
            return ValidationText::response($locale, ['q' => [I18n::get('search_too_long', $locale)]]);
        }

        $titleCol = $rel->getTitleColumn();
        $query = RecordScope::query($childClass, $user, RecordScope::SCOPE_LIVE);
        $childModel = $query->getModel();
        $qualifiedRelatedKey = $btm->getQualifiedRelatedKeyName();
        $qualifiedPivotRelatedKey = $btm->getQualifiedRelatedPivotKeyName();

        $query->whereNotIn(
            $qualifiedRelatedKey,
            $btm->newPivotQuery()
                ->select($qualifiedPivotRelatedKey)
                ->whereNotNull($qualifiedPivotRelatedKey),
        );

        Search::apply($query, $childModel->getTable(), [$titleCol], $q);

        $records = $query
            ->orderBy($childModel->qualifyColumn($titleCol), 'asc')
            ->limit(self::MAX_ATTACH_OPTIONS)
            ->get();

        $choices = [];
        foreach ($records as $rec) {
            $keyStr = Values::key($rec->getKey());
            $labelScalar = Values::scalar($rec->getAttribute($titleCol));
            $choices[] = new Choice(
                value: $keyStr,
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
     * `POST {path}/_relations/{resource}/{parent}/{relation}/_attach` (`belongs_to_many`)
     */
    public function attach(Request $request, string $resource, string $parent, string $relation): Response
    {
        $ctx = self::resolveContext($request, $resource, $parent, $relation, RelationKind::BelongsToMany, requiresParentUpdate: true);
        if ($ctx instanceof Response) {
            return $ctx;
        }

        $rel = $ctx['relation'];
        if (! ($rel instanceof BelongsToManyRelation)) {
            return self::errorResponse(404, 'Not Found');
        }

        $panel = $ctx['panel'];
        $user = $ctx['user'];
        $parentRecord = $ctx['parentRecord'];
        $childClass = $ctx['childClass'];
        $locale = $panel->getLocale();

        $btm = self::resolveBelongsToMany($parentRecord, $rel->getEloquentRelation());
        if ($btm === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $body = RecordWriter::decodeJsonObjectBody($request);
        if ($body === null) {
            return self::errorResponse(400, 'Invalid JSON payload.');
        }

        if (! array_key_exists('id', $body) || ! is_string($body['id']) || trim($body['id']) === '') {
            return ValidationText::response($locale, ['id' => [I18n::get('choice_not_allowed', $locale)]]);
        }

        $targetId = $body['id'];
        $targetRecord = RecordScope::find($childClass, $user, $targetId, RecordScope::SCOPE_LIVE);
        if ($targetRecord === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $relatedKeyName = $btm->getRelatedKeyName();
        $targetKey = $relatedKeyName === $targetRecord->getKeyName()
            ? $targetRecord->getKey()
            : $targetRecord->getAttribute($relatedKeyName);
        $qualifiedPivotRelatedKey = $btm->getQualifiedRelatedPivotKeyName();
        $conn = $parentRecord->getConnectionName();

        DB::connection($conn)->transaction(
            static function () use ($btm, $qualifiedPivotRelatedKey, $targetKey): void {
                $alreadyAttached = $btm->newPivotQuery()
                    ->where($qualifiedPivotRelatedKey, '=', $targetKey)
                    ->exists();

                if (! $alreadyAttached) {
                    $btm->attach([$targetKey]);
                }
            },
        );

        $result = new ActionResult(
            notification: new Notification(
                status: NotificationStatus::Success,
                title: I18n::attachedTitle($locale, $childClass::label()),
            ),
        );

        return new Response(
            Json::encode($result),
            200,
            ['Content-Type' => 'application/json'],
        );
    }

    /**
     * `POST {path}/_relations/{resource}/{parent}/{relation}/_detach` (`belongs_to_many`)
     */
    public function detach(Request $request, string $resource, string $parent, string $relation): Response
    {
        $ctx = self::resolveContext($request, $resource, $parent, $relation, RelationKind::BelongsToMany, requiresParentUpdate: true);
        if ($ctx instanceof Response) {
            return $ctx;
        }

        $rel = $ctx['relation'];
        if (! ($rel instanceof BelongsToManyRelation)) {
            return self::errorResponse(404, 'Not Found');
        }

        $panel = $ctx['panel'];
        $user = $ctx['user'];
        $parentRecord = $ctx['parentRecord'];
        $childClass = $ctx['childClass'];
        $locale = $panel->getLocale();

        $btm = self::resolveBelongsToMany($parentRecord, $rel->getEloquentRelation());
        if ($btm === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $body = RecordWriter::decodeJsonObjectBody($request);
        if ($body === null) {
            return self::errorResponse(400, 'Invalid JSON payload.');
        }

        if (! array_key_exists('ids', $body) || ! is_array($body['ids']) || ($body['ids'] !== [] && ! array_is_list($body['ids']))) {
            return ValidationText::response($locale, ['ids' => [I18n::get('ids_count', $locale)]]);
        }

        $uniqueIds = [];
        $seen = [];
        foreach ($body['ids'] as $item) {
            if (! is_string($item)) {
                return ValidationText::response($locale, ['ids' => [I18n::get('ids_count', $locale)]]);
            }
            if (! isset($seen[$item])) {
                $seen[$item] = true;
                $uniqueIds[] = $item;
            }
        }

        if (count($uniqueIds) < 1 || count($uniqueIds) > self::MAX_DETACH_IDS) {
            return ValidationText::response($locale, ['ids' => [I18n::get('ids_count', $locale)]]);
        }

        $foundBatch = RecordScope::findBatch($childClass, $user, $uniqueIds, RecordScope::SCOPE_ANY);
        if ($foundBatch === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $relatedKeyName = $btm->getRelatedKeyName();
        $detachKeys = [];
        foreach ($foundBatch as $childRec) {
            $detachKeys[] = $relatedKeyName === $childRec->getKeyName()
                ? $childRec->getKey()
                : $childRec->getAttribute($relatedKeyName);
        }

        $qualifiedPivotRelatedKey = $btm->getQualifiedRelatedPivotKeyName();
        $joinedRaw = $btm->newPivotQuery()
            ->whereIn($qualifiedPivotRelatedKey, $detachKeys)
            ->pluck($qualifiedPivotRelatedKey)
            ->all();

        $joinedSet = [];
        foreach ($joinedRaw as $rawJoinedKey) {
            $joinedSet[Values::key($rawJoinedKey)] = true;
        }

        foreach ($detachKeys as $detachKey) {
            if (! isset($joinedSet[Values::key($detachKey)])) {
                return self::errorResponse(404, 'Not Found');
            }
        }

        $conn = $parentRecord->getConnectionName();
        DB::connection($conn)->transaction(
            static function () use ($btm, $detachKeys): void {
                $btm->detach($detachKeys);
            },
        );

        $result = new ActionResult(
            notification: new Notification(
                status: NotificationStatus::Success,
                title: I18n::detachedTitle($locale, count($uniqueIds), $childClass::label()),
            ),
        );

        return new Response(
            Json::encode($result),
            200,
            ['Content-Type' => 'application/json'],
        );
    }

    /**
     * Enforces the mandatory "parent first, then child" security gate:
     * 1. Panel authenticated & authorized (`401`/`403`)
     * 2. Parent resource exists (`404`) + `ParentPolicy::viewAny` (`403`)
     * 3. Parent record in `Parent::query($user)` (`404`) + `ParentPolicy::view($parent)` (`403`)
     * 4. Relation exists on parent & matches `$neededKind` (`404`) + child resource on panel (`404`)
     * 5. `ChildPolicy::viewAny` (`403`)
     * 6. For writes & attach/detach/options/reorder: `ParentPolicy::update($parent)` (`403` before `422`)
     *
     * @return array{
     *     panel: Panel,
     *     user: Authenticatable,
     *     parentResource: class-string<\Tinoleaf\Resource>,
     *     parentRecord: Model,
     *     relation: RelationManager,
     *     childClass: class-string<\Tinoleaf\Resource>
     * }|Response
     */
    private static function resolveContext(
        Request $request,
        string $resourceSlug,
        string $parentKey,
        string $relationName,
        ?RelationKind $neededKind,
        bool $requiresParentUpdate,
    ): array|Response {
        $panel = $request->attributes->get(PanelAccess::ATTR_PANEL);
        $user = $request->attributes->get(PanelAccess::ATTR_USER);

        if (! $panel instanceof Panel || ! $user instanceof Authenticatable) {
            return self::errorResponse(401, 'Unauthenticated.');
        }

        $parentResource = $panel->findResource($resourceSlug);
        if ($parentResource === null) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $parentResource::canViewAny($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $parentRecord = RecordScope::find($parentResource, $user, $parentKey, RecordScope::SCOPE_ANY);
        if ($parentRecord === null) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $parentResource::canView($user, $parentRecord)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $matchedRelation = null;
        foreach ($parentResource::relations() as $candidate) {
            if ($candidate->getName() === $relationName) {
                $matchedRelation = $candidate;
                break;
            }
        }

        if ($matchedRelation === null) {
            return self::errorResponse(404, 'Not Found');
        }

        if ($neededKind !== null && $matchedRelation->getKind() !== $neededKind) {
            return self::errorResponse(404, 'Not Found');
        }

        $childClass = $matchedRelation->getChildResourceClass();
        if (! in_array($childClass, $panel->getResources(), true) || ! is_subclass_of($childClass, Resource::class)) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $childClass::canViewAny($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        if ($requiresParentUpdate && ! $parentResource::canUpdate($user, $parentRecord)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        if ($requiresParentUpdate && RecordScope::isTrashed($parentResource, $parentRecord)) {
            return self::errorResponse(409, I18n::get('parent_trashed', $panel->getLocale()));
        }

        return [
            'panel' => $panel,
            'user' => $user,
            'parentResource' => $parentResource,
            'parentRecord' => $parentRecord,
            'relation' => $matchedRelation,
            'childClass' => $childClass,
        ];
    }

    private static function resolveRelationForm(HasManyRelation $rel): ?Form
    {
        $builder = $rel->getFormBuilder();
        if ($builder === null) {
            return null;
        }

        $built = ($builder)(Form::make());
        if (! ($built instanceof Form) || $built->isEmpty()) {
            return null;
        }

        return $built;
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $childClass
     */
    private static function resolveForeignKeyValue(string $childClass, string $fkCol, mixed $rawParentKey): int|string|null
    {
        if (is_int($rawParentKey)) {
            return $rawParentKey;
        }

        $keyStr = Values::key($rawParentKey);
        $modelClass = $childClass::modelClass();
        if ($modelClass === '' || ! class_exists($modelClass)) {
            return null;
        }

        /** @var Model $prototype */
        $prototype = new $modelClass;
        if ($prototype->hasCast($fkCol, ['int', 'integer'])) {
            return KeyParser::parseInt($keyStr);
        }

        return $keyStr;
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $childClass
     */
    private static function ofParentNarrower(string $childClass, string $fkCol, mixed $rawParentKey): ?Closure
    {
        $fkVal = self::resolveForeignKeyValue($childClass, $fkCol, $rawParentKey);
        if ($fkVal === null) {
            return null;
        }

        return static function (Builder $query) use ($fkCol, $fkVal): Builder {
            $model = $query->getModel();

            return $query->where($model->qualifyColumn($fkCol), '=', $fkVal);
        };
    }

    /**
     * @param  BelongsToMany<Model, Model>  $btm
     */
    private static function belongsToManyNarrower(BelongsToMany $btm): Closure
    {
        $qualifiedRelatedKey = $btm->getQualifiedRelatedKeyName();
        $qualifiedPivotRelatedKey = $btm->getQualifiedRelatedPivotKeyName();

        return static function (Builder $query) use ($btm, $qualifiedRelatedKey, $qualifiedPivotRelatedKey): Builder {
            return $query->whereIn(
                $qualifiedRelatedKey,
                $btm->newPivotQuery()->select($qualifiedPivotRelatedKey),
            );
        };
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $childClass
     */
    private static function findChildOfParent(
        string $childClass,
        Authenticatable $user,
        string $fkCol,
        int|string $fkVal,
        string $rawChildKey,
        string $scope,
        bool $lockForUpdate = false,
    ): ?Model {
        $parsedChildKey = RecordScope::parseKey($childClass, $rawChildKey);
        if ($parsedChildKey === null) {
            return null;
        }

        $query = RecordScope::query($childClass, $user, $scope);
        if ($lockForUpdate) {
            $query->lockForUpdate();
        }
        $childModel = $query->getModel();

        /** @var ?Model $record */
        $record = $query
            ->where($childModel->qualifyColumn($fkCol), '=', $fkVal)
            ->where($childModel->qualifyColumn($childModel->getKeyName()), '=', $parsedChildKey)
            ->first();

        return $record;
    }

    /**
     * @return BelongsToMany<Model, Model>|null
     */
    private static function resolveBelongsToMany(Model $parentRecord, string $eloquentRelation): ?BelongsToMany
    {
        if (! method_exists($parentRecord, $eloquentRelation)) {
            return null;
        }

        $rel = $parentRecord->{$eloquentRelation}();

        return $rel instanceof BelongsToMany ? $rel : null;
    }

    /**
     * Drops validation rules targeting the server-bound parent foreign key so callers omitting or
     * sending arbitrary values for `$fkCol` never trigger a `422` on `$fkCol`.
     *
     * @param  array<string, mixed>  $rules
     * @return array<string, mixed>
     */
    private static function stripForeignKeyRules(array $rules, string $fkCol): array
    {
        unset($rules[$fkCol]);
        foreach (array_keys($rules) as $ruleKey) {
            if (str_starts_with($ruleKey, $fkCol.'.')) {
                unset($rules[$ruleKey]);
            }
        }

        return $rules;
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

    private static function errorResponse(int $status, string $message): Response
    {
        return new Response(
            Json::encode(new SchemaError(message: $message)),
            $status,
            ['Content-Type' => 'application/json'],
        );
    }
}
