<?php

declare(strict_types=1);

namespace Tinoleaf\Console\Stubs;

use Tinoleaf\Console\Support\Lang;

/**
 * Renders app/Providers/AdminPanelProvider.php for tinoleaf:install.
 */
final class AdminPanelStubRenderer
{
    public static function render(string $path, Lang $lang): string
    {
        $id = str_replace('/', '-', ltrim($path, '/'));
        $idExport = var_export($id, true);
        $pathExport = var_export($path, true);
        $header = $lang->pick(
            'Panel quản trị: Tinoleaf vẽ từ các khai báo này. Thêm resource bằng make:tinoleaf-resource.',
            'Admin panel: Tinoleaf draws the interface from these declarations. Add resources with make:tinoleaf-resource.',
        );

        return <<<PHP
<?php

declare(strict_types=1);

namespace App\Providers;

use App\Policies\AdminPanelPolicy;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Schema\Locale;

/**
 * {$header}
 */
final class AdminPanelProvider extends PanelProvider
{
    public function panel(Panel \$panel): Panel
    {
        return \$panel
            ->id({$idExport})
            ->path({$pathExport})
            ->brand((string) config('app.name', 'Admin'))
            ->locale(Locale::Vi)
            ->access([AdminPanelPolicy::class, 'viewPanel'])
            ->loginGuard([AdminPanelPolicy::class, 'loginGuard']);
    }
}

PHP;
    }
}
