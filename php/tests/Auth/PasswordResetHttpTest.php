<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Auth;

use Carbon\CarbonImmutable;
use Illuminate\Http\Middleware\TrustProxies;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use RuntimeException;
use Tinoleaf\Auth\PasswordResetMail;
use Tinoleaf\Auth\TwoFactorManager;
use Tinoleaf\Panel;
use Tinoleaf\PasswordReset;
use Tinoleaf\Profile;
use Tinoleaf\Tests\Auth\Support\AuthHttpTestCase;
use Tinoleaf\Tests\Auth\Support\AuthTestUser;
use Tinoleaf\Tests\Support\JsonSchema;

/**
 * "Forgot password?" (`schema/v1/http-contract.md` §4), the same scenarios as `go/password_reset_test.go`:
 * `_forgot-password` answers the same for every email and sends a link built from APP_URL;
 * `_reset-password` takes a token once, ends the user's sessions and signs nobody in.
 */
final class PasswordResetHttpTest extends AuthHttpTestCase
{
    private const string APP_URL = 'https://shop.example.test';

    private const string NEW_PASSWORD = 'mat khau moi rat dai';

    private const string INVALID = 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.';

    protected function setUp(): void
    {
        parent::setUp();
        $this->useResetApp();
    }

    protected function tearDown(): void
    {
        TrustProxies::at([]);
        parent::tearDown();
    }

    private function useResetApp(string $sessionDriver = 'array', string $cacheStore = 'array'): void
    {
        if ($sessionDriver !== 'array' || $cacheStore !== 'array') {
            $this->resetTestApp($sessionDriver, $cacheStore);
        }
        config()->set('app.url', self::APP_URL);
        Mail::fake();
        // The default email goes out after the answer; run it at once to look at it.
        $this->withoutDefer();
        $this->registerPanels($this->resetPanel());
    }

    private function resetPanel(): Panel
    {
        return $this->adminPanel()
            ->profile(Profile::make()->twoFactor('Tiệm bánh Lá'))
            ->passwordReset(PasswordReset::make()->ttlMinutes(30));
    }

    /** @return array{email: string} */
    private static function forgotBody(string $email): array
    {
        return ['email' => $email];
    }

    /** @return array{email: string, token: string, password: string, password_confirmation: string} */
    private static function resetBody(string $email, string $token): array
    {
        return ['email' => $email, 'token' => $token, 'password' => self::NEW_PASSWORD, 'password_confirmation' => self::NEW_PASSWORD];
    }

    /** @return list<PasswordResetMail> */
    private static function sentMails(): array
    {
        /** @var list<PasswordResetMail> $mails */
        $mails = Mail::sent(PasswordResetMail::class)->values()->all();

        return $mails;
    }

    private static function linkOf(PasswordResetMail $mail): string
    {
        $start = strpos($mail->resetText, 'https://');
        self::assertNotFalse($start, "no link in {$mail->resetText}");

        return (string) strtok(substr($mail->resetText, $start), "\n");
    }

    private static function tokenOf(string $link): string
    {
        $query = (string) parse_url($link, PHP_URL_QUERY);
        parse_str($query, $params);

        return is_string($params['token'] ?? null) ? $params['token'] : '';
    }

    private function lastToken(): string
    {
        $mails = self::sentMails();
        $this->assertNotEmpty($mails);

        return self::tokenOf(self::linkOf($mails[count($mails) - 1]));
    }

    private function bootOf(string $html): string
    {
        $matched = preg_match('/<div id="tinoleaf" data-boot="([^"]*)"><\/div>/', $html, $m);
        $this->assertSame(1, $matched);

        return html_entity_decode($m[1], ENT_QUOTES | ENT_HTML5, 'UTF-8');
    }

    public function test_without_password_reset_both_endpoints_are_404_and_boot_says_nothing(): void
    {
        $this->resetTestApp();
        $this->registerPanels($this->adminPanel());
        $this->createUser('admin@example.vn');

        $this->postJson('/admin/_forgot-password', self::forgotBody('admin@example.vn'))->assertNotFound();
        $this->postJson('/admin/_reset-password', self::resetBody('admin@example.vn', str_repeat('a', 43)))->assertNotFound();
        $boot = $this->bootOf((string) $this->get('/admin/login')->assertOk()->getContent());
        $this->assertStringNotContainsString('password_reset', $boot);
    }

    public function test_the_login_page_offers_password_reset_and_its_pages_are_served(): void
    {
        $boot = $this->bootOf((string) $this->get('/admin/login')->assertOk()->getContent());
        JsonSchema::assert('Boot', $boot);
        $this->assertTrue(json_decode($boot, true, 512, JSON_THROW_ON_ERROR)['password_reset']);
        $this->get('/admin/forgot-password')->assertOk();
        $this->get('/admin/reset-password?token=x&email=y')->assertOk();
    }

    public function test_the_reset_link_starts_with_app_url_whatever_host_the_request_names(): void
    {
        TrustProxies::at('*');
        $this->createUser('admin@example.vn');
        $this->withHeaders(['X-Forwarded-Host' => 'evil.example.com', 'Forwarded' => 'host=evil.example.com'])
            ->postJson('http://evil.example.com/admin/_forgot-password', self::forgotBody('admin@example.vn'))
            ->assertOk();

        $mails = self::sentMails();
        $this->assertCount(1, $mails);
        $this->assertTrue($mails[0]->hasTo('admin@example.vn'));
        $this->assertSame('Đặt lại mật khẩu Tiệm bánh Lá', $mails[0]->resetSubject);
        $link = self::linkOf($mails[0]);
        $this->assertStringStartsWith(self::APP_URL.'/admin/reset-password?token=', $link);
        $this->assertStringEndsWith('&email=admin%40example.vn', $link);
        $this->assertSame(43, strlen(self::tokenOf($link)));
        $this->assertStringNotContainsString('evil', $mails[0]->resetText);
        $this->assertStringContainsString('30 phút', $mails[0]->resetText);
        $this->assertSame($mails[0]->resetText, (string) $mails[0]->render());
    }

    public function test_every_email_gets_the_same_answer_and_only_a_real_allowed_one_is_mailed(): void
    {
        $this->createUser('admin@example.vn');
        $this->createUser('locked@example.vn', isLocked: true);
        $this->createUser('customer@example.vn', isAdmin: false);

        $first = $this->postJson('/admin/_forgot-password', self::forgotBody('admin@example.vn'))->assertOk();
        JsonSchema::assert('ActionResult', (string) $first->getContent());
        $this->assertSame(
            ['notification' => ['status' => 'success', 'title' => 'Nếu email có tài khoản, liên kết đặt lại mật khẩu đã được gửi.']],
            $first->json(),
        );
        foreach (['nobody@example.vn', 'locked@example.vn', 'customer@example.vn', 'admin@example.vn'] as $email) {
            $res = $this->postJson('/admin/_forgot-password', self::forgotBody($email))->assertOk();
            $this->assertSame((string) $first->getContent(), (string) $res->getContent(), $email);
        }
        $mails = self::sentMails();
        $this->assertCount(1, $mails);
        $this->assertTrue($mails[0]->hasTo('admin@example.vn'));
    }

    public function test_a_reset_link_works_once_ends_the_sessions_and_two_step_sign_in_still_applies(): void
    {
        $this->useResetApp(sessionDriver: 'database', cacheStore: 'database');
        $admin = $this->createUser('admin@example.vn');
        $signed = $this->newBrowser();
        $signed->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertNoContent();
        $remembered = $this->newBrowser();
        $remembered->postJson('/admin/_login', self::loginBody('admin@example.vn', self::PASSWORD, true))->assertNoContent();
        $before = (string) AuthTestUser::query()->findOrFail($admin->getKey())->getRememberToken();
        $this->assertSame(2, DB::table('sessions')->where('user_id', $admin->getKey())->count());

        $asker = $this->newBrowser();
        $asker->postJson('/admin/_forgot-password', self::forgotBody('admin@example.vn'))->assertOk();
        $token = $this->lastToken();
        $done = $asker->postJson('/admin/_reset-password', self::resetBody('admin@example.vn', $token))->assertOk();
        JsonSchema::assert('ActionResult', (string) $done->getContent());
        $this->assertSame('Đã đặt lại mật khẩu. Đăng nhập bằng mật khẩu mới.', $done->json('notification.title'));
        $this->assertSame('false', (string) $asker->get('/signed-in')->getContent());

        // The old sessions and the remember cookie no longer open the panel.
        $this->assertSame(0, DB::table('sessions')->where('user_id', $admin->getKey())->count());
        $signed->getJson('/admin/_me')->assertUnauthorized();
        $remembered->getJson('/admin/_me')->assertUnauthorized();
        $this->newBrowser()->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertStatus(422);
        // Used once: the same token fails with the one message on token.
        $again = $this->newBrowser()->postJson('/admin/_reset-password', self::resetBody('admin@example.vn', $token))->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $again->getContent());
        $this->assertSame(self::INVALID, $again->json('errors.token.0'));
        $after = (string) AuthTestUser::query()->findOrFail($admin->getKey())->getRememberToken();
        $this->assertNotSame('', $after);
        $this->assertNotSame($before, $after);

        // Two-step sign-in is not skipped by a reset.
        $now = CarbonImmutable::now();
        DB::table(TwoFactorManager::TABLE)->insert([
            'user_id' => (string) $admin->getKey(),
            'secret' => Crypt::encryptString('JBSWY3DPEHPK3PXP'),
            'recovery_codes' => json_encode([Hash::make('recovery-code')], JSON_THROW_ON_ERROR),
            'last_step' => 0,
            'confirmed_at' => $now,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
        $challenge = $this->newBrowser()->postJson('/admin/_login', self::loginBody('admin@example.vn', self::NEW_PASSWORD))->assertOk();
        $this->assertSame(['two_factor_required' => true], $challenge->json());
    }

    public function test_a_reset_from_a_browser_signed_in_as_the_user_ends_that_session_too(): void
    {
        $this->createUser('admin@example.vn');
        $browser = $this->newBrowser();
        $browser->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertNoContent();
        $browser->postJson('/admin/_forgot-password', self::forgotBody('admin@example.vn'))->assertOk();
        $browser->postJson('/admin/_reset-password', self::resetBody('admin@example.vn', $this->lastToken()))->assertOk();
        $browser->getJson('/admin/_me')->assertUnauthorized();
    }

    public function test_a_user_locked_after_the_link_cannot_use_it(): void
    {
        $admin = $this->createUser('admin@example.vn');
        $this->postJson('/admin/_forgot-password', self::forgotBody('admin@example.vn'))->assertOk();
        $token = $this->lastToken();
        $admin->forceFill(['is_locked' => true])->save();

        $this->postJson('/admin/_reset-password', self::resetBody('admin@example.vn', $token))
            ->assertStatus(422)
            ->assertJsonPath('errors.token.0', self::INVALID);
    }

    public function test_a_reset_token_works_only_for_its_own_email(): void
    {
        $this->createUser('admin@example.vn');
        $this->createUser('other@example.vn');
        $this->postJson('/admin/_forgot-password', self::forgotBody('admin@example.vn'))->assertOk();
        $token = $this->lastToken();
        foreach ([
            ['other@example.vn', $token],
            ['nobody@example.vn', $token],
            ['admin@example.vn', str_repeat('x', 43)],
            ['admin@example.vn', 'short'],
            ['', $token],
        ] as [$email, $candidate]) {
            $this->postJson('/admin/_reset-password', self::resetBody($email, $candidate))
                ->assertStatus(422)
                ->assertJsonPath('errors.token.0', self::INVALID);
        }
        // From another address: the five refusals above used up this one's tries.
        $this->newBrowser()->withIp('203.0.113.50')
            ->postJson('/admin/_reset-password', self::resetBody('admin@example.vn', $token))
            ->assertOk();
    }

    public function test_the_new_password_follows_the_profile_policy(): void
    {
        $token = str_repeat('t', 43);
        foreach ([
            ['', '', 'password', 'Nhập mật khẩu mới.'],
            ['ngan', 'ngan', 'password', 'Mật khẩu mới cần ít nhất 12 ký tự.'],
            [self::NEW_PASSWORD, 'khac', 'password_confirmation', 'Mật khẩu nhập lại không khớp.'],
        ] as [$password, $confirmation, $field, $message]) {
            $this->postJson('/admin/_reset-password', [
                'email' => 'a@example.vn', 'token' => $token, 'password' => $password, 'password_confirmation' => $confirmation,
            ])->assertStatus(422)->assertJsonPath("errors.{$field}.0", $message);
        }
        $this->postJson('/admin/_forgot-password', self::forgotBody(''))
            ->assertStatus(422)->assertJsonPath('errors.email.0', 'Nhập email.');
        $this->postJson('/admin/_forgot-password', self::forgotBody('khong-phai-email'))
            ->assertStatus(422)->assertJsonPath('errors.email.0', 'Email không đúng định dạng.');
    }

    public function test_three_links_per_email_and_ten_per_address_then_429(): void
    {
        for ($i = 0; $i < 3; $i++) {
            $this->postJson('/admin/_forgot-password', self::forgotBody('Nobody@Example.vn'))->assertOk();
        }
        $refused = $this->postJson('/admin/_forgot-password', self::forgotBody('nobody@example.vn'))
            ->assertStatus(429)
            ->assertHeader('Retry-After');
        JsonSchema::assert('Error', (string) $refused->getContent());

        $from = $this->newBrowser()->withIp('203.0.113.9');
        for ($i = 0; $i < 10; $i++) {
            $from->postJson('/admin/_forgot-password', self::forgotBody('someone'.chr(97 + $i).'@example.vn'))->assertOk();
        }
        $from->postJson('/admin/_forgot-password', self::forgotBody('another@example.vn'))
            ->assertStatus(429)
            ->assertHeader('Retry-After');
    }

    public function test_five_wrong_tokens_then_429_even_with_the_right_one(): void
    {
        $this->createUser('admin@example.vn');
        $this->postJson('/admin/_forgot-password', self::forgotBody('admin@example.vn'))->assertOk();
        $token = $this->lastToken();
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/admin/_reset-password', self::resetBody('admin@example.vn', str_repeat('w', 43)))->assertStatus(422);
        }
        $this->postJson('/admin/_reset-password', self::resetBody('admin@example.vn', $token))
            ->assertStatus(429)
            ->assertHeader('Retry-After');
        $this->newBrowser()->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertNoContent();
    }

    public function test_a_failing_send_using_still_answers_the_same_and_drops_the_link(): void
    {
        $this->resetTestApp();
        config()->set('app.url', self::APP_URL);
        $calls = [];
        $this->registerPanels($this->adminPanel()->passwordReset(PasswordReset::make()->sendUsing(
            static function (AuthTestUser $user, string $url) use (&$calls): void {
                $calls[] = [$user->email, $url];

                throw new RuntimeException('smtp down');
            },
        )));
        $admin = $this->createUser('admin@example.vn');
        $res = $this->postJson('/admin/_forgot-password', self::forgotBody('admin@example.vn'))->assertOk();
        $this->assertSame('Nếu email có tài khoản, liên kết đặt lại mật khẩu đã được gửi.', $res->json('notification.title'));
        $this->assertCount(1, $calls);
        $this->assertSame('admin@example.vn', $calls[0][0]);
        $this->assertStringStartsWith(self::APP_URL.'/admin/reset-password?token=', $calls[0][1]);
        $this->assertNull(cache()->get('tinoleaf:pwd_reset:admin:'.$admin->getKey()));
        // Dropped, so the next ask tries again at once instead of waiting a minute.
        $this->postJson('/admin/_forgot-password', self::forgotBody('admin@example.vn'))->assertOk();
        $this->assertCount(2, $calls);
    }

    public function test_a_short_app_key_fails_both_endpoints_the_same_for_every_email(): void
    {
        $this->createUser('admin@example.vn');
        // Laravel itself refuses every web request without a key; a 16-character AES-128 key passes it but
        // is too short to sign reset links.
        config()->set('app.cipher', 'AES-128-CBC');
        config()->set('app.key', str_repeat('k', 16));
        $this->app->forgetInstance('encrypter');
        foreach (['admin@example.vn', 'nobody@example.vn'] as $email) {
            $this->postJson('/admin/_forgot-password', self::forgotBody($email))->assertStatus(500);
            $this->postJson('/admin/_reset-password', self::resetBody($email, str_repeat('t', 43)))->assertStatus(500);
        }
        $this->assertSame([], self::sentMails());
    }

    public function test_the_reset_endpoints_need_csrf_like_every_other_write(): void
    {
        $this->app['env'] = 'local';
        $this->withHeader('Sec-Fetch-Site', 'cross-site')
            ->postJson('/admin/_forgot-password', self::forgotBody('a@example.vn'))
            ->assertForbidden()
            ->assertHeader('X-CSRF-Error', 'token-mismatch');
        $this->assertFalse(Auth::guard('web')->check());
    }
}
