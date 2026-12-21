<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Panel;

use Illuminate\Auth\Access\Response as AccessResponse;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Tinoleaf\Exceptions\PanelConfigurationException;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Resource;
use Tinoleaf\Support\Assets;
use Tinoleaf\Tests\TestCase;
use Tinoleaf\Tinoleaf;

final class PanelBootTest extends TestCase
{
    public function test_renderer_bundle_is_embedded_and_served_under_vendor_tinoleaf(): void
    {
        foreach (['tinoleaf.js', 'tinoleaf.css', 'BUILD.txt'] as $file) {
            $path = Assets::path($file);
            $this->assertNotNull($path, "Missing bundle file {$file}");
            $this->assertFileExists($path);
        }

        $this->get('/vendor/tinoleaf/tinoleaf.js')
            ->assertOk()
            ->assertHeader('Content-Type', 'text/javascript; charset=utf-8');

        $this->get('/vendor/tinoleaf/tinoleaf.css')
            ->assertOk()
            ->assertHeader('Content-Type', 'text/css; charset=utf-8');

        $chunksDir = Assets::directory().'/chunks';
        $entries = array_values(array_filter(
            scandir($chunksDir) ?: [],
            static fn (string $name): bool => $name !== '.' && $name !== '..',
        ));
        $this->assertNotEmpty($entries);

        foreach ($entries as $entry) {
            $res = $this->get('/vendor/tinoleaf/chunks/'.$entry)->assertOk();
            $this->assertStringContainsString('javascript', (string) $res->headers->get('Content-Type'));
        }
    }

    public function test_null_cache_driver_stops_panel_boot(): void
    {
        config()->set('cache.default', 'null_store');
        config()->set('cache.stores.null_store', ['driver' => 'null']);

        $this->expectException(PanelConfigurationException::class);
        $this->expectExceptionMessage('the cache store is `null`');

        $this->registerTestPanel(
            Panel::make('admin')->access(static fn (): bool => true),
        );
    }

    public function test_array_cache_driver_logs_warning_outside_testing_environment(): void
    {
        $this->app['env'] = 'production';
        config()->set('cache.default', 'array');

        Log::spy();

        $this->registerTestPanel(
            Panel::make('admin')->access(static fn (): bool => true),
        );

        Log::shouldHaveReceived('warning')
            ->once()
            ->withArgs(static fn (string $msg, array $ctx): bool => str_contains($msg, 'cache store is array')
                && ($ctx['panel'] ?? null) === 'admin');
    }

    public function test_cache_limiter_store_and_failover_children_are_checked_at_boot(): void
    {
        // 1. cache.default = database + cache.limiter = null in production -> boot error.
        $this->refreshApplication();
        $this->app['env'] = 'production';
        config()->set('cache.default', 'database');
        config()->set('cache.limiter', 'null');
        config()->set('cache.stores.null', ['driver' => 'null']);

        try {
            $this->registerTestPanel(Panel::make('admin')->access(static fn (): bool => true));
            $this->fail('Expected PanelConfigurationException when cache.limiter is null');
        } catch (PanelConfigurationException $e) {
            $this->assertStringContainsString('the cache store is `null`', $e->getMessage());
        }

        // 2. cache.limiter = failover containing a null child store -> boot error.
        $this->refreshApplication();
        $this->app['env'] = 'production';
        config()->set('cache.default', 'database');
        config()->set('cache.limiter', 'failover_null');
        config()->set('cache.stores.null_leaf', ['driver' => 'null']);
        config()->set('cache.stores.failover_null', [
            'driver' => 'failover',
            'stores' => ['database', 'null_leaf'],
        ]);

        try {
            $this->registerTestPanel(Panel::make('admin')->access(static fn (): bool => true));
            $this->fail('Expected PanelConfigurationException when failover limiter includes null');
        } catch (PanelConfigurationException $e) {
            $this->assertStringContainsString('the cache store is `null`', $e->getMessage());
        }

        // 3. cache.default = file + cache.limiter = array in production -> logs warning.
        $this->refreshApplication();
        $this->app['env'] = 'production';
        config()->set('cache.default', 'file');
        config()->set('cache.limiter', 'array');
        Log::spy();

        $this->registerTestPanel(Panel::make('admin')->access(static fn (): bool => true));

        Log::shouldHaveReceived('warning')
            ->once()
            ->withArgs(static fn (string $msg, array $ctx): bool => str_contains($msg, 'cache store is array')
                && ($ctx['panel'] ?? null) === 'admin');

        // 4. cache.limiter = failover containing an array child store -> logs warning.
        $this->refreshApplication();
        $this->app['env'] = 'production';
        config()->set('cache.default', 'file');
        config()->set('cache.limiter', 'failover_array');
        config()->set('cache.stores.failover_array', [
            'driver' => 'failover',
            'stores' => ['file', 'array'],
        ]);
        Log::spy();

        $this->registerTestPanel(Panel::make('admin')->access(static fn (): bool => true));

        Log::shouldHaveReceived('warning')
            ->once()
            ->withArgs(static fn (string $msg, array $ctx): bool => str_contains($msg, 'cache store is array')
                && ($ctx['panel'] ?? null) === 'admin');
    }

    public function test_cross_panel_uniqueness_and_nested_path_checks(): void
    {
        $cases = [
            'same path' => [
                [
                    Panel::make('admin')->access(static fn (): bool => true),
                    Panel::make('second')->path('/admin')->access(static fn (): bool => true),
                ],
                'two panels use the path `/admin`',
            ],
            'same id' => [
                [
                    Panel::make('admin')->access(static fn (): bool => true),
                    Panel::make('admin')->path('/staff')->access(static fn (): bool => true),
                ],
                'two panels use the id `admin`',
            ],
            'nested child second' => [
                [
                    Panel::make('admin')->access(static fn (): bool => true),
                    Panel::make('stock')->path('/admin/stock')->access(static fn (): bool => true),
                ],
                'the panels at `/admin` and `/admin/stock` are nested',
            ],
            'nested parent second' => [
                [
                    Panel::make('stock')->path('/admin/stock')->access(static fn (): bool => true),
                    Panel::make('admin')->access(static fn (): bool => true),
                ],
                'the panels at `/admin/stock` and `/admin` are nested',
            ],
        ];

        foreach ($cases as $name => [$panels, $expected]) {
            $this->refreshApplication();
            try {
                foreach ($panels as $panel) {
                    $this->registerTestPanel($panel);
                }
                $this->fail("Expected PanelConfigurationException for case: {$name}");
            } catch (PanelConfigurationException $e) {
                $this->assertStringContainsString($expected, $e->getMessage(), "Case: {$name}");
            }
        }

        // Side-by-side prefixes (/admin and /administration) are not nested and boot cleanly.
        $this->refreshApplication();
        $this->registerTestPanel(Panel::make('admin')->access(static fn (): bool => true));
        $this->registerTestPanel(Panel::make('administration')->access(static fn (): bool => true));
        $this->assertCount(2, Tinoleaf::panels());
    }

    public function test_resource_policy_denies_by_default_and_supports_explicit_policy_override(): void
    {
        $user = new User;
        $user->forceFill(['id' => 1, 'email' => 'admin@example.vn']);
        $item = new BootTestItem;

        // No policy registered for BootTestItem -> every check returns false.
        $this->assertFalse(BootTestNoPolicyResource::canViewAny($user));
        $this->assertFalse(BootTestNoPolicyResource::canView($user, $item));
        $this->assertFalse(BootTestNoPolicyResource::canCreate($user));
        $this->assertFalse(BootTestNoPolicyResource::canUpdate($user, $item));
        $this->assertFalse(BootTestNoPolicyResource::canDelete($user, $item));
        $this->assertFalse(BootTestNoPolicyResource::canRestore($user, $item));
        $this->assertFalse(BootTestNoPolicyResource::canForceDelete($user, $item));

        // Gate registers DefaultPolicy (denies update), while OverrideResource specifies WarehouseItemPolicy (allows update).
        Gate::policy(BootTestItem::class, BootTestDefaultPolicy::class);

        $this->assertTrue(BootTestNoPolicyResource::canViewAny($user));
        $this->assertFalse(BootTestNoPolicyResource::canUpdate($user, $item));
        // Missing restore/forceDelete methods still deny even though before() returns null.
        $this->assertFalse(BootTestNoPolicyResource::canRestore($user, $item));
        $this->assertFalse(BootTestNoPolicyResource::canForceDelete($user, $item));

        $this->assertTrue(BootTestOverridePolicyResource::canUpdate($user, $item));
        $this->assertSame('deleted_at', BootTestOverridePolicyResource::softDeleteColumn());

        // updateRules prepends 'sometimes' only to top-level fields.
        $updateRules = BootTestOverridePolicyResource::updateRules($item);
        $this->assertSame(['sometimes', 'required', 'string'], $updateRules['name']);
        $this->assertSame(['sometimes', 'array'], $updateRules['tags']);
        $this->assertSame(['required', 'string'], $updateRules['tags.*']);
    }

    private function registerTestPanel(Panel $panel): void
    {
        $provider = new class($this->app, $panel) extends PanelProvider
        {
            public function __construct($app, private readonly Panel $given)
            {
                parent::__construct($app);
            }

            public function panel(Panel $panel): Panel
            {
                return $this->given;
            }
        };

        $this->app->register($provider, true);
    }
}

final class BootTestItem extends Model
{
    use SoftDeletes;

    protected $table = 'boot_test_items';
}

final class BootTestDefaultPolicy
{
    public function before(Authenticatable $user, string $ability): ?bool
    {
        return null;
    }

    public function viewAny(Authenticatable $user): bool
    {
        return true;
    }

    public function view(Authenticatable $user, BootTestItem $record): AccessResponse
    {
        return AccessResponse::allow();
    }

    public function create(Authenticatable $user): bool
    {
        return true;
    }

    public function update(Authenticatable $user, BootTestItem $record): AccessResponse
    {
        return AccessResponse::deny('Read-only');
    }

    public function delete(Authenticatable $user, BootTestItem $record): bool
    {
        return false;
    }
}

final class BootTestWarehousePolicy
{
    public function before(Authenticatable $user, string $ability): ?bool
    {
        return $ability === 'restore' ? true : null;
    }

    public function viewAny(Authenticatable $user): bool
    {
        return true;
    }

    public function view(Authenticatable $user, BootTestItem $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return false;
    }

    public function update(Authenticatable $user, BootTestItem $record): bool
    {
        return true;
    }

    public function delete(Authenticatable $user, BootTestItem $record): bool
    {
        return false;
    }
}

final class BootTestNoPolicyResource extends Resource
{
    protected static string $model = BootTestItem::class;

    public static function query(Authenticatable $user): Builder
    {
        return BootTestItem::query();
    }
}

final class BootTestOverridePolicyResource extends Resource
{
    protected static string $model = BootTestItem::class;

    protected static ?string $slug = 'stock';

    protected static ?string $policy = BootTestWarehousePolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return BootTestItem::query();
    }

    public static function rules(?Model $record = null): array
    {
        return [
            'name' => 'required|string',
            'tags' => ['sometimes', 'array'],
            'tags.*' => ['required', 'string'],
        ];
    }
}
