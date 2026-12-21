<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Auth;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Contracts\Debug\ExceptionHandler;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use RuntimeException;
use Throwable;
use Tinoleaf\Http\Controllers\AuthController;
use Tinoleaf\Panel;
use Tinoleaf\Tests\Auth\Support\AuthHttpTestCase;
use Tinoleaf\Tests\Support\JsonSchema;

/**
 * Ports `go/auth_test.go` (all 8 test functions + 5 rate-limit sub-cases) with `JsonSchema::assert`
 * validation on every JSON response.
 */
final class AuthHttpTest extends AuthHttpTestCase
{
    public function test_sign_in_keeps_the_session_only_for_a_panel_user(): void
    {
        $this->registerPanels($this->adminPanel());
        $admin = $this->createUser('admin@example.vn', isAdmin: true, isLocked: false);
        $browser = $this->newBrowser();
        $recaller = Auth::guard('web')->getRecallerName();

        $before = (string) $browser->get('/session-id')->assertOk()->getContent();
        $this->assertNotSame('', $before);

        $res = $browser->postJson('/admin/_login', self::loginBody('  admin@example.vn ', self::PASSWORD, false));
        $res->assertNoContent()->assertCookieMissing($recaller);
        $this->assertFalse($browser->hasRecallerCookie());

        $after = (string) $browser->get('/session-id')->assertOk()->getContent();
        $this->assertNotSame('', $after);
        $this->assertNotSame($before, $after, 'The session ID must rotate on sign-in.');

        $me = $browser->getJson('/admin/_me')->assertOk();
        JsonSchema::assert('Me', (string) $me->getContent());
        $this->assertSame([
            'id' => (string) $admin->getKey(),
            'name' => 'Minh Anh',
            'email' => 'admin@example.vn',
        ], $me->json());

        // Wrong HTTP verb on _login returns 405 Schema\Error.
        $wrongMethod = $browser->getJson('/admin/_login')->assertStatus(405);
        JsonSchema::assert('Error', (string) $wrongMethod->getContent());

        $browser->postJson('/admin/_logout')->assertNoContent();
        $unauth = $browser->getJson('/admin/_me')->assertUnauthorized();
        JsonSchema::assert('Error', (string) $unauth->getContent());

        // Open to guests too.
        $browser->postJson('/admin/_logout')->assertNoContent();
    }

    public function test_the_remember_cookie_only_when_asked(): void
    {
        $this->registerPanels($this->adminPanel());
        $admin = $this->createUser('admin@example.vn', isAdmin: true, isLocked: false);
        $browser = $this->newBrowser();
        $recaller = Auth::guard('web')->getRecallerName();

        $browser->postJson('/admin/_login', self::loginBody('admin@example.vn', self::PASSWORD, true))
            ->assertNoContent()
            ->assertCookie($recaller);
        $this->assertTrue($browser->hasRecallerCookie());

        // Dropping the session cookie still authenticates via the remember cookie.
        $viaRemember = $browser->withoutSessionCookie();
        $me = $viaRemember->getJson('/admin/_me')->assertOk();
        JsonSchema::assert('Me', (string) $me->getContent());

        // Locking the account immediately stops even an existing remember-cookie session.
        $admin->update(['is_locked' => true]);
        $locked = $viaRemember->withoutSessionCookie()->getJson('/admin/_me')->assertForbidden();
        JsonSchema::assert('Error', (string) $locked->getContent());
    }

    public function test_every_refusal_is_the_same_422(): void
    {
        $fixture = json_decode(
            (string) file_get_contents(JsonSchema::schemaDirectory().'/fixtures/validation-error.login.json'),
            true,
            512,
            JSON_THROW_ON_ERROR,
        );

        $cases = [
            'wrong password' => ['admin@example.vn', 'wrong password!', true, false],
            'unknown email' => ['nobody@example.vn', self::PASSWORD, true, false],
            'no panel access' => ['admin@example.vn', self::PASSWORD, false, false],
            'locked account' => ['admin@example.vn', self::PASSWORD, true, true],
        ];

        foreach ($cases as $name => [$email, $pw, $isAdmin, $isLocked]) {
            $this->resetTestApp();
            $this->registerPanels($this->adminPanel());
            $this->createUser('admin@example.vn', isAdmin: $isAdmin, isLocked: $isLocked);

            $browser = $this->newBrowser();
            $recaller = Auth::guard('web')->getRecallerName();

            $res = $browser->postJson('/admin/_login', self::loginBody($email, $pw, true));
            $res->assertStatus(422)->assertCookieMissing($recaller);
            JsonSchema::assert('ValidationError', (string) $res->getContent());
            $this->assertSame($fixture, $res->json(), "Uniform 422 mismatch for case: {$name}");

            $unauth = $browser->getJson('/admin/_me')->assertUnauthorized();
            JsonSchema::assert('Error', (string) $unauth->getContent());
            $this->assertSame('false', (string) $browser->get('/signed-in')->getContent(), "Case {$name} left session signed in");
        }
    }

    public function test_a_refused_sign_in_keeps_the_apps_own_session(): void
    {
        $this->registerPanels($this->adminPanel());
        $this->createUser('user@example.vn', isAdmin: false, isLocked: false);

        $browser = $this->newBrowser();
        $browser->postJson('/app-login', ['email' => 'user@example.vn'])->assertNoContent();
        $this->assertSame('true', (string) $browser->get('/signed-in')->getContent());

        $refused = $browser->postJson('/admin/_login', self::loginBody('user@example.vn', self::PASSWORD, false))
            ->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $refused->getContent());

        $this->assertSame('true', (string) $browser->get('/signed-in')->getContent(), 'App session must remain signed in');

        $forbidden = $browser->getJson('/admin/_me')->assertForbidden();
        JsonSchema::assert('Error', (string) $forbidden->getContent());
        $this->assertStringContainsString('không được vào khu quản trị', (string) $forbidden->getContent());
    }

    public function test_missing_fields_are_named_and_not_counted(): void
    {
        $this->registerPanels($this->adminPanel());
        $this->createUser('admin@example.vn', isAdmin: true, isLocked: false);

        $browser = $this->newBrowser();
        for ($i = 0; $i < 25; $i++) {
            $res = $browser->postJson('/admin/_login', ['email' => ' '])->assertStatus(422);
            JsonSchema::assert('ValidationError', (string) $res->getContent());
            $this->assertStringContainsString('Nhập email.', (string) $res->getContent());
            $this->assertStringContainsString('Nhập mật khẩu.', (string) $res->getContent());
        }

        $browser->postJson('/admin/_login', self::loginBody('admin@example.vn', self::PASSWORD, false))
            ->assertNoContent();
    }

    public function test_sign_in_counters(): void
    {
        // 1. Account and IP: 5 in 15 minutes, any case of the email; another IP is unaffected.
        $this->resetTestApp();
        $this->registerPanels($this->adminPanel());
        $this->createUser('admin@example.vn', isAdmin: true, isLocked: false);

        $attacker = $this->newBrowser()->withIp('203.0.113.7');
        for ($i = 0; $i < 5; $i++) {
            $res = $attacker->postJson('/admin/_login', self::loginBody('Admin@Example.vn', 'wrong password!', false))
                ->assertStatus(422);
            JsonSchema::assert('ValidationError', (string) $res->getContent());
        }

        $throttled = $attacker->postJson('/admin/_login', self::loginBody('admin@example.vn', self::PASSWORD, false))
            ->assertStatus(429);
        $this->assertNotNull($throttled->headers->get('Retry-After'));
        JsonSchema::assert('Error', (string) $throttled->getContent());
        $attacker->getJson('/admin/_me')->assertUnauthorized();

        $ownerElsewhere = $this->newBrowser()->withIp('198.51.100.9');
        $ownerElsewhere->postJson('/admin/_login', self::loginBody('admin@example.vn', self::PASSWORD, false))
            ->assertNoContent();

        // 2. Account and IP: marks, decomposed marks and full-width letters share one counter.
        $this->resetTestApp();
        $this->registerPanels($this->adminPanel());
        $this->createUser('admin@example.vn', isAdmin: true, isLocked: false);
        $browser = $this->newBrowser();
        foreach ([
            'ADMIN@EXAMPLE.VN',
            "\u{00e1}dmin@example.vn",
            "a\u{0301}dmin@example.vn",
            "\u{ff41}\u{ff44}\u{ff4d}\u{ff49}\u{ff4e}@example.vn",
            "\u{1ea0}dmin@example.vn",
        ] as $variant) {
            $browser->postJson('/admin/_login', self::loginBody($variant, 'wrong password!', false))
                ->assertStatus(422);
        }
        $throttledFold = $browser->postJson('/admin/_login', self::loginBody('admin@example.vn', self::PASSWORD, false))
            ->assertStatus(429);
        JsonSchema::assert('Error', (string) $throttledFold->getContent());

        // 3. IP: 20 in 15 minutes over every account, an IPv6 /64 counts as one.
        $this->resetTestApp();
        $this->registerPanels($this->adminPanel());
        for ($i = 0; $i < 20; $i++) {
            $ip = sprintf('2001:db8:1:2::%x', $i + 1);
            $this->newBrowser()->withIp($ip)
                ->postJson('/admin/_login', self::loginBody("u{$i}@example.vn", 'wrong password!', false))
                ->assertStatus(422);
        }
        $throttledIpv6 = $this->newBrowser()->withIp('2001:db8:1:2:ffff::1')
            ->postJson('/admin/_login', self::loginBody('other@example.vn', 'wrong password!', false))
            ->assertStatus(429);
        JsonSchema::assert('Error', (string) $throttledIpv6->getContent());

        $this->newBrowser()->withIp('2001:db8:1:3::1')
            ->postJson('/admin/_login', self::loginBody('other@example.vn', 'wrong password!', false))
            ->assertStatus(422);

        // 4. Account: 50 in an hour from every IP.
        $this->resetTestApp();
        $this->registerPanels($this->adminPanel());
        $this->createUser('admin@example.vn', isAdmin: true, isLocked: false);
        for ($i = 0; $i < 50; $i++) {
            $this->newBrowser()->withIp(sprintf('198.51.100.%d', $i + 1))
                ->postJson('/admin/_login', self::loginBody('admin@example.vn', 'wrong password!', false))
                ->assertStatus(422);
        }
        $throttledGlobal = $this->newBrowser()->withIp('192.0.2.1')
            ->postJson('/admin/_login', self::loginBody('admin@example.vn', 'wrong password!', false))
            ->assertStatus(429);
        JsonSchema::assert('Error', (string) $throttledGlobal->getContent());

        // 5. A success clears the account's counters.
        $this->resetTestApp();
        $this->registerPanels($this->adminPanel());
        $this->createUser('admin@example.vn', isAdmin: true, isLocked: false);
        $client = $this->newBrowser();
        for ($i = 0; $i < 4; $i++) {
            $client->postJson('/admin/_login', self::loginBody('admin@example.vn', 'wrong password!', false))
                ->assertStatus(422);
        }
        $client->postJson('/admin/_login', self::loginBody('admin@example.vn', self::PASSWORD, false))->assertNoContent();
        $client->postJson('/admin/_logout')->assertNoContent();
        for ($i = 0; $i < 4; $i++) {
            $client->postJson('/admin/_login', self::loginBody('admin@example.vn', 'wrong password!', false))
                ->assertStatus(422);
        }
        $client->postJson('/admin/_login', self::loginBody('admin@example.vn', self::PASSWORD, false))->assertNoContent();
    }

    public function test_the_panel_gate_on_every_endpoint(): void
    {
        $this->registerPanels($this->adminPanel());

        $guest = $this->getJson('/admin/_me')->assertUnauthorized();
        JsonSchema::assert('Error', (string) $guest->getContent());

        $locked = $this->createUser('locked@example.vn', isAdmin: true, isLocked: true);
        $forbidden = $this->actingAs($locked)->getJson('/admin/_me')->assertForbidden();
        JsonSchema::assert('Error', (string) $forbidden->getContent());

        $admin = $this->createUser('admin@example.vn', isAdmin: true, isLocked: false);
        $ok = $this->actingAs($admin)->getJson('/admin/_me')->assertOk();
        JsonSchema::assert('Me', (string) $ok->getContent());
    }

    public function test_a_failing_access_policy_answers_like_a_refusal(): void
    {
        $reported = [];
        $this->app->make(ExceptionHandler::class)->reportable(static function (Throwable $e) use (&$reported): bool {
            $reported[] = $e->getMessage();

            return false;
        });

        $panel = Panel::make('admin')
            ->access(static function (Authenticatable $u): bool {
                if (($u->email ?? '') === 'broken@example.vn') {
                    throw new RuntimeException('roles table is down');
                }

                return (bool) ($u->is_admin ?? false);
            })
            ->loginGuard(static fn (Authenticatable $u): bool => ! (bool) ($u->is_locked ?? false));

        $this->registerPanels($panel);
        $this->createUser('broken@example.vn', isAdmin: true, isLocked: false);
        $this->createUser('admin@example.vn', isAdmin: true, isLocked: false);

        $browser = $this->newBrowser();
        $failed = $browser->postJson('/admin/_login', self::loginBody('broken@example.vn', self::PASSWORD, false))
            ->assertStatus(422);
        $wrong = $browser->postJson('/admin/_login', self::loginBody('admin@example.vn', 'wrong password!', false))
            ->assertStatus(422);

        JsonSchema::assert('ValidationError', (string) $failed->getContent());
        $this->assertSame($wrong->json(), $failed->json());
        $this->assertContains('roles table is down', $reported);
        $browser->getJson('/admin/_me')->assertUnauthorized();
    }

    public function test_login_and_logout_handle_json_array_and_malformed_bodies_matching_go(): void
    {
        // Unit check on AuthController::decodeJsonPayload: {} -> [], [] / [1] / malformed -> null.
        $this->assertSame([], AuthController::decodeJsonPayload(Request::create('/admin/_login', 'POST', [], [], [], [], '{}')));
        $this->assertNull(AuthController::decodeJsonPayload(Request::create('/admin/_login', 'POST', [], [], [], [], '[]')));
        $this->assertNull(AuthController::decodeJsonPayload(Request::create('/admin/_login', 'POST', [], [], [], [], '[1]')));
        $this->assertNull(AuthController::decodeJsonPayload(Request::create('/admin/_login', 'POST', [], [], [], [], '{bad')));

        $this->registerPanels($this->adminPanel());
        $this->createUser('admin@example.vn', isAdmin: true, isLocked: false);
        $browser = $this->newBrowser();

        // _login rejects [] and [1] with Go's exact 422 missing-field ValidationError, and {bad with 400 Error.
        foreach (['[]', '[1]'] as $rawArray) {
            $res = $browser->rawJson('POST', '/admin/_login', $rawArray)->assertStatus(422);
            JsonSchema::assert('ValidationError', (string) $res->getContent());
            $this->assertSame([
                'email' => ['Nhập email.'],
                'password' => ['Nhập mật khẩu.'],
            ], $res->json('errors'));
        }

        $badSyntax = $browser->rawJson('POST', '/admin/_login', '{bad')->assertStatus(400);
        JsonSchema::assert('Error', (string) $badSyntax->getContent());

        // _logout ignores request body (matching Go go/http_auth.go:logout) and returns 204 for {}, [], [1].
        $browser->postJson('/admin/_login', self::loginBody('admin@example.vn', self::PASSWORD, false))->assertNoContent();
        $browser->rawJson('POST', '/admin/_logout', '[]')->assertNoContent();
        $browser->getJson('/admin/_me')->assertUnauthorized();
        $browser->rawJson('POST', '/admin/_logout', '[1]')->assertNoContent();
    }
}
