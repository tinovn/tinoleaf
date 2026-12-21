<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Spike;

use Illuminate\Auth\AuthenticationException;
use Illuminate\Cache\RateLimiter;
use Illuminate\Foundation\Auth\User;
use Illuminate\Http\Request;
use Illuminate\Routing\Router;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Testing\TestResponse;
use Pdo\Sqlite;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;
use Tinoleaf\TinoleafServiceProvider;

final class HttpSpikeTest extends TestCase
{
    protected function getPackageProviders($app): array
    {
        return [TinoleafServiceProvider::class, SpikeProvider::class];
    }

    private function createTables(): void
    {
        Schema::create('users', function ($table): void {
            $table->id();
            $table->string('name');
            $table->string('email')->unique();
            $table->string('password');
            $table->rememberToken();
            $table->timestamps();
        });
        Schema::create('cache', function ($table): void {
            $table->string('key')->primary();
            $table->mediumText('value');
            $table->integer('expiration')->index();
        });
    }

    /** @param Router $router */
    protected function defineRoutes($router): void
    {
        $router->middleware('web')->prefix('admin')->group(function (Router $r): void {
            $r->get('/', fn () => response('<!DOCTYPE html><title>shell</title>'));
            $r->get('_me', fn () => response()->json(['ok' => true]));
            $r->post('_write', fn () => response()->noContent());
            $r->get('_auth', fn () => throw new AuthenticationException);
            $r->post('_login', function (Request $request) {
                $guard = Auth::guard('web');
                $before = $request->session()->getId();
                $ok = $guard->validate($request->only('email', 'password'));
                $loggedInAfterValidate = $guard->check();
                if ($ok) {
                    /** @var User $user */
                    $user = $guard->getLastAttempted();
                    $guard->login($user, $request->boolean('remember'));
                    $request->session()->regenerate();
                }

                return response()->json([
                    'ok' => $ok,
                    'validate_logged_in' => $loggedInAfterValidate,
                    'session_changed' => $before !== $request->session()->getId(),
                ]);
            });
        });
        $router->middleware('web')->get('/administrator', fn () => 'not the panel');
    }

    private function assertSecurityHeaders(TestResponse $response): void
    {
        $response->assertHeader('Content-Security-Policy', SpikePanelResponses::CSP);
        $response->assertHeader('X-Frame-Options', 'DENY');
        $response->assertHeader('X-Content-Type-Options', 'nosniff');
        $response->assertHeader('Referrer-Policy', 'same-origin');
    }

    private function enforceCsrf(): void
    {
        // The CSRF middleware lets every request through while the environment is "testing".
        $this->app['env'] = 'local';
    }

    public function test_csrf_failure_under_the_panel_is_403_with_the_header_and_an_error_body(): void
    {
        $this->enforceCsrf();
        $response = $this->postJson('/admin/_write');
        $response->assertStatus(403)->assertHeader('X-CSRF-Error', 'token-mismatch');
        $this->assertSecurityHeaders($response);
        JsonSchema::assert('Error', (string) $response->getContent());
    }

    public function test_a_same_origin_fetch_passes_without_a_token(): void
    {
        $this->enforceCsrf();
        $response = $this->withHeader('Sec-Fetch-Site', 'same-origin')->postJson('/admin/_write');
        $this->assertSame(204, $response->getStatusCode());
    }

    public function test_the_renderer_copies_the_xsrf_cookie_into_the_header(): void
    {
        $this->enforceCsrf();
        $first = $this->getJson('/admin/_me')->assertOk();
        $xsrf = $first->getCookie('XSRF-TOKEN', false);
        $session = $first->getCookie((string) config('session.cookie'), false);
        $this->assertNotNull($xsrf);
        $this->assertNotNull($session);
        $this->withUnencryptedCookie((string) config('session.cookie'), (string) $session->getValue())
            ->withHeader('X-XSRF-TOKEN', urldecode((string) $xsrf->getValue()))
            ->postJson('/admin/_write')
            ->assertNoContent();
    }

    public function test_framework_errors_under_the_panel_are_json_with_security_headers(): void
    {
        $missing = $this->getJson('/admin/_nope')->assertNotFound();
        $this->assertSecurityHeaders($missing);
        JsonSchema::assert('Error', (string) $missing->getContent());

        $method = $this->putJson('/admin')->assertStatus(405);
        $this->assertSecurityHeaders($method);
        JsonSchema::assert('Error', (string) $method->getContent());

        $guest = $this->getJson('/admin/_auth')->assertUnauthorized()->assertExactJson(['message' => 'Unauthenticated.']);
        $this->assertSecurityHeaders($guest);
    }

    public function test_paths_outside_the_panel_keep_their_headers(): void
    {
        $this->get('/administrator')->assertOk()->assertHeaderMissing('Content-Security-Policy');
    }

    public function test_validate_keeps_no_session_and_login_regenerates_the_id(): void
    {
        $this->createTables();
        DB::table('users')->insert(['name' => 'A', 'email' => 'a@example.vn', 'password' => Hash::make('secret-pass-1'), 'created_at' => now(), 'updated_at' => now()]);
        $recaller = Auth::guard('web')->getRecallerName();

        $wrong = $this->postJson('/admin/_login', ['email' => 'a@example.vn', 'password' => 'nope'])->assertOk();
        $wrong->assertJson(['ok' => false, 'validate_logged_in' => false]);

        $plain = $this->postJson('/admin/_login', ['email' => 'a@example.vn', 'password' => 'secret-pass-1']);
        $plain->assertJson(['ok' => true, 'validate_logged_in' => false, 'session_changed' => true]);
        $plain->assertCookieMissing($recaller);

        Auth::guard('web')->logout();
        $remember = $this->postJson('/admin/_login', ['email' => 'a@example.vn', 'password' => 'secret-pass-1', 'remember' => true]);
        $remember->assertJson(['ok' => true]);
        $remember->assertCookie($recaller);
    }

    public function test_rate_limiter_counts_hits_on_the_database_store(): void
    {
        $this->createTables();
        $limiter = new RateLimiter(Cache::store('database'));
        $this->assertSame(1, $limiter->increment('login:ip', 900));
        $this->assertSame(2, $limiter->increment('login:ip', 900));
        $this->assertSame(2, $limiter->attempts('login:ip'));
        $this->assertGreaterThan(0, $limiter->availableIn('login:ip'));
        $this->assertLessThanOrEqual(900, $limiter->availableIn('login:ip'));
        $this->assertSame('array', config('cache.stores.'.config('cache.default').'.driver'));
    }

    public function test_sqlite_fold_function_is_registered_when_the_connection_opens(): void
    {
        $this->requireSqlite();

        $this->assertSame('banh kem dau', DB::selectOne("select tinoleaf_fold('Bánh Kem Dâu') as f")->f);
        $nfd = \Normalizer::normalize('ĐỒ UỐNG', \Normalizer::FORM_D);
        $this->assertSame('do uong', DB::selectOne('select tinoleaf_fold(?) as f', [$nfd])->f);
        $this->assertSame([Sqlite::class], array_values(array_unique(SpikeProvider::$pdoClasses)));

        DB::reconnect();
        $after = DB::selectOne("select tinoleaf_fold('Đồ uống') as f");
        $this->assertSame('do uong', $after->f);
    }
}
