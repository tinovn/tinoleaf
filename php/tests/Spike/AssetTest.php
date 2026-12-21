<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Spike;

use Tinoleaf\Support\Assets;
use Tinoleaf\Tests\TestCase;

final class AssetTest extends TestCase
{
    public function test_bundle_files_are_served_with_their_type(): void
    {
        $js = $this->get(Assets::url('tinoleaf.js'))->assertOk();
        $this->assertStringStartsWith('text/javascript', (string) $js->headers->get('Content-Type'));
        $this->assertStringContainsString('immutable', (string) $js->headers->get('Cache-Control'));
        $js->assertHeader('X-Content-Type-Options', 'nosniff');

        $css = $this->get('/vendor/tinoleaf/tinoleaf.css')->assertOk();
        $this->assertStringStartsWith('text/css', (string) $css->headers->get('Content-Type'));
        $this->assertSame('no-cache, private', $css->headers->get('Cache-Control'));

        $chunks = glob(Assets::directory().'/chunks/*') ?: [];
        $this->assertNotEmpty($chunks);
        $this->get('/vendor/tinoleaf/chunks/'.basename($chunks[0]))->assertOk();
    }

    public function test_nothing_outside_the_bundle_is_served(): void
    {
        foreach (['../composer.json', 'chunks/../../composer.json', '%2e%2e/composer.json', 'missing.js', 'chunks'] as $file) {
            $this->get('/vendor/tinoleaf/'.$file)->assertNotFound();
        }
        $this->assertNull(Assets::path('../TinoleafServiceProvider.php'));
        $this->assertNull(Assets::path('/etc/passwd'));
    }

    public function test_hash_and_url(): void
    {
        $this->assertMatchesRegularExpression('/^[0-9a-f]{20}$/', (string) Assets::hash('tinoleaf.js'));
        $this->assertStringStartsWith('/sub/vendor/tinoleaf/tinoleaf.css?id=', Assets::url('tinoleaf.css', '/sub/'));
    }
}
