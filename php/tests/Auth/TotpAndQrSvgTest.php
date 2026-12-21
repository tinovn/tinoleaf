<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Auth;

use PHPUnit\Framework\TestCase;
use Tinoleaf\Auth\QrSvg;
use Tinoleaf\Auth\Totp;

/**
 * Ports `go/two_factor_internal_test.go`: RFC 6238 SHA-1 vectors, ±1 step window & single-use guard,
 * Crockford Base32 recovery codes, `otpauth://` URI percent-encoding, and server-drawn QR SVG data URLs.
 */
final class TotpAndQrSvgTest extends TestCase
{
    /** RFC 6238 Appendix B SHA-1 key "12345678901234567890" in Base32. */
    private const string RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

    public function test_codes_match_the_rfc_6238_test_vectors(): void
    {
        $vectors = [
            59 => '287082',
            1111111109 => '081804',
            1234567890 => '005924',
            2000000000 => '279037',
        ];

        foreach ($vectors as $seconds => $expected) {
            $step = intdiv($seconds, Totp::PERIOD);
            $this->assertSame($expected, Totp::codeAt(self::RFC_SECRET, $step), "Failed at {$seconds}s");
        }
    }

    public function test_a_code_matches_one_step_either_side_and_never_twice(): void
    {
        $now = intdiv(1234567890, Totp::PERIOD);
        $code = Totp::codeAt(self::RFC_SECRET, $now);

        $cases = [
            [$code, $now, 0, $now],
            [$code, $now + 1, 0, $now],
            [$code, $now - 1, 0, $now],
            [$code, $now + 2, 0, 0],
            [$code, $now, $now, 0],
            [substr($code, 0, 3).' '.substr($code, 3), $now, 0, $now],
            ['12345', $now, 0, 0],
            ['abcdef', $now, 0, 0],
        ];

        foreach ($cases as [$typed, $nowStep, $lastStep, $want]) {
            $this->assertSame(
                $want,
                Totp::matchingStep(self::RFC_SECRET, $typed, $nowStep, $lastStep),
                "matchingStep({$typed}, now={$nowStep}, last={$lastStep})",
            );
        }
    }

    public function test_recovery_codes_are_ten_letters_of_the_alphabet_with_a_dash(): void
    {
        for ($i = 0; $i < 50; $i++) {
            $code = Totp::generateRecoveryCode();
            $this->assertSame(11, strlen($code));
            $this->assertSame('-', $code[5]);

            $withoutDash = substr($code, 0, 5).substr($code, 6);
            $this->assertSame('', trim($withoutDash, Totp::RECOVERY_ALPHABET), "Bad recovery code {$code}");
            $this->assertTrue(Totp::isRecoveryCode($code));

            $messy = ' '.strtolower(str_replace('-', ' ', $code)).' ';
            $this->assertSame($code, Totp::normalizeRecoveryCode($messy));
        }

        $this->assertFalse(Totp::isRecoveryCode('123456'));
    }

    public function test_the_otpauth_uri_escapes_and_the_qr_is_an_svg_data_url(): void
    {
        $secret = Totp::generateSecret();
        $this->assertSame(32, strlen($secret));
        $this->assertSame(20, strlen((string) Totp::base32Decode($secret)));
        $this->assertSame('ABCD EFGH IJ', Totp::groupSecret('ABCDEFGHIJ'));

        $uri = Totp::otpauthUri('Tiệm bánh Lá & Co', 'minh.anh@example.com', self::RFC_SECRET);
        $this->assertStringStartsWith(
            'otpauth://totp/Ti%E1%BB%87m%20b%C3%A1nh%20L%C3%A1%20%26%20Co:minh.anh@example.com?secret=',
            $uri,
        );
        $this->assertStringContainsString('&issuer=Ti%E1%BB%87m%20b%C3%A1nh%20L%C3%A1%20%26%20Co&algorithm=SHA1&digits=6&period=30', $uri);

        $dataUrl = QrSvg::dataUrl($uri);
        $this->assertStringStartsWith('data:image/svg+xml;base64,', $dataUrl);

        $decoded = base64_decode(substr($dataUrl, strlen('data:image/svg+xml;base64,')), true);
        $this->assertIsString($decoded);
        $this->assertStringStartsWith('<svg xmlns="http://www.w3.org/2000/svg"', $decoded);
        $this->assertStringContainsString('shape-rendering="crispEdges"', $decoded);
        $this->assertStringContainsString('<rect width="100%" height="100%" fill="#ffffff"/>', $decoded);
        $this->assertStringContainsString('<path d="M', $decoded);
    }

    public function test_base32_rejects_malformed_or_padded_inputs(): void
    {
        $this->assertSame('12345678901234567890', Totp::base32Decode(self::RFC_SECRET));
        $this->assertSame(self::RFC_SECRET, Totp::base32Encode('12345678901234567890'));
        $this->assertSame('', Totp::base32Decode(''));
        $this->assertNull(Totp::base32Decode('gezdgnbv'));
        $this->assertNull(Totp::base32Decode('GEZDGNBV='));
        $this->assertNull(Totp::base32Decode('A'));
        $this->assertNull(Totp::base32Decode('1890'));
        $this->assertSame('', Totp::codeAt('not-base32!', 1));
        $this->assertSame('', Totp::codeAt(self::RFC_SECRET, -1));
    }
}
