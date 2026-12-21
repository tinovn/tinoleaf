<?php

declare(strict_types=1);

namespace App\Providers;

use App\Policies\AdminPanelPolicy;
use App\Policies\WarehousePanelPolicy;
use App\Tinoleaf\Warehouse\Resources\PreparingOrderResource;
use App\Tinoleaf\Warehouse\Resources\StockResource;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Schema\Locale;

// docs:start warehouse-panel
// docs:start warehouse-chrome-color

final class WarehousePanelProvider extends PanelProvider
{
    public function panel(Panel $panel): Panel
    {
        $panel = $panel
            ->id('warehouse')
            ->path('/warehouse')
            ->brand('Bếp & Kho')
            ->brandColor('#0f766e')
            ->chromeColor('#134e4a')
            ->locale(Locale::Vi)
            ->access([WarehousePanelPolicy::class, 'viewWarehouse'])
            ->loginGuard([AdminPanelPolicy::class, 'loginGuard'])
            ->resource(PreparingOrderResource::class)
            ->resource(StockResource::class);

        return AdminPanelProvider::applyEnvConfig($panel, 'WAREHOUSE_PATH', 'WAREHOUSE_DEMO_LOGINS');
    }
}

// docs:end
// docs:end
