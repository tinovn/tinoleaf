<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Console;

use Illuminate\Console\OutputStyle;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Output\BufferedOutput;
use Tinoleaf\Console\InstallCommand;
use Tinoleaf\Console\Support\Lang;
use Tinoleaf\Console\Support\SafeFileWriter;
use Tinoleaf\Tests\Console\Fixtures\BasicUser;
use Tinoleaf\Tests\Console\Fixtures\GuardedUser;
use Tinoleaf\Tests\Console\Fixtures\MinimalUser;
use Tinoleaf\Tests\Console\Fixtures\OddGuardsUser;
use Tinoleaf\Tests\Console\Fixtures\SchemaHelper;

/**
 * Ports go/internal/commands/install_test.go: deny-by-default AdminPanelPolicy, SafeFileWriter, and syntax checks.
 */
final class InstallCommandTest extends ConsoleTestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        SchemaHelper::createUserVariantTables();
    }

    public function test_install_with_admin_flag_and_guards(): void
    {
        $base = $this->makeTempDir();
        $this->registerConsoleCommand(new InstallCommand($base, GuardedUser::class));

        $this->artisan('tinoleaf:install', ['--path' => '/quan-tri', '--lang' => 'vi'])
            ->assertSuccessful()
            ->expectsOutputToContain('Đã tạo app/Providers/AdminPanelProvider.php')
            ->expectsOutputToContain('Đã tạo app/Policies/AdminPanelPolicy.php')
            ->expectsOutputToContain('Đã tạo tests/Feature/AdminPanelTest.php')
            ->expectsOutputToContain('App\\Providers\\AdminPanelProvider::class,');

        $panelPath = $base.'/app/Providers/AdminPanelProvider.php';
        $policyPath = $base.'/app/Policies/AdminPanelPolicy.php';
        $testPath = $base.'/tests/Feature/AdminPanelTest.php';

        $this->assertPhpLintPasses($panelPath);
        $this->assertPhpLintPasses($policyPath);
        $this->assertPhpLintPasses($testPath);
        $this->assertPintPasses($base);

        $panel = (string) file_get_contents($panelPath);
        $this->assertStringContainsString("->id('quan-tri')", $panel);
        $this->assertStringContainsString("->path('/quan-tri')", $panel);
        $this->assertStringContainsString("->brand((string) config('app.name', 'Admin'))", $panel);
        $this->assertStringContainsString('->locale(Locale::Vi)', $panel);
        $this->assertStringContainsString("->access([AdminPanelPolicy::class, 'viewPanel'])", $panel);
        $this->assertStringContainsString("->loginGuard([AdminPanelPolicy::class, 'loginGuard'])", $panel);

        $policy = (string) file_get_contents($policyPath);
        $code = self::codeOnly($policy);
        $this->assertStringNotContainsString('env(', $code);
        $this->assertStringContainsString('return (bool) $user->is_admin;', $code);
        $this->assertStringContainsString('! (bool) $user->is_locked', $code);
        $this->assertStringContainsString('$user->banned_at === null', $code);
        $this->assertStringContainsString('$user->two_factor_secret === null', $code);
        $this->assertStringContainsString('$user->email_verified_at !== null', $code);

        $test = (string) file_get_contents($testPath);
        $this->assertStringContainsString("\$this->artisan('tinoleaf:check')->assertSuccessful();", $test);
        $this->assertStringContainsString("\$this->getJson('/quan-tri/_me')->assertUnauthorized();", $test);
    }

    public function test_install_with_verified_email_only_uses_empty_admin_emails(): void
    {
        $base = $this->makeTempDir();
        $this->registerConsoleCommand(new InstallCommand($base, BasicUser::class));

        $this->artisan('tinoleaf:install', ['--lang' => 'en'])
            ->assertSuccessful()
            ->expectsOutputToContain('nobody may use the panel yet');

        $policyPath = $base.'/app/Policies/AdminPanelPolicy.php';
        $this->assertPhpLintPasses($policyPath);
        $this->assertPintPasses($base);

        $policy = (string) file_get_contents($policyPath);
        $code = self::codeOnly($policy);
        $this->assertStringNotContainsString('env(', $code);
        $this->assertStringContainsString('private const array ADMIN_EMAILS = [];', $code);
        $this->assertStringContainsString(
            'return in_array($user->email, self::ADMIN_EMAILS, true) && $user->email_verified_at !== null;',
            $code,
        );
        $this->assertStringContainsString('return $user->email_verified_at !== null;', $code);
    }

    public function test_install_with_unknown_or_minimal_user_refuses_everyone(): void
    {
        $base = $this->makeTempDir();
        $this->registerConsoleCommand(new InstallCommand($base, 'App\\Models\\MissingUser'));

        $this->artisan('tinoleaf:install', ['--lang' => 'vi'])
            ->assertSuccessful()
            ->expectsOutputToContain('Không đọc được bảng của User')
            ->expectsOutputToContain('loginGuard() cho mọi người qua');

        $policyPath = $base.'/app/Policies/AdminPanelPolicy.php';
        $this->assertPhpLintPasses($policyPath);
        $this->assertPintPasses($base);

        $policy = (string) file_get_contents($policyPath);
        $this->assertStringContainsString('// TODO(tinoleaf):', $policy);
        $this->assertStringContainsString('return false;', self::codeOnly($policy));
        $this->assertStringNotContainsString('env(', self::codeOnly($policy));

        // MinimalUser (has table, but no is_admin and no email_verified_at) also refuses everyone.
        $baseMin = $this->makeTempDir();
        $this->registerConsoleCommand(new InstallCommand($baseMin, MinimalUser::class));
        $this->artisan('tinoleaf:install', ['--lang' => 'en'])
            ->assertSuccessful()
            ->expectsOutputToContain('User has no is_admin nor a verified email');

        $minPolicy = (string) file_get_contents($baseMin.'/app/Policies/AdminPanelPolicy.php');
        $this->assertStringContainsString('return false;', self::codeOnly($minPolicy));
    }

    public function test_install_with_odd_guards_warns_and_falls_back_safely(): void
    {
        $base = $this->makeTempDir();
        $this->registerConsoleCommand(new InstallCommand($base, OddGuardsUser::class));

        $this->artisan('tinoleaf:install', ['--lang' => 'en'])
            ->assertSuccessful()
            ->expectsOutputToContain('User.locked_at is not nullable')
            ->expectsOutputToContain('nobody may use the panel yet');

        $policyPath = $base.'/app/Policies/AdminPanelPolicy.php';
        $this->assertPhpLintPasses($policyPath);
        $this->assertPintPasses($base);

        $code = self::codeOnly((string) file_get_contents($policyPath));
        $this->assertStringContainsString('private const array ADMIN_EMAILS = [];', $code);
        $this->assertStringNotContainsString('locked_at', $code);
        $this->assertStringContainsString('$user->email_verified_at !== null', $code);
    }

    public function test_install_never_overwrites_existing_files_or_dangling_symlinks(): void
    {
        $base = $this->makeTempDir();
        $this->registerConsoleCommand(new InstallCommand($base, GuardedUser::class));

        $this->artisan('tinoleaf:install')->assertSuccessful();

        $panelPath = $base.'/app/Providers/AdminPanelProvider.php';
        file_put_contents($panelPath, "<?php // keep me\n");

        // Second run must keep existing files untouched, print what it would write, and still show registration instructions.
        $this->artisan('tinoleaf:install', ['--lang' => 'en'])
            ->assertSuccessful()
            ->expectsOutputToContain('app/Providers/AdminPanelProvider.php exists and was not overwritten.')
            ->expectsOutputToContain('final class AdminPanelProvider extends PanelProvider')
            ->expectsOutputToContain('Add to bootstrap/providers.php:')
            ->expectsOutputToContain('App\\Providers\\AdminPanelProvider::class,');

        $this->assertSame("<?php // keep me\n", (string) file_get_contents($panelPath));

        // Dangling symlink must never be followed or overwritten.
        $target = $base.'/elsewhere.php';
        $link = $base.'/app/Providers/dangling.php';
        symlink($target, $link);

        $buffer = new BufferedOutput;
        $dummyCommand = new InstallCommand($base, GuardedUser::class);
        $dummyCommand->setOutput(new OutputStyle(
            new ArrayInput([]),
            $buffer,
        ));
        $written = SafeFileWriter::writeNew($dummyCommand, Lang::Vi, $base, 'app/Providers/dangling.php', "<?php\n");
        $this->assertFalse($written);
        $this->assertFileDoesNotExist($target);
        $this->assertStringContainsString('app/Providers/dangling.php đã có, không ghi đè.', $buffer->fetch());
    }

    public function test_install_rejects_invalid_path_and_lang_without_writing(): void
    {
        $base = $this->makeTempDir();
        $this->registerConsoleCommand(new InstallCommand($base, GuardedUser::class));

        foreach (['admin', '/', '/Admin', '/admin/', '/admin//x', '/../evil'] as $badPath) {
            $this->artisan('tinoleaf:install', ['--path' => $badPath])
                ->assertExitCode(1);
        }

        $this->artisan('tinoleaf:install', ['--lang' => 'fr'])
            ->assertExitCode(1)
            ->expectsOutputToContain('--lang must be vi or en');

        $this->assertDirectoryDoesNotExist($base.'/app');
        $this->assertDirectoryDoesNotExist($base.'/tests');
    }

    public function test_generated_admin_policy_denies_by_default_at_runtime(): void
    {
        $base = $this->makeTempDir();
        $this->registerConsoleCommand(new InstallCommand($base, BasicUser::class));
        $this->artisan('tinoleaf:install')->assertSuccessful();

        $source = (string) file_get_contents($base.'/app/Policies/AdminPanelPolicy.php');
        $uniqueClass = 'AdminPanelPolicyRuntime'.bin2hex(random_bytes(4));
        $evalSource = str_replace(
            ['<?php', 'namespace App\\Policies;', 'final class AdminPanelPolicy'],
            ['', 'namespace Tinoleaf\\Tests\\Console\\Generated;', 'final class '.$uniqueClass],
            $source,
        );
        eval($evalSource);

        $fqcn = 'Tinoleaf\\Tests\\Console\\Generated\\'.$uniqueClass;
        $policy = new $fqcn;

        $verifiedUser = new BasicUser;
        $verifiedUser->email = 'admin@example.com';
        $verifiedUser->email_verified_at = now();

        $unverifiedUser = new BasicUser;
        $unverifiedUser->email = 'admin@example.com';
        $unverifiedUser->email_verified_at = null;

        // ADMIN_EMAILS is empty -> nobody enters panel by default.
        $this->assertFalse($policy->viewPanel($verifiedUser));
        $this->assertFalse($policy->viewPanel($unverifiedUser));
        // loginGuard allows verified user and blocks unverified user.
        $this->assertTrue($policy->loginGuard($verifiedUser));
        $this->assertFalse($policy->loginGuard($unverifiedUser));
    }
}
