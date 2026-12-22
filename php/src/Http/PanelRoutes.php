<?php

declare(strict_types=1);

namespace Tinoleaf\Http;

use Illuminate\Routing\Router;
use Illuminate\Support\Facades\Route;
use Tinoleaf\Http\Controllers\AuthController;
use Tinoleaf\Http\Controllers\CellEditController;
use Tinoleaf\Http\Controllers\MeController;
use Tinoleaf\Http\Controllers\OptionsController;
use Tinoleaf\Http\Controllers\PasswordResetController;
use Tinoleaf\Http\Controllers\ProfileController;
use Tinoleaf\Http\Controllers\RecordsController;
use Tinoleaf\Http\Controllers\RowsController;
use Tinoleaf\Http\Controllers\SchemaPageController;
use Tinoleaf\Http\Controllers\ShellController;
use Tinoleaf\Http\Controllers\TrashController;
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

                        self::registerData($api, $namePrefix);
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

        // Always routed, so that a panel without password reset answers 404 rather than the shell's 405.
        $router->post('/_forgot-password', [PasswordResetController::class, 'forgot'])
            ->defaults(self::ROUTE_PANEL_KEY, $panelId)
            ->name($namePrefix.'password.forgot');

        $router->post('/_reset-password', [PasswordResetController::class, 'reset'])
            ->defaults(self::ROUTE_PANEL_KEY, $panelId)
            ->name($namePrefix.'password.reset');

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

    /**
     * Registers W1 data routes plus `class_exists`-guarded routes for W2, W3, and W4 controllers.
     */
    private static function registerData(Router $api, string $namePrefix): void
    {
        $api->get('/_rows/{resource}', [RowsController::class, 'index'])
            ->name($namePrefix.'rows');

        $api->post('/_records/{resource}', [RecordsController::class, 'store'])
            ->name($namePrefix.'records.store');

        $api->post('/_records/{resource}/_reorder', [RecordsController::class, 'reorder'])
            ->name($namePrefix.'records.reorder');

        $api->get('/_records/{resource}/{key}', [RecordsController::class, 'show'])
            ->name($namePrefix.'records.show');

        $api->patch('/_records/{resource}/{key}/_cell', [CellEditController::class, 'update'])
            ->name($namePrefix.'records.cell');

        $api->patch('/_records/{resource}/{key}', [RecordsController::class, 'update'])
            ->name($namePrefix.'records.update');

        $api->delete('/_records/{resource}/{key}', [RecordsController::class, 'destroy'])
            ->name($namePrefix.'records.destroy');

        $api->post('/_action/{resource}/bulk_delete', [TrashController::class, 'bulkDelete'])
            ->name($namePrefix.'action.bulk-delete');

        $api->post('/_action/{resource}/restore', [TrashController::class, 'restore'])
            ->name($namePrefix.'action.restore');

        $api->post('/_action/{resource}/bulk_restore', [TrashController::class, 'bulkRestore'])
            ->name($namePrefix.'action.bulk-restore');

        $api->post('/_action/{resource}/force_delete', [TrashController::class, 'forceDelete'])
            ->name($namePrefix.'action.force-delete');

        $api->post('/_action/{resource}/bulk_force_delete', [TrashController::class, 'bulkForceDelete'])
            ->name($namePrefix.'action.bulk-force-delete');

        $api->get('/_options/{resource}/{field}', [OptionsController::class, 'index'])
            ->name($namePrefix.'options');

        $api->post('/_options/{resource}/{field_path}', [OptionsController::class, 'compute'])
            ->where('field_path', '[A-Za-z0-9_.]+')
            ->name($namePrefix.'options.post');

        // W2: custom actions, infolist view page, and relation managers.
        $infolistController = 'Tinoleaf\\Http\\Controllers\\InfolistController';
        if (class_exists($infolistController)) {
            $api->get('/_infolist/{resource}/{key}', self::controllerAction($infolistController, '__invoke', 'show'))
                ->name($namePrefix.'infolist');
        }

        $customActionController = 'Tinoleaf\\Http\\Controllers\\CustomActionController';
        if (class_exists($customActionController)) {
            $api->post('/_action/{resource}/{action}', self::controllerAction($customActionController, '__invoke', 'handle', 'invoke'))
                ->name($namePrefix.'action');
        }

        $relationsController = 'Tinoleaf\\Http\\Controllers\\RelationsController';
        if (class_exists($relationsController)) {
            $relPrefix = '/_relations/{resource}/{parent}/{relation}';

            $api->get($relPrefix.'/_rows', self::controllerAction($relationsController, 'rows', 'index'))
                ->name($namePrefix.'relations.rows');

            $api->post($relPrefix.'/_records', self::controllerAction($relationsController, 'store', 'create'))
                ->name($namePrefix.'relations.store');

            $api->post($relPrefix.'/_reorder', self::controllerAction($relationsController, 'reorder'))
                ->name($namePrefix.'relations.reorder');

            // Child key parameter is named `{key}` so `Rule::unique(...)->ignore(...)` matches `_records/{resource}/{key}`.
            $api->patch($relPrefix.'/_records/{key}', self::controllerAction($relationsController, 'update'))
                ->name($namePrefix.'relations.update');

            $api->delete($relPrefix.'/_records/{key}', self::controllerAction($relationsController, 'destroy', 'delete'))
                ->name($namePrefix.'relations.destroy');

            $api->get($relPrefix.'/_attach-options', self::controllerAction($relationsController, 'attachOptions'))
                ->name($namePrefix.'relations.attach-options');

            $api->post($relPrefix.'/_attach', self::controllerAction($relationsController, 'attach'))
                ->name($namePrefix.'relations.attach');

            $api->post($relPrefix.'/_detach', self::controllerAction($relationsController, 'detach'))
                ->name($namePrefix.'relations.detach');
        }

        // W3: staged file uploads, protected file serving, and CSV export/import.
        $uploadsController = 'Tinoleaf\\Http\\Controllers\\UploadsController';
        if (class_exists($uploadsController)) {
            $api->post('/_uploads/{resource}/{field}', self::controllerAction($uploadsController, 'store', 'stage'))
                ->name($namePrefix.'uploads.store');

            $api->get('/_uploads/{id}', self::controllerAction($uploadsController, 'showStaged', 'staged', 'showUpload'))
                ->name($namePrefix.'uploads.show');

            $api->get('/_files/{resource}/{key}/{field}', self::controllerAction($uploadsController, 'showFile', 'file'))
                ->name($namePrefix.'files.show');
        }

        $csvController = 'Tinoleaf\\Http\\Controllers\\CsvController';
        if (class_exists($csvController)) {
            $api->get('/_export/{resource}', self::controllerAction($csvController, 'export'))
                ->name($namePrefix.'export');

            $api->get('/_import/{resource}/template', self::controllerAction($csvController, 'template', 'importTemplate'))
                ->name($namePrefix.'import.template');

            $api->post('/_import/{resource}', self::controllerAction($csvController, 'import'))
                ->name($namePrefix.'import');
        }

        // W4: global search, dashboard widgets, and notification center.
        $globalSearchController = 'Tinoleaf\\Http\\Controllers\\GlobalSearchController';
        if (class_exists($globalSearchController)) {
            $api->get('/_search', self::controllerAction($globalSearchController, '__invoke', 'index', 'search'))
                ->name($namePrefix.'search');
        }

        $widgetsController = 'Tinoleaf\\Http\\Controllers\\WidgetsController';
        if (class_exists($widgetsController)) {
            $api->get('/_widgets/{id}', self::controllerAction($widgetsController, '__invoke', 'show'))
                ->name($namePrefix.'widgets');
        }

        $notificationsController = 'Tinoleaf\\Http\\Controllers\\NotificationsController';
        if (class_exists($notificationsController)) {
            $api->get('/_notifications', self::controllerAction($notificationsController, 'index', 'list'))
                ->name($namePrefix.'notifications');

            $api->post('/_notifications/read-all', self::controllerAction($notificationsController, 'readAll'))
                ->name($namePrefix.'notifications.read-all');

            $api->post('/_notifications/{id}/read', self::controllerAction($notificationsController, 'read', 'markRead'))
                ->name($namePrefix.'notifications.read');
        }

        // v1.15: per-user table customization preferences.
        $tablePrefsController = 'Tinoleaf\\Http\\Controllers\\TablePreferencesController';
        if (class_exists($tablePrefsController)) {
            $api->get('/_table-preferences/{table_key}', [$tablePrefsController, 'show'])
                ->where('table_key', '[A-Za-z0-9_-]+')
                ->name($namePrefix.'table-preferences.show');

            $api->put('/_table-preferences/{table_key}', [$tablePrefsController, 'update'])
                ->where('table_key', '[A-Za-z0-9_-]+')
                ->name($namePrefix.'table-preferences.update');

            $api->delete('/_table-preferences/{table_key}', [$tablePrefsController, 'destroy'])
                ->where('table_key', '[A-Za-z0-9_-]+')
                ->name($namePrefix.'table-preferences.destroy');
        }

        // v1.16: preset shortcut tab counts and user-saved table shortcuts.
        $savedViewsController = 'Tinoleaf\\Http\\Controllers\\SavedViewsController';
        if (class_exists($savedViewsController)) {
            $api->get('/_tab-counts/{resource}', [$savedViewsController, 'tabCounts'])
                ->name($namePrefix.'tab-counts');

            $api->get('/_views/{resource}', [$savedViewsController, 'index'])
                ->name($namePrefix.'views.index');

            $api->post('/_views/{resource}', [$savedViewsController, 'store'])
                ->name($namePrefix.'views.store');

            $api->patch('/_views/{resource}/{id}', [$savedViewsController, 'update'])
                ->name($namePrefix.'views.update');

            $api->delete('/_views/{resource}/{id}', [$savedViewsController, 'destroy'])
                ->name($namePrefix.'views.destroy');
        }

        // v1.20: fixed business KPI strip above resource list tables.
        $listKpisController = 'Tinoleaf\\Http\\Controllers\\ListKpisController';
        if (class_exists($listKpisController)) {
            $api->get('/_list-kpis/{resource}', self::controllerAction($listKpisController, '__invoke', 'show'))
                ->name($namePrefix.'list-kpis');
        }

        // v1.14: standalone custom pages (`kind: "custom"`).
        $customPageController = 'Tinoleaf\\Http\\Controllers\\CustomPageController';
        if (class_exists($customPageController)) {
            $pagePrefix = '/_pages/{page}';

            $api->get($pagePrefix.'/_tables/{block}', [$customPageController, 'tableRows'])
                ->name($namePrefix.'pages.tables');

            $api->get($pagePrefix.'/_forms/{block}', [$customPageController, 'showForm'])
                ->name($namePrefix.'pages.forms.show');

            $api->put($pagePrefix.'/_forms/{block}', [$customPageController, 'saveForm'])
                ->name($namePrefix.'pages.forms.save');

            $api->get($pagePrefix.'/_forms/{block}/_options/{field}', [$customPageController, 'formOptions'])
                ->name($namePrefix.'pages.forms.options');

            $api->post($pagePrefix.'/_forms/{block}/_options/{field_path}', [$customPageController, 'computeFormOptions'])
                ->where('field_path', '[A-Za-z0-9_.]+')
                ->name($namePrefix.'pages.forms.options.post');

            $api->post($pagePrefix.'/_actions/{action}', [$customPageController, 'runAction'])
                ->name($namePrefix.'pages.actions');
        }
    }

    /**
     * @return string|array{0: string, 1: string}
     */
    private static function controllerAction(string $controllerClass, string ...$candidates): string|array
    {
        foreach ($candidates as $method) {
            if (! method_exists($controllerClass, $method)) {
                continue;
            }

            return $method === '__invoke' ? $controllerClass : [$controllerClass, $method];
        }

        $fallback = $candidates[0] ?? '__invoke';

        return $fallback === '__invoke' ? $controllerClass : [$controllerClass, $fallback];
    }
}
