<?php

declare(strict_types=1);

namespace Tinoleaf;

use Closure;
use Illuminate\Auth\Access\Response as AccessResponse;
use Illuminate\Contracts\Auth\Authenticatable;
use ReflectionMethod;
use Tinoleaf\Check\PanelChecker;
use Tinoleaf\Pages\CustomPage;
use Tinoleaf\Schema\Brand;
use Tinoleaf\Schema\DemoLogin;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Schema\PanelArea;
use Tinoleaf\Schema\PanelInfo;
use Tinoleaf\Tables\SavedViews;
use Tinoleaf\Widgets\DashboardPeriod;
use Tinoleaf\Widgets\Widget;

/**
 * Fluent declaration of a Tinoleaf admin panel served under its path prefix.
 */
final class Panel
{
    private string $id;

    private string $path;

    private bool $pathExplicit = false;

    private string $assetPrefix = '';

    private ?string $authGuard = null;

    private string $brand;

    private bool $brandExplicit = false;

    private string $logoUrl = '';

    private string $brandColor = '';

    private string $chromeColor = '';

    private bool $loginScene = false;

    private ?LoginHero $loginHero = null;

    private bool $loginHeroSet = false;

    private ?Appearance $appearance = null;

    private Locale $locale = Locale::Vi;

    private string $timezone = 'Asia/Ho_Chi_Minh';

    /** @var Closure|array{0: class-string|object, 1: string}|null */
    private Closure|array|null $access = null;

    /** @var Closure|array{0: class-string|object, 1: string}|null */
    private Closure|array|null $loginGuard = null;

    /** @var list<DemoLogin> */
    private array $demoLogins = [];

    private string $globalSearchPlaceholder = '';

    private bool $globalSearchPlaceholderSet = false;

    private bool $databaseNotifications = false;

    private ?int $notificationsPollSeconds = null;

    private bool $tablePreferences = false;

    private ?SavedViews $savedViews = null;

    private ?PanelArea $area = null;

    private string $environmentLabel = '';

    private bool $environmentLabelSet = false;

    private ?string $emptyEntryText = null;

    private bool $compactTopbar = false;

    private bool $flushTabs = false;

    private ?ContextPicker $contextPicker = null;

    private bool $contextPickerSet = false;

    /** @var Closure|array{0: class-string|object, 1: string}|null */
    private Closure|array|null $userRoles = null;

    private ?Profile $profile = null;

    private ?PasswordReset $passwordReset = null;

    /**
     * Ordered navigation declarations: groups, clusters, cluster sections, resources, and custom pages.
     *
     * @var list<array{
     *     kind: 'group'|'cluster'|'cluster_section'|'resource'|'custom_page',
     *     label?: string,
     *     slug?: string,
     *     icon?: ?Icon,
     *     resource?: class-string<\Tinoleaf\Resource>,
     *     custom_page?: CustomPage
     * }>
     */
    private array $navigationEntries = [];

    /** @var list<Widget> */
    private array $widgets = [];

    private ?DashboardPeriod $dashboardPeriod = null;

    /**
     * Compiled clusters populated by `PanelChecker`.
     *
     * @var list<array{
     *     slug: string,
     *     label: string,
     *     icon: ?Icon,
     *     sections: list<array{label: ?string, resourceSlugs: list<string>}>
     * }>|null
     */
    private ?array $compiledClusters = null;

    /** @var array<string, int>|null */
    private ?array $resourceClusterMap = null;

    private function __construct(string $id = '')
    {
        $this->id = $id;
        $this->path = $id !== '' ? '/'.$id : '';
        $this->brand = $id;
    }

    public static function make(string $id = ''): self
    {
        return new self($id);
    }

    public function id(string $id): self
    {
        $this->id = $id;
        if (! $this->pathExplicit) {
            $this->path = $id !== '' ? '/'.$id : '';
        }
        if (! $this->brandExplicit) {
            $this->brand = $id;
        }

        return $this;
    }

    public function path(string $path): self
    {
        $this->path = $path;
        $this->pathExplicit = true;

        return $this;
    }

    public function assetPrefix(string $prefix): self
    {
        $this->assetPrefix = $prefix;

        return $this;
    }

    public function authGuard(?string $guard): self
    {
        $this->authGuard = $guard;

        return $this;
    }

    public function brand(string $name): self
    {
        $this->brand = $name;
        $this->brandExplicit = true;

        return $this;
    }

    public function logo(string $url): self
    {
        $this->logoUrl = $url;

        return $this;
    }

    public function brandColor(string $hex): self
    {
        $this->brandColor = $hex;

        return $this;
    }

    public function chromeColor(string $hex): self
    {
        $this->chromeColor = $hex;

        return $this;
    }

    public function loginScene(bool $enabled = true): self
    {
        $this->loginScene = $enabled;

        return $this;
    }

    public function loginHero(?LoginHero $hero): self
    {
        $this->loginHero = $hero;
        $this->loginHeroSet = true;

        return $this;
    }

    public function appearance(?Appearance $appearance): self
    {
        $this->appearance = $appearance;

        return $this;
    }

    public function getAppearance(): ?Appearance
    {
        return $this->appearance;
    }

    public function locale(Locale $locale): self
    {
        $this->locale = $locale;

        return $this;
    }

    public function timezone(string $timezone): self
    {
        $this->timezone = $timezone;

        return $this;
    }

    /** @param  Closure|array{0: class-string|object, 1: string}  $callback */
    public function access(Closure|array $callback): self
    {
        $this->access = $callback;

        return $this;
    }

    /** @param  Closure|array{0: class-string|object, 1: string}  $callback */
    public function loginGuard(Closure|array $callback): self
    {
        $this->loginGuard = $callback;

        return $this;
    }

    public function demoLogin(string $label, string $email, string $password): self
    {
        $this->demoLogins[] = new DemoLogin(label: $label, email: $email, password: $password);

        return $this;
    }

    public function globalSearchPlaceholder(string $placeholder): self
    {
        $this->globalSearchPlaceholder = $placeholder;
        $this->globalSearchPlaceholderSet = true;

        return $this;
    }

    public function databaseNotifications(bool $enabled = true): self
    {
        $this->databaseNotifications = $enabled;

        return $this;
    }

    public function notificationsPollSeconds(int $seconds): self
    {
        $this->notificationsPollSeconds = $seconds;

        return $this;
    }

    public function tablePreferences(bool $enabled = true): self
    {
        $this->tablePreferences = $enabled;

        return $this;
    }

    public function savedViews(?SavedViews $config = null): self
    {
        $this->savedViews = $config ?? SavedViews::make();

        return $this;
    }

    public function staffArea(): self
    {
        $this->area = PanelArea::Staff;

        return $this;
    }

    public function environmentLabel(string $label): self
    {
        $this->environmentLabel = $label;
        $this->environmentLabelSet = true;

        return $this;
    }

    /**
     * What entries without a value show on record pages, 1 to 40 characters, such as "Chưa có"; the placeholder of a
     * TextEntry wins for its entry. Default: a dash.
     */
    public function emptyEntryText(string $text): self
    {
        $this->emptyEntryText = $text;

        return $this;
    }

    public function compactTopbar(bool $enabled = true): self
    {
        $this->compactTopbar = $enabled;

        return $this;
    }

    /**
     * Draws every group of page tabs as a bar along the edges of the frame on each page that shows them (schema/v1 1.24).
     * The bar keeps its place while the page below scrolls and while the next one loads.
     */
    public function flushTabs(bool $enabled = true): self
    {
        $this->flushTabs = $enabled;

        return $this;
    }

    public function contextPicker(?ContextPicker $picker): self
    {
        $this->contextPicker = $picker;
        $this->contextPickerSet = true;

        return $this;
    }

    /** @param  Closure|array{0: class-string|object, 1: string}  $callback */
    public function userRoles(Closure|array $callback): self
    {
        $this->userRoles = $callback;

        return $this;
    }

    public function profile(?object $profile): self
    {
        if ($profile === null || $profile instanceof Profile) {
            $this->profile = $profile;

            return $this;
        }

        $converted = Profile::make();
        if (method_exists($profile, 'getPasswordMinLength')) {
            $minLen = $profile->getPasswordMinLength();
            if (is_int($minLen)) {
                $converted->passwordMinLength($minLen);
            }
        }
        if (method_exists($profile, 'getTwoFactorIssuer')) {
            $issuer = $profile->getTwoFactorIssuer();
            if (is_string($issuer)) {
                $converted->twoFactor($issuer);
            }
        }
        if (method_exists($profile, 'hasSessions')) {
            $converted->sessions((bool) $profile->hasSessions());
        }
        $this->profile = $converted;

        return $this;
    }

    public function navigationGroup(string $label): self
    {
        $this->navigationEntries[] = ['kind' => 'group', 'label' => $label];
        $this->compiledClusters = null;
        $this->resourceClusterMap = null;

        return $this;
    }

    public function cluster(string $slug, string $label, ?Icon $icon = null): self
    {
        $this->navigationEntries[] = ['kind' => 'cluster', 'slug' => $slug, 'label' => $label, 'icon' => $icon];
        $this->compiledClusters = null;
        $this->resourceClusterMap = null;

        return $this;
    }

    public function clusterSection(string $label): self
    {
        $this->navigationEntries[] = ['kind' => 'cluster_section', 'label' => $label];
        $this->compiledClusters = null;
        $this->resourceClusterMap = null;

        return $this;
    }

    /** @param  class-string<\Tinoleaf\Resource>  $resourceClass */
    public function resource(string $resourceClass): self
    {
        $this->navigationEntries[] = ['kind' => 'resource', 'resource' => $resourceClass];
        $this->compiledClusters = null;
        $this->resourceClusterMap = null;

        return $this;
    }

    /** @param  list<class-string<\Tinoleaf\Resource>>  $resourceClasses */
    public function resources(array $resourceClasses): self
    {
        foreach ($resourceClasses as $resourceClass) {
            $this->resource($resourceClass);
        }

        return $this;
    }

    public function customPage(CustomPage $page): self
    {
        $this->navigationEntries[] = ['kind' => 'custom_page', 'custom_page' => $page];
        $this->compiledClusters = null;
        $this->resourceClusterMap = null;

        return $this;
    }

    /** @param  list<CustomPage>  $pages */
    public function customPages(array $pages): self
    {
        foreach ($pages as $page) {
            $this->customPage($page);
        }

        return $this;
    }

    public function widget(Widget $widget): self
    {
        $this->widgets[] = $widget;

        return $this;
    }

    /** @param  list<Widget>  $widgets */
    public function widgets(array $widgets): self
    {
        foreach ($widgets as $widget) {
            $this->widget($widget);
        }

        return $this;
    }

    public function dashboardPeriod(?DashboardPeriod $period): self
    {
        $this->dashboardPeriod = $period;

        return $this;
    }

    public function getDashboardPeriod(): ?DashboardPeriod
    {
        return $this->dashboardPeriod;
    }

    public function check(): void
    {
        PanelChecker::check($this);
    }

    public function getId(): string
    {
        return $this->id;
    }

    public function getPath(): string
    {
        return $this->path;
    }

    public function getAssetPrefix(): string
    {
        return $this->assetPrefix;
    }

    public function getAuthGuard(): ?string
    {
        return $this->authGuard;
    }

    public function resolvedAuthGuard(): string
    {
        return $this->authGuard ?? (string) config('auth.defaults.guard', 'web');
    }

    public function getBrand(): string
    {
        return $this->brand;
    }

    public function getLogoUrl(): string
    {
        return $this->logoUrl;
    }

    public function getBrandColor(): string
    {
        return $this->brandColor;
    }

    public function getChromeColor(): string
    {
        return $this->chromeColor;
    }

    public function hasLoginScene(): bool
    {
        return $this->loginScene;
    }

    public function isLoginHeroSet(): bool
    {
        return $this->loginHeroSet;
    }

    public function getLoginHero(): ?LoginHero
    {
        return $this->loginHero;
    }

    public function getLocale(): Locale
    {
        return $this->locale;
    }

    public function getTimezone(): string
    {
        return $this->timezone;
    }

    public function hasAccess(): bool
    {
        return $this->access !== null;
    }

    /** @return Closure|array{0: class-string|object, 1: string}|null */
    public function getAccessCallback(): Closure|array|null
    {
        return $this->access;
    }

    /** @return Closure|array{0: class-string|object, 1: string}|null */
    public function getLoginGuardCallback(): Closure|array|null
    {
        return $this->loginGuard;
    }

    /** @return list<DemoLogin> */
    public function getDemoLogins(): array
    {
        return $this->demoLogins;
    }

    public function isGlobalSearchPlaceholderSet(): bool
    {
        return $this->globalSearchPlaceholderSet;
    }

    public function getGlobalSearchPlaceholder(): string
    {
        return $this->globalSearchPlaceholder;
    }

    public function hasDatabaseNotifications(): bool
    {
        return $this->databaseNotifications;
    }

    public function hasTablePreferences(): bool
    {
        return $this->tablePreferences;
    }

    public function hasSavedViews(): bool
    {
        return $this->savedViews !== null;
    }

    public function getSavedViews(): ?SavedViews
    {
        return $this->savedViews;
    }

    public function canShareViews(Authenticatable $user): bool
    {
        return $this->savedViews?->allowsShare($user) ?? false;
    }

    public function getNotificationsPollSeconds(): ?int
    {
        return $this->notificationsPollSeconds;
    }

    public function getArea(): ?PanelArea
    {
        return $this->area;
    }

    public function getEmptyEntryText(): ?string
    {
        return $this->emptyEntryText;
    }

    public function isEnvironmentLabelSet(): bool
    {
        return $this->environmentLabelSet;
    }

    public function getEnvironmentLabel(): string
    {
        return $this->environmentLabel;
    }

    public function hasCompactTopbar(): bool
    {
        return $this->compactTopbar;
    }

    public function isContextPickerSet(): bool
    {
        return $this->contextPickerSet;
    }

    public function getContextPicker(): ?ContextPicker
    {
        return $this->contextPicker;
    }

    /** @return Closure|array{0: class-string|object, 1: string}|null */
    public function getUserRolesCallback(): Closure|array|null
    {
        return $this->userRoles;
    }

    public function getProfile(): ?Profile
    {
        return $this->profile;
    }

    /**
     * Offers "Forgot password?" on the login page: a one-time link by email that sets a new password, then
     * the user signs in again (two-step sign-in still applies). Off by default; see `PasswordReset`.
     */
    public function passwordReset(?PasswordReset $passwordReset): self
    {
        $this->passwordReset = $passwordReset;

        return $this;
    }

    public function getPasswordReset(): ?PasswordReset
    {
        return $this->passwordReset;
    }

    /**
     * @return list<array{
     *     kind: 'group'|'cluster'|'cluster_section'|'resource'|'custom_page',
     *     label?: string,
     *     slug?: string,
     *     icon?: ?Icon,
     *     resource?: class-string<\Tinoleaf\Resource>,
     *     custom_page?: CustomPage
     * }>
     */
    public function getNavigationEntries(): array
    {
        return $this->navigationEntries;
    }

    /** @return list<CustomPage> */
    public function getCustomPages(): array
    {
        $pages = [];
        foreach ($this->navigationEntries as $entry) {
            if ($entry['kind'] === 'custom_page' && isset($entry['custom_page'])) {
                $pages[] = $entry['custom_page'];
            }
        }

        return $pages;
    }

    public function findCustomPage(string $slug): ?CustomPage
    {
        foreach ($this->getCustomPages() as $page) {
            if ($page->getSlug() === $slug) {
                return $page;
            }
        }

        return null;
    }

    /** @return list<class-string<\Tinoleaf\Resource>> */
    public function getResources(): array
    {
        $resources = [];
        foreach ($this->navigationEntries as $entry) {
            if ($entry['kind'] === 'resource' && isset($entry['resource'])) {
                $resources[] = $entry['resource'];
            }
        }

        return $resources;
    }

    /** @return ?class-string<\Tinoleaf\Resource> */
    public function findResource(string $slug): ?string
    {
        foreach ($this->getResources() as $resourceClass) {
            if ($resourceClass::slug() === $slug) {
                return $resourceClass;
            }
        }

        return null;
    }

    /** @return ?class-string<\Tinoleaf\Resource> */
    public function findResourceByModel(string $modelClass): ?string
    {
        foreach ($this->getResources() as $resourceClass) {
            if ($resourceClass::modelClass() === $modelClass) {
                return $resourceClass;
            }
        }

        return null;
    }

    /** @return list<Widget> */
    public function getWidgets(): array
    {
        return $this->widgets;
    }

    /**
     * @param  list<array{
     *     slug: string,
     *     label: string,
     *     icon: ?Icon,
     *     sections: list<array{label: ?string, resourceSlugs: list<string>}>
     * }>  $clusters
     * @param  array<string, int>  $resourceClusterMap
     */
    public function setCompiledClusters(array $clusters, array $resourceClusterMap): void
    {
        $this->compiledClusters = $clusters;
        $this->resourceClusterMap = $resourceClusterMap;
    }

    /**
     * @return list<array{
     *     slug: string,
     *     label: string,
     *     icon: ?Icon,
     *     sections: list<array{label: ?string, resourceSlugs: list<string>}>
     * }>
     */
    public function getCompiledClusters(): array
    {
        if ($this->compiledClusters === null) {
            PanelChecker::compileClustersFor($this);
        }

        return $this->compiledClusters ?? [];
    }

    /** @return array<string, int> */
    public function getResourceClusterMap(): array
    {
        if ($this->resourceClusterMap === null) {
            PanelChecker::compileClustersFor($this);
        }

        return $this->resourceClusterMap ?? [];
    }

    public function canAccess(Authenticatable $user): bool
    {
        if ($this->access === null) {
            return false;
        }

        return self::asBool(self::invokeCallback($this->access, $user));
    }

    public function passesLoginGuard(Authenticatable $user): bool
    {
        if ($this->loginGuard === null) {
            return true;
        }

        return self::asBool(self::invokeCallback($this->loginGuard, $user));
    }

    public function allows(Authenticatable $user): bool
    {
        return $this->canAccess($user) && $this->passesLoginGuard($user);
    }

    public function resolveUserRoles(Authenticatable $user): ?string
    {
        if ($this->userRoles === null) {
            return null;
        }

        $value = self::invokeCallback($this->userRoles, $user);
        if (! is_string($value)) {
            return null;
        }

        $trimmed = trim($value);

        return $trimmed !== '' ? $trimmed : null;
    }

    public function toPanelInfo(): PanelInfo
    {
        return new PanelInfo(
            id: $this->id,
            path: $this->path,
            brand: new Brand(
                name: $this->brand,
                logo_url: $this->logoUrl !== '' ? $this->logoUrl : null,
                color: $this->brandColor !== '' ? $this->brandColor : null,
                chrome_color: $this->chromeColor !== '' ? $this->chromeColor : null,
                login_scene: $this->loginScene,
                login_hero: $this->loginHero?->toSchema(),
            ),
            locale: $this->locale,
            timezone: $this->timezone,
            area: $this->area,
            environment_label: $this->environmentLabel !== '' ? $this->environmentLabel : null,
            has_profile: $this->profile !== null,
            compact_topbar: $this->compactTopbar,
            context_picker: $this->contextPicker?->toSchema(),
            appearance: $this->appearance?->toSchema(),
            empty_entry_text: $this->emptyEntryText,
            flush_tabs: $this->flushTabs,
        );
    }

    /** @param  Closure|array{0: class-string|object, 1: string}  $callback */
    public static function invokeCallback(Closure|array $callback, mixed ...$args): mixed
    {
        if ($callback instanceof Closure) {
            return $callback(...$args);
        }

        [$target, $method] = $callback;
        if (is_object($target)) {
            return $target->{$method}(...$args);
        }

        $reflection = new ReflectionMethod($target, $method);
        if ($reflection->isStatic()) {
            return $target::{$method}(...$args);
        }

        $instance = app($target);

        return $instance->{$method}(...$args);
    }

    private static function asBool(mixed $result): bool
    {
        if ($result instanceof AccessResponse) {
            return $result->allowed();
        }

        return $result === true;
    }
}
