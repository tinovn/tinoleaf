<?php

declare(strict_types=1);

namespace Tinoleaf\Http;

use Illuminate\Routing\Router;
use Illuminate\Support\Facades\Route;
use Tinoleaf\Http\Controllers\AuthController;
use Tinoleaf\Http\Controllers\MeController;
use Tinoleaf\Http\Controllers\ProfileController;
use Tinoleaf\Http\Controllers\SchemaPageController;
use Tinoleaf\Http\Controllers\ShellController;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Panel;
use Tinoleaf\TinoleafManager;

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
            ->group(static function (Router $router) use ($panel, $namePrefix, $panelId): void {
                self::registerAuth($router, $panel, $namePrefix, $panelId);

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

    public static function registerTwoFactorLogin(Panel $panel): void
    {
        $prefix = ltrim($panel->getPath(), '/');
        $namePrefix = 'tinoleaf.'.$panel->getId().'.';
        $panelId = $panel->getId();

        Route::middleware('web')
            ->prefix($prefix)
            ->withoutMiddleware(self::inertiaMiddlewares())
            ->post('/_login/2fa', [AuthController::class, 'loginTwoFactor'])
            ->defaults(self::ROUTE_PANEL_KEY, $panelId)
            ->name($namePrefix.'sign-in.two-factor');
    }

    private static function registerAuth(Router $router, Panel $panel, string $namePrefix, string $panelId): void
    {
        $router->post('/_login', [AuthController::class, 'login'])
            ->defaults(self::ROUTE_PANEL_KEY, $panelId)
            ->name($namePrefix.'sign-in');

        if (app()->bound(TinoleafManager::class) && app(TinoleafManager::class)->hasTwoFactorForGuard($panel->resolvedAuthGuard())) {
            $router->post('/_login/2fa', [AuthController::class, 'loginTwoFactor'])
                ->defaults(self::ROUTE_PANEL_KEY, $panelId)
                ->name($namePrefix.'sign-in.two-factor');
        }

        $router->post('/_logout', [AuthController::class, 'logout'])
            ->defaults(self::ROUTE_PANEL_KEY, $panelId)
            ->name($namePrefix.'sign-out');

        if ($panel->getProfile() !== null) {
            $router->middleware(PanelAccess::class.':'.$panelId)
                ->group(static function (Router $profile) use ($namePrefix, $panelId): void {
                    $profile->post('/_profile/password', [ProfileController::class, 'changePassword'])
                        ->defaults(self::ROUTE_PANEL_KEY, $panelId)
                        ->name($namePrefix.'profile.password');

                    $profile->post('/_profile/2fa/setup', [ProfileController::class, 'twoFactorSetup'])
                        ->defaults(self::ROUTE_PANEL_KEY, $panelId)
                        ->name($namePrefix.'profile.two-factor.setup');

                    $profile->post('/_profile/2fa/confirm', [ProfileController::class, 'twoFactorConfirm'])
                        ->defaults(self::ROUTE_PANEL_KEY, $panelId)
                        ->name($namePrefix.'profile.two-factor.confirm');

                    $profile->post('/_profile/2fa/recovery-codes', [ProfileController::class, 'recoveryCodes'])
                        ->defaults(self::ROUTE_PANEL_KEY, $panelId)
                        ->name($namePrefix.'profile.two-factor.recovery-codes');

                    $profile->delete('/_profile/2fa', [ProfileController::class, 'twoFactorDisable'])
                        ->defaults(self::ROUTE_PANEL_KEY, $panelId)
                        ->name($namePrefix.'profile.two-factor.disable');

                    $profile->get('/_profile/sessions', [ProfileController::class, 'sessions'])
                        ->defaults(self::ROUTE_PANEL_KEY, $panelId)
                        ->name($namePrefix.'profile.sessions');

                    $profile->post('/_profile/sessions/revoke-others', [ProfileController::class, 'revokeOtherSessions'])
                        ->defaults(self::ROUTE_PANEL_KEY, $panelId)
                        ->name($namePrefix.'profile.sessions.revoke-others');
                });
        }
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
