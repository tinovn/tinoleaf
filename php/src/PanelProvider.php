<?php

declare(strict_types=1);

namespace Tinoleaf;

use Illuminate\Support\ServiceProvider;

/**
 * Application service provider declaring one Tinoleaf panel.
 */
abstract class PanelProvider extends ServiceProvider
{
    private ?Panel $registeredPanel = null;

    abstract public function panel(Panel $panel): Panel;

    public function register(): void
    {
        if (! $this->app->bound(TinoleafManager::class)) {
            $this->app->singleton(TinoleafManager::class);
        }

        $this->registeredPanel = $this->panel(Panel::make());
        $this->app->make(TinoleafManager::class)->registerPanel($this->registeredPanel);
    }

    public function boot(): void
    {
        if ($this->registeredPanel !== null && $this->app->bound(TinoleafManager::class)) {
            $this->app->make(TinoleafManager::class)->bootPanelIfLate($this->app, $this->registeredPanel);
        }
    }
}
