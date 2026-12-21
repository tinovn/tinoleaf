<?php

declare(strict_types=1);

namespace Tinoleaf\Http;

use Illuminate\Routing\Router;
use Illuminate\Support\Facades\Route;
use Tinoleaf\Http\Controllers\MeController;
use Tinoleaf\Http\Controllers\SchemaPageController;
use Tinoleaf\Http\Controllers\ShellController;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Panel;

/**
 * Registers the `web` route group of a `Panel`, stripping Inertia middleware and separating `{path}/_*`
 * JSON endpoints from the SPA HTML shell fallback.
 */
final class PanelRoutes
{
    public const string ROUTE_PANEL_KEY = '_tinoleaf_panel';

    public static function register(Panel $panel): void
    {
        $prefix = ltrim($panel->getPath(), '/');
        $namePrefix = 'tinoleaf.'.$panel->getId().'.';
        $panelId = $panel->getId();

        Route::middleware('web')
            ->prefix($prefix)
            ->withoutMiddleware(self::inertiaMiddlewares())
            ->group(static function (Router $router) use ($namePrefix, $panelId): void {
                $router->middleware(PanelAccess::class.':'.$panelId)
                    ->group(static function (Router $api) use ($namePrefix, $panelId): void {
                        $api->get('/_me', MeController::class)
                            ->defaults(self::ROUTE_PANEL_KEY, $panelId)
                            ->name($namePrefix.'me');

                        $api->get('/_schema', SchemaPageController::class)
                            ->defaults(self::ROUTE_PANEL_KEY, $panelId)
                            ->name($namePrefix.'schema');
                    });

                $router->get('/', ShellController::class)
                    ->defaults(self::ROUTE_PANEL_KEY, $panelId)
                    ->name($namePrefix.'home');

                $router->get('/{rest}', ShellController::class)
                    ->where('rest', '(?!_).*')
                    ->defaults(self::ROUTE_PANEL_KEY, $panelId)
                    ->name($namePrefix.'page');
            });
    }

    /** @return list<string> */
    private static function inertiaMiddlewares(): array
    {
        $excluded = [
            'Inertia\\Middleware',
            'App\\Http\\Middleware\\HandleInertiaRequests',
        ];

        /** @var Router $router */
        $router = app('router');
        $webGroup = $router->getMiddlewareGroups()['web'] ?? [];

        foreach ($webGroup as $entry) {
            if (! is_string($entry) || in_array($entry, $excluded, true)) {
                continue;
            }
            if (class_exists($entry) && is_a($entry, 'Inertia\\Middleware', true)) {
                $excluded[] = $entry;
            }
        }

        return $excluded;
    }
}
