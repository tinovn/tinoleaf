<?php

declare(strict_types=1);

namespace Tinoleaf\Auth;

use BaconQrCode\Common\ErrorCorrectionLevel;
use BaconQrCode\Encoder\Encoder;

/**
 * Server-side QR SVG generator using `bacon/bacon-qr-code` only for matrix encoding,
 * emitting self-contained `data:image/svg+xml;base64,...` data URLs matching `go/two_factor.go`.
 */
final class QrSvg
{
    public const int BORDER = 4;

    public static function svg(string $text): string
    {
        $qrCode = Encoder::encode($text, ErrorCorrectionLevel::M(), 'UTF-8');
        $matrix = $qrCode->getMatrix();

        $width = $matrix->getWidth();
        $height = $matrix->getHeight();
        $viewWidth = $width + self::BORDER * 2;
        $viewHeight = $height + self::BORDER * 2;

        $path = '';
        for ($y = 0; $y < $height; $y++) {
            for ($x = 0; $x < $width; $x++) {
                if ($matrix->get($x, $y) === 1) {
                    $path .= sprintf('M%d,%dh1v1h-1z', $x + self::BORDER, $y + self::BORDER);
                }
            }
        }

        return sprintf(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" shape-rendering="crispEdges">'
            .'<rect width="100%%" height="100%%" fill="#ffffff"/><path d="%s" fill="#000000"/></svg>',
            $viewWidth,
            $viewHeight,
            $path,
        );
    }

    public static function dataUrl(string $text): string
    {
        return 'data:image/svg+xml;base64,'.base64_encode(self::svg($text));
    }
}
