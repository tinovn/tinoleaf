<?php

declare(strict_types=1);

namespace Tinoleaf;

use Illuminate\Contracts\Foundation\Application;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Support\Facades\Log;
use Tinoleaf\Auth\LimiterCacheStore;
use Tinoleaf\Contracts\TotpSecretCipher;
use Tinoleaf\Exceptions\PanelConfigurationException;
use Tinoleaf\Http\Middleware\PanelMiddleware;
use Tinoleaf\Http\PanelRoutes;
use Tinoleaf\Support\Assets;

/**
 * Container singleton managing registered `Panel` instances, cross-panel boot checks, cache-driver
 * validation, global middleware registration, and `TotpSecretCipher`.
 */
final class TinoleafManager
{
    /** @var list<Panel> */
    private array $panels = [];

    /** @var array<string, bool> */
    private array $routedPanels = [];

    /** @var array<string, bool> */
    private array $twoFactorRoutedPanels = [];

    private ?TotpSecretCipher $totpCipher = null;

    private bool $booted = false;

    private bool $middlewarePrepended = false;

    private bool $cacheChecked = false;

    public function registerPanel(Panel $panel): void
    {
        $this->panels[] = $panel;
    }

    public function useTotpCipher(?TotpSecretCipher $cipher): void
    {
        $this->totpCipher = $cipher;
    }

    public function totpCipher(): ?TotpSecretCipher
    {
        return $this->totpCipher;
    }

    /**
     * Reports whether any registered panel sharing `$resolvedGuard` enables TOTP two-step sign-in.
     */
    public function hasTwoFactorForGuard(string $resolvedGuard): bool
    {
        foreach ($this->panels as $panel) {
            if ($panel->resolvedAuthGuard() === $resolvedGuard && $panel->getProfile()?->hasTwoFactor() === true) {
                return true;
            }
        }

        return false;
    }

    /** @return list<Panel> */
    public function panels(): array
    {
        return $this->panels;
    }

    public function panel(string $id): ?Panel
    {
        foreach ($this->panels as $panel) {
            if ($panel->getId() === $id) {
                return $panel;
            }
        }

        return null;
    }

    public function findPanelForPath(string $requestPath): ?Panel
    {
        foreach ($this->panels as $panel) {
            $panelPath = $panel->getPath();
            if ($panelPath !== '' && PanelMiddleware::isUnder($requestPath, $panelPath)) {
                return $panel;
            }
        }

        return null;
    }

    public function boot(Application $app): void
    {
        self::checkRendererSchema();

        if (! $this->middlewarePrepended && $app->bound(Kernel::class)) {
            $app->make(Kernel::class)->prependMiddleware(PanelMiddleware::class);
            $this->middlewarePrepended = true;
        }

        $this->check();
        $this->checkCacheDriver($app);

        if (! $app->routesAreCached()) {
            foreach ($this->panels as $panel) {
                $id = $panel->getId();
                if (! isset($this->routedPanels[$id])) {
                    PanelRoutes::register($panel);
                    $this->routedPanels[$id] = true;
                    if ($this->hasTwoFactorForGuard($panel->resolvedAuthGuard())) {
                        $this->twoFactorRoutedPanels[$id] = true;
                    }
                }
            }
            $this->backfillTwoFactorRoutes($app);
        }

        $this->booted = true;
    }

    /**
     * Boots a panel whose `PanelProvider` was registered dynamically after `TinoleafServiceProvider::boot()`
     * already ran (common in feature tests).
     */
    public function bootPanelIfLate(Application $app, Panel $panel): void
    {
        if (! $this->booted) {
            return;
        }

        $this->check();
        $this->checkCacheDriver($app);

        $id = $panel->getId();
        if (! $app->routesAreCached()) {
            if (! isset($this->routedPanels[$id])) {
                PanelRoutes::register($panel);
                $this->routedPanels[$id] = true;
                if ($this->hasTwoFactorForGuard($panel->resolvedAuthGuard())) {
                    $this->twoFactorRoutedPanels[$id] = true;
                }
            }
            $this->backfillTwoFactorRoutes($app);
        }
    }

    private function backfillTwoFactorRoutes(Application $app): void
    {
        $added = false;
        foreach ($this->panels as $existing) {
            $existingId = $existing->getId();
            if (
                isset($this->routedPanels[$existingId])
                && ! isset($this->twoFactorRoutedPanels[$existingId])
                && $this->hasTwoFactorForGuard($existing->resolvedAuthGuard())
            ) {
                PanelRoutes::registerTwoFactorLogin($existing);
                $this->twoFactorRoutedPanels[$existingId] = true;
                $added = true;
            }
        }

        if ($added && $app->bound('router')) {
            $routes = $app->make('router')->getRoutes();
            $routes->refreshNameLookups();
            $routes->refreshActionLookups();
        }
    }

    /**
     * Runs static configuration checks across all registered panels (cross-panel uniqueness/nesting and
     * each panel's own `Panel::check()`), without touching the database.
     */
    public function check(): void
    {
        $count = count($this->panels);
        for ($i = 0; $i < $count; $i++) {
            $panel = $this->panels[$i];
            for ($j = 0; $j < $i; $j++) {
                $other = $this->panels[$j];
                if ($panel->getPath() === $other->getPath()) {
                    throw PanelConfigurationException::global("two panels use the path `{$panel->getPath()}`.");
                }
                if ($panel->getId() === $other->getId()) {
                    throw PanelConfigurationException::global(
                        "two panels use the id `{$panel->getId()}`; give each panel its own id.",
                    );
                }
                if (
                    self::isInsidePath($panel->getPath(), $other->getPath())
                    || self::isInsidePath($other->getPath(), $panel->getPath())
                ) {
                    throw PanelConfigurationException::global(
                        "the panels at `{$other->getPath()}` and `{$panel->getPath()}` are nested; put panels side by side, such as `/admin` and `/warehouse`.",
                    );
                }
            }
        }

        foreach ($this->panels as $panel) {
            $panel->check();
        }
    }

    public static function checkRendererSchema(): void
    {
        $buildPath = Assets::path('BUILD.txt');
        if ($buildPath === null) {
            throw PanelConfigurationException::global('the embedded renderer bundle has no BUILD.txt.');
        }

        $contents = (string) file_get_contents($buildPath);
        $want = 'schema '.Tinoleaf::SCHEMA_VERSION;

        foreach (preg_split('/\R/', $contents) ?: [] as $line) {
            $trimmed = trim($line);
            if (str_starts_with($trimmed, 'schema ')) {
                if ($trimmed !== $want) {
                    throw PanelConfigurationException::global(
                        "the embedded renderer reads \"{$trimmed}\", this package emits \"{$want}\".",
                    );
                }

                return;
            }
        }

        throw PanelConfigurationException::global('the embedded renderer\'s BUILD.txt names no schema version.');
    }

    private function checkCacheDriver(Application $app): void
    {
        if ($this->panels === []) {
            return;
        }

        $firstPanel = $this->panels[0];
        $leaves = LimiterCacheStore::leafStores();
        $hasArray = false;

        foreach ($leaves as $leaf) {
            if ($leaf['driver'] === 'null') {
                throw PanelConfigurationException::forPanel(
                    $firstPanel->getId(),
                    'the cache store is `null`, which keeps no sign-in counter. Set CACHE_STORE to database or redis.',
                );
            }
            if ($leaf['driver'] === 'array') {
                $hasArray = true;
            }
        }

        if ($hasArray && ! $this->cacheChecked && ! $app->environment('testing')) {
            Log::warning(
                'tinoleaf: the cache store is array; sign-in counters are lost after each request and not shared between servers. Use database or redis in production.',
                ['panel' => $firstPanel->getId()],
            );
        }

        $this->cacheChecked = true;
    }

    private static function isInsidePath(string $path, string $parent): bool
    {
        if ($parent === '' || ! str_starts_with($path, $parent)) {
            return false;
        }

        $rest = substr($path, strlen($parent));

        return str_starts_with($rest, '/');
    }
}
