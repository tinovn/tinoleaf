<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Testing\TestResponse;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\Response;
use Tests\TestCase;

final class TrustedProxyTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        foreach ([
            'APP_NAME' => 'Shop',
            'APP_ENV' => 'production',
            'APP_DEBUG' => 'false',
            'APP_URL' => 'https://tinoleaf.tino.page',
            'ADMIN_PATH' => '/php/admin',
            'ASSET_PREFIX' => '/php',
            'SESSION_PATH' => '/php',
            'SESSION_COOKIE' => 'tinoleaf_php_session',
            'SESSION_SECURE_COOKIE' => 'true',
            'SESSION_SAME_SITE' => 'lax',
            'SESSION_DRIVER' => 'database',
        ] as $key => $value) {
            $this->setEnv($key, $value);
        }

        parent::setUp();
    }

    /**
     * @param  TestResponse<Response>  $response
     * @return array{session: Cookie, xsrf: string}
     */
    private function assertSubpathCookies(TestResponse $response, string $sessionCookie, string $wantPath): array
    {
        $cookies = $response->headers->getCookies();
        $foundSession = null;
        $foundXsrf = null;

        foreach ($cookies as $cookie) {
            if ($cookie->getName() === $sessionCookie) {
                $foundSession = $cookie;
            } elseif ($cookie->getName() === 'XSRF-TOKEN') {
                $foundXsrf = $cookie;
            } else {
                continue;
            }

            $this->assertTrue($cookie->isSecure(), "Cookie {$cookie->getName()} missing Secure");
            $this->assertSame('lax', strtolower((string) $cookie->getSameSite()), "Cookie {$cookie->getName()} missing SameSite=Lax");
            $this->assertSame($wantPath, $cookie->getPath(), "Cookie {$cookie->getName()} Path mismatch");
        }

        $this->assertInstanceOf(Cookie::class, $foundSession, "Missing {$sessionCookie} cookie");
        $this->assertInstanceOf(Cookie::class, $foundXsrf, 'Missing XSRF-TOKEN cookie');

        return [
            'session' => $foundSession,
            'xsrf' => urldecode((string) $foundXsrf->getValue()),
        ];
    }

    public function test_login_counters_use_forwarded_ip_from_trusted_local_proxy(): void
    {
        $boss = $this->createAdmin();

        for ($i = 0; $i < 5; $i++) {
            $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
                ->withHeaders([
                    'Host' => 'tinoleaf.tino.page',
                    'X-Forwarded-Proto' => 'https',
                    'X-Forwarded-For' => '203.0.113.7',
                    'Sec-Fetch-Site' => 'same-origin',
                ])
                ->postJson('http://tinoleaf.tino.page/php/admin/_login', [
                    'email' => $boss->email,
                    'password' => 'wrong password',
                ])
                ->assertStatus(422);
        }

        $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->withHeaders([
                'Host' => 'tinoleaf.tino.page',
                'X-Forwarded-Proto' => 'https',
                'X-Forwarded-For' => '203.0.113.7',
                'Sec-Fetch-Site' => 'same-origin',
            ])
            ->postJson('http://tinoleaf.tino.page/php/admin/_login', [
                'email' => $boss->email,
                'password' => 'password',
            ])
            ->assertTooManyRequests()
            ->assertHeader('Retry-After');

        // Another visitor behind the same 127.0.0.1 proxy is NOT locked out.
        $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->withHeaders([
                'Host' => 'tinoleaf.tino.page',
                'X-Forwarded-Proto' => 'https',
                'X-Forwarded-For' => '198.51.100.9',
                'Sec-Fetch-Site' => 'same-origin',
            ])
            ->postJson('http://tinoleaf.tino.page/php/admin/_login', [
                'email' => $boss->email,
                'password' => 'password',
            ])
            ->assertNoContent();
        Auth::forgetGuards();

        // The per-IP limit (20 / 15 min) also tracks the forwarded visitor IP rather than 127.0.0.1.
        for ($i = 0; $i < 20; $i++) {
            $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
                ->withHeaders([
                    'Host' => 'tinoleaf.tino.page',
                    'X-Forwarded-Proto' => 'https',
                    'X-Forwarded-For' => '203.0.113.20',
                    'Sec-Fetch-Site' => 'same-origin',
                ])
                ->postJson('http://tinoleaf.tino.page/php/admin/_login', [
                    'email' => "guest{$i}@example.com",
                    'password' => 'wrong',
                ])
                ->assertStatus(422);
        }

        $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->withHeaders([
                'Host' => 'tinoleaf.tino.page',
                'X-Forwarded-Proto' => 'https',
                'X-Forwarded-For' => '203.0.113.20',
                'Sec-Fetch-Site' => 'same-origin',
            ])
            ->postJson('http://tinoleaf.tino.page/php/admin/_login', [
                'email' => 'guest20@example.com',
                'password' => 'wrong',
            ])
            ->assertTooManyRequests();

        $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->withHeaders([
                'Host' => 'tinoleaf.tino.page',
                'X-Forwarded-Proto' => 'https',
                'X-Forwarded-For' => '203.0.113.21',
                'Sec-Fetch-Site' => 'same-origin',
            ])
            ->postJson('http://tinoleaf.tino.page/php/admin/_login', [
                'email' => 'guest20@example.com',
                'password' => 'wrong',
            ])
            ->assertStatus(422);
    }

    public function test_spoofed_forwarded_for_from_untrusted_peer_is_ignored(): void
    {
        $boss = $this->createAdmin();

        for ($i = 1; $i <= 5; $i++) {
            $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.50'])
                ->withHeaders([
                    'Host' => 'tinoleaf.tino.page',
                    'X-Forwarded-For' => "203.0.113.{$i}",
                    'Sec-Fetch-Site' => 'same-origin',
                ])
                ->postJson('http://tinoleaf.tino.page/php/admin/_login', [
                    'email' => $boss->email,
                    'password' => 'wrong password',
                ])
                ->assertStatus(422);
        }

        $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.50'])
            ->withHeaders([
                'Host' => 'tinoleaf.tino.page',
                'X-Forwarded-For' => '203.0.113.99',
                'Sec-Fetch-Site' => 'same-origin',
            ])
            ->postJson('http://tinoleaf.tino.page/php/admin/_login', [
                'email' => $boss->email,
                'password' => 'password',
            ])
            ->assertTooManyRequests();

        // Spoofed 203.0.113.1 was never charged when arriving from the real trusted proxy.
        $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->withHeaders([
                'Host' => 'tinoleaf.tino.page',
                'X-Forwarded-Proto' => 'https',
                'X-Forwarded-For' => '203.0.113.1',
                'Sec-Fetch-Site' => 'same-origin',
            ])
            ->postJson('http://tinoleaf.tino.page/php/admin/_login', [
                'email' => $boss->email,
                'password' => 'password',
            ])
            ->assertNoContent();
        Auth::forgetGuards();
    }

    public function test_production_subpath_proxy_handles_shell_cookies_csrf_pagination_and_assets(): void
    {
        $boss = $this->createAdmin();

        $loginPage = $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->withHeaders([
                'Host' => 'tinoleaf.tino.page',
                'X-Forwarded-For' => '203.0.113.7',
                'X-Forwarded-Proto' => 'https',
            ])
            ->get('http://tinoleaf.tino.page/php/admin/login')
            ->assertOk();

        $this->assertTrue(request()->isSecure());
        $this->assertSame('203.0.113.7', request()->ip());

        $loginBody = (string) $loginPage->getContent();
        $this->assertStringContainsString('href="/php/vendor/tinoleaf/tinoleaf.css?id=', $loginBody);
        $this->assertStringContainsString('src="/php/vendor/tinoleaf/tinoleaf.js?id=', $loginBody);

        $boot = $this->extractBootPayload($loginPage);
        $this->assertSame('/php/admin', $boot['panel']['path']);

        $firstCookies = $this->assertSubpathCookies($loginPage, 'tinoleaf_php_session', '/php');

        // Cross-site request without CSRF token is rejected with 403 + X-CSRF-Error: token-mismatch.
        $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->withHeaders([
                'Host' => 'tinoleaf.tino.page',
                'X-Forwarded-For' => '203.0.113.7',
                'X-Forwarded-Proto' => 'https',
                'Sec-Fetch-Site' => 'cross-site',
            ])
            ->postJson('http://tinoleaf.tino.page/php/admin/_login', [
                'email' => $boss->email,
                'password' => 'password',
            ])
            ->assertForbidden()
            ->assertHeader('X-CSRF-Error', 'token-mismatch');

        // Signing in with the XSRF-TOKEN cookie echoed into X-XSRF-TOKEN succeeds and sets subpath cookies.
        $signedIn = $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->withUnencryptedCookie('tinoleaf_php_session', (string) $firstCookies['session']->getValue())
            ->withHeaders([
                'Host' => 'tinoleaf.tino.page',
                'X-Forwarded-For' => '203.0.113.7',
                'X-Forwarded-Proto' => 'https',
                'Sec-Fetch-Site' => 'cross-site',
                'X-XSRF-TOKEN' => $firstCookies['xsrf'],
            ])
            ->postJson('http://tinoleaf.tino.page/php/admin/_login', [
                'email' => $boss->email,
                'password' => 'password',
            ])
            ->assertNoContent();
        $authCookies = $this->assertSubpathCookies($signedIn, 'tinoleaf_php_session', '/php');
        Auth::forgetGuards();

        // Authenticated session cookie works on /php/admin/_me and /php/admin/_rows/products.
        $me = $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->withUnencryptedCookie('tinoleaf_php_session', (string) $authCookies['session']->getValue())
            ->withHeaders([
                'Host' => 'tinoleaf.tino.page',
                'X-Forwarded-For' => '203.0.113.7',
                'X-Forwarded-Proto' => 'https',
            ])
            ->getJson('http://tinoleaf.tino.page/php/admin/_me')
            ->assertOk();
        $this->assertSame($boss->email, $me->json('email'));

        $rows = $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->withUnencryptedCookie('tinoleaf_php_session', (string) $authCookies['session']->getValue())
            ->withHeaders([
                'Host' => 'tinoleaf.tino.page',
                'X-Forwarded-For' => '203.0.113.7',
                'X-Forwarded-Proto' => 'https',
            ])
            ->getJson('http://tinoleaf.tino.page/php/admin/_rows/products')
            ->assertOk();
        $this->assertStringStartsWith(
            'https://tinoleaf.tino.page/php/admin/_rows/products',
            (string) $rows->json('first_page_url'),
        );
        Auth::forgetGuards();

        // An untrusted peer's X-Forwarded-Proto: https is stripped, keeping http:// and isSecure() === false.
        $untrustedRows = $this->actingAs($boss)
            ->withServerVariables(['REMOTE_ADDR' => '198.51.100.50'])
            ->withHeaders([
                'Host' => 'tinoleaf.tino.page',
                'X-Forwarded-Proto' => 'https',
            ])
            ->getJson('http://tinoleaf.tino.page/php/admin/_rows/products')
            ->assertOk();
        $this->assertFalse(request()->isSecure());
        $this->assertStringStartsWith(
            'http://tinoleaf.tino.page/php/admin/_rows/products',
            (string) $untrustedRows->json('first_page_url'),
        );

        // TrustHosts in production rejects an untrusted Host header.
        $evil = $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->withHeaders([
                'Host' => 'evil.example',
                'X-Forwarded-Proto' => 'https',
            ])
            ->get('http://evil.example/php/admin/login');
        $this->assertContains($evil->getStatusCode(), [400, 404]);

        // Renderer bundle at /vendor/tinoleaf/ and welcome route at / remain served.
        $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->withHeaders([
                'Host' => 'tinoleaf.tino.page',
                'X-Forwarded-Proto' => 'https',
            ])
            ->get('http://tinoleaf.tino.page/vendor/tinoleaf/tinoleaf.js')
            ->assertOk();

        $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->withHeaders([
                'Host' => 'tinoleaf.tino.page',
                'X-Forwarded-Proto' => 'https',
            ])
            ->get('http://tinoleaf.tino.page/')
            ->assertOk();
    }
}
