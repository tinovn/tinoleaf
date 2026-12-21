<?php

declare(strict_types=1);

namespace Tinoleaf;

use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;
use Tinoleaf\Contracts\PivotStorageContract;
use Tinoleaf\Contracts\RecordPageExtrasContract;
use Tinoleaf\Contracts\UploadStorageContract;
use Tinoleaf\Http\Controllers\AssetController;
use Tinoleaf\Search\SqliteFold;

/**
 * Registers Tinoleaf in a Laravel application: the renderer bundle under /vendor/tinoleaf, optional package
 * migrations and Artisan commands, plug-in contracts, and every registered panel.
 */
final class TinoleafServiceProvider extends ServiceProvider
{
    /** @var array<class-string, string> */
    private const array CONTRACT_IMPLEMENTATIONS = [
        UploadStorageContract::class => 'Tinoleaf\\Uploads\\StagedUploads',
        PivotStorageContract::class => 'Tinoleaf\\Relations\\PivotSynchronizer',
        RecordPageExtrasContract::class => 'Tinoleaf\\Relations\\RecordPageExtras',
    ];

    /** @var list<string> */
    private const array COMMAND_CLASSES = [
        'Tinoleaf\\Console\\InstallCommand',
        'Tinoleaf\\Console\\MakeResourceCommand',
        'Tinoleaf\\Console\\MakeUserCommand',
        'Tinoleaf\\Console\\CheckCommand',
        'Tinoleaf\\Console\\ResetTwoFactorCommand',
        'Tinoleaf\\Console\\PruneUploadsCommand',
    ];

    public function register(): void
    {
        if (! $this->app->bound(TinoleafManager::class)) {
            $this->app->singleton(TinoleafManager::class);
        }

        foreach (self::CONTRACT_IMPLEMENTATIONS as $contract => $implementation) {
            /** @var string $className */
            $className = $implementation;
            if (class_exists($className) && ! $this->app->bound($contract)) {
                $this->app->singleton($contract, $className);
            }
        }
    }

    public function boot(): void
    {
        // Accent-insensitive search on SQLite folds columns with tinoleaf_fold() rather than nested replace().
        SqliteFold::listen($this->app->make('events'), $this->app->make('db'));

        $migrations = dirname(__DIR__).'/database/migrations';
        if (is_dir($migrations)) {
            $this->loadMigrationsFrom($migrations);
        }

        if ($this->app->runningInConsole()) {
            $commands = array_values(array_filter(self::COMMAND_CLASSES, 'class_exists'));
            if ($commands !== []) {
                $this->commands($commands);
            }
        }

        if (! $this->app->routesAreCached()) {
            Route::get('vendor/tinoleaf/{file}', AssetController::class)
                ->where('file', '[A-Za-z0-9][A-Za-z0-9._/-]*')
                ->name('tinoleaf.asset');
        }

        $this->app->make(TinoleafManager::class)->boot($this->app);
    }
}
