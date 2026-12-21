<?php

declare(strict_types=1);

namespace Tinoleaf\Console;

use Illuminate\Console\Command;
use InvalidArgumentException;
use Tinoleaf\Console\Stubs\AdminPanelStubRenderer;
use Tinoleaf\Console\Stubs\AdminPolicyStubRenderer;
use Tinoleaf\Console\Stubs\AdminTestStubRenderer;
use Tinoleaf\Console\Support\Lang;
use Tinoleaf\Console\Support\ModelInspector;
use Tinoleaf\Console\Support\SafeFileWriter;

/**
 * tinoleaf:install {--path=/admin} {--lang=vi}: scaffolds AdminPanelProvider, AdminPanelPolicy, and AdminPanelTest.
 * Never overwrites existing files or edits application files.
 */
final class InstallCommand extends Command
{
    protected $signature = 'tinoleaf:install
        {--path=/admin : The URL path of the admin panel}
        {--lang=vi : Language of messages and comments (vi or en)}';

    protected $description = 'Create the Tinoleaf admin panel provider, policy, and feature test';

    public function __construct(
        private readonly ?string $basePath = null,
        private readonly ?string $userModelClass = null,
    ) {
        parent::__construct();
    }

    public function handle(): int
    {
        try {
            $lang = Lang::parse((string) $this->option('lang'));
        } catch (InvalidArgumentException $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }

        $path = (string) $this->option('path');
        if (! self::isValidPanelPath($path)) {
            $this->error($lang->pick(
                '--path viết như /admin: chữ thường, số, - và _.',
                'Write --path like /admin: lowercase letters, digits, - and _.',
            ));

            return self::FAILURE;
        }

        $basePath = $this->basePath ?? $this->laravel->basePath();
        $userClass = $this->userModelClass ?? self::configuredUserModel();
        $inspectedUser = ModelInspector::inspectOrNull($userClass);

        $panelSource = AdminPanelStubRenderer::render($path, $lang);
        $policyResult = AdminPolicyStubRenderer::render($inspectedUser, $lang, $userClass);
        $testSource = AdminTestStubRenderer::render($path);

        SafeFileWriter::writeNew($this, $lang, $basePath, 'app/Providers/AdminPanelProvider.php', $panelSource);
        SafeFileWriter::writeNew($this, $lang, $basePath, 'app/Policies/AdminPanelPolicy.php', $policyResult['source']);
        SafeFileWriter::writeNew($this, $lang, $basePath, 'tests/Feature/AdminPanelTest.php', $testSource);

        $this->info($lang->pick(
            'Thêm vào bootstrap/providers.php:',
            'Add to bootstrap/providers.php:',
        ));
        $this->line('    App\\Providers\\AdminPanelProvider::class,');

        foreach ($policyResult['warnings'] as $warning) {
            $this->warn($warning);
        }

        return self::SUCCESS;
    }

    /**
     * Accepts /admin or nested lowercase paths like /back-office/admin: segments of [a-z0-9_-].
     */
    public static function isValidPanelPath(string $path): bool
    {
        if (strlen($path) < 2 || $path[0] !== '/') {
            return false;
        }

        foreach (explode('/', substr($path, 1)) as $segment) {
            if ($segment === '' || preg_match('/\A[a-z0-9_-]+\z/', $segment) !== 1) {
                return false;
            }
        }

        return true;
    }

    private static function configuredUserModel(): string
    {
        $configured = config('auth.providers.users.model');

        return is_string($configured) && $configured !== '' ? $configured : 'App\\Models\\User';
    }
}
