<?php

declare(strict_types=1);

namespace Tests;

use App\Models\Category;
use App\Models\Product;
use App\Models\User;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Http\Request;
use Illuminate\Support\Env;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use ReflectionProperty;
use Symfony\Component\HttpFoundation\Response;
use Tinoleaf\Schema\Json;

abstract class TestCase extends BaseTestCase
{
    /** @var array<string, string|false> */
    private array $overriddenEnv = [];

    public function createApplication(): Application
    {
        /** @var Application $app */
        $app = require Application::inferBasePath().'/bootstrap/app.php';

        if (! is_file($app->environmentPath().'/'.$app->environmentFile())) {
            $app->loadEnvironmentFrom('.env.example');
        }

        $app->make(Kernel::class)->bootstrap();

        return $app;
    }

    protected function setUp(): void
    {
        parent::setUp();

        $this->ensureAppKey();
    }

    protected function tearDown(): void
    {
        Request::setTrustedHosts([]);
        parent::tearDown();
        $this->restoreOverriddenEnv();
    }

    protected function ensureAppKey(): void
    {
        if (empty(config('app.key'))) {
            config()->set('app.key', 'base64:'.base64_encode(str_repeat('k', 32)));
        }
    }

    protected function setEnv(string $key, string $value): void
    {
        if (! array_key_exists($key, $this->overriddenEnv)) {
            $this->overriddenEnv[$key] = getenv($key);
        }

        putenv($key.'='.$value);
        $_ENV[$key] = $value;
        $_SERVER[$key] = $value;
        $this->resetEnvRepository();
    }

    protected function restoreOverriddenEnv(): void
    {
        if ($this->overriddenEnv === []) {
            return;
        }

        foreach ($this->overriddenEnv as $key => $previous) {
            if ($previous === false) {
                putenv($key);
                unset($_ENV[$key], $_SERVER[$key]);
            } else {
                putenv($key.'='.$previous);
                $_ENV[$key] = $previous;
                $_SERVER[$key] = $previous;
            }
        }

        $this->overriddenEnv = [];
        $this->resetEnvRepository();
    }

    private function resetEnvRepository(): void
    {
        if (property_exists(Env::class, 'repository')) {
            $prop = new ReflectionProperty(Env::class, 'repository');
            $prop->setValue(null, null);
        }
    }

    /**
     * Reboots the Laravel application with custom environment variables while keeping RefreshDatabase safe.
     *
     * @param  array<string, string>  $env
     */
    protected function rebootWithEnv(array $env): void
    {
        if ($this->app !== null && $this->app->bound('db')) {
            while (DB::transactionLevel() > 0) {
                DB::rollBack();
            }
            DB::disconnect();
        }

        foreach ($env as $key => $value) {
            $this->setEnv($key, $value);
        }

        $this->refreshApplication();
        $this->ensureAppKey();

        $connection = (string) config('database.default');
        $database = (string) config("database.connections.{$connection}.database");
        if ($database === ':memory:' || str_contains($database, 'mode=memory')) {
            $this->artisan('migrate');
        } else {
            DB::beginTransaction();
            $this->beforeApplicationDestroyed(static function (): void {
                while (DB::transactionLevel() > 0) {
                    DB::rollBack();
                }
            });
        }
    }

    protected function createAdmin(string $role = 'manager'): User
    {
        return User::factory()->create([
            'is_admin' => true,
            'role' => $role,
        ]);
    }

    protected function createStaff(string $role): User
    {
        return User::factory()->create([
            'is_admin' => true,
            'role' => $role,
        ]);
    }

    protected function createKitchen(): User
    {
        return User::factory()->create([
            'is_admin' => false,
            'is_warehouse' => true,
            'role' => 'kitchen',
        ]);
    }

    protected function createShopper(): User
    {
        return User::factory()->create([
            'is_admin' => false,
            'is_warehouse' => false,
        ]);
    }

    protected function createCategory(string $name, string $slug, int $position = 0): Category
    {
        return Category::query()->create([
            'name' => $name,
            'slug' => $slug,
            'position' => $position,
        ]);
    }

    protected function createProduct(
        Category $category,
        string $name,
        string $sku,
        int $price,
        int $stock,
        bool $isVisible = true,
    ): Product {
        return Product::query()->create([
            'category_id' => $category->id,
            'name' => $name,
            'sku' => $sku,
            'price' => $price,
            'stock' => $stock,
            'is_visible' => $isVisible,
        ]);
    }

    /**
     * @param  TestResponse<Response>  $response
     */
    protected function assertSchema(string $def, TestResponse $response): object
    {
        $decoded = Json::decode($def, (string) $response->getContent());
        $this->assertIsObject($decoded);

        return $decoded;
    }

    /**
     * @param  TestResponse<Response>  $response
     */
    protected function assertSecurityHeaders(TestResponse $response): void
    {
        $response->assertHeader('X-Frame-Options', 'DENY');
        $response->assertHeader('X-Content-Type-Options', 'nosniff');
        $response->assertHeader('Referrer-Policy', 'same-origin');
        $this->assertStringContainsString('no-store', (string) $response->headers->get('Cache-Control'));
        $this->assertStringContainsString(
            "frame-ancestors 'none'",
            (string) $response->headers->get('Content-Security-Policy'),
        );
    }

    /**
     * @param  TestResponse<Response>  $response
     */
    protected function assertValidationField(TestResponse $response, string $field): void
    {
        $response->assertStatus(422);
        $this->assertSchema('ValidationError', $response);
        $errors = $response->json("errors.{$field}");
        $this->assertIsArray($errors, "Expected validation error on {$field}, got: ".$response->getContent());
        $this->assertNotEmpty($errors);
    }

    /**
     * @param  TestResponse<Response>  $response
     */
    protected function assertValidationMessage(TestResponse $response, string $field, string $want): void
    {
        $this->assertValidationField($response, $field);
        $this->assertSame($want, $response->json("errors.{$field}.0"));
    }

    /**
     * @param  TestResponse<Response>  $response
     * @return array<string, mixed>
     */
    protected function extractBootPayload(TestResponse $response): array
    {
        $html = (string) $response->getContent();
        $this->assertMatchesRegularExpression('/<div id="tinoleaf" data-boot="([^"]*)"><\/div>/', $html);
        preg_match('/<div id="tinoleaf" data-boot="([^"]*)"><\/div>/', $html, $matches);
        $decodedJson = html_entity_decode($matches[1], ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $this->assertIsObject(Json::decode('Boot', $decodedJson));

        /** @var array<string, mixed> */
        return json_decode($decodedJson, true, 512, JSON_THROW_ON_ERROR);
    }
}
