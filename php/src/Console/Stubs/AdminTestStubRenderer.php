<?php

declare(strict_types=1);

namespace Tinoleaf\Console\Stubs;

/**
 * Renders tests/Feature/AdminPanelTest.php for tinoleaf:install.
 */
final class AdminTestStubRenderer
{
    public static function render(string $path): string
    {
        $mePath = var_export($path.'/_me', true);

        return <<<PHP
<?php

declare(strict_types=1);

namespace Tests\Feature;

use Tests\TestCase;

final class AdminPanelTest extends TestCase
{
    public function test_admin_panel_checks_and_asks_for_sign_in(): void
    {
        \$this->artisan('tinoleaf:check')->assertSuccessful();

        \$this->getJson({$mePath})->assertUnauthorized();
    }
}

PHP;
    }
}
