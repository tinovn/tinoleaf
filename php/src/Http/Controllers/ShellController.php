<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use Tinoleaf\Http\PanelRoutes;
use Tinoleaf\Schema\Boot;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\Json;
use Tinoleaf\Support\Assets;
use Tinoleaf\Tinoleaf;
use Tinoleaf\TinoleafManager;

/**
 * Serves the minimal CSP-clean HTML shell (`schema/v1/http-contract.md` §2) with the `Boot` JSON payload
 * embedded in `data-boot` (`</` escaped to `<\/` before HTML attribute encoding).
 */
final class ShellController
{
    public function __construct(
        private readonly TinoleafManager $manager,
    ) {}

    public function __invoke(Request $request): Response
    {
        $panelId = $request->route(PanelRoutes::ROUTE_PANEL_KEY);
        $panel = is_string($panelId) && $panelId !== ''
            ? $this->manager->panel($panelId)
            : $this->manager->findPanelForPath($request->getPathInfo());

        if ($panel === null) {
            return self::notFoundResponse();
        }

        $normalized = '/'.ltrim($request->getPathInfo(), '/');
        $rest = ltrim(substr($normalized, strlen($panel->getPath())), '/');
        if (str_starts_with($rest, '_')) {
            return self::notFoundResponse();
        }

        $boot = new Boot(
            schema: Tinoleaf::SCHEMA_VERSION,
            panel: $panel->toPanelInfo(),
            demo_logins: $panel->getDemoLogins(),
            password_reset: $panel->getPasswordReset() !== null,
        );

        $bootJson = str_replace('</', '<\/', Json::encode($boot));
        $css = Assets::url('tinoleaf.css', $panel->getAssetPrefix());
        $js = Assets::url('tinoleaf.js', $panel->getAssetPrefix());

        $lang = self::escapeHtml($panel->getLocale()->value);
        $title = self::escapeHtml($panel->getBrand());
        $cssAttr = self::escapeHtml($css);
        $jsAttr = self::escapeHtml($js);
        $bootAttr = self::escapeHtml($bootJson);

        $html = "<!DOCTYPE html>\n"
            ."<html lang=\"{$lang}\">\n"
            ."<head>\n"
            ."<meta charset=\"utf-8\">\n"
            ."<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n"
            ."<title>{$title}</title>\n"
            ."<link rel=\"stylesheet\" href=\"{$cssAttr}\">\n"
            ."<script type=\"module\" src=\"{$jsAttr}\"></script>\n"
            ."</head>\n"
            ."<body><div id=\"tinoleaf\" data-boot=\"{$bootAttr}\"></div></body>\n"
            ."</html>\n";

        return new Response($html, 200, ['Content-Type' => 'text/html; charset=utf-8']);
    }

    /**
     * Prepends a reverse-proxy `$prefix` to an asset URL, stripping any origin so the emitted path stays
     * root-relative for `CSP: 'self'` (matching `go/http_shell.go` `prefixAssetURL`).
     */
    public static function prefixAssetUrl(string $prefix, string $raw): string
    {
        if ($prefix === '') {
            return $raw;
        }

        $cleanPrefix = rtrim($prefix, '/');
        if (str_contains($raw, '://')) {
            $path = parse_url($raw, PHP_URL_PATH);
            $query = parse_url($raw, PHP_URL_QUERY);
            if (! is_string($path) || $path === '') {
                return $cleanPrefix.'/';
            }

            return $cleanPrefix.$path.(is_string($query) && $query !== '' ? '?'.$query : '');
        }

        return str_starts_with($raw, '/') ? $cleanPrefix.$raw : $cleanPrefix.'/'.$raw;
    }

    private static function escapeHtml(string $value): string
    {
        return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }

    private static function notFoundResponse(): Response
    {
        return new Response(
            Json::encode(new SchemaError(message: 'Not Found')),
            404,
            ['Content-Type' => 'application/json'],
        );
    }
}
