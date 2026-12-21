<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Auth;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tinoleaf\Auth\TwoFactorManager;
use Tinoleaf\Profile;
use Tinoleaf\Tests\Auth\Support\AuthHttpTestCase;
use Tinoleaf\Tests\Auth\Support\AuthTestUser;
use Tinoleaf\Tests\Support\JsonSchema;

/**
 * Ports all 9 HTTP integration test functions of `go/two_factor_test.go` with `JsonSchema::assert`.
 */
final class TwoFactorHttpTest extends AuthHttpTestCase
{
    private const string TOTP_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

    private const string RECOVERY_CODE = '7K3QD-M9XAB';

    private static function totpStep(): int
    {
        return intdiv(time(), 30);
    }

    /**
     * Independent RFC 6238 SHA-1 computation so the test does not rely on the code under test.
     */
    private static function rfcTotp(int $step, string $secret = self::TOTP_SECRET): string
    {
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

    private function registerTwoFactorPanels(bool $warehouseFirst = false): void
    {
        $admin = $this->adminPanel()->profile(Profile::make()->twoFactor('Tiệm bánh Lá'));
        $warehouse = $this->warehousePanel();

        if ($warehouseFirst) {
            $this->registerPanels($warehouse, $admin);
        } else {
            $this->registerPanels($admin, $warehouse);
        }
    }

    private function turnOn(AuthTestUser $user): void
    {
        $now = CarbonImmutable::now();
        DB::table(TwoFactorManager::TABLE)->insert([
            'user_id' => (string) $user->getKey(),
            'secret' => Crypt::encryptString(self::TOTP_SECRET),
            'recovery_codes' => json_encode([Hash::make(self::RECOVERY_CODE)], JSON_THROW_ON_ERROR),
            'last_step' => 0,
            'confirmed_at' => $now,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    public function test_a_user_without_two_step_sign_in_signs_in_with_the_password(): void
    {
        $this->registerTwoFactorPanels();
        $this->createUser('admin@example.vn');

        $browser = $this->newBrowser();
        $browser->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertNoContent();
        $me = $browser->getJson('/admin/_me')->assertOk();
        JsonSchema::assert('Me', (string) $me->getContent());
    }

    public function test_the_password_alone_signs_no_one_in_and_the_code_finishes(): void
    {
        $this->registerTwoFactorPanels();
        $this->turnOn($this->createUser('admin@example.vn'));

        $browser = $this->newBrowser();
        $recaller = Auth::guard('web')->getRecallerName();
        $before = (string) $browser->get('/session-id')->assertOk()->getContent();

        $challenge = $browser->postJson('/admin/_login', self::loginBody('admin@example.vn', self::PASSWORD, true))
            ->assertOk()
            ->assertCookieMissing($recaller);
        JsonSchema::assert('LoginChallengeResponse', (string) $challenge->getContent());
        $this->assertSame(['two_factor_required' => true], $challenge->json());

        $browser->getJson('/admin/_me')->assertUnauthorized();
        $waiting = (string) $browser->get('/session-id')->assertOk()->getContent();
        $this->assertNotSame($before, $waiting, 'The password step must rotate the session ID.');

        // Empty code returns 422 without dropping pending_2fa.
        $emptyRes = $browser->postJson('/admin/_login/2fa', ['code' => '   '])->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $emptyRes->getContent());
        $this->assertSame('Nhập mã xác thực.', $emptyRes->json('errors.code.0'));

        $finish = $browser->postJson('/admin/_login/2fa', ['code' => self::rfcTotp(self::totpStep())])
            ->assertNoContent()
            ->assertCookie($recaller);
        $this->assertSame('', (string) $finish->getContent());

        $me = $browser->getJson('/admin/_me')->assertOk();
        JsonSchema::assert('Me', (string) $me->getContent());
        $signedId = (string) $browser->get('/session-id')->assertOk()->getContent();
        $this->assertNotSame($waiting, $signedId, 'Finishing 2FA sign-in must rotate the session ID again.');
    }

    public function test_a_code_is_accepted_once(): void
    {
        $this->registerTwoFactorPanels();
        $this->turnOn($this->createUser('admin@example.vn'));

        $now = self::totpStep();
        $first = $this->newBrowser();
        $first->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertOk();
        $first->postJson('/admin/_login/2fa', ['code' => self::rfcTotp($now)])->assertNoContent();

        $other = $this->newBrowser();
        $other->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertOk();
        $replay = $other->postJson('/admin/_login/2fa', ['code' => self::rfcTotp($now)])->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $replay->getContent());
        $this->assertSame('Mã xác thực không đúng hoặc đã được dùng.', $replay->json('errors.code.0'));
        $other->getJson('/admin/_me')->assertUnauthorized();

        // The next step's code still signs in.
        $other->postJson('/admin/_login/2fa', ['code' => self::rfcTotp($now + 1)])->assertNoContent();
        $other->getJson('/admin/_me')->assertOk();
    }

    public function test_five_wrong_codes_drop_the_sign_in(): void
    {
        $this->registerTwoFactorPanels();
        $this->turnOn($this->createUser('admin@example.vn'));

        $browser = $this->newBrowser();
        $browser->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertOk();

        $now = self::totpStep();
        $window = [self::rfcTotp($now - 1), self::rfcTotp($now), self::rfcTotp($now + 1)];
        $tried = 0;
        for ($n = 0; $tried < 5; $n++) {
            $wrong = sprintf('%06d', $n);
            if (in_array($wrong, $window, true)) {
                continue;
            }
            $res = $browser->postJson('/admin/_login/2fa', ['code' => $wrong])->assertStatus(422);
            JsonSchema::assert('ValidationError', (string) $res->getContent());
            $tried++;
        }

        $locked = $browser->postJson('/admin/_login/2fa', ['code' => self::rfcTotp(self::totpStep())])
            ->assertStatus(429);
        $this->assertNotNull($locked->headers->get('Retry-After'));
        JsonSchema::assert('Error', (string) $locked->getContent());
        $browser->getJson('/admin/_me')->assertUnauthorized();
    }

    public function test_a_recovery_code_signs_in_once_in_any_case(): void
    {
        $this->registerTwoFactorPanels();
        $this->turnOn($this->createUser('admin@example.vn'));

        $first = $this->newBrowser();
        $first->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertOk();
        $first->postJson('/admin/_login/2fa', ['code' => ' 7k3qd m9xab '])->assertNoContent();
        $first->getJson('/admin/_me')->assertOk();

        $other = $this->newBrowser();
        $other->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertOk();
        $reused = $other->postJson('/admin/_login/2fa', ['code' => self::RECOVERY_CODE])->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $reused->getContent());
        $other->getJson('/admin/_me')->assertUnauthorized();
    }

    public function test_a_user_locked_between_the_steps_is_not_signed_in(): void
    {
        $this->registerTwoFactorPanels();
        $admin = $this->createUser('admin@example.vn');
        $this->turnOn($admin);

        $browser = $this->newBrowser();
        $browser->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertOk();

        $admin->update(['is_locked' => true]);

        $refused = $browser->postJson('/admin/_login/2fa', ['code' => self::rfcTotp(self::totpStep())])
            ->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $refused->getContent());
        $this->assertSame(
            'Phiên đăng nhập đã hết hạn. Đăng nhập lại bằng email và mật khẩu.',
            $refused->json('errors.code.0'),
        );
        $browser->getJson('/admin/_me')->assertUnauthorized();
    }

    public function test_a_code_without_the_password_step_or_past_five_minutes_is_refused(): void
    {
        $this->registerTwoFactorPanels();
        $this->turnOn($this->createUser('admin@example.vn'));

        $browser = $this->newBrowser();
        $noPending = $browser->postJson('/admin/_login/2fa', ['code' => self::rfcTotp(self::totpStep())])
            ->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $noPending->getContent());
        $browser->getJson('/admin/_me')->assertUnauthorized();

        // Expired pending_2fa (> 5 minutes) is forgotten and rejected.
        $browser->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertOk();
        $this->travel(6)->minutes();
        $expired = $browser->postJson('/admin/_login/2fa', ['code' => self::rfcTotp(intdiv(CarbonImmutable::now()->getTimestamp(), 30))])
            ->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $expired->getContent());
        $this->assertSame(
            'Phiên đăng nhập đã hết hạn. Đăng nhập lại bằng email và mật khẩu.',
            $expired->json('errors.code.0'),
        );
        $this->travelBack();
    }

    public function test_every_panel_of_the_app_asks_for_the_code_regardless_of_registration_order(): void
    {
        foreach ([false, true] as $warehouseFirst) {
            $this->resetTestApp();
            $this->registerTwoFactorPanels(warehouseFirst: $warehouseFirst);
            $this->turnOn($this->createUser('admin@example.vn'));

            $browser = $this->newBrowser();
            $challenge = $browser->postJson('/warehouse/_login', self::loginBody('admin@example.vn'))->assertOk();
            JsonSchema::assert('LoginChallengeResponse', (string) $challenge->getContent());
            $browser->getJson('/warehouse/_me')->assertUnauthorized();

            $browser->postJson('/warehouse/_login/2fa', ['code' => self::rfcTotp(self::totpStep())])
                ->assertNoContent();
            $me = $browser->getJson('/warehouse/_me')->assertOk();
            JsonSchema::assert('Me', (string) $me->getContent());
        }
    }

    public function test_without_two_step_sign_in_there_is_no_code_endpoint(): void
    {
        $this->registerPanels($this->adminPanel());

        $res = $this->newBrowser()->postJson('/admin/_login/2fa', ['code' => '123456'])->assertNotFound();
        JsonSchema::assert('Error', (string) $res->getContent());
    }

    public function test_login_2fa_rejects_json_array_and_malformed_bodies_matching_go(): void
    {
        $this->registerTwoFactorPanels();
        $this->turnOn($this->createUser('admin@example.vn'));
        $browser = $this->newBrowser();

        // Without pending 2FA session: [] and [1] return 422 expired session; {bad returns 400 Error.
        foreach (['[]', '[1]'] as $rawArray) {
            $res = $browser->rawJson('POST', '/admin/_login/2fa', $rawArray)->assertStatus(422);
            JsonSchema::assert('ValidationError', (string) $res->getContent());
            $this->assertSame(
                'Phiên đăng nhập đã hết hạn. Đăng nhập lại bằng email và mật khẩu.',
                $res->json('errors.code.0'),
            );
        }

        $badSyntax = $browser->rawJson('POST', '/admin/_login/2fa', '{bad')->assertStatus(400);
        JsonSchema::assert('Error', (string) $badSyntax->getContent());

        // With pending 2FA session: [] and [1] return 422 code required without dropping pending_2fa.
        $browser->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertOk();
        foreach (['[]', '[1]'] as $rawArray) {
            $res = $browser->rawJson('POST', '/admin/_login/2fa', $rawArray)->assertStatus(422);
            JsonSchema::assert('ValidationError', (string) $res->getContent());
            $this->assertSame('Nhập mã xác thực.', $res->json('errors.code.0'));
        }
        $browser->postJson('/admin/_login/2fa', ['code' => self::rfcTotp(self::totpStep())])->assertNoContent();
    }
}
