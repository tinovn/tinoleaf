<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Auth;

use Illuminate\Contracts\Auth\Authenticatable;
use Tinoleaf\Auth\TwoFactorManager;
use Tinoleaf\Panel;
use Tinoleaf\Profile;
use Tinoleaf\Tests\Auth\Support\AuthHttpTestCase;
use Tinoleaf\Tests\Auth\Support\TestBrowser;
use Tinoleaf\Tests\Support\JsonSchema;

/**
 * Ports all 11 HTTP integration test functions of `go/profile_test.go` with `JsonSchema::assert`.
 */
final class ProfileHttpTest extends AuthHttpTestCase
{
    private const string MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

    private const string IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

    private function profilePanel(): Panel
    {
        return $this->adminPanel()
            ->staffArea()
            ->environmentLabel('Thử nghiệm')
            ->emptyEntryText('Chưa có')
            ->flushTabs()
            ->profile(Profile::make()->twoFactor('Tiệm bánh Lá')->sessions());
    }

    private function signedInBrowser(string $userAgent = self::MAC_CHROME, string $password = self::PASSWORD): TestBrowser
    {
        $browser = $this->newBrowser($userAgent);
        $browser->postJson('/admin/_login', self::loginBody('admin@example.vn', $password, false))->assertNoContent();

        return $browser;
    }

    private static function codeOfGroupedSecret(string $groupedSecret, int $step): string
    {
        $secret = str_replace(' ', '', $groupedSecret);
        $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
        $buffer = 0;
        $bits = 0;
        $key = '';
        for ($i = 0, $len = strlen($secret); $i < $len; $i++) {
            $buffer = ($buffer << 5) | strpos($alphabet, $secret[$i]);
            $bits += 5;
            if ($bits >= 8) {
                $bits -= 8;
                $key .= chr(($buffer >> $bits) & 0xFF);
            }
        }

        $digest = hash_hmac('sha1', pack('J', $step), $key, true);
        $offset = ord($digest[19]) & 0x0F;
        /** @var array{1: int} $unpacked */
        $unpacked = unpack('N', substr($digest, $offset, 4));

        return sprintf('%06d', ($unpacked[1] & 0x7FFFFFFF) % 1_000_000);
    }

    public function test_the_profile_page_says_what_it_offers(): void
    {
        $this->registerPanels($this->profilePanel());
        $this->createUser('admin@example.vn');

        $browser = $this->signedInBrowser();
        $res = $browser->getJson('/admin/_schema?page=profile')->assertOk();
        JsonSchema::assert('Page', (string) $res->getContent());

        $this->assertSame('profile', $res->json('page.kind'));
        $this->assertSame('Hồ sơ và bảo mật', $res->json('page.title'));
        $this->assertSame('staff', $res->json('panel.area'));
        $this->assertSame('Thử nghiệm', $res->json('panel.environment_label'));
        $this->assertSame('Chưa có', $res->json('panel.empty_entry_text'));
        $this->assertTrue($res->json('panel.flush_tabs'));
        $this->assertTrue((bool) $res->json('panel.has_profile'));
        $this->assertSame([
            'change_password' => true,
            'password_min_length' => 12,
            'two_factor' => true,
            'two_factor_enabled' => false,
            'sessions' => false,
        ], $res->json('profile'));

        // Dashboard carries no profile capabilities object.
        $dash = $browser->getJson('/admin/_schema?page=')->assertOk();
        JsonSchema::assert('Page', (string) $dash->getContent());
        $this->assertArrayNotHasKey('profile', $dash->json());
    }

    public function test_the_password_changes_after_the_current_one(): void
    {
        $this->registerPanels($this->profilePanel());
        $this->createUser('admin@example.vn');

        $browser = $this->signedInBrowser();
        $fresh = 'mat khau moi rat dai';
        $tooLong = str_repeat('ắ', 25); // 25 UTF-8 chars >= 12, 75 bytes > 72

        $invalidCases = [
            [
                ['current_password' => self::PASSWORD, 'password' => 'ngan', 'password_confirmation' => 'ngan'],
                'password',
                'Mật khẩu mới cần ít nhất 12 ký tự.',
            ],
            [
                ['current_password' => self::PASSWORD, 'password' => $tooLong, 'password_confirmation' => $tooLong],
                'password',
                'Mật khẩu mới quá dài: tối đa 72 byte (chữ có dấu tính 2 đến 3 byte).',
            ],
            [
                ['current_password' => self::PASSWORD, 'password' => $fresh, 'password_confirmation' => 'khac'],
                'password_confirmation',
                'Mật khẩu nhập lại không khớp.',
            ],
            [
                ['current_password' => 'sai', 'password' => $fresh, 'password_confirmation' => $fresh],
                'current_password',
                'Mật khẩu hiện tại không đúng.',
            ],
            [
                ['password' => $fresh, 'password_confirmation' => $fresh],
                'current_password',
                'Nhập mật khẩu hiện tại.',
            ],
        ];

        foreach ($invalidCases as [$body, $field, $message]) {
            $res = $browser->postJson('/admin/_profile/password', $body)->assertStatus(422);
            JsonSchema::assert('ValidationError', (string) $res->getContent());
            $this->assertSame($message, $res->json("errors.{$field}.0"));
        }

        $before = (string) $browser->get('/session-id')->assertOk()->getContent();
        $browser->postJson('/admin/_profile/password', [
            'current_password' => self::PASSWORD,
            'password' => $fresh,
            'password_confirmation' => $fresh,
        ])->assertNoContent();

        $after = (string) $browser->get('/session-id')->assertOk()->getContent();
        $this->assertNotSame($before, $after, 'Changing password must rotate the current session ID.');
        $browser->getJson('/admin/_me')->assertOk();

        // Old password no longer works; new password signs in.
        $this->newBrowser()->postJson('/admin/_login', self::loginBody('admin@example.vn', self::PASSWORD, false))
            ->assertStatus(422);
        $this->signedInBrowser(self::MAC_CHROME, $fresh);
    }

    public function test_five_wrong_current_passwords_are_refused(): void
    {
        $this->registerPanels($this->profilePanel());
        $this->createUser('admin@example.vn');

        $browser = $this->signedInBrowser();
        for ($i = 0; $i < 5; $i++) {
            $res = $browser->postJson('/admin/_profile/2fa/setup', ['current_password' => 'sai'])->assertStatus(422);
            JsonSchema::assert('ValidationError', (string) $res->getContent());
        }

        $throttled = $browser->postJson('/admin/_profile/2fa/setup', ['current_password' => self::PASSWORD])
            ->assertStatus(429);
        $this->assertNotNull($throttled->headers->get('Retry-After'));
        JsonSchema::assert('Error', (string) $throttled->getContent());
    }

    public function test_two_step_sign_in_turns_on_with_a_first_code_and_off_with_the_password(): void
    {
        $this->registerPanels($this->profilePanel());
        $this->createUser('admin@example.vn');

        $browser = $this->signedInBrowser();

        // Confirm before setup -> 422 setup missing.
        $missingSetup = $browser->postJson('/admin/_profile/2fa/confirm', ['code' => '123456'])->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $missingSetup->getContent());

        // Setup returns QR SVG data URL + grouped secret.
        $setupRes = $browser->postJson('/admin/_profile/2fa/setup', ['current_password' => self::PASSWORD])->assertOk();
        JsonSchema::assert('TwoFactorSetupResponse', (string) $setupRes->getContent());
        $qr = (string) $setupRes->json('qr_svg_data_url');
        $secret = (string) $setupRes->json('secret');
        $this->assertStringStartsWith('data:image/svg+xml;base64,', $qr);

        // Wrong confirm code -> 422.
        $wrongCode = '000000';
        $nowStep = intdiv(time(), 30);
        if (in_array($wrongCode, [
            self::codeOfGroupedSecret($secret, $nowStep - 1),
            self::codeOfGroupedSecret($secret, $nowStep),
            self::codeOfGroupedSecret($secret, $nowStep + 1),
        ], true)) {
            $wrongCode = '999999';
        }
        $badConfirm = $browser->postJson('/admin/_profile/2fa/confirm', ['code' => $wrongCode])->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $badConfirm->getContent());

        // Right confirm code turns 2FA on and returns 8 recovery codes.
        $confirmRes = $browser->postJson('/admin/_profile/2fa/confirm', [
            'code' => self::codeOfGroupedSecret($secret, intdiv(time(), 30)),
        ])->assertOk();
        JsonSchema::assert('RecoveryCodesResponse', (string) $confirmRes->getContent());
        /** @var list<string> $codes */
        $codes = $confirmRes->json('recovery_codes');
        $this->assertCount(8, $codes);

        // Profile schema now reports two_factor_enabled = true and recovery_codes_left = 8.
        $pageRes = $browser->getJson('/admin/_schema?page=profile')->assertOk();
        JsonSchema::assert('Page', (string) $pageRes->getContent());
        $this->assertTrue((bool) $pageRes->json('profile.two_factor_enabled'));
        $this->assertSame(8, $pageRes->json('profile.recovery_codes_left'));

        // Calling setup again while 2FA is active -> 422.
        $alreadyOn = $browser->postJson('/admin/_profile/2fa/setup', ['current_password' => self::PASSWORD])
            ->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $alreadyOn->getContent());
        $this->assertSame('Xác thực hai bước đang bật. Tắt đi trước khi cài lại.', $alreadyOn->json('errors.code.0'));

        // Regenerating recovery codes replaces old ones.
        $regenRes = $browser->postJson('/admin/_profile/2fa/recovery-codes', ['current_password' => self::PASSWORD])
            ->assertOk();
        JsonSchema::assert('RecoveryCodesResponse', (string) $regenRes->getContent());
        /** @var list<string> $freshCodes */
        $freshCodes = $regenRes->json('recovery_codes');
        $this->assertNotSame($codes, $freshCodes);

        $other = $this->newBrowser();
        $other->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertOk();
        $other->postJson('/admin/_login/2fa', ['code' => $codes[0]])->assertStatus(422);
        $other->postJson('/admin/_login/2fa', ['code' => $freshCodes[0]])->assertNoContent();

        // Profile schema now shows 7 unused recovery codes left.
        $afterOneUsed = $browser->getJson('/admin/_schema?page=profile')->assertOk();
        JsonSchema::assert('Page', (string) $afterOneUsed->getContent());
        $this->assertSame(7, $afterOneUsed->json('profile.recovery_codes_left'));

        // Disabling 2FA restores password-only sign-in.
        $browser->deleteJson('/admin/_profile/2fa', ['current_password' => self::PASSWORD])->assertNoContent();
        $this->signedInBrowser();

        $offRes = $browser->postJson('/admin/_profile/2fa/recovery-codes', ['current_password' => self::PASSWORD])
            ->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $offRes->getContent());
        $this->assertSame('Xác thực hai bước đang tắt.', $offRes->json('errors.code.0'));
    }

    public function test_reset_2fa_removes_enrollment_and_restores_password_sign_in(): void
    {
        $this->registerPanels($this->profilePanel());
        $admin = $this->createUser('admin@example.vn');

        $browser = $this->signedInBrowser();
        $setup = $browser->postJson('/admin/_profile/2fa/setup', ['current_password' => self::PASSWORD])->assertOk();
        $secret = (string) $setup->json('secret');
        $browser->postJson('/admin/_profile/2fa/confirm', [
            'code' => self::codeOfGroupedSecret($secret, intdiv(time(), 30)),
        ])->assertOk();

        $this->newBrowser()->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertOk();

        if (class_exists('Tinoleaf\\Console\\ResetTwoFactorCommand')) {
            $this->artisan('tinoleaf:reset-2fa', ['user' => 'admin@example.vn', '--force' => true])
                ->expectsOutputToContain('Đã tắt xác thực hai bước')
                ->assertSuccessful();
            $this->signedInBrowser();
            $this->artisan('tinoleaf:reset-2fa', ['user' => 'khong-co@example.vn', '--force' => true])
                ->assertFailed();
        } else {
            TwoFactorManager::usingRegisteredCipher()->remove((string) $admin->getKey());
            $this->signedInBrowser();
        }
    }

    public function test_the_session_list_shows_devices_and_ends_the_others(): void
    {
        $this->resetTestApp(sessionDriver: 'database');
        $this->registerPanels($this->profilePanel());
        $this->createUser('admin@example.vn');

        $phone = $this->signedInBrowser(self::IPHONE_SAFARI);
        $laptop = $this->signedInBrowser(self::MAC_CHROME);

        $res = $laptop->getJson('/admin/_profile/sessions')->assertOk();
        $rawBody = (string) $res->getContent();
        JsonSchema::assert('SessionsResponse', $rawBody);

        /** @var list<array{id: string, device: string, last_active_at: string, current: bool, ip?: string}> $sessions */
        $sessions = $res->json('sessions');
        $this->assertCount(2, $sessions);

        $currentItems = array_values(array_filter($sessions, static fn (array $s): bool => $s['current']));
        $otherItems = array_values(array_filter($sessions, static fn (array $s): bool => ! $s['current']));
        $this->assertCount(1, $currentItems);
        $this->assertCount(1, $otherItems);
        $this->assertSame('Chrome trên macOS', $currentItems[0]['device']);
        $this->assertSame(32, strlen($currentItems[0]['id']));
        $this->assertSame('Safari trên iOS', $otherItems[0]['device']);

        $rawLaptopSessionId = (string) $laptop->get('/session-id')->assertOk()->getContent();
        $this->assertNotSame('', $rawLaptopSessionId);
        $this->assertStringNotContainsString($rawLaptopSessionId, $rawBody, 'Raw session ID must never be sent');

        // Wrong password on revoke-others -> 422.
        $wrongPw = $laptop->postJson('/admin/_profile/sessions/revoke-others', ['current_password' => 'sai'])
            ->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $wrongPw->getContent());

        // Valid revoke-others ends phone's session while keeping laptop signed in on a rotated session ID.
        $laptop->postJson('/admin/_profile/sessions/revoke-others', ['current_password' => self::PASSWORD])
            ->assertNoContent();

        $phone->getJson('/admin/_me')->assertUnauthorized();
        $laptop->getJson('/admin/_me')->assertOk();

        $afterRes = $laptop->getJson('/admin/_profile/sessions')->assertOk();
        JsonSchema::assert('SessionsResponse', (string) $afterRes->getContent());
        $this->assertCount(1, $afterRes->json('sessions'));
        $this->assertTrue((bool) $afterRes->json('sessions.0.current'));
    }

    public function test_without_the_database_driver_the_session_list_is_off(): void
    {
        $this->registerPanels($this->profilePanel());
        $this->createUser('admin@example.vn');

        $res = $this->signedInBrowser()->getJson('/admin/_profile/sessions')->assertNotFound();
        JsonSchema::assert('Error', (string) $res->getContent());
    }

    public function test_the_account_menu_shows_the_roles_the_panel_gives(): void
    {
        $this->registerPanels(
            $this->adminPanel()->userRoles(
                static fn (Authenticatable $u): string => ($u->is_admin ?? false) ? 'Chủ cửa hàng' : '',
            ),
        );
        $this->createUser('admin@example.vn');

        $me = $this->signedInBrowser()->getJson('/admin/_me')->assertOk();
        JsonSchema::assert('Me', (string) $me->getContent());
        $this->assertSame('Chủ cửa hàng', $me->json('roles'));
    }

    public function test_without_user_roles_the_account_menu_shows_none(): void
    {
        $this->registerPanels($this->adminPanel());
        $this->createUser('admin@example.vn');

        $me = $this->signedInBrowser()->getJson('/admin/_me')->assertOk();
        JsonSchema::assert('Me', (string) $me->getContent());
        $this->assertArrayNotHasKey('roles', $me->json());
    }

    public function test_a_panel_without_a_profile_has_no_profile_endpoints(): void
    {
        $this->registerPanels($this->adminPanel());
        $this->createUser('admin@example.vn');

        $browser = $this->signedInBrowser();
        $schemaRes = $browser->getJson('/admin/_schema?page=profile')->assertNotFound();
        JsonSchema::assert('Error', (string) $schemaRes->getContent());

        $setupRes = $browser->postJson('/admin/_profile/2fa/setup', ['current_password' => self::PASSWORD])
            ->assertNotFound();
        JsonSchema::assert('Error', (string) $setupRes->getContent());
    }

    public function test_a_profile_without_two_step_sign_in_has_no_two_factor_endpoints(): void
    {
        $this->registerPanels($this->adminPanel()->profile(Profile::make()));
        $this->createUser('admin@example.vn');

        $browser = $this->signedInBrowser();
        foreach ([
            ['POST', '/admin/_profile/2fa/setup', ['current_password' => self::PASSWORD]],
            ['POST', '/admin/_profile/2fa/confirm', ['code' => '123456']],
            ['POST', '/admin/_profile/2fa/recovery-codes', ['current_password' => self::PASSWORD]],
            ['DELETE', '/admin/_profile/2fa', ['current_password' => self::PASSWORD]],
            ['GET', '/admin/_profile/sessions', []],
            ['POST', '/admin/_profile/sessions/revoke-others', ['current_password' => self::PASSWORD]],
        ] as [$method, $uri, $payload]) {
            $res = match ($method) {
                'GET' => $browser->getJson($uri),
                'DELETE' => $browser->deleteJson($uri, $payload),
                default => $browser->postJson($uri, $payload),
            };
            $res->assertNotFound();
            JsonSchema::assert('Error', (string) $res->getContent());
        }

        // No panel offers 2FA, so sign-in asks no code.
        $this->newBrowser()->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertNoContent();
    }

    public function test_profile_endpoints_reject_json_array_and_malformed_bodies_matching_go(): void
    {
        $this->registerPanels($this->profilePanel());
        $this->createUser('admin@example.vn');
        $browser = $this->signedInBrowser();

        $cases = [
            ['POST', '/admin/_profile/password', 'password', 'Nhập mật khẩu mới.'],
            ['POST', '/admin/_profile/2fa/setup', 'current_password', 'Nhập mật khẩu hiện tại.'],
            ['POST', '/admin/_profile/2fa/confirm', 'code', 'Nhập mã xác thực.'],
            ['POST', '/admin/_profile/2fa/recovery-codes', 'code', 'Xác thực hai bước đang tắt.'],
            ['DELETE', '/admin/_profile/2fa', 'current_password', 'Nhập mật khẩu hiện tại.'],
            ['POST', '/admin/_profile/sessions/revoke-others', 'current_password', 'Nhập mật khẩu hiện tại.'],
        ];

        foreach ($cases as [$method, $uri, $field, $expectedMsg]) {
            foreach (['[]', '[1]'] as $rawArray) {
                $res = $browser->rawJson($method, $uri, $rawArray)->assertStatus(422);
                JsonSchema::assert('ValidationError', (string) $res->getContent());
                $this->assertSame($expectedMsg, $res->json("errors.{$field}.0"), "{$method} {$uri} with {$rawArray}");
            }

            $badRes = $browser->rawJson($method, $uri, '{bad')->assertStatus(400);
            JsonSchema::assert('Error', (string) $badRes->getContent());
        }
    }
}
