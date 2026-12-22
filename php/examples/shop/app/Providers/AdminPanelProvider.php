<?php

declare(strict_types=1);

namespace App\Providers;

use App\Models\User;
use App\Policies\AdminPanelPolicy;
use App\Tinoleaf\Admin\Pages\ShiftOpsPage;
use App\Tinoleaf\Admin\Resources\CategoryResource;
use App\Tinoleaf\Admin\Resources\CustomerResource;
use App\Tinoleaf\Admin\Resources\OrderResource;
use App\Tinoleaf\Admin\Resources\ProductResource;
use App\Tinoleaf\Admin\Resources\StaffResource;
use App\Tinoleaf\Admin\Resources\TagResource;
use App\Tinoleaf\Admin\Widgets\DashboardWidgets;
use Tinoleaf\Appearance;
use Tinoleaf\ContextPicker;
use Tinoleaf\LoginHero;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\PasswordReset;
use Tinoleaf\Profile;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Schema\PeriodPresetKind;
use Tinoleaf\Tables\SavedViews;
use Tinoleaf\Widgets\DashboardPeriod;

final class AdminPanelProvider extends PanelProvider
{
    // docs:start panel

    public function panel(Panel $panel): Panel
    {
        $panel = $panel
            ->id('admin')
            ->path('/admin')
            ->brand('Shop')
            ->appearance(Appearance::make()->userChoice())
            ->locale(Locale::Vi)
            ->staffArea()
            ->compactTopbar()
            ->loginHero(
                LoginHero::make('/login-hero.svg')
                    ->label('Không gian cửa hàng')
                    ->title('Quản lý đơn hàng và hàng hoá tại một nơi.')
                    ->text('Theo dõi doanh thu, tồn kho và đơn cần xử lý theo từng cửa hàng.'),
            )
            ->contextPicker(ContextPicker::make('Cửa hàng làm việc', '/shop/working-store'))
            ->userRoles(static fn (User $user): string => StaffResource::roleLabel($user->role))
            ->databaseNotifications()
            ->tablePreferences()
            ->savedViews(
                SavedViews::make()->canShare(static fn (User $user): bool => (bool) $user->is_admin),
            )
            ->globalSearchPlaceholder('Tìm đơn hàng, sản phẩm, khách hàng')
            ->access([AdminPanelPolicy::class, 'viewPanel'])
            ->loginGuard([AdminPanelPolicy::class, 'loginGuard'])
            ->navigationGroup('Bán hàng')
            ->resource(OrderResource::class)
            ->resource(CustomerResource::class)
            ->customPage(ShiftOpsPage::make())
            ->navigationGroup('Hàng hoá')
            ->resource(ProductResource::class)
            ->resource(TagResource::class)
            // docs:start admin-cluster
            ->cluster('cai-dat', 'Cài đặt', Icon::Gear)
            ->clusterSection('Hàng hoá')
            ->resource(CategoryResource::class)
            ->clusterSection('Cửa hàng')
            ->resource(StaffResource::class)
            // docs:end
            // docs:start dashboard-period
            ->dashboardPeriod(
                DashboardPeriod::standard()
                    ->defaultPeriod(PeriodPresetKind::Days30)
                    ->allowCustom()
                    ->allowCompare()
                    ->defaultCompare()
                    ->maxDays(366),
            )
            // docs:end
            ->widgets([
                DashboardWidgets::numbers(),
                DashboardWidgets::revenueChart(),
                DashboardWidgets::ordersByStatus(),
                DashboardWidgets::latestOrders(),
                DashboardWidgets::pendingOrders(),
            ]);

        $panel = self::applyEnvConfig($panel, 'ADMIN_PATH', 'DEMO_LOGINS');

        // "Forgot password?": a reset link by email, built from APP_URL. While testing, MAIL_MAILER=log writes
        // the email to the log instead of sending it. Not on a public demo, as the profile page.
        if (! self::isPublicDemo()) {
            // docs:start shop-password-reset
            $panel->passwordReset(PasswordReset::make()->ttlMinutes(60));
            // docs:end
        }

        return $panel;
    }

    // docs:end

    /**
     * Applies path, asset prefix, demo logins and profile settings from environment variables.
     */
    public static function applyEnvConfig(Panel $panel, string $pathKey, string $demoKey): Panel
    {
        $path = trim(self::envString($pathKey));
        if ($path !== '') {
            $panel->path($path);
        }

        $assetPrefix = trim(self::envString('ASSET_PREFIX'));
        if ($assetPrefix !== '') {
            $panel->assetPrefix($assetPrefix);
        }

        $rawDemos = self::envString($demoKey);
        if ($rawDemos !== '') {
            foreach (explode(';', $rawDemos) as $entry) {
                $parts = explode('|', $entry, 3);
                if (count($parts) === 3) {
                    $panel->demoLogin(trim($parts[0]), trim($parts[1]), $parts[2]);
                }
            }
        }

        // Profile is disabled on a public demo whose accounts are shared across visitors.
        if (! self::isPublicDemo() && class_exists(Profile::class)) {
            // docs:start shop-profile
            $panel->profile(Profile::make()->twoFactor('Shop')->sessions());
            // docs:end
        }

        return $panel;
    }

    public static function isPublicDemo(): bool
    {
        return trim(self::envString('DEMO_LOGINS')) !== ''
            || trim(self::envString('WAREHOUSE_DEMO_LOGINS')) !== '';
    }

    public static function adminPath(): string
    {
        $raw = trim(self::envString('ADMIN_PATH'));
        if ($raw === '') {
            return '/admin';
        }

        $trimmed = rtrim($raw, '/');
        if ($trimmed === '') {
            return '';
        }

        return str_starts_with($trimmed, '/') ? $trimmed : '/'.$trimmed;
    }

    private static function envString(string $key): string
    {
        $raw = getenv($key);
        if ($raw === false) {
            $raw = $_ENV[$key] ?? $_SERVER[$key] ?? '';
        }

        return is_string($raw) ? $raw : '';
    }
}
