<?php

declare(strict_types=1);

namespace Tinoleaf;

use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;
use Tinoleaf\Http\Controllers\AssetController;
use Tinoleaf\Search\SqliteFold;

/**
 * Registers Tinoleaf in a Laravel application: the renderer bundle under /vendor/tinoleaf and, from the
 * application's panel providers, every panel.
 */
final class TinoleafServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        // Accent-insensitive search on SQLite folds columns with tinoleaf_fold() rather than nested replace().
        SqliteFold::listen($this->app->make('events'), $this->app->make('db'));

        if (! $this->app->routesAreCached()) {
            Route::get('vendor/tinoleaf/{file}', AssetController::class)
                ->where('file', '[A-Za-z0-9][A-Za-z0-9._/-]*')
                ->name('tinoleaf.asset');
        }
    }
}
