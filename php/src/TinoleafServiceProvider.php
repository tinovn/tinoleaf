<?php

declare(strict_types=1);

namespace Tinoleaf;

use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;
use Tinoleaf\Http\Controllers\AssetController;

/**
 * Registers Tinoleaf in a Laravel application: the renderer bundle under /vendor/tinoleaf and, from the
 * application's panel providers, every panel.
 */
final class TinoleafServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        if (! $this->app->routesAreCached()) {
            Route::get('vendor/tinoleaf/{file}', AssetController::class)
                ->where('file', '[A-Za-z0-9][A-Za-z0-9._/-]*')
                ->name('tinoleaf.asset');
        }
    }
}
