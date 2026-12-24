<?php

declare(strict_types=1);

namespace Tinoleaf\Check;

use Closure;
use DateTimeZone;
use Illuminate\Database\Eloquent\Model;
use InvalidArgumentException;
use LogicException;
use Tinoleaf\Exceptions\PanelConfigurationException;
use Tinoleaf\Panel;
use Tinoleaf\PasswordReset;
use Tinoleaf\Profile;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\StatFormat;
use Tinoleaf\Support\UrlRule;
use Tinoleaf\Tables\Table;
use Tinoleaf\Widgets\ListKpis;
use Tinoleaf\Widgets\TableWidget;
use Tinoleaf\Widgets\Widget;

/**
 * Static (no-database) boot-time validator for a `Panel`, its menu clusters, resources, policies,
 * and dashboard widgets.
 */
final class PanelChecker
{
    public static function check(Panel $panel): void
    {
        $id = $panel->getId();

        if (! $panel->hasAccess()) {
            throw PanelConfigurationException::forPanel(
                $id,
                'no access(..). Add ->access([AdminPanelPolicy::class, \'viewPanel\']): it decides who may use the panel.',
            );
        }

        self::checkCallback($id, 'access', $panel->getAccessCallback());
        if ($panel->getLoginGuardCallback() !== null) {
            self::checkCallback($id, 'loginGuard', $panel->getLoginGuardCallback());
        }
        if ($panel->getUserRolesCallback() !== null) {
            self::checkCallback($id, 'userRoles', $panel->getUserRolesCallback());
        }
        if ($panel->getSavedViews()?->getCanShareCallback() !== null) {
            self::checkCallback($id, 'savedViews canShare', $panel->getSavedViews()->getCanShareCallback());
        }

        if (! self::isValidSlug($id)) {
            throw PanelConfigurationException::forPanel(
                $id,
                'the id must use lowercase letters, digits and `-`, such as `admin`.',
            );
        }

        $path = $panel->getPath();
        if (! self::isValidPath($path)) {
            throw PanelConfigurationException::forPanel(
                $id,
                "path `{$path}` must look like `/admin` (lowercase letters, digits, `-`, `_`).",
            );
        }

        if ($path === '/vendor' || str_starts_with($path, '/vendor/')) {
            throw PanelConfigurationException::forPanel(
                $id,
                "path `{$path}` is under `/vendor`, where the app serves Tinoleaf's assets; pick another path.",
            );
        }

        $brandColor = $panel->getBrandColor();
        if ($brandColor !== '' && ! self::isValidColor($brandColor)) {
            throw PanelConfigurationException::forPanel(
                $id,
                "brand colour `{$brandColor}` must be `#` and six hex digits, such as `#1a40a0`.",
            );
        }

        $chromeColor = $panel->getChromeColor();
        if ($chromeColor !== '' && ! self::isValidColor($chromeColor)) {
            throw PanelConfigurationException::forPanel(
                $id,
                "chrome colour `{$chromeColor}` must be `#` and six hex digits, such as `#0f2a6e`.",
            );
        }

        if (
            $panel->getAppearance()?->getPalette() !== null
            && ($brandColor !== '' || $chromeColor !== '')
        ) {
            throw PanelConfigurationException::forPanel(
                $id,
                'cannot combine appearance palette with brand_color or chrome_color; remove one of them.',
            );
        }

        self::checkHeroAndChrome($panel);
        self::checkOptionsAndProfile($panel);

        $slugs = [];
        /** @var array<class-string<Model>, bool> $models */
        $models = [];
        /**
         * @var list<array{
         *     0: class-string<\Tinoleaf\Resource>,
         *     1: array{
         *         slug: string,
         *         modelClass: class-string<Model>,
         *         table: string,
         *         keyName: string,
         *         softDeletes: bool,
         *         hiddenColumns: list<string>
         *     }
         * }> $inspectedResources
         */
        $inspectedResources = [];

        foreach ($panel->getResources() as $resourceClass) {
            $meta = ResourceInspector::inspect($id, $resourceClass);
            $slug = $meta['slug'];
            $modelClass = $meta['modelClass'];

            if (isset($slugs[$slug])) {
                throw PanelConfigurationException::forPanel(
                    $id,
                    "two resources use the slug `{$slug}`.",
                );
            }
            $slugs[$slug] = true;

            if ($slug === 'profile' && $panel->getProfile() !== null) {
                throw PanelConfigurationException::forPanel(
                    $id,
                    'the slug `profile` is the profile page\'s; give the resource another slug.',
                );
            }

            if (isset($models[$modelClass])) {
                throw PanelConfigurationException::forPanel(
                    $id,
                    "two resources use the model `{$modelClass}`; a model has one resource in a panel.",
                );
            }
            $models[$modelClass] = true;
            $inspectedResources[] = [$resourceClass, $meta];
        }

        $customPageSlugs = [];
        foreach ($panel->getCustomPages() as $customPage) {
            $cpSlug = $customPage->getSlug();
            if (str_starts_with($cpSlug, '_')) {
                throw PanelConfigurationException::forPanel(
                    $id,
                    "custom page slug `{$cpSlug}` is reserved (slugs starting with `_` are internal endpoints); give the page another slug.",
                );
            }
            if (in_array($cpSlug, ['profile', 'login', 'logout'], true)) {
                throw PanelConfigurationException::forPanel(
                    $id,
                    "custom page slug `{$cpSlug}` is a reserved panel page; give the page another slug.",
                );
            }
            if (! self::isValidSlug($cpSlug)) {
                throw PanelConfigurationException::forPanel(
                    $id,
                    "custom page slug `{$cpSlug}` must use lowercase letters, digits and `-` (1 to 64 characters, not starting with `-`).",
                );
            }
            if (isset($slugs[$cpSlug])) {
                throw PanelConfigurationException::forPanel(
                    $id,
                    "custom page slug `{$cpSlug}` collides with resource `{$cpSlug}`; give the page or resource a unique slug.",
                );
            }
            if (isset($customPageSlugs[$cpSlug])) {
                throw PanelConfigurationException::forPanel(
                    $id,
                    "two custom pages use the slug `{$cpSlug}`; give each custom page a unique slug.",
                );
            }
            $customPageSlugs[$cpSlug] = true;
        }

        [$clusters, $resourceClusterMap] = self::validateClusters($panel, $slugs, $customPageSlugs);
        $panel->setCompiledClusters($clusters, $resourceClusterMap);

        if ($panel->getPasswordReset() !== null) {
            $taken = [...array_keys($slugs), ...array_keys($customPageSlugs), ...array_column($clusters, 'slug')];
            foreach (['forgot-password', 'reset-password'] as $reserved) {
                if (in_array($reserved, $taken, true)) {
                    throw PanelConfigurationException::forPanel(
                        $id,
                        "the slug `{$reserved}` is the password reset page's; give the page another slug.",
                    );
                }
            }
        }

        /**
         * @var array<class-string<\Tinoleaf\Resource>, array{
         *     slug: string,
         *     modelClass: class-string<Model>,
         *     table: string,
         *     keyName: string,
         *     softDeletes: bool,
         *     hiddenColumns: list<string>
         * }> $metaByClass
         */
        $metaByClass = [];
        foreach ($inspectedResources as [$resourceClass, $meta]) {
            ResourceInspector::inspectBuilders($panel, $resourceClass, $meta, $models);
            self::checkListKpis($panel->getId(), $resourceClass, $meta['slug']);
            $metaByClass[$resourceClass] = $meta;
        }

        foreach ($panel->getCustomPages() as $customPage) {
            ResourceInspector::inspectCustomPage($panel, $customPage, $metaByClass, $models);
        }

        self::checkWidgets($panel, $models);

        $dashboardPeriod = $panel->getDashboardPeriod();
        if ($dashboardPeriod !== null) {
            try {
                $dashboardPeriod->validate($panel->getId());
            } catch (InvalidArgumentException $e) {
                throw PanelConfigurationException::forPanel($panel->getId(), $e->getMessage());
            }
        }
    }

    public static function compileClustersFor(Panel $panel): void
    {
        $slugs = [];
        foreach ($panel->getResources() as $resourceClass) {
            if (class_exists($resourceClass)) {
                $slugs[$resourceClass::slug()] = true;
            }
        }
        $customPageSlugs = [];
        foreach ($panel->getCustomPages() as $customPage) {
            $customPageSlugs[$customPage->getSlug()] = true;
        }

        [$clusters, $resourceClusterMap] = self::validateClusters($panel, $slugs, $customPageSlugs);
        $panel->setCompiledClusters($clusters, $resourceClusterMap);
    }

    public static function isValidSlug(string $slug): bool
    {
        if ($slug === '' || strlen($slug) > 64 || $slug[0] === '-') {
            return false;
        }

        return preg_match('/^[a-z0-9-]+$/', $slug) === 1;
    }

    public static function isValidPath(string $path): bool
    {
        if (strlen($path) < 2 || $path[0] !== '/') {
            return false;
        }

        return preg_match('#^/[a-z0-9_-]+(?:/[a-z0-9_-]+)*$#', $path) === 1;
    }

    public static function isValidAssetPrefix(string $prefix): bool
    {
        if (
            ! str_starts_with($prefix, '/')
            || str_ends_with($prefix, '/')
            || str_contains($prefix, '//')
            || str_contains($prefix, '\\')
            || ! mb_check_encoding($prefix, 'UTF-8')
        ) {
            return false;
        }

        if (str_contains($prefix, '?') || str_contains($prefix, '#') || str_contains($prefix, '"')) {
            return false;
        }

        return preg_match('/[\p{Z}\p{Cc}]/u', $prefix) !== 1;
    }

    public static function isValidColor(string $color): bool
    {
        return preg_match('/^#[0-9a-fA-F]{6}$/', $color) === 1;
    }

    public static function isPlainIdentifier(string $name): bool
    {
        return $name !== '' && preg_match('/^[A-Za-z0-9_]+$/', $name) === 1;
    }

    /** @param  Closure|array<mixed>|null  $callback */
    public static function checkCallback(string $panelId, string $name, Closure|array|null $callback): void
    {
        if ($callback === null || $callback instanceof Closure) {
            return;
        }

        if (count($callback) !== 2 || ! isset($callback[0], $callback[1]) || ! is_string($callback[1])) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "`{$name}` callback array must have the form `[ClassName::class, 'method']`.",
            );
        }

        $target = $callback[0];
        $method = $callback[1];
        if (! is_object($target) && (! is_string($target) || ! class_exists($target))) {
            $label = is_string($target) ? $target : get_debug_type($target);
            throw PanelConfigurationException::forPanel(
                $panelId,
                "`{$name}` callback class `{$label}` does not exist.",
            );
        }

        if (! method_exists($target, $method)) {
            $label = is_object($target) ? $target::class : $target;
            throw PanelConfigurationException::forPanel(
                $panelId,
                "`{$name}` callback method `{$label}::{$method}` does not exist.",
            );
        }
    }

    /**
     * @param  array<class-string<Model>, bool>  $registeredModels
     */
    private static function checkWidgets(Panel $panel, array $registeredModels): void
    {
        $panelId = $panel->getId();
        $panelResources = $panel->getResources();
        $ids = [];

        /** @var list<Widget> $allWidgets */
        $allWidgets = $panel->getWidgets();
        foreach ($panel->getCustomPages() as $customPage) {
            foreach ($customPage->getBlocks() as $block) {
                if ($block['type'] === 'widgets') {
                    foreach ($block['widgets'] ?? [] as $cpWidget) {
                        $allWidgets[] = $cpWidget;
                    }
                }
            }
        }
        foreach ($panelResources as $resourceClass) {
            $kpis = $resourceClass::listKpis();
            if ($kpis !== null) {
                foreach ($kpis->getCharts() as $kpiChart) {
                    $allWidgets[] = $kpiChart;
                }
            }
        }

        foreach ($allWidgets as $widget) {
            $wid = $widget->getId();
            if (! self::isValidSlug($wid)) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "widget id `{$wid}` must use lowercase letters, digits and `-`.",
                );
            }
            if (isset($ids[$wid])) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "two widgets use the id `{$wid}`.",
                );
            }
            $ids[$wid] = true;

            if ($widget->hasCanView()) {
                self::checkCallback($panelId, "widget `{$wid}` canView", $widget->getCanView());
            }

            try {
                $widget->validate();
            } catch (InvalidArgumentException|LogicException $e) {
                throw PanelConfigurationException::forPanel($panelId, $e->getMessage());
            }

            if ($widget instanceof TableWidget) {
                $resClass = $widget->getResourceClass();
                if (! in_array($resClass, $panelResources, true)) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "widget `{$wid}`: the panel has no resource `{$resClass}`. Add it with ->resource(..).",
                    );
                }

                /** @var class-string<\Tinoleaf\Resource> $resClass */
                /** @var class-string<Model> $widgetModelClass */
                $widgetModelClass = $resClass::modelClass();
                ResourceInspector::checkColumns(
                    panelId: $panelId,
                    where: "widget `{$wid}`",
                    columns: $widget->getColumns(),
                    ownerModelClass: $widgetModelClass,
                    registeredModels: $registeredModels,
                );
                ResourceInspector::checkNoEditableColumns(
                    panelId: $panelId,
                    whereTable: "widget `{$wid}` table",
                    columns: $widget->getColumns(),
                );
                ResourceInspector::checkNoSummaryColumns(
                    panelId: $panelId,
                    whereTable: "widget `{$wid}` table",
                    columns: $widget->getColumns(),
                );
            }
        }
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    private static function checkListKpis(string $panelId, string $resourceClass, string $slug): void
    {
        $kpis = $resourceClass::listKpis();
        if ($kpis === null) {
            return;
        }

        $items = $kpis->getItems();
        if ($items === [] || count($items) > ListKpis::MAX_ITEMS) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                sprintf('ListKpis on resource `%s` must declare 1 to %d KPI items.', $slug, ListKpis::MAX_ITEMS),
            );
        }

        $table = $resourceClass::table(Table::make());
        $tabsBySlug = [];
        foreach ($table->getTabs() as $tab) {
            $tabsBySlug[$tab->getSlug()] = $tab;
        }

        $seenIds = [];
        foreach ($items as $item) {
            $kid = $item->getId();
            if (! self::isValidSlug($kid)) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "ListKpis on resource `{$slug}`: KPI id `{$kid}` must use lowercase letters, digits and `-`.",
                );
            }
            if (isset($seenIds[$kid])) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "ListKpis on resource `{$slug}`: duplicate KPI id `{$kid}`.",
                );
            }
            $seenIds[$kid] = true;

            if (trim($item->getLabel()) === '') {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "ListKpis on resource `{$slug}`: KPI `{$kid}` needs a non-empty label.",
                );
            }

            if ($item->getFormat() === StatFormat::Money) {
                $currency = $item->getCurrency();
                if ($currency === null || preg_match('/^[A-Z]{3}$/', $currency) !== 1) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        sprintf(
                            'ListKpis on resource `%s`: KPI `%s` currency `%s` must be a 3-letter uppercase ISO 4217 code.',
                            $slug,
                            $kid,
                            (string) $currency,
                        ),
                    );
                }
            }

            $decimals = $item->getDecimals();
            if ($decimals !== null && ($decimals < 0 || $decimals > 6)) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "ListKpis on resource `{$slug}`: KPI `{$kid}` decimals({$decimals}) must be 0 to 6.",
                );
            }

            if ($item->getLoader() === null && ! $kpis->hasBatchLoader()) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "ListKpis on resource `{$slug}`: KPI `{$kid}` has no `->load(..)` handler and no `ListKpis::loadBatch(..)` loader.",
                );
            }

            $filterTab = $item->getFilterTab();
            if ($filterTab !== null) {
                if (! isset($tabsBySlug[$filterTab])) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "ListKpis on resource `{$slug}`: KPI `{$kid}` references filter_tab `{$filterTab}`, which is not declared on `{$slug}` table tabs.",
                    );
                }
                if ($tabsBySlug[$filterTab]->isAll()) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "ListKpis on resource `{$slug}`: KPI `{$kid}` cannot use `is_all` tab `{$filterTab}` as filter_tab.",
                    );
                }
            }
        }

        $charts = $kpis->getCharts();
        if (count($charts) > ListKpis::MAX_CHARTS) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                sprintf(
                    'ListKpis on resource `%s` has %d detail charts; at most %d.',
                    $slug,
                    count($charts),
                    ListKpis::MAX_CHARTS,
                ),
            );
        }

        if ($kpis->hasChartsLabel() && trim((string) $kpis->getChartsLabel()) === '') {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "ListKpis on resource `{$slug}`: chartsLabel cannot be empty.",
            );
        }
    }

    private static function checkHeroAndChrome(Panel $panel): void
    {
        $id = $panel->getId();

        if ($panel->hasLoginScene() && $panel->isLoginHeroSet()) {
            throw PanelConfigurationException::forPanel(
                $id,
                'cannot combine LoginHero(..) with LoginScene(); choose one of them.',
            );
        }

        if ($panel->isLoginHeroSet()) {
            $hero = $panel->getLoginHero();
            if ($hero === null) {
                throw PanelConfigurationException::forPanel(
                    $id,
                    'LoginHero(..) requires non-null LoginHero::make(imageUrl).',
                );
            }

            if (! UrlRule::isSafeRelative($hero->getImageUrl())) {
                throw PanelConfigurationException::forPanel(
                    $id,
                    "LoginHero image_url `{$hero->getImageUrl()}` must start with `/` (not `//`), contain no `\\`, whitespace or control characters, and be at most 2048 characters.",
                );
            }

            if ($hero->hasLabel() && (trim($hero->getLabel()) === '' || mb_strlen($hero->getLabel(), 'UTF-8') > 40)) {
                throw PanelConfigurationException::forPanel(
                    $id,
                    'LoginHero label must be 1 to 40 characters.',
                );
            }

            if ($hero->hasTitle() && (trim($hero->getTitle()) === '' || mb_strlen($hero->getTitle(), 'UTF-8') > 120)) {
                throw PanelConfigurationException::forPanel(
                    $id,
                    'LoginHero title must be 1 to 120 characters.',
                );
            }

            if ($hero->hasText() && (trim($hero->getText()) === '' || mb_strlen($hero->getText(), 'UTF-8') > 240)) {
                throw PanelConfigurationException::forPanel(
                    $id,
                    'LoginHero text must be 1 to 240 characters.',
                );
            }
        }

        $assetPrefix = $panel->getAssetPrefix();
        if ($assetPrefix !== '' && ! self::isValidAssetPrefix($assetPrefix)) {
            throw PanelConfigurationException::forPanel(
                $id,
                "asset prefix `{$assetPrefix}` must start with `/`, not end with `/`, and contain no `?`, `#`, `\"`, `\\`, `//` or whitespace.",
            );
        }

        if ($panel->isContextPickerSet()) {
            $picker = $panel->getContextPicker();
            if ($picker === null) {
                throw PanelConfigurationException::forPanel(
                    $id,
                    'ContextPicker(..) requires non-null ContextPicker::make(label, endpoint).',
                );
            }

            if (trim($picker->getLabel()) === '' || mb_strlen($picker->getLabel(), 'UTF-8') > 40) {
                throw PanelConfigurationException::forPanel(
                    $id,
                    'ContextPicker label must be 1 to 40 characters.',
                );
            }

            if (! UrlRule::isSafeRelative($picker->getEndpoint())) {
                throw PanelConfigurationException::forPanel(
                    $id,
                    "ContextPicker endpoint `{$picker->getEndpoint()}` must start with `/` (not `//`), contain no `\\`, whitespace or control characters, and be at most 2048 characters.",
                );
            }
        }
    }

    private static function checkOptionsAndProfile(Panel $panel): void
    {
        $id = $panel->getId();

        if ($panel->isGlobalSearchPlaceholderSet() && trim($panel->getGlobalSearchPlaceholder()) === '') {
            throw PanelConfigurationException::forPanel(
                $id,
                'GlobalSearchPlaceholder cannot be empty. Pass a non-empty string or omit ->globalSearchPlaceholder(..) to use the default placeholder.',
            );
        }

        $pollSeconds = $panel->getNotificationsPollSeconds();
        if ($pollSeconds !== null) {
            if (! $panel->hasDatabaseNotifications()) {
                throw PanelConfigurationException::forPanel(
                    $id,
                    'NotificationsPollSeconds without DatabaseNotifications(); add `->databaseNotifications()`.',
                );
            }

            if ($pollSeconds < 30 || $pollSeconds > 300) {
                throw PanelConfigurationException::forPanel(
                    $id,
                    "NotificationsPollSeconds({$pollSeconds}) must be 30 to 300.",
                );
            }
        }

        if (
            $panel->isEnvironmentLabelSet()
            && (trim($panel->getEnvironmentLabel()) === '' || mb_strlen($panel->getEnvironmentLabel(), 'UTF-8') > 40)
        ) {
            throw PanelConfigurationException::forPanel(
                $id,
                'EnvironmentLabel must be 1 to 40 characters.',
            );
        }

        $emptyEntryText = $panel->getEmptyEntryText();
        if ($emptyEntryText !== null && (trim($emptyEntryText) === '' || mb_strlen($emptyEntryText, 'UTF-8') > 40)) {
            throw PanelConfigurationException::forPanel(
                $id,
                'EmptyEntryText must be 1 to 40 characters.',
            );
        }

        $profile = $panel->getProfile();
        if ($profile !== null) {
            $minLen = $profile->getPasswordMinLength();
            if ($minLen < 8 || $minLen > 128) {
                throw PanelConfigurationException::forPanel(
                    $id,
                    "PasswordMinLength({$minLen}) must be 8 to 128.",
                );
            }

            $issuer = $profile->getTwoFactorIssuer();
            if (
                $issuer !== null
                && (trim($issuer) === '' || mb_strlen($issuer, 'UTF-8') > 60 || str_contains($issuer, ':'))
            ) {
                throw PanelConfigurationException::forPanel(
                    $id,
                    'TwoFactor(issuer) needs 1 to 60 characters without `:`.',
                );
            }
        }

        self::checkPasswordReset($panel);

        $demoLogins = $panel->getDemoLogins();
        if (count($demoLogins) > 5) {
            $count = count($demoLogins);
            throw PanelConfigurationException::forPanel($id, "{$count} demo logins; at most 5.");
        }

        foreach ($demoLogins as $login) {
            if (trim($login->label) === '' || mb_strlen($login->label, 'UTF-8') > 60) {
                throw PanelConfigurationException::forPanel(
                    $id,
                    'each demo login needs a label of 1 to 60 characters.',
                );
            }

            if (trim($login->email) === '' || $login->password === '') {
                throw PanelConfigurationException::forPanel(
                    $id,
                    "demo login `{$login->label}` needs an email and a password.",
                );
            }
        }

        $timezone = $panel->getTimezone();
        if (! in_array($timezone, DateTimeZone::listIdentifiers(DateTimeZone::ALL), true)) {
            throw PanelConfigurationException::forPanel(
                $id,
                "time zone `{$timezone}` is not an IANA name such as Asia/Ho_Chi_Minh.",
            );
        }
    }

    private static function checkPasswordReset(Panel $panel): void
    {
        $reset = $panel->getPasswordReset();
        if ($reset === null) {
            return;
        }
        $id = $panel->getId();

        $ttl = $reset->getTtlMinutes();
        if ($ttl < 15 || $ttl > 120) {
            throw PanelConfigurationException::forPanel($id, "PasswordReset TTLMinutes({$ttl}) must be 15 to 120.");
        }

        $profile = $panel->getProfile();
        $minLength = $reset->minLength($profile);
        if ($minLength < Profile::MIN_PASSWORD_LENGTH || $minLength > Profile::MAX_PASSWORD_LENGTH) {
            throw PanelConfigurationException::forPanel($id, "PasswordReset MinPasswordLength({$minLength}) must be 8 to 128.");
        }
        if ($profile !== null && $minLength < $profile->getPasswordMinLength()) {
            throw PanelConfigurationException::forPanel(
                $id,
                "PasswordReset MinPasswordLength({$minLength}) is below the profile's PasswordMinLength({$profile->getPasswordMinLength()}); a reset must not allow a weaker password than the profile page.",
            );
        }

        $baseUrl = $reset->getBaseUrl();
        if ($baseUrl !== null && ! PasswordReset::validBaseUrl($baseUrl)) {
            throw PanelConfigurationException::forPanel(
                $id,
                "PasswordReset BaseURL `{$baseUrl}` must be an absolute http(s) URL without query or fragment.",
            );
        }

        // Reset links are signed with APP_KEY: a short one would let anybody forge them. A missing key does not
        // stop the boot, so that key:generate can run on a fresh install; the reset endpoints then answer 500.
        $appKey = config('app.key');
        $length = is_string($appKey) ? mb_strlen($appKey, 'UTF-8') : 0;
        if ($length > 0 && $length < 32) {
            throw PanelConfigurationException::forPanel(
                $id,
                'PasswordReset signs its links with APP_KEY, which is shorter than 32 characters; run key:generate --force.',
            );
        }
    }

    /**
     * @param  array<string, bool>  $resourceSlugs
     * @param  array<string, bool>  $customPageSlugs
     * @return array{
     *     0: list<array{slug: string, label: string, icon: ?Icon, sections: list<array{label: ?string, resourceSlugs: list<string>}>}>,
     *     1: array<string, int>
     * }
     */
    private static function validateClusters(Panel $panel, array $resourceSlugs, array $customPageSlugs = []): array
    {
        $id = $panel->getId();
        $clusters = [];
        $resourceClusterMap = [];
        $clusterSlugs = [];

        /** @var array{slug: string, label: string, icon: ?Icon, sections: list<array{label: ?string, resourceSlugs: list<string>}>}|null $active */
        $active = null;
        $activeCount = 0;

        foreach ($panel->getNavigationEntries() as $entry) {
            switch ($entry['kind']) {
                case 'group':
                    self::closeActiveCluster($id, $active, $activeCount, $clusters, $resourceClusterMap);
                    $active = null;
                    $activeCount = 0;
                    break;

                case 'cluster':
                    self::closeActiveCluster($id, $active, $activeCount, $clusters, $resourceClusterMap);
                    $active = null;
                    $activeCount = 0;
                    $slug = $entry['slug'] ?? '';
                    $label = $entry['label'] ?? '';
                    $icon = $entry['icon'] ?? null;

                    if (str_starts_with($slug, '_')) {
                        throw PanelConfigurationException::forPanel(
                            $id,
                            "cluster slug `{$slug}` is reserved (slugs starting with `_` are internal endpoints); give the cluster another slug.",
                        );
                    }
                    if (in_array($slug, ['profile', 'login', 'logout'], true)) {
                        throw PanelConfigurationException::forPanel(
                            $id,
                            "cluster slug `{$slug}` is a reserved panel page; give the cluster another slug.",
                        );
                    }
                    if (! self::isValidSlug($slug)) {
                        throw PanelConfigurationException::forPanel(
                            $id,
                            "cluster slug `{$slug}` must use lowercase letters, digits and `-` (1 to 64 characters, not starting with `-`).",
                        );
                    }
                    if (isset($resourceSlugs[$slug])) {
                        throw PanelConfigurationException::forPanel(
                            $id,
                            "cluster slug `{$slug}` collides with resource `{$slug}`; give the cluster or resource a unique slug.",
                        );
                    }
                    if (isset($customPageSlugs[$slug])) {
                        throw PanelConfigurationException::forPanel(
                            $id,
                            "cluster slug `{$slug}` collides with custom page `{$slug}`; give the cluster or page a unique slug.",
                        );
                    }
                    if (isset($clusterSlugs[$slug])) {
                        throw PanelConfigurationException::forPanel(
                            $id,
                            "two clusters use the slug `{$slug}`; give each cluster a unique slug.",
                        );
                    }
                    if (trim($label) === '') {
                        throw PanelConfigurationException::forPanel(
                            $id,
                            "cluster `{$slug}` label cannot be empty. Pass a non-empty label to ->cluster(\"{$slug}\", label, icon).",
                        );
                    }

                    $clusterSlugs[$slug] = true;
                    $active = [
                        'slug' => $slug,
                        'label' => $label,
                        'icon' => $icon,
                        'sections' => [],
                    ];
                    break;

                case 'cluster_section':
                    $sectionLabel = $entry['label'] ?? '';
                    if ($active === null) {
                        throw PanelConfigurationException::forPanel(
                            $id,
                            "ClusterSection(\"{$sectionLabel}\") called outside a cluster. Call ->cluster(slug, label, icon) before ->clusterSection(..).",
                        );
                    }
                    if (trim($sectionLabel) === '') {
                        throw PanelConfigurationException::forPanel(
                            $id,
                            "cluster `{$active['slug']}` section label cannot be empty. Pass a non-empty label to ->clusterSection(label).",
                        );
                    }
                    $active['sections'][] = [
                        'label' => $sectionLabel,
                        'resourceSlugs' => [],
                    ];
                    break;

                case 'resource':
                    if ($active === null || ! isset($entry['resource'])) {
                        break;
                    }
                    if ($active['sections'] === []) {
                        $active['sections'][] = [
                            'label' => null,
                            'resourceSlugs' => [],
                        ];
                    }
                    $lastIdx = count($active['sections']) - 1;
                    $active['sections'][$lastIdx]['resourceSlugs'][] = $entry['resource']::slug();
                    $activeCount++;
                    break;

                case 'custom_page':
                    if ($active === null || ! isset($entry['custom_page'])) {
                        break;
                    }
                    if ($active['sections'] === []) {
                        $active['sections'][] = [
                            'label' => null,
                            'resourceSlugs' => [],
                        ];
                    }
                    $lastIdx = count($active['sections']) - 1;
                    $active['sections'][$lastIdx]['resourceSlugs'][] = $entry['custom_page']->getSlug();
                    $activeCount++;
                    break;
            }
        }

        self::closeActiveCluster($id, $active, $activeCount, $clusters, $resourceClusterMap);

        return [$clusters, $resourceClusterMap];
    }

    /**
     * @param  array{slug: string, label: string, icon: ?Icon, sections: list<array{label: ?string, resourceSlugs: list<string>}>}|null  $active
     * @param  list<array{slug: string, label: string, icon: ?Icon, sections: list<array{label: ?string, resourceSlugs: list<string>}>}>  $clusters
     * @param  array<string, int>  $resourceClusterMap
     */
    private static function closeActiveCluster(
        string $panelId,
        ?array $active,
        int $activeCount,
        array &$clusters,
        array &$resourceClusterMap,
    ): void {
        if ($active === null) {
            return;
        }

        if ($activeCount === 0) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "cluster `{$active['slug']}` has no resource. Add at least one ->resource(..) after ->cluster(\"{$active['slug']}\", ..).",
            );
        }

        $idx = count($clusters);
        $clusters[] = $active;
        foreach ($active['sections'] as $sec) {
            foreach ($sec['resourceSlugs'] as $slug) {
                $resourceClusterMap[$slug] = $idx;
            }
        }
    }
}
