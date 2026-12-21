<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Auth\Support;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Schema;
use Illuminate\Testing\TestResponse;
use Tinoleaf\Auth\TwoFactorManager;
use Tinoleaf\Database\TinoleafMigrations;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Tests\TestCase;
use Tinoleaf\Tinoleaf;

abstract class AuthHttpTestCase extends TestCase
{
    protected const string PASSWORD = 'correct-horse-battery';

    protected function setUp(): void
    {
        parent::setUp();
        Hash::setRounds(4);
        TwoFactorManager::useCipher(null);
        Tinoleaf::useTotpCipher(null);
        $this->setUpAuthDatabase();
    }

    protected function tearDown(): void
    {
        TwoFactorManager::useCipher(null);
        parent::tearDown();
    }

    protected function defineEnvironment($app): void
    {
        parent::defineEnvironment($app);
        $app['config']->set('auth.providers.users.model', AuthTestUser::class);
        $app['config']->set('hashing.bcrypt.rounds', 4);
    }

    protected function setUpAuthDatabase(): void
    {
        Schema::dropIfExists('hook_categories');
        Schema::dropIfExists('sessions');
        Schema::dropIfExists('cache');
        Schema::dropIfExists('users');
        TinoleafMigrations::dropTwoFactorTable();
        TinoleafMigrations::dropNotificationsTable();

        Schema::create('users', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->string('email')->unique();
            $table->string('password');
            $table->boolean('is_admin')->default(false);
            $table->boolean('is_locked')->default(false);
            $table->rememberToken();
            $table->timestamps();
        });

        Schema::create('sessions', static function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->foreignId('user_id')->nullable()->index();
            $table->string('ip_address', 45)->nullable();
            $table->text('user_agent')->nullable();
            $table->longText('payload');
            $table->integer('last_activity')->index();
        });

        Schema::create('cache', static function (Blueprint $table): void {
            $table->string('key')->primary();
            $table->mediumText('value');
            $table->integer('expiration')->index();
        });

        TinoleafMigrations::createTwoFactorTable();
        TinoleafMigrations::createNotificationsTable();
    }

    protected function resetTestApp(string $sessionDriver = 'array', string $cacheStore = 'array'): void
    {
        $this->refreshApplication();
        Hash::setRounds(4);
        config()->set('auth.providers.users.model', AuthTestUser::class);
        config()->set('session.driver', $sessionDriver);
        config()->set('cache.default', $cacheStore);
        TwoFactorManager::useCipher(null);
        Tinoleaf::useTotpCipher(null);
        $this->setUpAuthDatabase();
    }

    protected function registerPanels(Panel ...$panels): void
    {
        foreach ($panels as $panel) {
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

        $this->registerHelperRoutes();
    }

    protected function registerHelperRoutes(): void
    {
        Route::middleware('web')->get('/session-id', static fn (Request $r): string => $r->session()->getId());
        Route::middleware('web')->get('/signed-in', static fn (): string => Auth::guard('web')->check() ? 'true' : 'false');
        Route::middleware('web')->post('/app-login', static function (Request $r) {
            $email = (string) $r->input('email', '');
            $user = AuthTestUser::query()->where('email', $email)->firstOrFail();
            Auth::guard('web')->login($user);

            return response()->noContent();
        });
    }

    protected function adminPanel(): Panel
    {
        return Panel::make('admin')
            ->brand('Tiệm bánh Lá')
            ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
            ->loginGuard(static fn (Authenticatable $u): bool => ! (bool) ($u->is_locked ?? false));
    }

    protected function warehousePanel(): Panel
    {
        return Panel::make('warehouse')
            ->brand('Kho')
            ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
            ->loginGuard(static fn (Authenticatable $u): bool => ! (bool) ($u->is_locked ?? false));
    }

    protected function createUser(
        string $email,
        bool $isAdmin = true,
        bool $isLocked = false,
        string $name = 'Minh Anh',
        ?string $plainPassword = null,
    ): AuthTestUser {
        /** @var AuthTestUser $user */
        $user = AuthTestUser::query()->create([
            'name' => $name,
            'email' => $email,
            'password' => Hash::make($plainPassword ?? self::PASSWORD),
            'is_admin' => $isAdmin,
            'is_locked' => $isLocked,
        ]);

        return $user;
    }

    protected function newBrowser(?string $userAgent = null): TestBrowser
    {
        $browser = new TestBrowser($this);

        return $userAgent !== null ? $browser->withHeader('User-Agent', $userAgent) : $browser;
    }

    /** @return array{email: string, password: string, remember: bool} */
    protected static function loginBody(string $email, string $password = self::PASSWORD, bool $remember = false): array
    {
        return [
            'email' => $email,
            'password' => $password,
            'remember' => $remember,
        ];
    }

    /**
     * @param  array<string, mixed>  $data
     * @param  array<string, string>  $cookies
     * @param  array<string, string>  $headers
     * @param  array<string, scalar>  $server
     */
    public function dispatchBrowserRequest(
        string $method,
        string $uri,
        array $data,
        array $cookies,
        array $headers,
        array $server,
        bool $json,
        ?string $rawContent = null,
    ): TestResponse {
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->defaultHeaders = [];
        $this->serverVariables = [];

        $pending = $this->withCredentials()
            ->withUnencryptedCookies($cookies)
            ->withHeaders($headers)
            ->withServerVariables($server);

        if ($rawContent !== null) {
            $rawHeaders = array_merge([
                'CONTENT_LENGTH' => (string) strlen($rawContent),
                'CONTENT_TYPE' => 'application/json',
                'Accept' => 'application/json',
            ], $headers);

            return $pending->call(
                $method,
                $uri,
                [],
                $this->prepareCookiesForJsonRequest(),
                [],
                array_merge($this->transformHeadersToServerVars($rawHeaders), $server),
                $rawContent,
            );
        }

        if ($json) {
            return $pending->json($method, $uri, $data);
        }

        return match ($method) {
            'GET' => $pending->get($uri),
            'POST' => $pending->post($uri, $data),
            'PUT' => $pending->put($uri, $data),
            'PATCH' => $pending->patch($uri, $data),
            'DELETE' => $pending->delete($uri, $data),
            default => $pending->call($method, $uri, $data, $cookies, [], $server),
        };
    }
}
