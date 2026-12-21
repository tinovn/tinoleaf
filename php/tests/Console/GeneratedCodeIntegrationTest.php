<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Console;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tinoleaf;

/**
 * End-to-end integration test running the real registered `tinoleaf:install` and
 * `make:tinoleaf-resource Product --generate` commands into a temporary app copy, loading
 * every generated PHP class, verifying `Panel::check()` + `tinoleaf:check`, and asserting
 * that the generated deny-by-default policy refuses `_schema` with HTTP 403.
 */
final class GeneratedCodeIntegrationTest extends ConsoleTestCase
{
    /** @var callable(string): void|null */
    private $autoloader = null;

    protected function tearDown(): void
    {
        if ($this->autoloader !== null) {
            spl_autoload_unregister($this->autoloader);
            $this->autoloader = null;
        }

        parent::tearDown();
    }

    public function test_generated_panel_resource_and_policy_boot_check_and_deny_by_default_over_http(): void
    {
        $base = $this->makeTempDir();
        $this->app->setBasePath($base);

        // Create real SQLite tables and real App\Models\* classes inside the temporary app directory.
        Schema::create('users', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->string('email')->unique();
            $table->timestamp('email_verified_at')->nullable();
            $table->string('password');
            $table->rememberToken();
            $table->boolean('is_admin')->default(false);
            $table->timestamps();
        });

        Schema::create('categories', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->string('slug')->unique();
            $table->timestamps();
        });

        Schema::create('products', static function (Blueprint $table): void {
            $table->id();
            $table->foreignId('category_id');
            $table->string('name');
            $table->string('sku')->unique();
            $table->bigInteger('price');
            $table->bigInteger('compare_price')->nullable();
            $table->integer('stock')->default(0);
            $table->boolean('is_visible')->default(true);
            $table->text('description')->nullable();
            $table->timestamps();
        });

        $this->writeTempAppModels($base);

        $this->autoloader = static function (string $class) use ($base): void {
            if (! str_starts_with($class, 'App\\')) {
                return;
            }
            $relative = str_replace('\\', DIRECTORY_SEPARATOR, substr($class, 4)).'.php';
            $path = $base.DIRECTORY_SEPARATOR.'app'.DIRECTORY_SEPARATOR.$relative;
            if (is_file($path)) {
                require_once $path;
            }
        };
        spl_autoload_register($this->autoloader);

        $this->app['config']->set('auth.providers.users.model', 'App\\Models\\User');

        // 1. Run the real package-registered Artisan commands into the temporary app base path.
        $this->artisan('tinoleaf:install')->assertSuccessful();
        $this->artisan('make:tinoleaf-resource', ['model' => 'Category', '--generate' => true])->assertSuccessful();
        $this->artisan('make:tinoleaf-resource', ['model' => 'Product', '--generate' => true])->assertSuccessful();

        $providerPath = $base.'/app/Providers/AdminPanelProvider.php';
        $adminPolicyPath = $base.'/app/Policies/AdminPanelPolicy.php';
        $categoryResourcePath = $base.'/app/Tinoleaf/Admin/Resources/CategoryResource.php';
        $categoryPolicyPath = $base.'/app/Policies/CategoryPolicy.php';
        $productResourcePath = $base.'/app/Tinoleaf/Admin/Resources/ProductResource.php';
        $productPolicyPath = $base.'/app/Policies/ProductPolicy.php';

        foreach ([
            $providerPath,
            $adminPolicyPath,
            $categoryResourcePath,
            $categoryPolicyPath,
            $productResourcePath,
            $productPolicyPath,
        ] as $generatedFile) {
            $this->assertPhpLintPasses($generatedFile);
        }
        $this->assertPintPasses($base.'/app');

        // 2. Follow the command's printed instruction: register CategoryResource and ProductResource in AdminPanelProvider.
        $providerSource = (string) file_get_contents($providerPath);
        $providerSource = str_replace(
            "use App\\Policies\\AdminPanelPolicy;\n",
            "use App\\Policies\\AdminPanelPolicy;\nuse App\\Tinoleaf\\Admin\\Resources\\CategoryResource;\nuse App\\Tinoleaf\\Admin\\Resources\\ProductResource;\n",
            $providerSource,
        );
        $providerSource = str_replace(
            "->loginGuard([AdminPanelPolicy::class, 'loginGuard']);",
            "->loginGuard([AdminPanelPolicy::class, 'loginGuard'])\n            ->resource(CategoryResource::class)\n            ->resource(ProductResource::class);",
            $providerSource,
        );
        file_put_contents($providerPath, $providerSource);
        $this->assertPhpLintPasses($providerPath);

        // 3. Boot the generated AdminPanelProvider — loads real Resource & Policy classes via Gate auto-discovery.
        $this->app->register('App\\Providers\\AdminPanelProvider', true);

        $panel = Tinoleaf::panel('admin');
        $this->assertNotNull($panel);
        $panel->check();
        Tinoleaf::check();

        // 4. `tinoleaf:check` verifies both static rules and live database columns on generated classes.
        $this->artisan('tinoleaf:check')
            ->assertSuccessful()
            ->expectsOutputToContain('Panel `admin`: hợp lệ (2 resource).');

        // 5. Verify HTTP endpoints: guest -> 401, non-admin -> 403, admin dashboard -> 200 (with resources hidden),
        //    and generated resource policies deny `_schema` with 403.
        $this->getJson('/admin/_me')->assertUnauthorized();

        /** @var class-string<Model&Authenticatable> $userModel */
        $userModel = 'App\\Models\\User';

        $regular = new $userModel;
        $regular->forceFill([
            'name' => 'Regular User',
            'email' => 'user@example.vn',
            'password' => 'hashed-password',
            'email_verified_at' => now(),
            'is_admin' => false,
        ])->save();

        $admin = new $userModel;
        $admin->forceFill([
            'name' => 'Admin User',
            'email' => 'admin@example.vn',
            'password' => 'hashed-password',
            'email_verified_at' => now(),
            'is_admin' => true,
        ])->save();

        $this->actingAs($regular)->getJson('/admin/_schema')->assertForbidden();

        $meRes = $this->actingAs($admin)->getJson('/admin/_me')->assertOk();
        JsonSchema::assert('Me', (string) $meRes->getContent());
        $this->assertSame('admin@example.vn', $meRes->json('email'));

        $dashRes = $this->actingAs($admin)->getJson('/admin/_schema')->assertOk();
        JsonSchema::assert('Page', (string) $dashRes->getContent());
        $this->assertSame([
            ['items' => [['label' => 'Tổng quan', 'page' => '', 'icon' => 'gauge']]],
        ], $dashRes->json('navigation'));

        $productSchema = $this->actingAs($admin)->getJson('/admin/_schema?page=products')->assertForbidden();
        JsonSchema::assert('Error', (string) $productSchema->getContent());

        $this->actingAs($admin)->getJson('/admin/_schema?page=products/create')->assertForbidden();
        $this->actingAs($admin)->getJson('/admin/_schema?page=categories')->assertForbidden();
    }

    private function writeTempAppModels(string $base): void
    {
        $modelsDir = $base.'/app/Models';
        mkdir($modelsDir, 0755, true);

        file_put_contents($modelsDir.'/User.php', <<<'PHP'
<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Foundation\Auth\User as Authenticatable;

final class User extends Authenticatable
{
    protected $table = 'users';

    /** @var list<string> */
    protected $hidden = ['password', 'remember_token'];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'is_admin' => 'boolean',
        ];
    }
}

PHP);

        file_put_contents($modelsDir.'/Category.php', <<<'PHP'
<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

final class Category extends Model
{
    protected $table = 'categories';

    /** @return HasMany<Product, $this> */
    public function products(): HasMany
    {
        return $this->hasMany(Product::class);
    }
}

PHP);

        file_put_contents($modelsDir.'/Product.php', <<<'PHP'
<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

final class Product extends Model
{
    protected $table = 'products';

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'is_visible' => 'boolean',
        ];
    }

    /** @return BelongsTo<Category, $this> */
    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }
}

PHP);
    }
}
