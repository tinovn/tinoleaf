<?php

declare(strict_types=1);

namespace Tests\Feature;

use Tests\TestCase;

final class WelcomeTest extends TestCase
{
    public function test_welcome_page_renders(): void
    {
        $response = $this->get('/');

        $response->assertOk();
        $response->assertSee('Shop');
    }

    public function test_login_hero_svg_asset_exists_with_reduced_motion(): void
    {
        $path = public_path('login-hero.svg');

        $this->assertFileExists($path);
        $contents = (string) file_get_contents($path);
        $this->assertStringContainsString('<svg', $contents);
        $this->assertStringContainsString('prefers-reduced-motion: reduce', $contents);
    }
}
