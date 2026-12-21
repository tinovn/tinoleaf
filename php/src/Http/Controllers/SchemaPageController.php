<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;
use Throwable;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Panel;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Can;
use Tinoleaf\Schema\ClusterNav;
use Tinoleaf\Schema\ClusterSection;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\GlobalSearchConfig;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\NavGroup;
use Tinoleaf\Schema\NavItem;
use Tinoleaf\Schema\NotificationsConfig;
use Tinoleaf\Schema\Page;
use Tinoleaf\Schema\PageKind;
use Tinoleaf\Schema\PageMeta;
use Tinoleaf\Schema\PanelLink;
use Tinoleaf\Schema\ProfileCapabilities;
use Tinoleaf\Schema\Widget as SchemaWidget;
use Tinoleaf\Support\I18n;
use Tinoleaf\Tinoleaf;
use Tinoleaf\TinoleafManager;

/**
 * Answers `GET {path}/_schema?page=<page id>` (`$defs/Page`), filtering navigation, clusters, badges,
 * global search, panel switcher, and page capabilities by the signed-in user's permissions.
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
        $widgets = [];
        $profileCaps = null;
        $clusterNav = null;

        if ($rawPage === '') {
            $pageMeta = new PageMeta(
                kind: PageKind::Dashboard,
                title: I18n::dashboard($locale),
                can: new Can(create: false, update: false, delete: false),
            );
            $widgets = self::visibleWidgets($panel, $user);
        } elseif ($rawPage === 'profile' && $panel->getProfile() !== null) {
            $pageMeta = new PageMeta(
                kind: PageKind::Profile,
                title: I18n::profileTitle($locale),
                can: new Can(create: false, update: false, delete: false),
            );
            $profileCaps = self::buildProfileCapabilities($panel->getProfile());
        } elseif (count($segments) === 1) {
            $cluster = self::findCluster($panel, $segments[0]);
            if ($cluster === null) {
                return self::errorResponse(404, 'Not Found');
            }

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

        $navigation = self::buildNavigation($panel, $user, $navCache);
        $globalSearch = self::buildGlobalSearch($panel, $user);
        $panels = $this->buildPanelLinks($panel, $user);
        $notifications = self::buildNotificationsConfig($panel, $user);

        $page = new Page(
            schema: Tinoleaf::SCHEMA_VERSION,
            panel: $panel->toPanelInfo(),
            navigation: $navigation,
            page: $pageMeta,
            widgets: $widgets,
            global_search: $globalSearch,
            panels: $panels,
            notifications: $notifications,
            profile: $profileCaps,
            cluster: $clusterNav,
        );

        return new Response(
            Json::encode($page),
            200,
            ['Content-Type' => 'application/json'],
        );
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
            }
        }

        if ($inGroup && $pendingItems !== []) {
            $tailGroups[] = new NavGroup(items: $pendingItems, label: $pendingLabel);
        }

        return [new NavGroup(items: $dashboardItems), ...$tailGroups];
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
                if ($resourceClass === null) {
                    continue;
                }
                $eval = self::evaluateResourceNavItem($panel, $user, $resourceClass, $cache);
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

    private static function buildProfileCapabilities(object $profile): ProfileCapabilities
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
            two_factor_enabled: false,
            sessions: $sessionsConfigured && config('session.driver') === 'database',
        );
    }

    /** @return list<SchemaWidget> */
    private static function visibleWidgets(Panel $panel, Authenticatable $user): array
    {
        $visible = [];
        foreach ($panel->getWidgets() as $widget) {
            if ($widget instanceof SchemaWidget) {
                $visible[] = $widget;

                continue;
            }

            if (method_exists($widget, 'canView') && ! $widget->canView($user)) {
                continue;
            }

            if (method_exists($widget, 'getResourceClass')) {
                $resClass = $widget->getResourceClass();
                if (is_string($resClass) && is_subclass_of($resClass, Resource::class) && ! $resClass::canViewAny($user)) {
                    continue;
                }
            }

            if (method_exists($widget, 'toSchema')) {
                $schemaWidget = $widget->toSchema();
                if ($schemaWidget instanceof SchemaWidget) {
                    $visible[] = $schemaWidget;
                }
            }
        }

        return $visible;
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
