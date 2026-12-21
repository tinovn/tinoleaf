<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Http;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\Route;
use Illuminate\Testing\TestResponse;
use RuntimeException;
use Symfony\Component\HttpFoundation\Response;
use Tinoleaf\ContextPicker;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Http\Middleware\PanelMiddleware;
use Tinoleaf\LoginHero;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

final class HeadersTest extends TestCase
{
    public function test_security_headers_are_attached_to_every_panel_response_and_omitted_outside(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->brand('Tiệm bánh <Lá>')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->loginGuard(static fn (Authenticatable $u): bool => ! (bool) ($u->is_locked ?? false)),
        );

        Route::middleware('web')->post('/admin/_test_write', static fn () => response()->noContent());
        Route::middleware('web')->get('/admin/_sandbox_file', static fn () => new Response(
            'png',
            200,
            ['Content-Security-Policy' => "sandbox; default-src 'none'", 'Content-Type' => 'image/png'],
        ));
        Route::middleware('web')->get('/admin/_boom', static fn () => throw new RuntimeException('select * from secret_tokens'));
        Route::middleware('web')->get('/administrator', static fn () => 'outside panel');
        Route::middleware('web')->get('/session-id', static fn () => 'outside session');

        // 200 HTML shell
        $this->assertPanelHeaders($this->get('/admin')->assertOk());
        $this->assertPanelHeaders($this->get('/admin/products/12/edit')->assertOk());

        // 401 guest on _me (both plain GET and JSON GET)
        $guestPlain = $this->get('/admin/_me')->assertUnauthorized();
        $this->assertPanelHeaders($guestPlain);
        JsonSchema::assert('Error', (string) $guestPlain->getContent());

        // 404 unknown _* endpoints (both GET and POST must be 404, not 405, and never fall back to HTML shell)
        $notFoundGet = $this->get('/admin/_nothing')->assertNotFound();
        $this->assertPanelHeaders($notFoundGet);
        JsonSchema::assert('Error', (string) $notFoundGet->getContent());

        $notFoundPost = $this->withHeader('Sec-Fetch-Site', 'same-origin')
            ->postJson('/admin/_nothing')
            ->assertNotFound();
        $this->assertPanelHeaders($notFoundPost);
        JsonSchema::assert('Error', (string) $notFoundPost->getContent());

        // 405 method not allowed
        $methodShell = $this->putJson('/admin')->assertStatus(405);
        $this->assertPanelHeaders($methodShell);
        JsonSchema::assert('Error', (string) $methodShell->getContent());

        $methodMe = $this->putJson('/admin/_me')->assertStatus(405);
        $this->assertPanelHeaders($methodMe);
        JsonSchema::assert('Error', (string) $methodMe->getContent());

        // 403 denied panel access & loginGuard
        $regular = self::makeUser(1, 'user@example.vn', isAdmin: false);
        $denied = $this->actingAs($regular)->getJson('/admin/_me')->assertForbidden();
        $this->assertPanelHeaders($denied);
        JsonSchema::assert('Error', (string) $denied->getContent());

        $lockedAdmin = self::makeUser(2, 'locked@example.vn', isAdmin: true, isLocked: true);
        $lockedRes = $this->actingAs($lockedAdmin)->getJson('/admin/_me')->assertForbidden();
        $this->assertPanelHeaders($lockedRes);
        JsonSchema::assert('Error', (string) $lockedRes->getContent());

        // 200 signed-in _me
        $admin = self::makeUser(3, 'admin@example.vn', isAdmin: true);
        $meRes = $this->actingAs($admin)->getJson('/admin/_me')->assertOk();
        $this->assertPanelHeaders($meRes);
        JsonSchema::assert('Me', (string) $meRes->getContent());

        // File endpoint sandbox CSP is preserved, not overwritten, and Cache-Control matches Go (`no-store`).
        $fileRes = $this->get('/admin/_sandbox_file')->assertOk();
        $fileRes->assertHeader('Content-Security-Policy', "sandbox; default-src 'none'");
        $fileRes->assertHeader('X-Content-Type-Options', 'nosniff');
        $fileRes->assertHeader('Cache-Control', 'no-store');
        $this->assertFalse(defined(PanelAccess::class.'::ATTR_TOTP_USED_STEPS'));

        // 500 unhandled exception under panel never leaks SQL/trace even if app.debug = true
        config()->set('app.debug', true);
        $boom = $this->getJson('/admin/_boom')->assertStatus(500);
        $this->assertPanelHeaders($boom);
        JsonSchema::assert('Error', (string) $boom->getContent());
        $this->assertStringNotContainsString('secret_tokens', (string) $boom->getContent());
        config()->set('app.debug', false);

        // 419 CSRF mismatch under panel becomes 403 + X-CSRF-Error: token-mismatch + Schema\Error
        $this->app['env'] = 'local';
        $csrf = $this->withHeader('Sec-Fetch-Site', 'cross-site')
            ->postJson('/admin/_test_write')
            ->assertForbidden()
            ->assertHeader('X-CSRF-Error', 'token-mismatch');
        $this->assertPanelHeaders($csrf);
        JsonSchema::assert('Error', (string) $csrf->getContent());

        // Paths outside the panel are untouched
        foreach (['/session-id', '/administrator'] as $outside) {
            $this->get($outside)->assertOk()->assertHeaderMissing('Content-Security-Policy');
        }
    }

    public function test_the_shell_page_escapes_boot_payload_without_inline_script_or_style(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->brand('Tiệm bánh </script><Lá>')
                ->access(static fn (): bool => true),
        );

        $res = $this->get('/admin/orders')->assertOk();
        $this->assertPanelHeaders($res);
        $body = (string) $res->getContent();

        $this->assertStringNotContainsString('<script>', $body);
        $this->assertStringNotContainsString('</script><Lá>', $body);
        $this->assertStringNotContainsString('<style', $body);
        $this->assertStringNotContainsString(' style=', $body);

        foreach ([
            '<html lang="vi">',
            '<title>Tiệm bánh &lt;/script&gt;&lt;Lá&gt;</title>',
            '/vendor/tinoleaf/tinoleaf.css?id=',
            '<script type="module" src="',
            '/vendor/tinoleaf/tinoleaf.js?id=',
        ] as $want) {
            $this->assertStringContainsString($want, $body);
        }

        $boot = $this->extractBootJson($body);
        JsonSchema::assert('Boot', $boot);
        $decoded = json_decode($boot, true, 512, JSON_THROW_ON_ERROR);
        $this->assertSame('Tiệm bánh </script><Lá>', $decoded['panel']['brand']['name']);
    }

    public function test_the_shell_page_with_asset_prefix_emits_root_relative_prefixed_assets(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->path('/go/admin')
                ->assetPrefix('/go')
                ->brand('Tiệm bánh Lá')
                ->access(static fn (): bool => true),
        );

        $res = $this->get('/go/admin/login')->assertOk();
        $this->assertPanelHeaders($res);
        $body = (string) $res->getContent();

        $this->assertStringContainsString('<link rel="stylesheet" href="/go/vendor/tinoleaf/tinoleaf.css?id=', $body);
        $this->assertStringContainsString('<script type="module" src="/go/vendor/tinoleaf/tinoleaf.js?id=', $body);
        $this->assertStringNotContainsString('href="http', $body);
        $this->assertStringNotContainsString('src="http', $body);

        $boot = $this->extractBootJson($body);
        JsonSchema::assert('Boot', $boot);
        $decoded = json_decode($boot, true, 512, JSON_THROW_ON_ERROR);
        $this->assertSame('/go/admin', $decoded['panel']['path']);

        $this->get('/vendor/tinoleaf/tinoleaf.js')->assertOk();
        $this->get('/vendor/tinoleaf/tinoleaf.css')->assertOk();
        $this->get('/go/vendor/tinoleaf/tinoleaf.js')->assertNotFound();
    }

    public function test_the_shell_lists_demo_logins_only_when_set(): void
    {
        $this->registerPanels(
            Panel::make('plain')->path('/plain')->access(static fn (): bool => true),
            Panel::make('demo')
                ->path('/demo')
                ->access(static fn (): bool => true)
                ->demoLogin('Quản trị Shop', 'admin@example.com', 'tinoleaf-demo-2026')
                ->demoLogin('Người dùng không có quyền', 'user@example.com', 'tinoleaf-demo-2026'),
        );

        $plainBoot = $this->extractBootJson((string) $this->get('/plain/login')->assertOk()->getContent());
        JsonSchema::assert('Boot', $plainBoot);
        $this->assertStringNotContainsString('demo_logins', $plainBoot);

        $demoBoot = $this->extractBootJson((string) $this->get('/demo/login')->assertOk()->getContent());
        JsonSchema::assert('Boot', $demoBoot);
        $decoded = json_decode($demoBoot, true, 512, JSON_THROW_ON_ERROR);
        $this->assertCount(2, $decoded['demo_logins']);
        $this->assertSame('admin@example.com', $decoded['demo_logins'][0]['email']);
        $this->assertSame('Người dùng không có quyền', $decoded['demo_logins'][1]['label']);
        $this->assertSame('tinoleaf-demo-2026', $decoded['demo_logins'][1]['password']);
    }

    public function test_v110_v111_v113_brand_chrome_login_scene_hero_and_compact_topbar_match_fixtures(): void
    {
        $stubProfile = new class {};

        $this->registerPanels(
            Panel::make('admin')
                ->path('/admin')
                ->brand('Shop')
                ->locale(Locale::Vi)
                ->staffArea()
                ->environmentLabel('Bản thử')
                ->profile($stubProfile)
                ->compactTopbar()
                ->loginHero(
                    LoginHero::make('/images/shop-login-hero.svg')
                        ->label('Không gian cửa hàng')
                        ->title('Quản lý đơn hàng và hàng hoá tại một nơi.')
                        ->text('Theo dõi doanh thu, tồn kho và đơn cần xử lý theo từng cửa hàng.'),
                )
                ->contextPicker(ContextPicker::make('Cửa hàng làm việc', '/shop/working-store'))
                ->access(static fn (): bool => true),
            Panel::make('themed')
                ->path('/themed')
                ->brand('Bếp & Kho')
                ->logo('/images/logo.svg')
                ->brandColor('#0f766e')
                ->chromeColor('#134e4a')
                ->loginScene()
                ->access(static fn (): bool => true),
            Panel::make('hero-min')
                ->path('/hero-min')
                ->brand('Tối giản')
                ->loginHero(LoginHero::make('/anh/dang-nhap.svg'))
                ->access(static fn (): bool => true),
            Panel::make('plain')
                ->path('/plain')
                ->brand('Mặc định')
                ->access(static fn (): bool => true),
        );

        $boss = self::makeUser(1, 'boss@example.vn', isAdmin: true);

        // 1. Compact Shop panel Boot matches schema/v1/fixtures/boot.shop-compact.json
        $wantFixture = (string) file_get_contents(JsonSchema::schemaDirectory().'/fixtures/boot.shop-compact.json');
        $compactBoot = $this->extractBootJson((string) $this->get('/admin')->assertOk()->getContent());
        JsonSchema::assert('Boot', $compactBoot);
        $this->assertEquals(
            json_decode($wantFixture, true, 512, JSON_THROW_ON_ERROR),
            json_decode($compactBoot, true, 512, JSON_THROW_ON_ERROR),
        );

        $compactPage = (string) $this->actingAs($boss)->getJson('/admin/_schema?page=')->assertOk()->getContent();
        JsonSchema::assert('Page', $compactPage);
        $this->assertEquals(
            json_decode($compactBoot, true, 512, JSON_THROW_ON_ERROR)['panel'],
            json_decode($compactPage, true, 512, JSON_THROW_ON_ERROR)['panel'],
        );

        // 2. Themed panel with chrome_color + login_scene
        $themedBoot = $this->extractBootJson((string) $this->get('/themed')->assertOk()->getContent());
        JsonSchema::assert('Boot', $themedBoot);
        $themedDecoded = json_decode($themedBoot, true, 512, JSON_THROW_ON_ERROR);
        $this->assertSame('#0f766e', $themedDecoded['panel']['brand']['color']);
        $this->assertSame('#134e4a', $themedDecoded['panel']['brand']['chrome_color']);
        $this->assertTrue($themedDecoded['panel']['brand']['login_scene']);

        $themedPage = (string) $this->actingAs($boss)->getJson('/themed/_schema?page=')->assertOk()->getContent();
        JsonSchema::assert('Page', $themedPage);
        $this->assertSame('#134e4a', json_decode($themedPage, true, 512, JSON_THROW_ON_ERROR)['panel']['brand']['chrome_color']);

        // 3. Minimal LoginHero omits optional label/title/text
        $minBoot = $this->extractBootJson((string) $this->get('/hero-min')->assertOk()->getContent());
        JsonSchema::assert('Boot', $minBoot);
        foreach (['compact_topbar', 'context_picker', '"label"', '"title"', '"text"'] as $absent) {
            $this->assertStringNotContainsString($absent, $minBoot);
        }

        // 4. Plain panel omits chrome_color, login_scene, login_hero, compact_topbar, context_picker
        $plainBoot = $this->extractBootJson((string) $this->get('/plain')->assertOk()->getContent());
        JsonSchema::assert('Boot', $plainBoot);
        foreach (['chrome_color', 'login_scene', 'compact_topbar', 'login_hero', 'context_picker'] as $absent) {
            $this->assertStringNotContainsString($absent, $plainBoot);
        }
    }

    public function test_context_picker_endpoints_of_all_panels_receive_csrf_conversion_and_security_headers(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->path('/admin')
                ->contextPicker(ContextPicker::make('Cửa hàng làm việc', '/shop/working-store'))
                ->access(static fn (): bool => true),
            Panel::make('warehouse')
                ->path('/warehouse')
                ->contextPicker(ContextPicker::make('Kho làm việc', '/warehouse-ctx/current'))
                ->access(static fn (): bool => true),
        );

        Route::middleware('web')->get('/shop/working-store', static fn () => response()->json([
            'value' => null,
            'all_label' => 'Tất cả cửa hàng',
            'options' => [
                ['value' => 'q1', 'label' => 'Quận 1'],
                ['value' => 'q3', 'label' => 'Quận 3'],
            ],
        ]));
        Route::middleware('web')->put('/shop/working-store', static fn () => response()->noContent());
        Route::middleware('web')->put('/warehouse-ctx/current', static fn () => response()->noContent());
        Route::middleware('web')->post('/admin/_records_csrf_probe', static fn () => response()->noContent());
        Route::middleware('web')->get('/shop/working-store/child', static fn () => 'sub-route outside picker');
        Route::middleware('web')->put('/app/unrelated-endpoint', static fn () => response()->noContent());

        // GET context_picker endpoint gets full panel security headers and valid ContextChoices schema.
        $getPicker = $this->getJson('/shop/working-store')->assertOk();
        $this->assertPanelHeaders($getPicker);
        JsonSchema::assert('ContextChoices', (string) $getPicker->getContent());

        // 405 on context_picker endpoint gets panel security headers + Schema\Error.
        $methodNotAllowed = $this->deleteJson('/shop/working-store')->assertStatus(405);
        $this->assertPanelHeaders($methodNotAllowed);
        JsonSchema::assert('Error', (string) $methodNotAllowed->getContent());

        // Enable real CSRF middleware (disabled only when app env === 'testing').
        $this->app['env'] = 'local';

        $referencePanelCsrf = $this->withHeader('Sec-Fetch-Site', 'cross-site')
            ->postJson('/admin/_records_csrf_probe', ['name' => 'x'])
            ->assertForbidden()
            ->assertHeader('X-CSRF-Error', 'token-mismatch');
        $this->assertPanelHeaders($referencePanelCsrf);
        JsonSchema::assert('Error', (string) $referencePanelCsrf->getContent());

        // Missing CSRF token on PUT context_picker (both registered panels) matches `{path}/_records` status, body, and headers.
        foreach (['/shop/working-store', '/warehouse-ctx/current'] as $pickerEndpoint) {
            $missingToken = $this->withHeader('Sec-Fetch-Site', 'cross-site')
                ->putJson($pickerEndpoint, ['value' => 'q1'])
                ->assertStatus($referencePanelCsrf->getStatusCode())
                ->assertHeader('X-CSRF-Error', 'token-mismatch');
            $this->assertPanelHeaders($missingToken);
            $this->assertSame((string) $referencePanelCsrf->getContent(), (string) $missingToken->getContent());

            // Wrong CSRF token on PUT context_picker also returns 403 + X-CSRF-Error: token-mismatch + security headers.
            $wrongToken = $this->withHeaders([
                'Sec-Fetch-Site' => 'cross-site',
                'X-CSRF-TOKEN' => 'expired-or-wrong-token',
                'X-XSRF-TOKEN' => 'expired-or-wrong-token',
            ])->putJson($pickerEndpoint, ['value' => 'q1'])
                ->assertStatus($referencePanelCsrf->getStatusCode())
                ->assertHeader('X-CSRF-Error', 'token-mismatch');
            $this->assertPanelHeaders($wrongToken);
            $this->assertSame((string) $referencePanelCsrf->getContent(), (string) $wrongToken->getContent());
        }

        // Valid same-origin PUT succeeds with 204 and full panel security headers.
        $validPut = $this->withHeader('Sec-Fetch-Site', 'same-origin')
            ->putJson('/shop/working-store', ['value' => 'q1'])
            ->assertNoContent();
        $this->assertPanelHeaders($validPut);

        // Unrelated app routes and sub-paths under context_picker are untouched (keep default 419 and no panel CSP).
        $this->get('/shop/working-store/child')
            ->assertOk()
            ->assertHeaderMissing('Content-Security-Policy');

        $outsideCsrf = $this->withHeader('Sec-Fetch-Site', 'cross-site')
            ->putJson('/app/unrelated-endpoint', ['value' => 'q1'])
            ->assertStatus(419);
        $outsideCsrf->assertHeaderMissing('X-CSRF-Error');
        $outsideCsrf->assertHeaderMissing('Content-Security-Policy');
    }

    private function assertPanelHeaders(TestResponse $response): void
    {
        $response->assertHeader('Content-Security-Policy', PanelMiddleware::CSP);
        $response->assertHeader('X-Frame-Options', 'DENY');
        $response->assertHeader('X-Content-Type-Options', 'nosniff');
        $response->assertHeader('Referrer-Policy', 'same-origin');
        $response->assertHeader('Cache-Control', 'no-store');
    }

    private function extractBootJson(string $html): string
    {
        $matched = preg_match('/<div id="tinoleaf" data-boot="([^"]*)"><\/div>/', $html, $matches);
        $this->assertSame(1, $matched, "Missing data-boot attribute in HTML:\n{$html}");

        return html_entity_decode($matches[1], ENT_QUOTES | ENT_HTML5, 'UTF-8');
    }

    private function registerPanels(Panel ...$panels): void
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
    }

    private static function makeUser(int $id, string $email, bool $isAdmin, bool $isLocked = false): User
    {
        $user = new User;
        $user->forceFill([
            'id' => $id,
            'name' => explode('@', $email)[0],
            'email' => $email,
            'is_admin' => $isAdmin,
            'is_locked' => $isLocked,
        ]);

        return $user;
    }
}
