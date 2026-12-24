<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use BackedEnum;
use Closure;
use Illuminate\Auth\Access\Response as AccessResponse;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletingScope;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Symfony\Component\HttpFoundation\Response;
use Throwable;
use Tinoleaf\Auth\TwoFactorManager;
use Tinoleaf\Check\ResourceInspector;
use Tinoleaf\Contracts\RecordPageExtrasContract;
use Tinoleaf\Database\RecordScope;
use Tinoleaf\Forms\Form;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Pages\CustomPage;
use Tinoleaf\Panel;
use Tinoleaf\Relations\HasManyRelation;
use Tinoleaf\Resource;
use Tinoleaf\Schema\BuiltinBulkAction;
use Tinoleaf\Schema\BuiltinRowAction;
use Tinoleaf\Schema\BulkActionType;
use Tinoleaf\Schema\Can;
use Tinoleaf\Schema\ClusterNav;
use Tinoleaf\Schema\ClusterSection;
use Tinoleaf\Schema\CustomAction;
use Tinoleaf\Schema\CustomPageBlock;
use Tinoleaf\Schema\CustomPageWidgetGroup;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\GlobalSearchConfig;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\ImageColumn as SchemaImageColumn;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\NavGroup;
use Tinoleaf\Schema\NavItem;
use Tinoleaf\Schema\NotificationsConfig;
use Tinoleaf\Schema\Page;
use Tinoleaf\Schema\PageKind;
use Tinoleaf\Schema\PageMeta;
use Tinoleaf\Schema\PanelLink;
use Tinoleaf\Schema\ProfileCapabilities;
use Tinoleaf\Schema\RelationCan;
use Tinoleaf\Schema\RelationKind;
use Tinoleaf\Schema\RelationManager as SchemaRelationManager;
use Tinoleaf\Schema\RowActionType;
use Tinoleaf\Schema\Table as SchemaTable;
use Tinoleaf\Schema\TextColumn as SchemaTextColumn;
use Tinoleaf\Schema\Widget as SchemaWidget;
use Tinoleaf\Support\I18n;
use Tinoleaf\Support\KeyParser;
use Tinoleaf\Support\UrlRule;
use Tinoleaf\Tables\Columns\ImageColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tinoleaf;
use Tinoleaf\TinoleafManager;
use Tinoleaf\Widgets\TableWidget;
use Tinoleaf\Widgets\Widget;

/**
 * Answers `GET {path}/_schema?page=<page id>` (`$defs/Page`), filtering navigation, clusters, badges,
 * global search, panel switcher, widgets, actions, relations, and page capabilities by the signed-in
 * user's permissions.
 */
final class SchemaPageController
{
    public function __construct(
        private readonly TinoleafManager $manager,
    ) {}

    public function __invoke(Request $request): Response
    {
        $panel = $request->attributes->get(PanelAccess::ATTR_PANEL);
        $user = $request->attributes->get(PanelAccess::ATTR_USER);

        if (! $panel instanceof Panel || ! $user instanceof Authenticatable) {
            return self::errorResponse(401, 'Unauthenticated.');
        }

        $rawPage = $request->query('page') ?? '';
        if (! is_string($rawPage)) {
            return self::errorResponse(404, 'Not Found');
        }

        /** @var array<string, array{visible: bool, item: ?NavItem}> $navCache */
        $navCache = [];
        $locale = $panel->getLocale();
        $segments = $rawPage === '' ? [] : explode('/', $rawPage);

        $pageMeta = null;
        $tableSchema = null;
        $formSchema = null;
        $infolistSchema = null;
        $actions = [];
        $widgets = [];
        $relations = [];
        $profileCaps = null;
        $clusterNav = null;
        $pageDescription = null;
        /** @var list<CustomPageBlock> $customBlocks */
        $customBlocks = [];
        $periodSpec = null;
        $listKpisSpec = null;

        if ($rawPage === '') {
            $pageMeta = new PageMeta(
                kind: PageKind::Dashboard,
                title: I18n::dashboard($locale),
                can: new Can(create: false, update: false, delete: false),
            );
            $widgets = self::visibleWidgets($panel, $user);
            $periodSpec = $panel->getDashboardPeriod()?->toSchema($locale);
        } elseif ($rawPage === 'profile' && $panel->getProfile() !== null) {
            $pageMeta = new PageMeta(
                kind: PageKind::Profile,
                title: I18n::profileTitle($locale),
                can: new Can(create: false, update: false, delete: false),
            );
            $profileCaps = self::buildProfileCapabilities($panel->getProfile(), $user);
        } elseif (count($segments) === 1 || (count($segments) === 2 && $segments[1] === 'create')) {
            $resourceClass = $panel->findResource($segments[0]);
            if ($resourceClass === null) {
                if (count($segments) === 1) {
                    $customPage = $panel->findCustomPage($segments[0]);
                    if ($customPage !== null) {
                        if (! $customPage->allows($user)) {
                            return self::errorResponse(403, 'Forbidden');
                        }

                        $pageMeta = new PageMeta(
                            kind: PageKind::Custom,
                            title: $customPage->getTitle(),
                            can: new Can(create: false, update: false, delete: false),
                        );
                        $rawDesc = $customPage->getDescription();
                        $pageDescription = ($rawDesc !== null && $rawDesc !== '') ? $rawDesc : null;
                        $actions = self::resolveCustomPageHeaderActions($customPage, $user);
                        $customBlocks = self::resolveCustomPageBlocks($panel, $customPage, $user);
                        $clusterNav = self::clusterNavForResource($panel, $user, $customPage->getSlug(), $navCache);
                    } else {
                        $cluster = self::findCluster($panel, $segments[0]);
                        if ($cluster !== null) {
                            [$clusterNav] = self::buildClusterNav($panel, $user, $cluster, $navCache);
                            if ($clusterNav === null) {
                                return self::errorResponse(404, 'Not Found');
                            }

                            $pageMeta = new PageMeta(
                                kind: PageKind::Cluster,
                                title: $cluster['label'],
                                can: new Can(create: false, update: false, delete: false),
                            );
                        } else {
                            return self::errorResponse(404, 'Not Found');
                        }
                    }
                } else {
                    return self::errorResponse(404, 'Not Found');
                }
            } else {
                if (! $resourceClass::canViewAny($user)) {
                    return self::errorResponse(403, 'Forbidden');
                }

                $hasForm = ResourceInspector::hasDeclaredForm($resourceClass);
                $canCreate = $hasForm && $resourceClass::canCreate($user);

                if (count($segments) === 1) {
                    $tableSchema = self::buildListTableSchema($panel, $resourceClass, $user, $canCreate);
                    $listKpisSpec = $resourceClass::listKpis()?->toSchemaForUser($user, $tableSchema);
                    if ($tableSchema->quick_view && ResourceInspector::hasDeclaredInfolist($resourceClass)) {
                        $infolistSchema = $resourceClass::infolist(Infolist::make())->toSchema();
                    }
                    $pageMeta = new PageMeta(
                        kind: PageKind::List,
                        title: $resourceClass::pluralLabel(),
                        can: new Can(
                            create: $canCreate,
                            update: self::tableHasEditAction($tableSchema),
                            delete: self::tableHasDeleteAction($tableSchema),
                        ),
                        resource: $resourceClass::schemaMeta(),
                    );
                } else {
                    if (! $canCreate) {
                        return self::errorResponse(403, 'Forbidden');
                    }

                    $formSchema = $resourceClass::form(Form::make())->toSchema(
                        createAnother: $resourceClass::hasCreateAnother(),
                    );
                    $pageMeta = new PageMeta(
                        kind: PageKind::Create,
                        title: I18n::create($locale).' '.$resourceClass::label(),
                        can: new Can(create: true, update: false, delete: false),
                        resource: $resourceClass::schemaMeta(),
                    );
                }

                $clusterNav = self::clusterNavForResource($panel, $user, $resourceClass::slug(), $navCache);
            }
        } elseif (count($segments) === 2) {
            // {slug}/{key}: view page, available only when the resource declares a non-empty Infolist.
            $resourceClass = $panel->findResource($segments[0]);
            if ($resourceClass === null) {
                return self::errorResponse(404, 'Not Found');
            }

            $infolistSchema = ResourceInspector::hasDeclaredInfolist($resourceClass)
                ? $resourceClass::infolist(Infolist::make())->toSchema()
                : null;
            if ($infolistSchema === null) {
                return self::errorResponse(404, 'Not Found');
            }

            $loaded = self::loadViewableRecord($resourceClass, $user, $segments[1]);
            if ($loaded instanceof Response) {
                return $loaded;
            }

            $hasForm = ResourceInspector::hasDeclaredForm($resourceClass);
            $pageMeta = new PageMeta(
                kind: PageKind::View,
                title: $loaded['title'],
                can: new Can(
                    create: false,
                    update: $loaded['canUpdate'] && $hasForm,
                    delete: $loaded['canDelete'],
                ),
                resource: $resourceClass::schemaMeta(),
                record_key: $segments[1],
                trashed: $loaded['trashed'],
            );
            $actions = self::resolvePageActions($panel, $user, $resourceClass, $loaded['record']);
            $relations = self::resolvePageRelations($panel, $user, $resourceClass, $loaded['record'], $loaded['canUpdate'] && ! $loaded['trashed'], true);
            $clusterNav = self::clusterNavForResource($panel, $user, $resourceClass::slug(), $navCache);
        } elseif (count($segments) === 3 && $segments[2] === 'edit') {
            // {slug}/{key}/edit: edit page; checks viewable first so unauthorized callers never learn key existence.
            $resourceClass = $panel->findResource($segments[0]);
            if ($resourceClass === null) {
                return self::errorResponse(404, 'Not Found');
            }

            $loaded = self::loadViewableRecord($resourceClass, $user, $segments[1]);
            if ($loaded instanceof Response) {
                return $loaded;
            }

            if (! ResourceInspector::hasDeclaredForm($resourceClass)) {
                return self::errorResponse(404, 'Not Found');
            }

            if (! $loaded['canUpdate']) {
                return self::errorResponse(403, 'Forbidden');
            }

            $formSchema = $resourceClass::form(Form::make())->toSchema();
            $pageMeta = new PageMeta(
                kind: PageKind::Edit,
                title: $loaded['title'],
                can: new Can(
                    create: false,
                    update: true,
                    delete: $loaded['canDelete'],
                ),
                resource: $resourceClass::schemaMeta(),
                record_key: $segments[1],
                trashed: $loaded['trashed'],
            );
            $actions = self::resolvePageActions($panel, $user, $resourceClass, $loaded['record']);
            $relations = self::resolvePageRelations($panel, $user, $resourceClass, $loaded['record'], ! $loaded['trashed'], false);
            $clusterNav = self::clusterNavForResource($panel, $user, $resourceClass::slug(), $navCache);
        } else {
            return self::errorResponse(404, 'Not Found');
        }

        $navigation = self::buildNavigation($panel, $user, $navCache);
        $globalSearch = self::buildGlobalSearch($panel, $user);
        $panels = $this->buildPanelLinks($panel, $user);
        $notifications = self::buildNotificationsConfig($panel, $user);

        $page = new Page(
            schema: Tinoleaf::SCHEMA_VERSION,
            panel: $panel->toPanelInfo(),
            navigation: $navigation,
            page: $pageMeta,
            table: $tableSchema,
            form: $formSchema,
            infolist: $infolistSchema,
            actions: $actions,
            widgets: $widgets,
            relations: $relations,
            global_search: $globalSearch,
            panels: $panels,
            notifications: $notifications,
            profile: $profileCaps,
            cluster: $clusterNav,
            description: $pageDescription,
            blocks: $customBlocks,
            period: $periodSpec,
            list_kpis: $listKpisSpec,
        );

        return new Response(
            Json::encode($page),
            200,
            ['Content-Type' => 'application/json'],
        );
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    private static function buildListTableSchema(
        Panel $panel,
        string $resourceClass,
        Authenticatable $user,
        bool $canCreate,
    ): SchemaTable {
        $form = ResourceInspector::hasDeclaredForm($resourceClass)
            ? $resourceClass::form(Form::make())
            : null;
        $tableBuilder = $resourceClass::table(Table::make())->withResolvedEditableColumns($form);
        $softDeletes = $resourceClass::softDeleteColumn() !== null;

        $csvExport = $tableBuilder->getCsvExport();
        $includeCsvExport = $csvExport !== null
            && $csvExport->getCanExport() !== null
            && self::evalBoolCallback($csvExport->getCanExport(), $user);

        $csvImport = $tableBuilder->getCsvImport();
        $includeCsvImport = $canCreate
            && $csvImport !== null
            && $csvImport->getCanImport() !== null
            && self::evalBoolCallback($csvImport->getCanImport(), $user);

        $built = $tableBuilder->toSchema(
            softDeletes: $softDeletes,
            includeCsvExport: $includeCsvExport,
            includeCsvImport: $includeCsvImport,
            panel: $panel,
            user: $user,
            ownerModelClass: $resourceClass::modelClass(),
            includePersisted: $panel->hasTablePreferences(),
        );

        $allowedHeaderActions = [];
        foreach ($tableBuilder->getHeaderActions() as $headerAction) {
            $canRun = $headerAction->getCanRun();
            if ($canRun !== null && self::evalBoolCallback($canRun, $user)) {
                $allowedHeaderActions[] = $headerAction->toSchema();
            }
        }

        return new SchemaTable(
            columns: $built->columns,
            filters: $built->filters,
            actions: $built->actions,
            bulk_actions: $built->bulk_actions,
            header_actions: $allowedHeaderActions,
            default_sort: $built->default_sort,
            per_page: $built->per_page,
            empty_state: $built->empty_state,
            soft_deletes: $built->soft_deletes,
            csv_export: $built->csv_export,
            csv_import: $built->csv_import,
            reorderable: $built->reorderable,
            advanced_filters: $built->advanced_filters,
            customizable: $built->customizable,
            tabs: $built->tabs,
            default_tab: $built->default_tab,
            saved_views: $built->saved_views,
            quick_view: $built->quick_view,
        );
    }

    private static function tableHasEditAction(SchemaTable $table): bool
    {
        foreach ($table->actions as $action) {
            if ($action instanceof BuiltinRowAction && $action->type === RowActionType::Edit) {
                return true;
            }
        }

        return false;
    }

    private static function tableHasDeleteAction(SchemaTable $table): bool
    {
        foreach ($table->actions as $action) {
            if ($action instanceof BuiltinRowAction && $action->type === RowActionType::Delete) {
                return true;
            }
        }
        foreach ($table->bulk_actions as $bulkAction) {
            if ($bulkAction instanceof BuiltinBulkAction && $bulkAction->type === BulkActionType::BulkDelete) {
                return true;
            }
        }

        return false;
    }

    /**
     * Enforces strict record authorization order:
     * 1. `canViewAny` (`403`)
     * 2. `KeyParser::parseForModel` + `Resource::query($user)` (including trashed when SoftDeletes) (`404`)
     * 3. `canView` (`403`)
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @return Response|array{record: Model, canUpdate: bool, canDelete: bool, trashed: bool, title: string}
     */
    private static function loadViewableRecord(
        string $resourceClass,
        Authenticatable $user,
        string $rawKey,
    ): Response|array {
        if (! $resourceClass::canViewAny($user)) {
            return self::errorResponse(403, 'Forbidden');
        }

        $modelClass = $resourceClass::modelClass();
        if ($modelClass === '' || ! class_exists($modelClass)) {
            return self::errorResponse(404, 'Not Found');
        }

        /** @var Model $prototype */
        $prototype = new $modelClass;
        $parsedKey = KeyParser::parseForModel($prototype, $rawKey);
        if ($parsedKey === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $query = $resourceClass::query($user);
        $softDeleteCol = $resourceClass::softDeleteColumn();
        if ($softDeleteCol !== null) {
            $query = $query->withoutGlobalScope(SoftDeletingScope::class);
        }

        $record = $query
            ->where($prototype->qualifyColumn($prototype->getKeyName()), $parsedKey)
            ->first();

        if (! $record instanceof Model) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $resourceClass::canView($user, $record)) {
            return self::errorResponse(403, 'Forbidden');
        }

        $trashed = $softDeleteCol !== null && $record->getAttribute($softDeleteCol) !== null;
        $canUpdate = $resourceClass::canUpdate($user, $record);
        $canDelete = ! $trashed && $resourceClass::canDelete($user, $record);

        return [
            'record' => $record,
            'canUpdate' => $canUpdate,
            'canDelete' => $canDelete,
            'trashed' => $trashed,
            'title' => self::recordTitle($resourceClass, $record),
        ];
    }

    /**
     * Derives the record heading from the first non-image text column (without relationship),
     * falling back to `"{singular_label} {key}"`.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    private static function recordTitle(string $resourceClass, Model $record): string
    {
        $columns = $resourceClass::table(Table::make())->getColumns();
        while ($columns !== [] && ($columns[0] instanceof ImageColumn || $columns[0] instanceof SchemaImageColumn)) {
            array_shift($columns);
        }

        if ($columns !== []) {
            $first = $columns[0];
            $columnName = null;
            if ($first instanceof TextColumn && $first->getRelationship() === null) {
                $columnName = $first->column();
            } elseif ($first instanceof SchemaTextColumn && ! str_contains($first->name, '.')) {
                $columnName = $first->name;
            }

            if ($columnName !== null) {
                $val = $record->getAttribute($columnName);
                if ($val instanceof BackedEnum && is_string($val->value) && $val->value !== '') {
                    return $val->value;
                }
                if (is_string($val) && $val !== '') {
                    return $val;
                }
            }
        }

        return $resourceClass::label().' '.(string) $record->getKey();
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @return list<CustomAction>
     */
    private static function resolvePageActions(
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        Model $record,
    ): array {
        if (app()->bound(RecordPageExtrasContract::class)) {
            /** @var RecordPageExtrasContract $extras */
            $extras = app(RecordPageExtrasContract::class);

            return $extras->pageActions($panel, $user, $resourceClass, $record);
        }

        $out = [];
        $slug = $resourceClass::slug();

        // Of a record in the trash only the links: an action that runs takes only records outside it.
        $trashed = RecordScope::isTrashed($resourceClass, $record);

        foreach ($resourceClass::headerActions() as $action) {
            if ($trashed && ! $action->isLink()) {
                continue;
            }

            $canRun = $action->getCanRun();
            if ($canRun === null || ! self::evalBoolCallback($canRun, $user, $record)) {
                continue;
            }

            if ($action->isLink()) {
                $rawUrl = $action->resolveRawUrl($record);
                if ($rawUrl === null || $rawUrl === '') {
                    continue;
                }
                if (! UrlRule::isSafeRelative($rawUrl)) {
                    Log::warning('tinoleaf: ignored unsafe action URL', [
                        'panel' => $panel->getId(),
                        'resource' => $slug,
                        'action' => $action->getName(),
                        'url' => $rawUrl,
                    ]);

                    continue;
                }

                $out[] = $action->toSchema($rawUrl);

                continue;
            }

            $out[] = $action->toSchema();
        }

        return $out;
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @return list<SchemaRelationManager>
     */
    private static function resolvePageRelations(
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        Model $record,
        bool $canUpdateParent,
        bool $onView,
    ): array {
        if (app()->bound(RecordPageExtrasContract::class)) {
            /** @var RecordPageExtrasContract $extras */
            $extras = app(RecordPageExtrasContract::class);

            return $extras->pageRelations($panel, $user, $resourceClass, $record, $canUpdateParent, $onView);
        }

        $out = [];
        $panelResources = $panel->getResources();
        $parentSlug = $resourceClass::slug();

        foreach ($resourceClass::relations() as $rel) {
            if (! $onView && $rel->isHiddenOnEdit()) {
                continue;
            }

            $childClass = $rel->getChildResourceClass();
            if (! in_array($childClass, $panelResources, true) || ! is_subclass_of($childClass, Resource::class)) {
                continue;
            }

            if (! $childClass::canViewAny($user)) {
                continue;
            }

            $writes = $canUpdateParent && (! $onView || $rel->isAllowedOnView());
            $relFormSchema = null;

            if ($rel->getKind() === RelationKind::BelongsToMany) {
                $relCan = new RelationCan(create: false, attach: $writes, detach: $writes);
            } else {
                $hasRelForm = false;
                if ($rel instanceof HasManyRelation) {
                    $formBuilder = $rel->getFormBuilder();
                    if ($formBuilder !== null) {
                        $builtForm = ($formBuilder)(Form::make());
                        if ($builtForm instanceof Form) {
                            $relFormSchema = $builtForm->toSchema();
                            $hasRelForm = true;
                        }
                    }
                }

                $canChildCreate = $writes && $hasRelForm && $childClass::canCreate($user);
                $relCan = new RelationCan(create: $canChildCreate, attach: false, detach: false);
            }

            $relTable = $rel->buildTable($childClass::table(Table::make()));
            if (! $writes && ($relTable->isReorderable() || $relTable->getBeforeReorder() !== null)) {
                $relTable = (clone $relTable)->withoutReorderable();
            }

            if ($rel->hasEmptyAction() && $relTable->hasEmptyState()) {
                $rawEmptyUrl = $rel->resolveEmptyActionRawUrl($record);
                if ($rawEmptyUrl !== null && ! UrlRule::isSafeRelative($rawEmptyUrl)) {
                    Log::warning('tinoleaf: ignored unsafe relation empty-state action URL', [
                        'panel' => $panel->getId(),
                        'resource' => $parentSlug,
                        'relation' => $rel->getName(),
                        'url' => $rawEmptyUrl,
                    ]);
                }
            }

            $out[] = $rel->toSchema(
                resource: $childClass::schemaMeta(),
                can: $relCan,
                table: $relTable,
                form: $relFormSchema,
                defaultIcon: $childClass::icon(),
                defaultTitle: $childClass::pluralLabel(),
                parentRecord: $record,
                panel: $panel,
                user: $user,
                ownerModelClass: $childClass::modelClass(),
            );
        }

        return $out;
    }

    /** @return list<PanelLink> */
    private function buildPanelLinks(Panel $current, Authenticatable $user): array
    {
        $guard = $current->resolvedAuthGuard();
        $links = [];

        foreach ($this->manager->panels() as $other) {
            if ($other->resolvedAuthGuard() !== $guard) {
                continue;
            }
            if (! $other->allows($user)) {
                continue;
            }

            $links[] = new PanelLink(
                id: $other->getId(),
                name: $other->getBrand(),
                path: $other->getPath(),
                current: $other->getId() === $current->getId(),
            );
        }

        return count($links) >= 2 ? $links : [];
    }

    /**
     * @param  array<string, array{visible: bool, item: ?NavItem}>  $cache
     * @return list<NavGroup>
     */
    private static function buildNavigation(Panel $panel, Authenticatable $user, array &$cache): array
    {
        $dashboardItems = [
            new NavItem(
                label: I18n::dashboard($panel->getLocale()),
                page: '',
                icon: Icon::Gauge,
            ),
        ];

        /** @var list<NavGroup> $tailGroups */
        $tailGroups = [];
        $pendingLabel = null;
        /** @var list<NavItem> $pendingItems */
        $pendingItems = [];
        $inGroup = false;
        $inCluster = false;

        foreach ($panel->getNavigationEntries() as $entry) {
            switch ($entry['kind']) {
                case 'group':
                    if ($inGroup && $pendingItems !== []) {
                        $tailGroups[] = new NavGroup(items: $pendingItems, label: $pendingLabel);
                    }
                    $inCluster = false;
                    $pendingLabel = $entry['label'] ?? null;
                    $pendingItems = [];
                    $inGroup = true;
                    break;

                case 'cluster':
                    if ($inGroup && $pendingItems !== []) {
                        $tailGroups[] = new NavGroup(items: $pendingItems, label: $pendingLabel);
                    }
                    $pendingLabel = null;
                    $pendingItems = [];
                    $inGroup = false;
                    $inCluster = true;
                    $cluster = self::findCluster($panel, $entry['slug'] ?? '');
                    if ($cluster === null) {
                        break;
                    }
                    [$clusterNav, $badge] = self::buildClusterNav($panel, $user, $cluster, $cache);
                    if ($clusterNav !== null) {
                        $tailGroups[] = new NavGroup(
                            items: [
                                new NavItem(
                                    label: $cluster['label'],
                                    page: $cluster['slug'],
                                    icon: $cluster['icon'],
                                    badge: $badge,
                                ),
                            ],
                        );
                    }
                    break;

                case 'cluster_section':
                    break;

                case 'resource':
                    if ($inCluster || ! isset($entry['resource'])) {
                        break;
                    }
                    $eval = self::evaluateResourceNavItem($panel, $user, $entry['resource'], $cache);
                    if (! $eval['visible'] || $eval['item'] === null) {
                        break;
                    }
                    if ($inGroup) {
                        $pendingItems[] = $eval['item'];
                    } else {
                        $dashboardItems[] = $eval['item'];
                    }
                    break;

                case 'custom_page':
                    if ($inCluster || ! isset($entry['custom_page'])) {
                        break;
                    }
                    $eval = self::evaluateCustomPageNavItem($panel, $user, $entry['custom_page'], $cache);
                    if (! $eval['visible'] || $eval['item'] === null) {
                        break;
                    }
                    if ($inGroup) {
                        $pendingItems[] = $eval['item'];
                    } else {
                        $dashboardItems[] = $eval['item'];
                    }
                    break;
            }
        }

        if ($inGroup && $pendingItems !== []) {
            $tailGroups[] = new NavGroup(items: $pendingItems, label: $pendingLabel);
        }

        return [new NavGroup(items: $dashboardItems), ...$tailGroups];
    }

    /**
     * @param  array<string, array{visible: bool, item: ?NavItem}>  $cache
     */
    private static function clusterNavForResource(
        Panel $panel,
        Authenticatable $user,
        string $resourceSlug,
        array &$cache,
    ): ?ClusterNav {
        $map = $panel->getResourceClusterMap();
        if (! isset($map[$resourceSlug])) {
            return null;
        }

        $clusters = $panel->getCompiledClusters();
        $cluster = $clusters[$map[$resourceSlug]] ?? null;
        if ($cluster === null) {
            return null;
        }

        [$clusterNav] = self::buildClusterNav($panel, $user, $cluster, $cache);

        return $clusterNav;
    }

    /**
     * @param  array{slug: string, label: string, icon: ?Icon, sections: list<array{label: ?string, resourceSlugs: list<string>}>}  $cluster
     * @param  array<string, array{visible: bool, item: ?NavItem}>  $cache
     * @return array{0: ?ClusterNav, 1: ?int}
     */
    private static function buildClusterNav(
        Panel $panel,
        Authenticatable $user,
        array $cluster,
        array &$cache,
    ): array {
        $sections = [];
        $badgeSum = 0;
        $hasBadge = false;

        foreach ($cluster['sections'] as $section) {
            $items = [];
            foreach ($section['resourceSlugs'] as $slug) {
                $resourceClass = $panel->findResource($slug);
                if ($resourceClass !== null) {
                    $eval = self::evaluateResourceNavItem($panel, $user, $resourceClass, $cache);
                } else {
                    $customPage = $panel->findCustomPage($slug);
                    if ($customPage === null) {
                        continue;
                    }
                    $eval = self::evaluateCustomPageNavItem($panel, $user, $customPage, $cache);
                }
                if (! $eval['visible'] || $eval['item'] === null) {
                    continue;
                }
                $items[] = $eval['item'];
                if ($eval['item']->badge !== null) {
                    $badgeSum += $eval['item']->badge;
                    $hasBadge = true;
                }
            }
            if ($items !== []) {
                $sections[] = new ClusterSection(items: $items, label: $section['label']);
            }
        }

        if ($sections === []) {
            return [null, null];
        }

        return [
            new ClusterNav(
                slug: $cluster['slug'],
                label: $cluster['label'],
                sections: $sections,
                icon: $cluster['icon'],
            ),
            $hasBadge ? $badgeSum : null,
        ];
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @param  array<string, array{visible: bool, item: ?NavItem}>  $cache
     * @return array{visible: bool, item: ?NavItem}
     */
    private static function evaluateResourceNavItem(
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        array &$cache,
    ): array {
        $slug = $resourceClass::slug();
        if (isset($cache[$slug])) {
            return $cache[$slug];
        }

        if ($resourceClass::isHiddenInNavigation() || ! $resourceClass::canViewAny($user)) {
            return $cache[$slug] = ['visible' => false, 'item' => null];
        }

        $badge = null;
        try {
            $badge = $resourceClass::navigationBadge($user);
        } catch (Throwable $e) {
            report($e);
            Log::error('tinoleaf: navigation badge failed', [
                'panel' => $panel->getId(),
                'resource' => $slug,
                'error' => $e->getMessage(),
            ]);
        }

        $item = new NavItem(
            label: $resourceClass::pluralLabel(),
            page: $slug,
            icon: $resourceClass::icon(),
            badge: $badge,
        );

        return $cache[$slug] = ['visible' => true, 'item' => $item];
    }

    /**
     * @param  array<string, array{visible: bool, item: ?NavItem}>  $cache
     * @return array{visible: bool, item: ?NavItem}
     */
    private static function evaluateCustomPageNavItem(
        Panel $panel,
        Authenticatable $user,
        CustomPage $page,
        array &$cache,
    ): array {
        $slug = $page->getSlug();
        if (isset($cache[$slug])) {
            return $cache[$slug];
        }

        if ($page->isHiddenInNavigation() || ! $page->allows($user)) {
            return $cache[$slug] = ['visible' => false, 'item' => null];
        }

        $badge = null;
        try {
            $badge = $page->resolveNavigationBadge($user);
        } catch (Throwable $e) {
            report($e);
            Log::error('tinoleaf: navigation badge failed', [
                'panel' => $panel->getId(),
                'page' => $slug,
                'error' => $e->getMessage(),
            ]);
        }

        $item = new NavItem(
            label: $page->getTitle(),
            page: $slug,
            icon: $page->getIcon(),
            badge: $badge,
        );

        return $cache[$slug] = ['visible' => true, 'item' => $item];
    }

    /** @return list<CustomAction> */
    private static function resolveCustomPageHeaderActions(CustomPage $page, Authenticatable $user): array
    {
        $out = [];
        foreach ($page->getHeaderActions() as $action) {
            $canRun = $action->getCanRun();
            if ($canRun !== null && self::evalBoolCallback($canRun, $user)) {
                $out[] = $action->toSchema();
            }
        }

        return $out;
    }

    /** @return list<CustomPageBlock> */
    private static function resolveCustomPageBlocks(
        Panel $panel,
        CustomPage $page,
        Authenticatable $user,
    ): array {
        $blocks = [];
        foreach ($page->getBlocks() as $block) {
            if ($block['type'] === 'widgets') {
                $visible = self::filterVisibleWidgets($block['widgets'] ?? [], $user);
                if ($visible !== []) {
                    $wTitle = $block['title'] ?? null;
                    $blocks[] = new CustomPageWidgetGroup(
                        id: $block['id'],
                        widgets: $visible,
                        title: ($wTitle !== null && $wTitle !== '') ? $wTitle : null,
                    );
                }

                continue;
            }

            if ($block['type'] === 'table' && isset($block['table'])) {
                $resClass = $block['table']->getResourceClass();
                if (! is_subclass_of($resClass, Resource::class) || ! $resClass::canViewAny($user)) {
                    continue;
                }
                $blocks[] = $block['table']->toSchema(
                    resourceSlug: $resClass::slug(),
                    panel: $panel,
                    user: $user,
                    ownerModelClass: $resClass::modelClass(),
                );

                continue;
            }

            if ($block['type'] === 'form' && isset($block['form'])) {
                $blocks[] = $block['form']->toSchema($user);
            }
        }

        return $blocks;
    }

    /**
     * @return array{slug: string, label: string, icon: ?Icon, sections: list<array{label: ?string, resourceSlugs: list<string>}>}|null
     */
    private static function findCluster(Panel $panel, string $slug): ?array
    {
        foreach ($panel->getCompiledClusters() as $cluster) {
            if ($cluster['slug'] === $slug) {
                return $cluster;
            }
        }

        return null;
    }

    private static function buildGlobalSearch(Panel $panel, Authenticatable $user): ?GlobalSearchConfig
    {
        foreach ($panel->getResources() as $resourceClass) {
            if ($resourceClass::globallySearchableColumns() === []) {
                continue;
            }
            if ($resourceClass::canViewAny($user)) {
                return new GlobalSearchConfig(
                    placeholder: $panel->isGlobalSearchPlaceholderSet()
                        ? $panel->getGlobalSearchPlaceholder()
                        : null,
                );
            }
        }

        return null;
    }

    private static function buildNotificationsConfig(Panel $panel, Authenticatable $user): ?NotificationsConfig
    {
        if (! $panel->hasDatabaseNotifications()) {
            return null;
        }

        $unread = DB::table(Tinoleaf::NOTIFICATIONS_TABLE)
            ->where('panel_id', $panel->getId())
            ->where('recipient_id', (string) $user->getAuthIdentifier())
            ->whereNull('read_at')
            ->count();

        return new NotificationsConfig(
            unread_count: $unread,
            poll_seconds: $panel->getNotificationsPollSeconds(),
        );
    }

    private static function buildProfileCapabilities(object $profile, Authenticatable $user): ProfileCapabilities
    {
        $minLength = 12;
        foreach (['getPasswordMinLength', 'passwordMinLength'] as $getter) {
            if (method_exists($profile, $getter)) {
                $val = $profile->{$getter}();
                if (is_int($val)) {
                    $minLength = $val;
                    break;
                }
            }
        }

        $twoFactor = false;
        foreach (['hasTwoFactor', 'getTwoFactorIssuer', 'twoFactorIssuer'] as $getter) {
            if (method_exists($profile, $getter)) {
                $val = $profile->{$getter}();
                $twoFactor = is_bool($val) ? $val : (is_string($val) && $val !== '');
                break;
            }
        }

        $twoFactorEnabled = false;
        $recoveryCodesLeft = null;
        if ($twoFactor && Schema::hasTable(Tinoleaf::TWO_FACTOR_TABLE)) {
            $twoFactorManager = TwoFactorManager::usingRegisteredCipher();
            $row = $twoFactorManager->findEnabledRow((string) $user->getAuthIdentifier());
            if ($row !== null) {
                $twoFactorEnabled = true;
                $recoveryCodesLeft = $twoFactorManager->recoveryCodesLeft($row);
            }
        }

        $sessionsConfigured = false;
        foreach (['hasSessions', 'sessionsEnabled'] as $getter) {
            if (method_exists($profile, $getter)) {
                $sessionsConfigured = (bool) $profile->{$getter}();
                break;
            }
        }

        return new ProfileCapabilities(
            change_password: true,
            password_min_length: $minLength,
            two_factor: $twoFactor,
            two_factor_enabled: $twoFactorEnabled,
            sessions: $sessionsConfigured && config('session.driver') === 'database',
            recovery_codes_left: $recoveryCodesLeft,
        );
    }

    /** @return list<SchemaWidget> */
    private static function visibleWidgets(Panel $panel, Authenticatable $user): array
    {
        return self::filterVisibleWidgets($panel->getWidgets(), $user);
    }

    /**
     * @param  list<Widget>  $widgets
     * @return list<SchemaWidget>
     */
    private static function filterVisibleWidgets(array $widgets, Authenticatable $user): array
    {
        $visible = [];
        foreach ($widgets as $widget) {
            $canView = $widget->getCanView();
            if ($canView !== null && ! self::evalBoolCallback($canView, $user)) {
                continue;
            }

            if ($widget instanceof TableWidget) {
                $resClass = $widget->getResourceClass();
                if (! is_subclass_of($resClass, Resource::class) || ! $resClass::canViewAny($user)) {
                    continue;
                }

                $visible[] = $widget->toSchema($resClass::slug());

                continue;
            }

            $visible[] = $widget->toSchema();
        }

        return $visible;
    }

    /** @param  Closure|array{0: class-string|object, 1: string}  $callback */
    private static function evalBoolCallback(Closure|array $callback, mixed ...$args): bool
    {
        $result = Panel::invokeCallback($callback, ...$args);
        if ($result instanceof AccessResponse) {
            return $result->allowed();
        }

        return $result === true;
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
