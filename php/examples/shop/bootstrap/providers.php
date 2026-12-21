<?php

use App\Providers\AdminPanelProvider;
use App\Providers\AppServiceProvider;
use App\Providers\WarehousePanelProvider;

return [
    AppServiceProvider::class,
    // docs:start provider-registration
    AdminPanelProvider::class,
    // docs:end
    WarehousePanelProvider::class,
];
